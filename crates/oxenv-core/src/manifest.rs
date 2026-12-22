use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};

const CACHE_TTL: Duration = Duration::from_secs(15 * 60);

/// Default unified manifest hosted directly in the OxEnv GitHub repository.
pub const DEFAULT_UNIFIED_MANIFEST_URL: &str =
    "https://raw.githubusercontent.com/radiumCN/oxenv/main/manifest/packages.json";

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

/// Fetch installable releases for a service (supports `"node"`, `"go"`, `"caddy"`, `"mailpit"`, `"mkcert"`, or custom URL).
pub fn fetch_available_releases(
    paths: &OxEnvPaths,
    service_filter: Option<&str>,
    use_cache: bool,
) -> Result<Vec<ManifestEntry>> {
    fetch_available_releases_with_url(paths, service_filter, None, use_cache)
}

/// Same as `fetch_available_releases`, but accepts a persisted custom/mirror manifest URL.
pub fn fetch_available_releases_with_url(
    paths: &OxEnvPaths,
    service_filter: Option<&str>,
    configured_url: Option<&str>,
    use_cache: bool,
) -> Result<Vec<ManifestEntry>> {
    let custom_url = std::env::var("OXENV_MANIFEST_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            configured_url
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
        });
    if let Some(url) = custom_url {
        let manifest = fetch_custom_manifest(paths, url.trim(), use_cache)?;
        let entries = manifest
            .packages
            .into_iter()
            .filter(|e| service_filter.is_none_or(|f| e.service_id == f))
            .collect();
        return Ok(entries);
    }

    // Try the unified repository manifest first (single cached request, zero API rate limits).
    if let Ok(unified) = fetch_unified_manifest(paths, use_cache) {
        let matched: Vec<ManifestEntry> = unified
            .packages
            .into_iter()
            .filter(|e| service_filter.is_none_or(|f| e.service_id == f))
            .collect();
        if service_filter.is_some() && !matched.is_empty() {
            return Ok(matched);
        }
        if service_filter.is_none() && !matched.is_empty() {
            return Ok(matched);
        }
    }

    let mut out = Vec::new();
    match service_filter {
        Some("node") => out.extend(fetch_node_releases(paths, use_cache)?),
        Some("go") => out.extend(fetch_go_releases(paths, use_cache)?),
        Some("caddy") => out.extend(fetch_github_archive_releases(
            paths,
            "caddy",
            "caddyserver/caddy",
            "caddy_checksums.txt",
            use_cache,
        )?),
        Some("mailpit") => out.extend(fetch_github_archive_releases(
            paths,
            "mailpit",
            "axllent/mailpit",
            "checksums.txt",
            use_cache,
        )?),
        Some("mkcert") => out.extend(fetch_mkcert_releases(paths, use_cache)?),
        Some("bun") => out.extend(fetch_bun_releases(paths, use_cache)?),
        Some("deno") => out.extend(fetch_deno_releases(paths, use_cache)?),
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
            if let Ok(caddy) = fetch_github_archive_releases(
                paths,
                "caddy",
                "caddyserver/caddy",
                "caddy_checksums.txt",
                use_cache,
            ) {
                out.extend(caddy);
            }
            if let Ok(mailpit) = fetch_github_archive_releases(
                paths,
                "mailpit",
                "axllent/mailpit",
                "checksums.txt",
                use_cache,
            ) {
                out.extend(mailpit);
            }
            if let Ok(bun) = fetch_bun_releases(paths, use_cache) {
                out.extend(bun);
            }
            if let Ok(deno) = fetch_deno_releases(paths, use_cache) {
                out.extend(deno);
            }
        }
    }
    Ok(out)
}

/// Fetch the default unified `manifest/packages.json` with local TTL caching and stale fallback.
pub fn fetch_unified_manifest(paths: &OxEnvPaths, use_cache: bool) -> Result<RemoteManifest> {
    let cache_path = paths.manifests_dir.join("unified.json");
    let body = fetch_cached_text(&cache_path, DEFAULT_UNIFIED_MANIFEST_URL, use_cache)?;
    Ok(serde_json::from_str(&body)?)
}

