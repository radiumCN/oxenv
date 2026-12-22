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

/// Extract a `.tar.gz` archive safely into `dest_dir`, rejecting traversal entries and unsafe links.
///
/// Directories and regular files are extracted first, and only relative symlinks/hardlinks whose
/// resolved targets remain strictly inside `dest_dir` are created in a second pass.
pub fn extract_tar_gz_safe(archive_path: &Path, dest_dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dest_dir).map_err(|source| OxEnvError::Io {
        path: dest_dir.display().to_string(),
        source,
    })?;
    let canon_dest = std::fs::canonicalize(dest_dir).map_err(|source| OxEnvError::Io {
        path: dest_dir.display().to_string(),
        source,
    })?;
    let file = File::open(archive_path).map_err(|source| OxEnvError::Io {
        path: archive_path.display().to_string(),
        source,
    })?;
    let decoder = GzDecoder::new(file);
    let mut archive = Archive::new(decoder);

    enum PendingLink {
        Symlink { rel: PathBuf, target: PathBuf },
        HardLink { rel: PathBuf, target_rel: PathBuf },
    }
    let mut pending_links: Vec<PendingLink> = Vec::new();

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
        if entry_path.to_string_lossy().contains('\0') {
            return Err(OxEnvError::UnsafeArchivePath(
                entry_path.display().to_string(),
            ));
        }
        let rel = sanitize_archive_relative_path(&entry_path)?;
        let out_path = canon_dest.join(&rel);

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
            EntryType::Symlink => {
                let raw_target = entry
                    .link_name()
                    .map_err(|e| OxEnvError::Archive(format!("tar symlink error: {e}")))?
                    .ok_or_else(|| {
                        OxEnvError::UnsafeArchivePath(format!(
                            "empty symlink target: {}",
                            entry_path.display()
                        ))
                    })?
                    .into_owned();
                if raw_target.as_os_str().is_empty()
                    || raw_target.to_string_lossy().contains('\0')
                {
                    return Err(OxEnvError::UnsafeArchivePath(format!(
                        "invalid symlink target for {}",
                        entry_path.display()
                    )));
                }
                let parent_rel = rel.parent().unwrap_or_else(|| Path::new(""));
                resolve_relative_within_root(parent_rel, &raw_target).map_err(|_| {
                    OxEnvError::UnsafeArchivePath(format!(
                        "symlink escapes archive root: {} -> {}",
                        entry_path.display(),
                        raw_target.display()
                    ))
                })?;
                pending_links.push(PendingLink::Symlink {
                    rel,
                    target: raw_target,
                });
            }
            EntryType::Link => {
                let raw_target = entry
                    .link_name()
                    .map_err(|e| OxEnvError::Archive(format!("tar hardlink error: {e}")))?
                    .ok_or_else(|| {
                        OxEnvError::UnsafeArchivePath(format!(
                            "empty hardlink target: {}",
                            entry_path.display()
                        ))
                    })?
                    .into_owned();
                if raw_target.to_string_lossy().contains('\0') {
                    return Err(OxEnvError::UnsafeArchivePath(format!(
                        "invalid hardlink target for {}",
                        entry_path.display()
                    )));
                }
                let target_rel = sanitize_archive_relative_path(&raw_target).map_err(|_| {
                    OxEnvError::UnsafeArchivePath(format!(
                        "hardlink escapes archive root: {} -> {}",
                        entry_path.display(),
                        raw_target.display()
                    ))
                })?;
                pending_links.push(PendingLink::HardLink { rel, target_rel });
            }
            _ => {}
        }
    }

    // Second pass: create validated links after all regular files/dirs are in place.
    #[cfg(unix)]
    let mut created_symlinks: Vec<(PathBuf, PathBuf)> = Vec::new();
    #[cfg(not(unix))]
    let mut deferred_copies: Vec<(PathBuf, PathBuf)> = Vec::new();

    for link in pending_links {
        match link {
            PendingLink::HardLink { rel, target_rel } => {
                let out_path = canon_dest.join(&rel);
                let target_path = canon_dest.join(&target_rel);
                if let Some(parent) = out_path.parent() {
                    std::fs::create_dir_all(parent).map_err(|source| OxEnvError::Io {
                        path: parent.display().to_string(),
                        source,
                    })?;
                    verify_path_within_root(&canon_dest, parent)?;
                }
                let target_meta = std::fs::symlink_metadata(&target_path).map_err(|_| {
                    OxEnvError::UnsafeArchivePath(format!(
                        "hardlink target missing: {} -> {}",
                        rel.display(),
                        target_rel.display()
                    ))
                })?;
                if target_meta.is_dir() {
                    return Err(OxEnvError::UnsafeArchivePath(format!(
                        "hardlink to directory rejected: {}",
                        rel.display()
                    )));
                }
                let target_canon = std::fs::canonicalize(&target_path).map_err(|_| {
                    OxEnvError::UnsafeArchivePath(format!(
                        "hardlink target invalid: {} -> {}",
                        rel.display(),
                        target_rel.display()
                    ))
                })?;
                if !target_canon.starts_with(&canon_dest) {
                    return Err(OxEnvError::UnsafeArchivePath(format!(
                        "hardlink escapes archive root: {} -> {}",
                        rel.display(),
                        target_rel.display()
                    )));
                }
                std::fs::hard_link(&target_canon, &out_path).map_err(|source| OxEnvError::Io {
                    path: out_path.display().to_string(),
                    source,
                })?;
            }
            PendingLink::Symlink { rel, target } => {
                let out_path = canon_dest.join(&rel);
                if let Some(parent) = out_path.parent() {
                    std::fs::create_dir_all(parent).map_err(|source| OxEnvError::Io {
                        path: parent.display().to_string(),
                        source,
                    })?;
                    verify_path_within_root(&canon_dest, parent)?;
                }
                #[cfg(unix)]
                {
                    if out_path.symlink_metadata().is_ok() {
                        let _ = std::fs::remove_file(&out_path);
                    }
                    std::os::unix::fs::symlink(&target, &out_path).map_err(|source| {
                        OxEnvError::Io {
                            path: out_path.display().to_string(),
                            source,
                        }
                    })?;
                    created_symlinks.push((rel, target));
                }
                #[cfg(not(unix))]
                {
                    let parent_rel = rel.parent().unwrap_or_else(|| Path::new(""));
                    let resolved_rel = resolve_relative_within_root(parent_rel, &target)?;
                    let resolved_path = canon_dest.join(&resolved_rel);
                    if resolved_path.is_file() {
                        std::fs::copy(&resolved_path, &out_path).map_err(|source| {
                            OxEnvError::Io {
                                path: out_path.display().to_string(),
                                source,
                            }
                        })?;
                    } else {
                        deferred_copies.push((resolved_path, out_path));
                    }
                }
            }
        }
    }

    // Verify chained symlinks cannot escape `canon_dest` (e.g. `a/b -> ..`, `c -> a/b/..`).
    #[cfg(unix)]
    for (rel, target) in created_symlinks {
        verify_symlink_chain_within_root(&canon_dest, &rel, &target)?;
    }

    #[cfg(not(unix))]
    {
        for _ in 0..8 {
            if deferred_copies.is_empty() {
                break;
            }
            let mut next = Vec::new();
            let mut progressed = false;
            for (src, dst) in deferred_copies {
                if src.is_file() {
                    std::fs::copy(&src, &dst).map_err(|source| OxEnvError::Io {
                        path: dst.display().to_string(),
                        source,
                    })?;
                    progressed = true;
                } else {
                    next.push((src, dst));
                }
            }
            deferred_copies = next;
            if !progressed {
                break;
            }
        }
    }

    Ok(())
}

