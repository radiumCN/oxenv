use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};

const CACHE_TTL: Duration = Duration::from_secs(6 * 60 * 60);

/// A single downloadable archive asset for a given OS/architecture.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackageAsset {
    pub url: String,
    pub sha256: String,
    /// Optional explicit extension override (e.g. `"zip"`, `"tar.gz"`).
    #[serde(default)]
    pub archive_type: Option<String>,
    /// Number of leading directory levels to strip when moving extracted contents (typically `1`).
    #[serde(default = "default_strip_components")]
    pub strip_components: usize,
}

fn default_strip_components() -> usize {
    1
}

/// An installable runtime/service release entry.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestEntry {
    pub service_id: String,
    pub version: String,
    #[serde(default)]
    pub lts: bool,
    #[serde(default)]
    pub released_at: Option<String>,
    /// Keyed by platform string such as `windows-x86_64`, `darwin-arm64`, `linux-x86_64`.
    #[serde(default)]
    pub assets: BTreeMap<String, PackageAsset>,
}

/// Simplified view returned to CLI/UI for the current host platform.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AvailableRelease {
    pub service_id: String,
    pub version: String,
    pub lts: bool,
    pub released_at: Option<String>,
    pub platform: String,
    pub installed: bool,
    pub asset: PackageAsset,
}

/// Schema for optional custom or mirror manifest JSON files.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RemoteManifest {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub packages: Vec<ManifestEntry>,
}

fn default_schema_version() -> u32 {
    1
}

/// Return the normalized platform key for the current OS and CPU architecture.
pub fn current_platform() -> &'static str {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => "windows-x86_64",
        ("windows", "aarch64") => "windows-aarch64",
        ("macos", "x86_64") => "darwin-x86_64",
        ("macos", "aarch64") => "darwin-aarch64",
        ("linux", "x86_64") => "linux-x86_64",
        ("linux", "aarch64") => "linux-aarch64",
        _ => "unknown",
    }
}

/// Fetch installable releases for a service (supports `"node"`, `"go"`, or custom `OXENV_MANIFEST_URL`).
pub fn fetch_available_releases(
    paths: &OxEnvPaths,
    service_filter: Option<&str>,
    use_cache: bool,
) -> Result<Vec<ManifestEntry>> {
    if let Ok(custom_url) = std::env::var("OXENV_MANIFEST_URL")
        && !custom_url.trim().is_empty()
    {
        let manifest = fetch_custom_manifest(paths, custom_url.trim(), use_cache)?;
        let entries = manifest
            .packages
            .into_iter()
            .filter(|e| service_filter.is_none_or(|f| e.service_id == f))
            .collect();
        return Ok(entries);
    }

    let mut out = Vec::new();
    match service_filter {
        Some("node") => out.extend(fetch_node_releases(paths, use_cache)?),
        Some("go") => out.extend(fetch_go_releases(paths, use_cache)?),
        Some(other) => {
            return Err(OxEnvError::ReleaseNotFound {
                service: other.to_string(),
                version: "*".to_string(),
                platform: current_platform().to_string(),
            });
        }
        None => {
            if let Ok(node) = fetch_node_releases(paths, use_cache) {
                out.extend(node);
            }
            if let Ok(go) = fetch_go_releases(paths, use_cache) {
                out.extend(go);
            }
        }
    }
    Ok(out)
}

/// Fetch a custom JSON manifest file from an HTTPS (or local loopback HTTP) URL.
pub fn fetch_custom_manifest(
    paths: &OxEnvPaths,
    url: &str,
    use_cache: bool,
) -> Result<RemoteManifest> {
    let cache_path = paths.manifests_dir.join("custom.json");
    let body = fetch_cached_text(&cache_path, url, use_cache)?;
    Ok(serde_json::from_str(&body)?)
}

/// Resolve the exact SHA-256 digest for a Node.js release from official `SHASUMS256.txt`.
pub fn fetch_node_sha256(version: &str, filename: &str) -> Result<String> {
    let clean = version.trim_start_matches('v');
    let url = format!("https://nodejs.org/dist/v{clean}/SHASUMS256.txt");
    let body = http_get_text(&url)?;
    parse_shasums256(&body, filename).ok_or_else(|| OxEnvError::ReleaseNotFound {
        service: "node".to_string(),
        version: clean.to_string(),
        platform: filename.to_string(),
    })
}