/// Return the ordered list of installable service ids available for the current host platform
/// from the active manifest plus built-in fallbacks.
pub fn list_supported_release_services(
    paths: &OxEnvPaths,
    configured_url: Option<&str>,
    use_cache: bool,
) -> Vec<String> {
    let platform = current_platform();
    let mut ids: Vec<String> = Vec::new();
    let mut push_unique = |id: &str| {
        if !ids.iter().any(|existing| existing == id) {
            ids.push(id.to_string());
        }
    };

    let custom_url = std::env::var("OXENV_MANIFEST_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            configured_url
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
        });

    if let Some(url) = custom_url {
        if let Ok(manifest) = fetch_custom_manifest(paths, &url, use_cache) {
            for pkg in manifest.packages {
                if pkg.assets.contains_key(platform) {
                    push_unique(&pkg.service_id);
                }
            }
        }
        return ids;
    }

    if let Ok(manifest) = fetch_unified_manifest(paths, use_cache) {
        for pkg in manifest.packages {
            if pkg.assets.contains_key(platform) {
                push_unique(&pkg.service_id);
            }
        }
    }

    for builtin in [
        "node", "go", "java", "flutter", "bun", "deno", "caddy", "mailpit", "mkcert",
    ] {
        push_unique(builtin);
    }

    ids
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