/// Lexically resolve `target` relative to `base_rel` (both relative to the archive root),
/// rejecting absolute targets, prefixes, and any `..` traversal above the archive root.
fn resolve_relative_within_root(base_rel: &Path, target: &Path) -> Result<PathBuf> {
    if target.is_absolute() {
        return Err(OxEnvError::UnsafeArchivePath(target.display().to_string()));
    }
    let mut out = PathBuf::new();
    for c in base_rel.components() {
        match c {
            Component::Normal(p) => out.push(p),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(OxEnvError::UnsafeArchivePath(
                    base_rel.display().to_string(),
                ));
            }
        }
    }
    for c in target.components() {
        match c {
            Component::Normal(p) => out.push(p),
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    return Err(OxEnvError::UnsafeArchivePath(target.display().to_string()));
                }
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(OxEnvError::UnsafeArchivePath(target.display().to_string()));
            }
        }
    }
    Ok(out)
}

fn verify_path_within_root(canon_dest: &Path, path: &Path) -> Result<()> {
    let canon = std::fs::canonicalize(path).map_err(|source| OxEnvError::Io {
        path: path.display().to_string(),
        source,
    })?;
    if !canon.starts_with(canon_dest) {
        return Err(OxEnvError::UnsafeArchivePath(format!(
            "path escapes archive root: {}",
            path.display()
        )));
    }
    Ok(())
}