/// Parse a standard GNU `SHASUMS256.txt` document for a matching filename.
pub fn parse_shasums256(text: &str, target_filename: &str) -> Option<String> {
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?.trim_start_matches('*');
        if name == target_filename && hash.len() == 64 {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

#[derive(Debug, Deserialize)]
struct NodeIndexRow {
    version: String,
    date: Option<String>,
    #[serde(default)]
    lts: serde_json::Value,
    #[serde(default)]
    files: Vec<String>,
}

fn node_platform_spec(platform: &str) -> Option<(&'static str, &'static str, &'static str)> {
    match platform {
        "windows-x86_64" => Some(("win-x64-zip", "win-x64", "zip")),
        "windows-aarch64" => Some(("win-arm64-zip", "win-arm64", "zip")),
        "darwin-x86_64" => Some(("osx-x64-tar", "darwin-x64", "tar.gz")),
        "darwin-aarch64" => Some(("osx-arm64-tar", "darwin-arm64", "tar.gz")),
        "linux-x86_64" => Some(("linux-x64", "linux-x64", "tar.gz")),
        "linux-aarch64" => Some(("linux-arm64", "linux-arm64", "tar.gz")),
        _ => None,
    }
}

fn fetch_node_releases(paths: &OxEnvPaths, use_cache: bool) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join("node-index.json");
    let body = fetch_cached_text(&cache_path, "https://nodejs.org/dist/index.json", use_cache)?;
    let rows: Vec<NodeIndexRow> = serde_json::from_str(&body)?;
    Ok(parse_node_index_rows(rows))
}

fn parse_node_index_rows(rows: Vec<NodeIndexRow>) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for row in rows {
        let ver = row.version.trim_start_matches('v').to_string();
        let lts = match row.lts {
            serde_json::Value::String(s) => !s.is_empty(),
            serde_json::Value::Bool(b) => b,
            _ => false,
        };
        let mut assets = BTreeMap::new();
        for plat in [
            "windows-x86_64",
            "windows-aarch64",
            "darwin-x86_64",
            "darwin-aarch64",
            "linux-x86_64",
            "linux-aarch64",
        ] {
            if let Some((file_tag, dist_slug, ext)) = node_platform_spec(plat)
                && row.files.iter().any(|f| f == file_tag)
            {
                let filename = format!("node-v{ver}-{dist_slug}.{ext}");
                let url = format!("https://nodejs.org/dist/v{ver}/{filename}");
                assets.insert(
                    plat.to_string(),
                    PackageAsset {
                        url,
                        // Resolved lazily from SHASUMS256.txt right before downloading.
                        sha256: String::new(),
                        archive_type: Some(ext.to_string()),
                        strip_components: 1,
                    },
                );
            }
        }
        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: "node".to_string(),
                version: ver,
                lts,
                released_at: row.date,
                assets,
            });
        }
    }
    entries
}

#[derive(Debug, Deserialize)]
struct GoReleaseRow {
    version: String,
    stable: bool,
    #[serde(default)]
    files: Vec<GoFileRow>,
}

#[derive(Debug, Deserialize)]
struct GoFileRow {
    filename: String,
    os: String,
    arch: String,
    sha256: String,
    kind: String,
}

fn go_platform_key(os: &str, arch: &str) -> Option<&'static str> {
    match (os, arch) {
        ("windows", "amd64") => Some("windows-x86_64"),
        ("windows", "arm64") => Some("windows-aarch64"),
        ("darwin", "amd64") => Some("darwin-x86_64"),
        ("darwin", "arm64") => Some("darwin-aarch64"),
        ("linux", "amd64") => Some("linux-x86_64"),
        ("linux", "arm64") => Some("linux-aarch64"),
        _ => None,
    }
}

fn fetch_go_releases(paths: &OxEnvPaths, use_cache: bool) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join("go-dl.json");
    let body = fetch_cached_text(&cache_path, "https://go.dev/dl/?mode=json", use_cache)?;
    let rows: Vec<GoReleaseRow> = serde_json::from_str(&body)?;
    Ok(parse_go_release_rows(rows))
}