/// Resolve SHA-256 digest from a remote checksums URL (e.g. GitHub release checksum asset).
pub fn fetch_checksum_from_url(
    checksum_url: &str,
    service_id: &str,
    version: &str,
    filename: &str,
) -> Result<String> {
    let body = http_get_text(checksum_url)?;
    parse_shasums256(&body, filename).ok_or_else(|| OxEnvError::ReleaseNotFound {
        service: service_id.to_string(),
        version: version.to_string(),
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

#[derive(Debug, Deserialize)]
struct GitHubReleaseRow {
    tag_name: String,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAssetRow>,
}

#[derive(Debug, Deserialize)]
struct GitHubAssetRow {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

fn match_github_asset_platform(name: &str) -> Option<(&'static str, &'static str)> {
    let lower = name.to_ascii_lowercase();
    let ext = if lower.ends_with(".zip") {
        "zip"
    } else if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        "tar.gz"
    } else {
        return None;
    };

    let os = if lower.contains("windows") || lower.contains("win64") {
        "windows"
    } else if lower.contains("darwin") || lower.contains("macos") {
        "darwin"
    } else if lower.contains("linux") {
        "linux"
    } else {
        return None;
    };

    let arch = if lower.contains("arm64") || lower.contains("aarch64") {
        "aarch64"
    } else if lower.contains("amd64") || lower.contains("x86_64") {
        "x86_64"
    } else {
        return None;
    };

    let plat = match (os, arch) {
        ("windows", "x86_64") => "windows-x86_64",
        ("windows", "aarch64") => "windows-aarch64",
        ("darwin", "x86_64") => "darwin-x86_64",
        ("darwin", "aarch64") => "darwin-aarch64",
        ("linux", "x86_64") => "linux-x86_64",
        ("linux", "aarch64") => "linux-aarch64",
        _ => return None,
    };
    Some((plat, ext))
}

fn fetch_github_archive_releases(
    paths: &OxEnvPaths,
    service_id: &str,
    repo: &str,
    checksum_suffix: &str,
    use_cache: bool,
) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join(format!("gh-{service_id}.json"));
    let url = format!("https://api.github.com/repos/{repo}/releases?per_page=12");
    if let Ok(body) = fetch_cached_text(&cache_path, &url, use_cache)
        && let Ok(rows) = serde_json::from_str::<Vec<GitHubReleaseRow>>(&body)
    {
        return Ok(parse_github_release_rows(service_id, rows, checksum_suffix));
    }
    // Fallback to public GitHub Atom feed (no API rate limit).
    let atom_url = format!("https://github.com/{repo}/releases.atom");
    let atom = http_get_text(&atom_url)?;
    let entries = parse_github_atom_for_service(service_id, repo, &atom);
    Ok(entries)
}

fn parse_github_release_rows(
    service_id: &str,
    rows: Vec<GitHubReleaseRow>,
    checksum_suffix: &str,
) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for row in rows {
        if row.draft || row.prerelease {
            continue;
        }
        let ver = row.tag_name.trim_start_matches('v').to_string();
        let checksum_url = row
            .assets
            .iter()
            .find(|a| {
                a.name
                    .to_ascii_lowercase()
                    .ends_with(&checksum_suffix.to_ascii_lowercase())
            })
            .map(|a| a.browser_download_url.clone());

        let mut assets = BTreeMap::new();
        for asset in row.assets {
            let Some((plat, ext)) = match_github_asset_platform(&asset.name) else {
                continue;
            };
            // Skip source/deb/rpm/build artifacts that might sneak into matching names.
            let lower = asset.name.to_ascii_lowercase();
            if lower.contains("buildable") || lower.contains("src") {
                continue;
            }
            let sha256 = asset
                .digest
                .as_deref()
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(|h| h.to_ascii_lowercase())
                .unwrap_or_default();

            assets
                .entry(plat.to_string())
                .or_insert_with(|| PackageAsset {
                    url: asset.browser_download_url,
                    sha256,
                    archive_type: Some(ext.to_string()),
                    strip_components: 0,
                });
        }

        if !assets.is_empty() {
            // Store companion checksum URL hint inside a synthetic metadata field? No —
            // fetch_github_sha256 resolves it cleanly if digest wasn't already embedded.
            let _ = checksum_url;
            entries.push(ManifestEntry {
                service_id: service_id.to_string(),
                version: ver,
                lts: false,
                released_at: row
                    .published_at
                    .map(|s| s.split('T').next().unwrap_or(&s).to_string()),
                assets,
            });
        }
    }
    entries
}

fn fetch_mkcert_releases(paths: &OxEnvPaths, use_cache: bool) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join("gh-mkcert.json");
    let url = "https://api.github.com/repos/FiloSottile/mkcert/releases?per_page=8";
    let body = match fetch_cached_text(&cache_path, url, use_cache) {
        Ok(b) => b,
        Err(_) => {
            let atom = http_get_text("https://github.com/FiloSottile/mkcert/releases.atom")?;
            return Ok(parse_github_atom_for_service(
                "mkcert",
                "FiloSottile/mkcert",
                &atom,
            ));
        }
    };
    let rows: Vec<GitHubReleaseRow> = serde_json::from_str(&body)?;
    let mut entries = Vec::new();
    for row in rows {
        if row.draft || row.prerelease {
            continue;
        }
        let ver = row.tag_name.trim_start_matches('v').to_string();
        let mut assets = BTreeMap::new();
        for asset in row.assets {
            let lower = asset.name.to_ascii_lowercase();
            let os = if lower.contains("windows") {
                "windows"
            } else if lower.contains("darwin") {
                "darwin"
            } else if lower.contains("linux") {
                "linux"
            } else {
                continue;
            };
            let arch = if lower.contains("arm64") {
                "aarch64"
            } else if lower.contains("amd64") {
                "x86_64"
            } else {
                continue;
            };
            let plat = match (os, arch) {
                ("windows", "x86_64") => "windows-x86_64",
                ("windows", "aarch64") => "windows-aarch64",
                ("darwin", "x86_64") => "darwin-x86_64",
                ("darwin", "aarch64") => "darwin-aarch64",
                ("linux", "x86_64") => "linux-x86_64",
                ("linux", "aarch64") => "linux-aarch64",
                _ => continue,
            };
            let sha256 = asset
                .digest
                .as_deref()
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(|h| h.to_ascii_lowercase())
                .unwrap_or_default();
            assets
                .entry(plat.to_string())
                .or_insert_with(|| PackageAsset {
                    url: asset.browser_download_url,
                    sha256,
                    archive_type: Some("raw".into()),
                    strip_components: 0,
                });
        }
        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: "mkcert".into(),
                version: ver,
                lts: false,
                released_at: row
                    .published_at
                    .map(|s| s.split('T').next().unwrap_or(&s).to_string()),
                assets,
            });
        }
    }
    Ok(entries)
}

