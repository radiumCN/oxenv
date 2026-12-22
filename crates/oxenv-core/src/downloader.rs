use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::archive::{extract_archive_safe, verify_sha256};
use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};
use crate::manifest::{PackageAsset, validate_download_url};
use crate::state::OxEnvState;
use crate::version::{
    InstalledVersion, detect_bin_dir, list_installed_versions, validate_version_name,
};

/// Lifecycle phase emitted while downloading and installing a package.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InstallPhase {
    Downloading,
    Verifying,
    Extracting,
    Activating,
    Done,
}

/// Progress snapshot reported to CLI bars or Tauri frontend events.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallProgress {
    pub service_id: String,
    pub version: String,
    pub phase: InstallPhase,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// Stream-download an asset URL to `dest_part` while invoking `on_progress`.
pub fn download_to_file<F>(url: &str, dest_part: &Path, mut on_progress: F) -> Result<()>
where
    F: FnMut(u64, Option<u64>),
{
    validate_download_url(url)?;
    if let Some(parent) = dest_part.parent() {
        fs::create_dir_all(parent).map_err(|source| OxEnvError::Io {
            path: parent.display().to_string(),
            source,
        })?;
    }

    let resp = ureq::get(url)
        .timeout(Duration::from_secs(300))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .call()
        .map_err(|e| OxEnvError::Network(format!("GET {url} failed: {e}")))?;

    let total_bytes = resp
        .header("Content-Length")
        .and_then(|v| v.parse::<u64>().ok());

    let mut reader = resp.into_reader();
    let mut file = File::create(dest_part).map_err(|source| OxEnvError::Io {
        path: dest_part.display().to_string(),
        source,
    })?;

    let mut buf = [0u8; 64 * 1024];
    let mut downloaded: u64 = 0;
    let mut last_report: u64 = 0;

    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| OxEnvError::Network(format!("download stream error: {e}")))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|source| OxEnvError::Io {
            path: dest_part.display().to_string(),
            source,
        })?;
        downloaded += n as u64;
        if downloaded - last_report >= 256 * 1024 || total_bytes == Some(downloaded) {
            on_progress(downloaded, total_bytes);
            last_report = downloaded;
        }
    }

    file.flush().map_err(|source| OxEnvError::Io {
        path: dest_part.display().to_string(),
        source,
    })?;
    on_progress(downloaded, total_bytes);
    Ok(())
}