fn parse_go_release_rows(rows: Vec<GoReleaseRow>) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for row in rows {
        if !row.stable {
            continue;
        }
        let ver = row.version.trim_start_matches("go").to_string();
        let mut assets = BTreeMap::new();
        for f in row.files {
            if f.kind != "archive" {
                continue;
            }
            if let Some(plat) = go_platform_key(&f.os, &f.arch) {
                let ext = if f.filename.ends_with(".zip") {
                    "zip"
                } else {
                    "tar.gz"
                };
                assets.insert(
                    plat.to_string(),
                    PackageAsset {
                        url: format!("https://go.dev/dl/{}", f.filename),
                        sha256: f.sha256.to_ascii_lowercase(),
                        archive_type: Some(ext.to_string()),
                        strip_components: 1,
                    },
                );
            }
        }
        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: "go".to_string(),
                version: ver,
                lts: false,
                released_at: None,
                assets,
            });
        }
    }
    entries
}

/// Validate that a download URL uses HTTPS (allowing loopback HTTP for local testing).
pub fn validate_download_url(url: &str) -> Result<()> {
    let lower = url.to_ascii_lowercase();
    if lower.starts_with("https://") {
        return Ok(());
    }
    if lower.starts_with("http://127.0.0.1") || lower.starts_with("http://localhost") {
        return Ok(());
    }
    if std::env::var("OXENV_ALLOW_INSECURE_HTTP").ok().as_deref() == Some("1")
        && lower.starts_with("http://")
    {
        return Ok(());
    }
    Err(OxEnvError::InsecureUrl(url.to_string()))
}

fn fetch_cached_text(cache_path: &PathBuf, url: &str, use_cache: bool) -> Result<String> {
    if use_cache
        && cache_path.is_file()
        && let Ok(meta) = std::fs::metadata(cache_path)
        && let Ok(modified) = meta.modified()
        && SystemTime::now()
            .duration_since(modified)
            .is_ok_and(|age| age < CACHE_TTL)
        && let Ok(cached) = std::fs::read_to_string(cache_path)
    {
        return Ok(cached);
    }

    let body = http_get_text(url)?;
    if let Some(parent) = cache_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(cache_path, &body);
    Ok(body)
}

fn http_get_text(url: &str) -> Result<String> {
    validate_download_url(url)?;
    let resp = ureq::get(url)
        .timeout(Duration::from_secs(20))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .call()
        .map_err(|e| OxEnvError::Network(format!("GET {url} failed: {e}")))?;
    resp.into_string()
        .map_err(|e| OxEnvError::Network(format!("reading response from {url} failed: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_shasums256_lines() {
        let sample = "\
aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  node-v22.14.0-linux-x64.tar.gz\n\
bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb *node-v22.14.0-win-x64.zip\n";
        assert_eq!(
            parse_shasums256(sample, "node-v22.14.0-win-x64.zip").as_deref(),
            Some("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
        );
        assert!(parse_shasums256(sample, "missing.zip").is_none());
    }

    #[test]
    fn enforces_https_download_urls() {
        assert!(validate_download_url("https://nodejs.org/dist/index.json").is_ok());
        assert!(validate_download_url("http://127.0.0.1:8080/test.zip").is_ok());
        assert!(matches!(
            validate_download_url("http://example.com/pkg.zip"),
            Err(OxEnvError::InsecureUrl(_))
        ));
    }

    #[test]
    fn parses_node_and_go_release_rows() {
        let node = parse_node_index_rows(vec![NodeIndexRow {
            version: "v22.14.0".into(),
            date: Some("2026-02-11".into()),
            lts: serde_json::Value::String("Jod".into()),
            files: vec!["win-x64-zip".into(), "linux-x64".into()],
        }]);
        assert_eq!(node.len(), 1);
        assert!(node[0].lts);
        assert_eq!(node[0].version, "22.14.0");
        assert!(node[0].assets.contains_key("windows-x86_64"));

        let go = parse_go_release_rows(vec![GoReleaseRow {
            version: "go1.24.0".into(),
            stable: true,
            files: vec![GoFileRow {
                filename: "go1.24.0.windows-amd64.zip".into(),
                os: "windows".into(),
                arch: "amd64".into(),
                sha256: "ABCDEF".into(),
                kind: "archive".into(),
            }],
        }]);
        assert_eq!(go.len(), 1);
        assert_eq!(go[0].version, "1.24.0");
        assert_eq!(go[0].assets["windows-x86_64"].sha256, "abcdef");
    }
}