fn fetch_bun_releases(paths: &OxEnvPaths, use_cache: bool) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join("gh-bun.json");
    let url = "https://api.github.com/repos/oven-sh/bun/releases?per_page=10";
    if let Ok(body) = fetch_cached_text(&cache_path, url, use_cache)
        && let Ok(rows) = serde_json::from_str::<Vec<GitHubReleaseRow>>(&body)
    {
        return Ok(parse_bun_release_rows(rows));
    }
    let atom = http_get_text("https://github.com/oven-sh/bun/releases.atom")?;
    Ok(parse_github_atom_for_service("bun", "oven-sh/bun", &atom))
}

fn parse_bun_release_rows(rows: Vec<GitHubReleaseRow>) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for row in rows {
        if row.draft || row.prerelease {
            continue;
        }
        let ver = row
            .tag_name
            .trim_start_matches("bun-v")
            .trim_start_matches('v')
            .to_string();
        let mut assets = BTreeMap::new();
        for asset in row.assets {
            let plat = match asset.name.as_str() {
                "bun-windows-x64.zip" => "windows-x86_64",
                "bun-darwin-aarch64.zip" => "darwin-aarch64",
                "bun-darwin-x64.zip" => "darwin-x86_64",
                "bun-linux-x64.zip" => "linux-x86_64",
                "bun-linux-aarch64.zip" => "linux-aarch64",
                _ => continue,
            };
            let sha256 = asset
                .digest
                .as_deref()
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(|h| h.to_ascii_lowercase())
                .unwrap_or_default();
            assets.insert(
                plat.to_string(),
                PackageAsset {
                    url: asset.browser_download_url,
                    sha256,
                    archive_type: Some("zip".into()),
                    strip_components: 1,
                },
            );
        }
        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: "bun".into(),
                version: ver,
                lts: false,
                released_at: row
                    .published_at
                    .map(|s| s.split('T').next().unwrap_or(&s).to_string()),
                assets,
            });
        }
    }
    entries
}

fn fetch_deno_releases(paths: &OxEnvPaths, use_cache: bool) -> Result<Vec<ManifestEntry>> {
    let cache_path = paths.manifests_dir.join("gh-deno.json");
    let url = "https://api.github.com/repos/denoland/deno/releases?per_page=10";
    if let Ok(body) = fetch_cached_text(&cache_path, url, use_cache)
        && let Ok(rows) = serde_json::from_str::<Vec<GitHubReleaseRow>>(&body)
    {
        return Ok(parse_deno_release_rows(rows));
    }
    let atom = http_get_text("https://github.com/denoland/deno/releases.atom")?;
    Ok(parse_github_atom_for_service(
        "deno",
        "denoland/deno",
        &atom,
    ))
}

fn parse_deno_release_rows(rows: Vec<GitHubReleaseRow>) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for row in rows {
        if row.draft || row.prerelease {
            continue;
        }
        let ver = row.tag_name.trim_start_matches('v').to_string();
        let mut assets = BTreeMap::new();
        for asset in row.assets {
            let plat = match asset.name.as_str() {
                "deno-x86_64-pc-windows-msvc.zip" => "windows-x86_64",
                "deno-aarch64-apple-darwin.zip" => "darwin-aarch64",
                "deno-x86_64-apple-darwin.zip" => "darwin-x86_64",
                "deno-x86_64-unknown-linux-gnu.zip" => "linux-x86_64",
                "deno-aarch64-unknown-linux-gnu.zip" => "linux-aarch64",
                _ => continue,
            };
            let sha256 = asset
                .digest
                .as_deref()
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(|h| h.to_ascii_lowercase())
                .unwrap_or_default();
            assets.insert(
                plat.to_string(),
                PackageAsset {
                    url: asset.browser_download_url,
                    sha256,
                    archive_type: Some("zip".into()),
                    strip_components: 0,
                },
            );
        }
        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: "deno".into(),
                version: ver,
                lts: false,
                released_at: row
                    .published_at
                    .map(|s| s.split('T').next().unwrap_or(&s).to_string()),
                assets,
            });
        }
    }
    entries
}