/// Download, verify SHA-256, safely extract, flatten, and atomically install a package asset.
pub fn install_package_asset<F>(
    paths: &OxEnvPaths,
    state: &mut OxEnvState,
    service_id: &str,
    version: &str,
    asset: &PackageAsset,
    mut on_progress: F,
) -> Result<InstalledVersion>
where
    F: FnMut(InstallProgress),
{
    validate_version_name(service_id)?;
    validate_version_name(version)?;

    if asset.sha256.trim().len() != 64 {
        return Err(OxEnvError::ChecksumMismatch {
            expected: asset.sha256.clone(),
            actual: "(missing or invalid 64-char sha256 in manifest)".to_string(),
        });
    }

    paths.ensure_dirs()?;
    let target_dir = paths.service_version_dir(service_id, version);
    if target_dir.exists() {
        return Err(OxEnvError::VersionAlreadyInstalled {
            service: service_id.to_string(),
            version: version.to_string(),
            path: target_dir.display().to_string(),
        });
    }

    let ext = resolve_archive_ext(asset);
    let is_raw = ext == "raw";
    let archive_path = paths
        .downloads_dir
        .join(format!("{service_id}-{version}.{ext}"));
    let part_path = paths
        .downloads_dir
        .join(format!("{service_id}-{version}.{ext}.part"));

    let download_result = download_to_file(&asset.url, &part_path, |downloaded, total| {
        on_progress(InstallProgress {
            service_id: service_id.to_string(),
            version: version.to_string(),
            phase: InstallPhase::Downloading,
            downloaded_bytes: downloaded,
            total_bytes: total,
            message: None,
        });
    });
    if let Err(err) = download_result {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    on_progress(InstallProgress {
        service_id: service_id.to_string(),
        version: version.to_string(),
        phase: InstallPhase::Verifying,
        downloaded_bytes: 0,
        total_bytes: None,
        message: None,
    });
    if let Err(err) = verify_sha256(&part_path, &asset.sha256) {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    if archive_path.exists() {
        let _ = fs::remove_file(&archive_path);
    }
    fs::rename(&part_path, &archive_path).map_err(|source| OxEnvError::Io {
        path: archive_path.display().to_string(),
        source,
    })?;

    on_progress(InstallProgress {
        service_id: service_id.to_string(),
        version: version.to_string(),
        phase: InstallPhase::Extracting,
        downloaded_bytes: 0,
        total_bytes: None,
        message: None,
    });

    let service_apps = paths.service_apps_dir(service_id);
    fs::create_dir_all(&service_apps).map_err(|source| OxEnvError::Io {
        path: service_apps.display().to_string(),
        source,
    })?;
    let staging_dir = service_apps.join(format!(".staging-{version}-{}", Uuid::new_v4()));

    let extract_res = (|| -> Result<()> {
        if is_raw {
            fs::create_dir_all(&staging_dir).map_err(|source| OxEnvError::Io {
                path: staging_dir.display().to_string(),
                source,
            })?;
            let bin_name = if cfg!(windows) {
                format!("{service_id}.exe")
            } else {
                service_id.to_string()
            };
            let dest_bin = staging_dir.join(bin_name);
            fs::copy(&archive_path, &dest_bin).map_err(|source| OxEnvError::Io {
                path: dest_bin.display().to_string(),
                source,
            })?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perms = fs::metadata(&dest_bin)
                    .map_err(|source| OxEnvError::Io {
                        path: dest_bin.display().to_string(),
                        source,
                    })?
                    .permissions();
                perms.set_mode(0o755);
                fs::set_permissions(&dest_bin, perms).map_err(|source| OxEnvError::Io {
                    path: dest_bin.display().to_string(),
                    source,
                })?;
            }
        } else {
            extract_archive_safe(&archive_path, &staging_dir)?;
            for _ in 0..asset.strip_components {
                flatten_single_root(&staging_dir)?;
            }
            if service_id == "rust" {
                merge_rust_components(&staging_dir)?;
            }
        }
        fs::rename(&staging_dir, &target_dir).map_err(|source| OxEnvError::Io {
            path: target_dir.display().to_string(),
            source,
        })?;
        Ok(())
    })();

    let _ = fs::remove_file(&archive_path);
    if let Err(err) = extract_res {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(err);
    }

    on_progress(InstallProgress {
        service_id: service_id.to_string(),
        version: version.to_string(),
        phase: InstallPhase::Activating,
        downloaded_bytes: 0,
        total_bytes: None,
        message: None,
    });

    let is_default = if !state.default_versions.contains_key(service_id) {
        state.set_default_version(service_id, version);
        state.save(paths)?;
        true
    } else {
        state.default_versions.get(service_id).map(String::as_str) == Some(version)
    };

    on_progress(InstallProgress {
        service_id: service_id.to_string(),
        version: version.to_string(),
        phase: InstallPhase::Done,
        downloaded_bytes: 0,
        total_bytes: None,
        message: None,
    });

    Ok(InstalledVersion {
        service_id: service_id.to_string(),
        version: version.to_string(),
        bin_dir: detect_bin_dir(&target_dir),
        path: target_dir,
        is_default,
    })
}

/// Remove a locally installed version and update `default_versions` if needed.
pub fn uninstall_version(
    paths: &OxEnvPaths,
    state: &mut OxEnvState,
    service_id: &str,
    version: &str,
) -> Result<PathBuf> {
    validate_version_name(service_id)?;
    validate_version_name(version)?;

    let target_dir = paths.service_version_dir(service_id, version);
    if !target_dir.exists() {
        return Err(OxEnvError::VersionNotInstalled {
            service: service_id.to_string(),
            version: version.to_string(),
        });
    }

    fs::remove_dir_all(&target_dir).map_err(|source| OxEnvError::Io {
        path: target_dir.display().to_string(),
        source,
    })?;

    if state.default_versions.get(service_id).map(String::as_str) == Some(version) {
        let remaining = list_installed_versions(paths, service_id, None)?;
        if let Some(newest) = remaining.first() {
            state.set_default_version(service_id, &newest.version);
        } else {
            state.default_versions.remove(service_id);
        }
        state.save(paths)?;
    }

    Ok(target_dir)
}

/// Remove all cached manifests and temporary downloaded archives.
pub fn clean_cache(paths: &OxEnvPaths) -> Result<u64> {
    let mut freed = 0u64;
    for dir in [&paths.downloads_dir, &paths.manifests_dir] {
        if !dir.is_dir() {
            continue;
        }
        freed += dir_size(dir);
        fs::remove_dir_all(dir).map_err(|source| OxEnvError::Io {
            path: dir.display().to_string(),
            source,
        })?;
        fs::create_dir_all(dir).map_err(|source| OxEnvError::Io {
            path: dir.display().to_string(),
            source,
        })?;
    }
    Ok(freed)
}

fn resolve_archive_ext(asset: &PackageAsset) -> &str {
    if let Some(ext) = asset.archive_type.as_deref() {
        return ext.trim_start_matches('.');
    }
    let lower = asset.url.to_ascii_lowercase();
    if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        "tar.gz"
    } else {
        "zip"
    }
}

