use std::fs::File;
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};

use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use tar::{Archive, EntryType};
use zip::ZipArchive;

use crate::error::{OxEnvError, Result};

/// Compute the lowercase hex SHA-256 digest of a file using streaming reads.
pub fn sha256_file(path: &Path) -> Result<String> {
    let mut file = File::open(path).map_err(|source| OxEnvError::Io {
        path: path.display().to_string(),
        source,
    })?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|source| OxEnvError::Io {
            path: path.display().to_string(),
            source,
        })?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(to_hex(&hasher.finalize()))
}

/// Verify that a file matches an expected SHA-256 hex digest (case-insensitive).
pub fn verify_sha256(path: &Path, expected_hex: &str) -> Result<String> {
    let actual = sha256_file(path)?;
    let expected = expected_hex.trim().to_ascii_lowercase();
    if actual != expected {
        return Err(OxEnvError::ChecksumMismatch { expected, actual });
    }
    Ok(actual)
}

/// Validate that an archive entry path is strictly relative without traversal segments.
pub fn sanitize_archive_relative_path(raw: &Path) -> Result<PathBuf> {
    let mut clean = PathBuf::new();
    for component in raw.components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(OxEnvError::UnsafeArchivePath(raw.display().to_string()));
            }
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(OxEnvError::UnsafeArchivePath(raw.display().to_string()));
    }
    Ok(clean)
}

/// Extract a `.zip` or `.tar.gz`/`.tgz` archive into `dest_dir` with traversal protection.
pub fn extract_archive_safe(archive_path: &Path, dest_dir: &Path) -> Result<()> {
    let name = archive_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if name.ends_with(".zip") {
        extract_zip_safe(archive_path, dest_dir)
    } else if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        extract_tar_gz_safe(archive_path, dest_dir)
    } else {
        Err(OxEnvError::UnsupportedArchive(
            archive_path.display().to_string(),
        ))
    }
}

/// Extract a ZIP archive safely into `dest_dir`, rejecting absolute paths and `..` entries.
pub fn extract_zip_safe(archive_path: &Path, dest_dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dest_dir).map_err(|source| OxEnvError::Io {
        path: dest_dir.display().to_string(),
        source,
    })?;
    let file = File::open(archive_path).map_err(|source| OxEnvError::Io {
        path: archive_path.display().to_string(),
        source,
    })?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| OxEnvError::Archive(format!("invalid zip: {e}")))?;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| OxEnvError::Archive(format!("zip entry error: {e}")))?;
        let raw_name = entry.name().to_string();
        let entry_path = Path::new(&raw_name);
        if raw_name.contains('\0') {
            return Err(OxEnvError::UnsafeArchivePath(raw_name));
        }
        let rel = sanitize_archive_relative_path(entry_path)?;
        let out_path = dest_dir.join(rel);

        if entry.is_dir() {
            std::fs::create_dir_all(&out_path).map_err(|source| OxEnvError::Io {
                path: out_path.display().to_string(),
                source,
            })?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent).map_err(|source| OxEnvError::Io {
                    path: parent.display().to_string(),
                    source,
                })?;
            }
            let mut out_file = File::create(&out_path).map_err(|source| OxEnvError::Io {
                path: out_path.display().to_string(),
                source,
            })?;
            io::copy(&mut entry, &mut out_file).map_err(|source| OxEnvError::Io {
                path: out_path.display().to_string(),
                source,
            })?;
        }
    }

    Ok(())
}