/// Extract `(tag_name, YYYY-MM-DD)` pairs from a GitHub `releases.atom` XML feed without external XML deps.
pub fn parse_github_atom_entries(xml: &str) -> Vec<(String, Option<String>)> {
    let mut out = Vec::new();
    for entry in xml.split("<entry>").skip(1) {
        let Some(id_start) = entry.find("<id>") else {
            continue;
        };
        let after_id = &entry[id_start + 4..];
        let Some(id_end) = after_id.find("</id>") else {
            continue;
        };
        let id_text = after_id[..id_end].trim();
        let Some(tag) = id_text.rsplit('/').next().filter(|s| !s.is_empty()) else {
            continue;
        };
        let date = entry.find("<updated>").and_then(|u_start| {
            let after_u = &entry[u_start + 9..];
            let u_end = after_u.find("</updated>")?;
            let raw = after_u[..u_end].trim();
            raw.split('T').next().map(ToOwned::to_owned)
        });
        out.push((tag.to_string(), date));
    }
    out
}

fn parse_github_atom_for_service(
    service_id: &str,
    repo: &str,
    atom_xml: &str,
) -> Vec<ManifestEntry> {
    let mut entries = Vec::new();
    for (tag, released_at) in parse_github_atom_entries(atom_xml) {
        let lower_tag = tag.to_ascii_lowercase();
        if lower_tag.contains("alpha") || lower_tag.contains("beta") || lower_tag.contains("rc") {
            continue;
        }
        let ver = tag
            .trim_start_matches("bun-v")
            .trim_start_matches('v')
            .to_string();
        let base = format!("https://github.com/{repo}/releases/download/{tag}");
        let mut assets = BTreeMap::new();

        match service_id {
            "bun" => {
                for (plat, file) in [
                    ("windows-x86_64", "bun-windows-x64.zip"),
                    ("darwin-aarch64", "bun-darwin-aarch64.zip"),
                    ("darwin-x86_64", "bun-darwin-x64.zip"),
                    ("linux-x86_64", "bun-linux-x64.zip"),
                    ("linux-aarch64", "bun-linux-aarch64.zip"),
                ] {
                    assets.insert(
                        plat.into(),
                        PackageAsset {
                            url: format!("{base}/{file}"),
                            sha256: String::new(),
                            archive_type: Some("zip".into()),
                            strip_components: 1,
                        },
                    );
                }
            }
            "deno" => {
                for (plat, file) in [
                    ("windows-x86_64", "deno-x86_64-pc-windows-msvc.zip"),
                    ("darwin-aarch64", "deno-aarch64-apple-darwin.zip"),
                    ("darwin-x86_64", "deno-x86_64-apple-darwin.zip"),
                    ("linux-x86_64", "deno-x86_64-unknown-linux-gnu.zip"),
                    ("linux-aarch64", "deno-aarch64-unknown-linux-gnu.zip"),
                ] {
                    assets.insert(
                        plat.into(),
                        PackageAsset {
                            url: format!("{base}/{file}"),
                            sha256: String::new(),
                            archive_type: Some("zip".into()),
                            strip_components: 0,
                        },
                    );
                }
            }
            "caddy" => {
                for (plat, file, ext) in [
                    (
                        "windows-x86_64",
                        format!("caddy_{ver}_windows_amd64.zip"),
                        "zip",
                    ),
                    (
                        "windows-aarch64",
                        format!("caddy_{ver}_windows_arm64.zip"),
                        "zip",
                    ),
                    (
                        "darwin-aarch64",
                        format!("caddy_{ver}_mac_arm64.tar.gz"),
                        "tar.gz",
                    ),
                    (
                        "darwin-x86_64",
                        format!("caddy_{ver}_mac_amd64.tar.gz"),
                        "tar.gz",
                    ),
                    (
                        "linux-x86_64",
                        format!("caddy_{ver}_linux_amd64.tar.gz"),
                        "tar.gz",
                    ),
                    (
                        "linux-aarch64",
                        format!("caddy_{ver}_linux_arm64.tar.gz"),
                        "tar.gz",
                    ),
                ] {
                    assets.insert(
                        plat.into(),
                        PackageAsset {
                            url: format!("{base}/{file}"),
                            sha256: String::new(),
                            archive_type: Some(ext.into()),
                            strip_components: 0,
                        },
                    );
                }
            }
            "mailpit" => {
                for (plat, file, ext) in [
                    ("windows-x86_64", "mailpit-windows-amd64.zip", "zip"),
                    ("windows-aarch64", "mailpit-windows-arm64.zip", "zip"),
                    ("darwin-aarch64", "mailpit-darwin-arm64.tar.gz", "tar.gz"),
                    ("darwin-x86_64", "mailpit-darwin-amd64.tar.gz", "tar.gz"),
                    ("linux-x86_64", "mailpit-linux-amd64.tar.gz", "tar.gz"),
                    ("linux-aarch64", "mailpit-linux-arm64.tar.gz", "tar.gz"),
                ] {
                    assets.insert(
                        plat.into(),
                        PackageAsset {
                            url: format!("{base}/{file}"),
                            sha256: String::new(),
                            archive_type: Some(ext.into()),
                            strip_components: 0,
                        },
                    );
                }
            }
            "mkcert" => {
                for (plat, file) in [
                    ("windows-x86_64", format!("mkcert-v{ver}-windows-amd64.exe")),
                    (
                        "windows-aarch64",
                        format!("mkcert-v{ver}-windows-arm64.exe"),
                    ),
                    ("darwin-aarch64", format!("mkcert-v{ver}-darwin-arm64")),
                    ("darwin-x86_64", format!("mkcert-v{ver}-darwin-amd64")),
                    ("linux-x86_64", format!("mkcert-v{ver}-linux-amd64")),
                    ("linux-aarch64", format!("mkcert-v{ver}-linux-arm64")),
                ] {
                    assets.insert(
                        plat.into(),
                        PackageAsset {
                            url: format!("{base}/{file}"),
                            sha256: String::new(),
                            archive_type: Some("raw".into()),
                            strip_components: 0,
                        },
                    );
                }
            }
            _ => continue,
        }

        if !assets.is_empty() {
            entries.push(ManifestEntry {
                service_id: service_id.into(),
                version: ver,
                lts: false,
                released_at,
                assets,
            });
        }
    }
    entries
}