/// If `dir` contains exactly one subdirectory and no files, move its children up one level.
fn flatten_single_root(dir: &Path) -> Result<()> {
    let entries: Vec<_> = fs::read_dir(dir)
        .map_err(|source| OxEnvError::Io {
            path: dir.display().to_string(),
            source,
        })?
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|source| OxEnvError::Io {
            path: dir.display().to_string(),
            source,
        })?;

    if entries.len() != 1 || !entries[0].path().is_dir() {
        return Ok(());
    }

    let wrapper = entries[0].path();
    let children: Vec<_> = fs::read_dir(&wrapper)
        .map_err(|source| OxEnvError::Io {
            path: wrapper.display().to_string(),
            source,
        })?
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|source| OxEnvError::Io {
            path: wrapper.display().to_string(),
            source,
        })?;

    for child in children {
        let dest = dir.join(child.file_name());
        fs::rename(child.path(), &dest).map_err(|source| OxEnvError::Io {
            path: dest.display().to_string(),
            source,
        })?;
    }
    fs::remove_dir(&wrapper).map_err(|source| OxEnvError::Io {
        path: wrapper.display().to_string(),
        source,
    })?;
    Ok(())
}

/// Merge official standalone Rust tarball component subdirectories (`rustc/`, `cargo/`,
/// `rust-std-<triple>/`, etc.) into a standard unified sysroot layout (`bin/`, `lib/`, `share/`).
fn merge_rust_components(dir: &Path) -> Result<()> {
    let components_file = dir.join("components");
    let rustc_dir = dir.join("rustc");
    if !components_file.is_file() || !rustc_dir.is_dir() {
        return Ok(());
    }

    let raw = fs::read_to_string(&components_file).map_err(|source| OxEnvError::Io {
        path: components_file.display().to_string(),
        source,
    })?;
    let components: Vec<String> = raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(ToOwned::to_owned)
        .collect();

    for comp in components {
        if comp == "."
            || comp == ".."
            || comp.contains('/')
            || comp.contains('\\')
            || comp.contains('\0')
        {
            return Err(OxEnvError::UnsafeArchivePath(comp));
        }
        let comp_dir = dir.join(&comp);
        if !comp_dir.is_dir() {
            continue;
        }
        merge_dir_contents(&comp_dir, dir, true)?;
        let _ = fs::remove_dir_all(&comp_dir);
    }

    for meta in [
        "components",
        "install.sh",
        "rust-installer-version",
        "git-commit-hash",
    ] {
        let p = dir.join(meta);
        if p.is_file() {
            let _ = fs::remove_file(p);
        }
    }

    Ok(())
}