/// Walk `link_rel` -> `target` component-by-component WITHOUT pre-collapsing `..`, following
/// any intermediate symlinks on disk so chained escapes (e.g. `a/b -> ..`, `c -> a/b/..`)
/// are reliably rejected.
#[cfg(unix)]
fn verify_symlink_chain_within_root(
    canon_dest: &Path,
    link_rel: &Path,
    target: &Path,
) -> Result<()> {
    use std::collections::VecDeque;

    const MAX_HOPS: usize = 32;
    let parent_rel = link_rel.parent().unwrap_or_else(|| Path::new(""));
    let mut current_rel = PathBuf::new();
    let mut queue: VecDeque<std::ffi::OsString> = VecDeque::new();

    for c in parent_rel.components() {
        match c {
            Component::Normal(p) => current_rel.push(p),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(OxEnvError::UnsafeArchivePath(
                    link_rel.display().to_string(),
                ));
            }
        }
    }
    if target.is_absolute() {
        return Err(OxEnvError::UnsafeArchivePath(target.display().to_string()));
    }
    for c in target.components() {
        match c {
            Component::Normal(p) => queue.push_back(p.to_os_string()),
            Component::CurDir => {}
            Component::ParentDir => queue.push_back(std::ffi::OsString::from("..")),
            Component::RootDir | Component::Prefix(_) => {
                return Err(OxEnvError::UnsafeArchivePath(target.display().to_string()));
            }
        }
    }

    let mut hops = 0usize;
    while let Some(part) = queue.pop_front() {
        if part == ".." {
            if !current_rel.pop() {
                return Err(OxEnvError::UnsafeArchivePath(format!(
                    "symlink escapes archive root: {} -> {}",
                    link_rel.display(),
                    target.display()
                )));
            }
            continue;
        }
        current_rel.push(&part);
        let full = canon_dest.join(&current_rel);
        let Ok(meta) = std::fs::symlink_metadata(&full) else {
            // Dangling tail inside `canon_dest`; keep validating any remaining `..` segments.
            continue;
        };
        if meta.file_type().is_symlink() {
            hops += 1;
            if hops > MAX_HOPS {
                return Err(OxEnvError::UnsafeArchivePath(format!(
                    "symlink loop or depth exceeded: {}",
                    link_rel.display()
                )));
            }
            let next_target = std::fs::read_link(&full).map_err(|source| OxEnvError::Io {
                path: full.display().to_string(),
                source,
            })?;
            if next_target.is_absolute() {
                return Err(OxEnvError::UnsafeArchivePath(format!(
                    "symlink target is absolute: {} -> {}",
                    link_rel.display(),
                    next_target.display()
                )));
            }
            // Resolve `next_target` relative to the symlink's parent directory.
            current_rel.pop();
            let mut expanded = Vec::new();
            for c in next_target.components() {
                match c {
                    Component::Normal(p) => expanded.push(p.to_os_string()),
                    Component::CurDir => {}
                    Component::ParentDir => expanded.push(std::ffi::OsString::from("..")),
                    Component::RootDir | Component::Prefix(_) => {
                        return Err(OxEnvError::UnsafeArchivePath(
                            next_target.display().to_string(),
                        ));
                    }
                }
            }
            for item in expanded.into_iter().rev() {
                queue.push_front(item);
            }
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

    #[test]
    fn allows_safe_internal_links_and_rejects_escaping_links() {
        let dir = temp_dir("links");

        // Safe relative symlink (`python/bin/2to3 -> 2to3-3.12`) and hardlink (`python/bin/py3 -> python/bin/2to3-3.12`).
        let safe_tgz = dir.join("safe.tar.gz");
        {
            let file = File::create(&safe_tgz).expect("create safe tgz");
            let enc = GzEncoder::new(file, Compression::default());
            let mut builder = tar::Builder::new(enc);

            let data = b"#!/bin/sh\necho ok\n";
            let mut h_file = tar::Header::new_gnu();
            h_file.set_size(data.len() as u64);
            h_file.set_mode(0o755);
            h_file.set_cksum();
            builder
                .append_data(&mut h_file, "python/bin/2to3-3.12", &data[..])
                .expect("append file");

            let mut h_sym = tar::Header::new_gnu();
            h_sym.set_entry_type(EntryType::Symlink);
            h_sym.set_size(0);
            h_sym.set_mode(0o777);
            h_sym.set_cksum();
            builder
                .append_link(&mut h_sym, "python/bin/2to3", "2to3-3.12")
                .expect("append symlink");

            let mut h_hard = tar::Header::new_gnu();
            h_hard.set_entry_type(EntryType::Link);
            h_hard.set_size(0);
            h_hard.set_mode(0o755);
            h_hard.set_cksum();
            builder
                .append_link(&mut h_hard, "python/bin/2to3-hard", "python/bin/2to3-3.12")
                .expect("append hardlink");

            builder
                .into_inner()
                .expect("finish tar")
                .finish()
                .expect("finish gz");
        }
        let safe_out = dir.join("safe_out");
        extract_tar_gz_safe(&safe_tgz, &safe_out).expect("safe internal links must succeed");
        assert_eq!(
            std::fs::read_to_string(safe_out.join("python/bin/2to3")).expect("read symlink"),
            "#!/bin/sh\necho ok\n"
        );
        assert_eq!(
            std::fs::read_to_string(safe_out.join("python/bin/2to3-hard")).expect("read hardlink"),
            "#!/bin/sh\necho ok\n"
        );

        // Escaping relative symlink must be rejected.
        let evil_tgz = dir.join("evil.tar.gz");
        {
            let file = File::create(&evil_tgz).expect("create evil tgz");
            let enc = GzEncoder::new(file, Compression::default());
            let mut builder = tar::Builder::new(enc);
            let mut h_sym = tar::Header::new_gnu();
            h_sym.set_entry_type(EntryType::Symlink);
            h_sym.set_size(0);
            h_sym.set_mode(0o777);
            h_sym.set_cksum();
            builder
                .append_link(&mut h_sym, "python/bin/evil", "../../../etc/passwd")
                .expect("append evil symlink");
            builder
                .into_inner()
                .expect("finish tar")
                .finish()
                .expect("finish gz");
        }
        let evil_out = dir.join("evil_out");
        let err = extract_tar_gz_safe(&evil_tgz, &evil_out).expect_err("must reject escape");
        assert!(matches!(err, OxEnvError::UnsafeArchivePath(_)));

        // Absolute symlink target must be rejected.
        let abs_tgz = dir.join("abs.tar.gz");
        {
            let file = File::create(&abs_tgz).expect("create abs tgz");
            let enc = GzEncoder::new(file, Compression::default());
            let mut builder = tar::Builder::new(enc);
            let mut h_sym = tar::Header::new_gnu();
            h_sym.set_entry_type(EntryType::Symlink);
            h_sym.set_size(0);
            h_sym.set_mode(0o777);
            h_sym.set_cksum();
            builder
                .append_link(&mut h_sym, "python/bin/abs", "/etc/passwd")
                .expect("append abs symlink");
            builder
                .into_inner()
                .expect("finish tar")
                .finish()
                .expect("finish gz");
        }
        let abs_out = dir.join("abs_out");
        let err = extract_tar_gz_safe(&abs_tgz, &abs_out).expect_err("must reject abs symlink");
        assert!(matches!(err, OxEnvError::UnsafeArchivePath(_)));

        // Chained symlink escape (`a/b -> ..`, `c -> a/b/..`) must be rejected on Unix.
        #[cfg(unix)]
        {
            let chain_tgz = dir.join("chain.tar.gz");
            {
                let file = File::create(&chain_tgz).expect("create chain tgz");
                let enc = GzEncoder::new(file, Compression::default());
                let mut builder = tar::Builder::new(enc);
                let mut h1 = tar::Header::new_gnu();
                h1.set_entry_type(EntryType::Symlink);
                h1.set_size(0);
                h1.set_mode(0o777);
                h1.set_cksum();
                builder
                    .append_link(&mut h1, "a/b", "..")
                    .expect("append link 1");
                let mut h2 = tar::Header::new_gnu();
                h2.set_entry_type(EntryType::Symlink);
                h2.set_size(0);
                h2.set_mode(0o777);
                h2.set_cksum();
                builder
                    .append_link(&mut h2, "c", "a/b/..")
                    .expect("append link 2");
                builder
                    .into_inner()
                    .expect("finish tar")
                    .finish()
                    .expect("finish gz");
            }
            let chain_out = dir.join("chain_out");
            let err =
                extract_tar_gz_safe(&chain_tgz, &chain_out).expect_err("must reject chain escape");
            assert!(matches!(err, OxEnvError::UnsafeArchivePath(_)));
        }

        let _ = std::fs::remove_dir_all(&dir);
    }
}