/// Produce a sample custom/mirror manifest document for self-hosted enterprise or local mirrors.
pub fn sample_remote_manifest() -> RemoteManifest {
    let mut assets = BTreeMap::new();
    assets.insert(
        "windows-x86_64".to_string(),
        PackageAsset {
            url: "https://mirror.example.com/packages/redis-7.4.0-windows-x64.zip".to_string(),
            sha256: "0000000000000000000000000000000000000000000000000000000000000000".to_string(),
            archive_type: Some("zip".to_string()),
            strip_components: 1,
        },
    );
    RemoteManifest {
        schema_version: 1,
        updated_at: Some("2026-12-22".to_string()),
        packages: vec![ManifestEntry {
            service_id: "redis".to_string(),
            version: "7.4.0".to_string(),
            lts: false,
            released_at: Some("2026-12-01".to_string()),
            assets,
        }],
    }
}

/// Resolve SHA-256 digest for a GitHub-hosted release asset via its companion checksum file.
pub fn fetch_github_asset_sha256(
    service_id: &str,
    version: &str,
    filename: &str,
) -> Result<String> {
    let (repo, tag_prefix, suffix) = match service_id {
        "caddy" => ("caddyserver/caddy", "v", "checksums.txt"),
        "mailpit" => ("axllent/mailpit", "v", "checksums.txt"),
        "mkcert" => ("FiloSottile/mkcert", "v", "checksums.txt"),
        "bun" => ("oven-sh/bun", "bun-v", "SHASUMS256.txt"),
        "deno" => ("denoland/deno", "v", "checksums.txt"),
        _ => {
            return Err(OxEnvError::ReleaseNotFound {
                service: service_id.to_string(),
                version: version.to_string(),
                platform: filename.to_string(),
            });
        }
    };
    let clean = version.trim_start_matches("bun-v").trim_start_matches('v');
    let tag = format!("{tag_prefix}{clean}");

    // Try direct release checksum file first to avoid api.github.com rate limits.
    let direct_candidates: &[String] = match service_id {
        "caddy" => &[format!(
            "https://github.com/{repo}/releases/download/{tag}/caddy_{clean}_checksums.txt"
        )],
        "bun" => &[format!(
            "https://github.com/{repo}/releases/download/{tag}/SHASUMS256.txt"
        )],
        "mailpit" => &[format!(
            "https://github.com/{repo}/releases/download/{tag}/checksums.txt"
        )],
        "deno" => &[format!(
            "https://github.com/{repo}/releases/download/{tag}/{filename}.sha256sum"
        )],
        _ => &[],
    };
    for checksum_url in direct_candidates {
        if let Ok(hash) = fetch_checksum_from_url(checksum_url, service_id, clean, filename) {
            return Ok(hash);
        }
    }

    let api_url = format!("https://api.github.com/repos/{repo}/releases/tags/{tag}");
    let body = http_get_text(&api_url)?;
    let release: GitHubReleaseRow = serde_json::from_str(&body)?;

    if let Some(asset) = release.assets.iter().find(|a| a.name == filename)
        && let Some(digest) = asset
            .digest
            .as_deref()
            .and_then(|d| d.strip_prefix("sha256:"))
        && digest.len() == 64
    {
        return Ok(digest.to_ascii_lowercase());
    }

    let checksum_asset = release
        .assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(suffix))
        .ok_or_else(|| OxEnvError::ReleaseNotFound {
            service: service_id.to_string(),
            version: clean.to_string(),
            platform: filename.to_string(),
        })?;

    fetch_checksum_from_url(
        &checksum_asset.browser_download_url,
        service_id,
        clean,
        filename,
    )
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
    let stale_cache = std::fs::read_to_string(cache_path).ok();
    if use_cache
        && cache_path.is_file()
        && let Ok(meta) = std::fs::metadata(cache_path)
        && let Ok(modified) = meta.modified()
        && SystemTime::now()
            .duration_since(modified)
            .is_ok_and(|age| age < CACHE_TTL)
        && let Some(cached) = stale_cache.clone()
    {
        return Ok(cached);
    }

    match (http_get_text(url), stale_cache) {
        (Ok(body), _) => {
            if let Some(parent) = cache_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(cache_path, &body);
            Ok(body)
        }
        // Gracefully serve stale cached manifest when upstream is rate-limited or temporarily offline.
        (Err(_), Some(cached)) => Ok(cached),
        (Err(err), None) => Err(err),
    }
}