/// Extract a `.tar.gz` archive safely into `dest_dir`, rejecting traversal entries and links.
pub fn extract_tar_gz_safe(archive_path: &Path, dest_dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dest_dir).map_err(|source| OxEnvError::Io {
        path: dest_dir.display().to_string(),
        source,
    })?;
    let file = File::open(archive_path).map_err(|source| OxEnvError::Io {
        path: archive_path.display().to_string(),
        source,
    })?;
    let decoder = GzDecoder::new(file);
    let mut archive = Archive::new(decoder);

    let entries = archive
        .entries()
        .map_err(|e| OxEnvError::Archive(format!("tar read error: {e}")))?;
    for entry in entries {
        let mut entry = entry.map_err(|e| OxEnvError::Archive(format!("tar entry error: {e}")))?;
        let entry_type = entry.header().entry_type();
        let entry_path = entry
            .path()
            .map_err(|e| OxEnvError::Archive(format!("tar path error: {e}")))?
            .into_owned();
        let rel = sanitize_archive_relative_path(&entry_path)?;
        let out_path = dest_dir.join(rel);

        match entry_type {
            EntryType::Directory => {
                std::fs::create_dir_all(&out_path).map_err(|source| OxEnvError::Io {
                    path: out_path.display().to_string(),
                    source,
                })?;
            }
            EntryType::Regular | EntryType::GNUSparse => {
                if let Some(parent) = out_path.parent() {
                    std::fs::create_dir_all(parent).map_err(|source| OxEnvError::Io {
                        path: parent.display().to_string(),
                        source,
                    })?;
                }
                entry
                    .unpack(&out_path)
                    .map_err(|e| OxEnvError::Archive(format!("tar unpack error: {e}")))?;
            }
            // Reject symlinks/hardlinks by default until explicitly vetted.
            EntryType::Symlink | EntryType::Link => {
                return Err(OxEnvError::UnsafeArchivePath(format!(
                    "link entry rejected: {}",
                    entry_path.display()
                )));
            }
            _ => {}
        }
    }

    Ok(())
}

fn to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use flate2::Compression;
    use flate2::write::GzEncoder;
    use zip::write::SimpleFileOptions;

    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let p =
            std::env::temp_dir().join(format!("oxenv-archive-{label}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&p).expect("mkdir temp");
        p
    }

    #[test]
    fn verifies_sha256_digest() {
        let dir = temp_dir("sha");
        let file = dir.join("hello.txt");
        std::fs::write(&file, b"hello").expect("write");
        let expected = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
        assert!(verify_sha256(&file, expected).is_ok());
        assert!(verify_sha256(&file, &expected.to_ascii_uppercase()).is_ok());
        assert!(matches!(
            verify_sha256(&file, "0000"),
            Err(OxEnvError::ChecksumMismatch { .. })
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_zip_slip_traversal() {
        let dir = temp_dir("zipslip");
        let zip_path = dir.join("evil.zip");
        {
            let file = File::create(&zip_path).expect("create zip");
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("../escape.txt", SimpleFileOptions::default())
                .expect("start file");
            writer.write_all(b"boom").expect("write");
            writer.finish().expect("finish");
        }
        let dest = dir.join("out");
        let err = extract_zip_safe(&zip_path, &dest).expect_err("must reject traversal");
        assert!(matches!(err, OxEnvError::UnsafeArchivePath(_)));
        assert!(!dir.join("escape.txt").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn extracts_valid_zip_and_tar_gz() {
        let dir = temp_dir("valid");
        let zip_path = dir.join("ok.zip");
        {
            let file = File::create(&zip_path).expect("create zip");
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("bin/tool.txt", SimpleFileOptions::default())
                .expect("start file");
            writer.write_all(b"ok-zip").expect("write");
            writer.finish().expect("finish");
        }
        let zip_out = dir.join("zip_out");
        extract_archive_safe(&zip_path, &zip_out).expect("extract zip");
        assert_eq!(
            std::fs::read_to_string(zip_out.join("bin/tool.txt")).expect("read"),
            "ok-zip"
        );

        let tgz_path = dir.join("ok.tar.gz");
        {
            let file = File::create(&tgz_path).expect("create tgz");
            let enc = GzEncoder::new(file, Compression::default());
            let mut builder = tar::Builder::new(enc);
            let data = b"ok-tgz";
            let mut header = tar::Header::new_gnu();
            header.set_size(data.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            builder
                .append_data(&mut header, "bin/hello.txt", &data[..])
                .expect("append");
            builder
                .into_inner()
                .expect("finish tar")
                .finish()
                .expect("finish gz");
        }
        let tgz_out = dir.join("tgz_out");
        extract_archive_safe(&tgz_path, &tgz_out).expect("extract tgz");
        assert_eq!(
            std::fs::read_to_string(tgz_out.join("bin/hello.txt")).expect("read"),
            "ok-tgz"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}