fn merge_dir_contents(src: &Path, dst: &Path, is_component_root: bool) -> Result<()> {
    fs::create_dir_all(dst).map_err(|source| OxEnvError::Io {
        path: dst.display().to_string(),
        source,
    })?;
    let entries = fs::read_dir(src).map_err(|source| OxEnvError::Io {
        path: src.display().to_string(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| OxEnvError::Io {
            path: src.display().to_string(),
            source,
        })?;
        let name = entry.file_name();
        if is_component_root && name == "manifest.in" {
            continue;
        }
        let src_path = entry.path();
        let dst_path = dst.join(&name);
        if src_path.is_dir() {
            merge_dir_contents(&src_path, &dst_path, false)?;
        } else if !dst_path.exists() {
            fs::rename(&src_path, &dst_path).map_err(|source| OxEnvError::Io {
                path: dst_path.display().to_string(),
                source,
            })?;
        } else {
            let _ = fs::remove_file(&src_path);
        }
    }
    Ok(())
}

fn dir_size(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            total += dir_size(&path);
        } else if let Ok(meta) = entry.metadata() {
            total += meta.len();
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use std::io::Write;
    use std::net::TcpListener;
    use std::thread;

    use zip::write::SimpleFileOptions;

    use super::*;
    use crate::archive::sha256_file;

    #[test]
    fn downloads_verifies_flattens_and_uninstalls_over_loopback() {
        let temp = std::env::temp_dir().join(format!("oxenv-dl-{}", Uuid::new_v4()));
        let paths = OxEnvPaths::from_root(temp.join("home"));
        paths.ensure_dirs().expect("dirs");

        // Build a valid wrapped zip (`node-v22.14.0/bin/fake-node.txt`).
        let zip_path = temp.join("fixture.zip");
        {
            let file = File::create(&zip_path).expect("zip");
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file(
                    "node-v22.14.0/bin/fake-node.txt",
                    SimpleFileOptions::default(),
                )
                .expect("start file");
            writer.write_all(b"node-binary-content").expect("write");
            writer.finish().expect("finish");
        }
        let sha256 = sha256_file(&zip_path).expect("sha256");
        let payload = fs::read(&zip_path).expect("read zip");

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr");
        let server = thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut req_buf = [0u8; 1024];
                let _ = stream.read(&mut req_buf);
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nContent-Type: application/zip\r\nConnection: close\r\n\r\n",
                    payload.len()
                );
                let _ = stream.write_all(header.as_bytes());
                let _ = stream.write_all(&payload);
                let _ = stream.flush();
            }
        });

        let asset = PackageAsset {
            url: format!("http://{addr}/node.zip"),
            sha256,
            archive_type: Some("zip".into()),
            strip_components: 1,
        };

        let mut phases = Vec::new();
        let mut state = OxEnvState::default();
        let installed = install_package_asset(&paths, &mut state, "node", "22.14.0", &asset, |p| {
            phases.push(p.phase);
        })
        .expect("install");
        server.join().expect("server thread");

        assert!(installed.is_default);
        assert!(installed.bin_dir.join("fake-node.txt").is_file());
        assert!(phases.contains(&InstallPhase::Downloading));
        assert!(phases.contains(&InstallPhase::Verifying));
        assert!(phases.contains(&InstallPhase::Extracting));
        assert!(phases.contains(&InstallPhase::Done));

        uninstall_version(&paths, &mut state, "node", "22.14.0").expect("uninstall");
        assert!(!installed.path.exists());
        assert!(!state.default_versions.contains_key("node"));

        let _ = fs::remove_dir_all(&temp);
    }

    #[test]
    fn merges_standalone_rust_components_into_sysroot() {
        let temp = std::env::temp_dir().join(format!("oxenv-rust-layout-{}", Uuid::new_v4()));
        fs::create_dir_all(temp.join("rustc/bin")).expect("mkdir rustc/bin");
        fs::create_dir_all(temp.join("rustc/share/doc/rust")).expect("mkdir rustc doc");
        fs::create_dir_all(temp.join("cargo/bin")).expect("mkdir cargo/bin");
        fs::create_dir_all(temp.join("cargo/share/doc/rust")).expect("mkdir cargo doc");
        fs::create_dir_all(temp.join("rust-std-x86_64/lib/rustlib/x86_64/lib"))
            .expect("mkdir std lib");

        fs::write(temp.join("components"), "rustc\nrust-std-x86_64\ncargo\n")
            .expect("write components");
        fs::write(temp.join("install.sh"), "#!/bin/sh\n").expect("write install.sh");
        fs::write(temp.join("rustc/manifest.in"), "file:bin/rustc\n").expect("write manifest");
        fs::write(temp.join("rustc/bin/rustc"), "rustc-bin").expect("write rustc");
        fs::write(temp.join("rustc/share/doc/rust/README.md"), "first").expect("write doc1");
        fs::write(temp.join("cargo/bin/cargo"), "cargo-bin").expect("write cargo");
        fs::write(temp.join("cargo/share/doc/rust/README.md"), "dup").expect("write doc2");
        fs::write(
            temp.join("rust-std-x86_64/lib/rustlib/x86_64/lib/libcore.rlib"),
            "core",
        )
        .expect("write libcore");

        merge_rust_components(&temp).expect("merge rust components");

        assert_eq!(detect_bin_dir(&temp), temp.join("bin"));
        assert!(temp.join("bin/rustc").is_file());
        assert!(temp.join("bin/cargo").is_file());
        assert!(temp.join("lib/rustlib/x86_64/lib/libcore.rlib").is_file());
        assert_eq!(
            fs::read_to_string(temp.join("share/doc/rust/README.md")).expect("read doc"),
            "first"
        );
        assert!(!temp.join("components").exists());
        assert!(!temp.join("install.sh").exists());
        assert!(!temp.join("manifest.in").exists());
        assert!(!temp.join("rustc").exists());
        assert!(!temp.join("cargo").exists());
        assert!(!temp.join("rust-std-x86_64").exists());

        let _ = fs::remove_dir_all(&temp);
    }
}