fn http_get_text(url: &str) -> Result<String> {
    validate_download_url(url)?;
    let mut req = ureq::get(url)
        .timeout(Duration::from_secs(20))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .set(
            "Accept",
            "application/vnd.github+json, application/json, text/plain, */*",
        );

    if url.starts_with("https://api.github.com/") {
        let token = std::env::var("GITHUB_TOKEN")
            .ok()
            .filter(|t| !t.trim().is_empty())
            .or_else(|| {
                std::env::var("GH_TOKEN")
                    .ok()
                    .filter(|t| !t.trim().is_empty())
            });
        if let Some(tok) = token {
            req = req.set("Authorization", &format!("Bearer {}", tok.trim()));
        }
    }

    let resp = req.call().map_err(|e| {
        let msg = e.to_string();
        if url.starts_with("https://api.github.com/")
            && (msg.contains("403") || msg.contains("429"))
        {
            OxEnvError::Network(
                "GitHub API rate limit reached (HTTP 403/429). Set GITHUB_TOKEN env var or configure a custom mirror URL in Settings.".to_string()
            )
        } else {
            OxEnvError::Network(format!("GET {url} failed: {msg}"))
        }
    })?;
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

    #[test]
    fn parses_github_release_rows_with_digest() {
        let rows = vec![GitHubReleaseRow {
            tag_name: "v2.9.1".into(),
            prerelease: false,
            draft: false,
            published_at: Some("2026-01-15T12:00:00Z".into()),
            assets: vec![
                GitHubAssetRow {
                    name: "caddy_2.9.1_windows_amd64.zip".into(),
                    browser_download_url: "https://github.com/caddyserver/caddy/releases/download/v2.9.1/caddy_2.9.1_windows_amd64.zip".into(),
                    digest: Some("sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into()),
                },
                GitHubAssetRow {
                    name: "caddy_2.9.1_linux_arm64.tar.gz".into(),
                    browser_download_url: "https://github.com/caddyserver/caddy/releases/download/v2.9.1/caddy_2.9.1_linux_arm64.tar.gz".into(),
                    digest: None,
                },
                GitHubAssetRow {
                    name: "caddy_2.9.1_checksums.txt".into(),
                    browser_download_url: "https://github.com/caddyserver/caddy/releases/download/v2.9.1/caddy_2.9.1_checksums.txt".into(),
                    digest: None,
                },
            ],
        }];
        let parsed = parse_github_release_rows("caddy", rows, "checksums.txt");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].version, "2.9.1");
        assert_eq!(parsed[0].released_at.as_deref(), Some("2026-01-15"));
        assert_eq!(
            parsed[0].assets["windows-x86_64"].sha256,
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        );
        assert!(parsed[0].assets.contains_key("linux-aarch64"));
    }

    #[test]
    fn parses_bun_and_deno_release_rows() {
        let bun = parse_bun_release_rows(vec![GitHubReleaseRow {
            tag_name: "bun-v1.3.0".into(),
            prerelease: false,
            draft: false,
            published_at: Some("2026-06-01T00:00:00Z".into()),
            assets: vec![GitHubAssetRow {
                name: "bun-windows-x64.zip".into(),
                browser_download_url: "https://github.com/oven-sh/bun/releases/download/bun-v1.3.0/bun-windows-x64.zip".into(),
                digest: Some("sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa".into()),
            }],
        }]);
        assert_eq!(bun.len(), 1);
        assert_eq!(bun[0].version, "1.3.0");
        assert!(bun[0].assets.contains_key("windows-x86_64"));

        let deno = parse_deno_release_rows(vec![GitHubReleaseRow {
            tag_name: "v2.4.0".into(),
            prerelease: false,
            draft: false,
            published_at: Some("2026-07-01T00:00:00Z".into()),
            assets: vec![GitHubAssetRow {
                name: "deno-x86_64-pc-windows-msvc.zip".into(),
                browser_download_url: "https://github.com/denoland/deno/releases/download/v2.4.0/deno-x86_64-pc-windows-msvc.zip".into(),
                digest: Some("sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb".into()),
            }],
        }]);
        assert_eq!(deno.len(), 1);
        assert_eq!(deno[0].version, "2.4.0");
        assert_eq!(deno[0].assets["windows-x86_64"].strip_components, 0);
    }

    #[test]
    fn parses_github_atom_release_feed() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/1234/bun-v1.5.0</id>
    <updated>2026-12-10T08:00:00Z</updated>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1234/bun-v1.5.1-rc.1</id>
    <updated>2026-12-12T08:00:00Z</updated>
  </entry>
</feed>"#;
        let parsed = parse_github_atom_entries(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].0, "bun-v1.5.0");
        assert_eq!(parsed[0].1.as_deref(), Some("2026-12-10"));

        let bun = parse_github_atom_for_service("bun", "oven-sh/bun", sample);
        assert_eq!(bun.len(), 1);
        assert_eq!(bun[0].version, "1.5.0");
        assert!(
            bun[0].assets["windows-x86_64"]
                .url
                .ends_with("/bun-v1.5.0/bun-windows-x64.zip")
        );
    }
}
