use std::cmp::Ordering;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::archive::verify_sha256;
use crate::config::OxEnvPaths;
use crate::downloader::{InstallPhase, InstallProgress, download_to_file};
use crate::error::{OxEnvError, Result};
use crate::manifest::{parse_github_atom_entries, validate_download_url};

pub const OXENV_REPO: &str = "radiumCN/oxenv";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Downloadable desktop installer asset matched to the current platform.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateAsset {
    pub name: String,
    pub url: String,
    pub size_bytes: Option<u64>,
    pub sha256: Option<String>,
}

/// Result of checking GitHub Releases for a newer OxEnv version.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_url: String,
    pub published_at: Option<String>,
    pub notes: Option<String>,
    pub has_published_release: bool,
    #[serde(default)]
    pub download_asset: Option<UpdateAsset>,
}

#[derive(Debug, Deserialize)]
struct ReleaseAssetRow {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LatestReleaseRow {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<ReleaseAssetRow>,
}

/// Pick the best desktop installer asset for the given OS/architecture.
fn select_platform_installer(
    assets: &[ReleaseAssetRow],
    os: &str,
    arch: &str,
) -> Option<UpdateAsset> {
    let preferred_suffixes: &[&str] = match (os, arch) {
        ("windows", "x86_64") => &["_x64-setup.exe", "_x64_en-US.msi", ".msi"],
        ("macos", "aarch64") => &["_aarch64.dmg", "_aarch64.app.tar.gz"],
        ("macos", "x86_64") => &["_x64.dmg", "_x64.app.tar.gz"],
        ("linux", "x86_64") => &["_amd64.AppImage", "_amd64.deb"],
        _ => return None,
    };

    for suffix in preferred_suffixes {
        if let Some(row) = assets.iter().find(|a| {
            let n = a.name.as_str();
            !n.starts_with("oxenv-cli-") && n.ends_with(suffix)
        }) {
            if validate_download_url(&row.browser_download_url).is_err() {
                continue;
            }
            let sha256 = row
                .digest
                .as_deref()
                .and_then(|d| d.strip_prefix("sha256:"))
                .map(|h| h.trim().to_ascii_lowercase())
                .filter(|h| h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit()));
            return Some(UpdateAsset {
                name: row.name.clone(),
                url: row.browser_download_url.clone(),
                size_bytes: row.size,
                sha256,
            });
        }
    }
    None
}

/// Stream-download an OxEnv desktop update installer into the user's Downloads folder,
/// verifying SHA-256 when provided by GitHub Releases.
pub fn download_update_installer<F>(
    paths: &OxEnvPaths,
    asset: &UpdateAsset,
    mut on_progress: F,
) -> Result<PathBuf>
where
    F: FnMut(InstallProgress),
{
    let name = asset.name.trim();
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains('\0')
    {
        return Err(OxEnvError::InvalidPath(format!(
            "invalid update asset filename: '{name}'"
        )));
    }
    validate_download_url(&asset.url)?;

    let target_dir = dirs::download_dir().unwrap_or_else(|| paths.downloads_dir.clone());
    fs::create_dir_all(&target_dir).map_err(|source| OxEnvError::Io {
        path: target_dir.display().to_string(),
        source,
    })?;
    let final_path = target_dir.join(name);
    let part_path = target_dir.join(format!("{name}.part"));

    let dl_res = download_to_file(&asset.url, &part_path, |downloaded, total| {
        on_progress(InstallProgress {
            service_id: "oxenv".to_string(),
            version: name.to_string(),
            phase: InstallPhase::Downloading,
            downloaded_bytes: downloaded,
            total_bytes: total.or(asset.size_bytes),
            message: None,
        });
    });
    if let Err(err) = dl_res {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    if let Some(expected) = asset.sha256.as_deref() {
        on_progress(InstallProgress {
            service_id: "oxenv".to_string(),
            version: name.to_string(),
            phase: InstallPhase::Verifying,
            downloaded_bytes: 0,
            total_bytes: None,
            message: None,
        });
        if let Err(err) = verify_sha256(&part_path, expected) {
            let _ = fs::remove_file(&part_path);
            return Err(err);
        }
    }

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path).map_err(|source| OxEnvError::Io {
        path: final_path.display().to_string(),
        source,
    })?;

    on_progress(InstallProgress {
        service_id: "oxenv".to_string(),
        version: name.to_string(),
        phase: InstallPhase::Done,
        downloaded_bytes: 0,
        total_bytes: None,
        message: None,
    });

    Ok(final_path)
}

/// Compare two semver-like version strings (`"v0.2.0"` vs `"0.1.9"`).
pub fn is_newer_version(latest: &str, current: &str) -> bool {
    compare_semver(latest, current) == Ordering::Greater
}

fn parse_semver(raw: &str) -> (Vec<u64>, String) {
    let trimmed = raw.trim().trim_start_matches('v');
    let core = trimmed.split(['-', '+']).next().unwrap_or(trimmed);
    let nums = core
        .split('.')
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect();
    (nums, trimmed.to_string())
}

fn compare_semver(a: &str, b: &str) -> Ordering {
    let (na, sa) = parse_semver(a);
    let (nb, sb) = parse_semver(b);
    let len = na.len().max(nb.len());
    for i in 0..len {
        let va = na.get(i).copied().unwrap_or(0);
        let vb = nb.get(i).copied().unwrap_or(0);
        match va.cmp(&vb) {
            Ordering::Equal => continue,
            other => return other,
        }
    }
    sa.cmp(&sb)
}

/// Parse asset rows (name, HTTPS download URL, and SHA-256 digest when present)
/// from GitHub's public `releases/expanded_assets/<tag>` HTML fragment.
fn parse_expanded_assets_html(html: &str, repo: &str) -> Vec<ReleaseAssetRow> {
    let prefix = format!("href=\"/{repo}/releases/download/");
    let mut rows = Vec::new();
    for segment in html.split(&prefix).skip(1) {
        let Some(end_quote) = segment.find('"') else {
            continue;
        };
        let rel = &segment[..end_quote];
        let Some(name) = rel.rsplit('/').next().filter(|n| !n.is_empty()) else {
            continue;
        };
        let browser_download_url = format!("https://github.com/{repo}/releases/download/{rel}");
        // Scope digest lookup to this asset's list item so we never bleed into the next row.
        let rest = &segment[end_quote..];
        let block_end = rest.find("<li").unwrap_or_else(|| rest.len().min(2000));
        let block = &rest[..block_end];
        let digest = block.find("sha256:").and_then(|pos| {
            let candidate = block.get(pos + 7..pos + 7 + 64)?;
            if candidate.chars().all(|c| c.is_ascii_hexdigit()) {
                Some(format!("sha256:{}", candidate.to_ascii_lowercase()))
            } else {
                None
            }
        });
        rows.push(ReleaseAssetRow {
            name: name.to_string(),
            browser_download_url,
            size: None,
            digest,
        });
    }
    rows
}

fn fetch_content_length(url: &str) -> Option<u64> {
    let resp = ureq::head(url)
        .timeout(Duration::from_secs(6))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .call()
        .ok()?;
    resp.header("content-length")
        .and_then(|v| v.trim().parse::<u64>().ok())
}

/// Resolve the matching desktop installer (with SHA-256 digest & size) from
/// `github.com/<repo>/releases/expanded_assets/<tag>` when the REST API is rate-limited.
fn fetch_expanded_release_asset(tag: &str, os: &str, arch: &str) -> Option<UpdateAsset> {
    let clean_tag = tag.trim();
    if clean_tag.is_empty()
        || clean_tag.contains('/')
        || clean_tag.contains('\\')
        || clean_tag.contains("..")
    {
        return None;
    }
    let url = format!("https://github.com/{OXENV_REPO}/releases/expanded_assets/{clean_tag}");
    let resp = ureq::get(&url)
        .timeout(Duration::from_secs(10))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .call()
        .ok()?;
    let html = resp.into_string().ok()?;
    let rows = parse_expanded_assets_html(&html, OXENV_REPO);
    let mut asset = select_platform_installer(&rows, os, arch)?;
    if asset.size_bytes.is_none() {
        asset.size_bytes = fetch_content_length(&asset.url);
    }
    Some(asset)
}

/// Check GitHub Releases for a newer OxEnv version (falls back to Atom + expanded_assets on API rate limits).
pub fn check_for_update() -> Result<UpdateInfo> {
    let repo_releases_url = format!("https://github.com/{OXENV_REPO}/releases");
    let api_url = format!("https://api.github.com/repos/{OXENV_REPO}/releases/latest");

    let mut req = ureq::get(&api_url)
        .timeout(Duration::from_secs(12))
        .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
        .set("Accept", "application/vnd.github+json");
    if let Ok(tok) = std::env::var("GITHUB_TOKEN")
        .or_else(|_| std::env::var("GH_TOKEN"))
        .map(|s| s.trim().to_string())
        && !tok.is_empty()
    {
        req = req.set("Authorization", &format!("Bearer {tok}"));
    }

    match req.call() {
        Ok(resp) => {
            let body = resp
                .into_string()
                .map_err(|e| OxEnvError::Network(format!("failed reading update response: {e}")))?;
            let row: LatestReleaseRow = serde_json::from_str(&body)?;
            let latest = row.tag_name.trim_start_matches('v').to_string();
            let update_available = is_newer_version(&latest, CURRENT_VERSION);
            let notes = row
                .body
                .map(|b| b.trim().to_string())
                .filter(|b| !b.is_empty());
            let download_asset = select_platform_installer(
                &row.assets,
                std::env::consts::OS,
                std::env::consts::ARCH,
            );
            Ok(UpdateInfo {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: Some(latest),
                update_available,
                release_url: row.html_url,
                published_at: row
                    .published_at
                    .map(|s| s.split('T').next().unwrap_or(&s).to_string()),
                notes,
                has_published_release: true,
                download_asset,
            })
        }
        Err(ureq::Error::Status(404, _)) => Ok(UpdateInfo {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: None,
            update_available: false,
            release_url: repo_releases_url,
            published_at: None,
            notes: None,
            has_published_release: false,
            download_asset: None,
        }),
        Err(_) => {
            // Fall back to public Atom feed when rate-limited.
            let atom_url = format!("https://github.com/{OXENV_REPO}/releases.atom");
            let resp = ureq::get(&atom_url)
                .timeout(Duration::from_secs(12))
                .set("User-Agent", concat!("oxenv/", env!("CARGO_PKG_VERSION")))
                .call()
                .map_err(|e| OxEnvError::Network(format!("update check failed: {e}")))?;
            let xml = resp
                .into_string()
                .map_err(|e| OxEnvError::Network(format!("failed reading update feed: {e}")))?;
            let entries = parse_github_atom_entries(&xml);
            match entries.into_iter().next() {
                Some((tag, published_at)) => {
                    let latest = tag.trim_start_matches('v').to_string();
                    let update_available = is_newer_version(&latest, CURRENT_VERSION);
                    let download_asset = if update_available {
                        fetch_expanded_release_asset(
                            &tag,
                            std::env::consts::OS,
                            std::env::consts::ARCH,
                        )
                    } else {
                        None
                    };
                    Ok(UpdateInfo {
                        current_version: CURRENT_VERSION.to_string(),
                        latest_version: Some(latest),
                        update_available,
                        release_url: format!("{repo_releases_url}/tag/{tag}"),
                        published_at,
                        notes: None,
                        has_published_release: true,
                        download_asset,
                    })
                }
                None => Ok(UpdateInfo {
                    current_version: CURRENT_VERSION.to_string(),
                    latest_version: None,
                    update_available: false,
                    release_url: repo_releases_url,
                    published_at: None,
                    notes: None,
                    has_published_release: false,
                    download_asset: None,
                }),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_correctly() {
        assert!(is_newer_version("0.2.0", "0.1.0"));
        assert!(is_newer_version("v1.0.0", "0.9.9"));
        assert!(is_newer_version("0.1.10", "0.1.2"));
        assert!(!is_newer_version("0.1.0", "0.1.0"));
        assert!(!is_newer_version("0.0.9", "0.1.0"));
    }

    #[test]
    fn selects_platform_installer_and_ignores_cli_archive() {
        let mk = |name: &str| ReleaseAssetRow {
            name: name.to_string(),
            browser_download_url: format!(
                "https://github.com/radiumCN/oxenv/releases/download/v0.1.2/{name}"
            ),
            size: Some(1024),
            digest: Some(format!("sha256:{}", "a".repeat(64))),
        };
        let assets = vec![
            mk("oxenv-cli-windows-x86_64.zip"),
            mk("OxEnv_0.1.2_x64_en-US.msi"),
            mk("OxEnv_0.1.2_x64-setup.exe"),
            mk("OxEnv_0.1.2_aarch64.dmg"),
            mk("OxEnv_0.1.2_x64.dmg"),
            mk("OxEnv_0.1.2_amd64.AppImage"),
        ];

        assert_eq!(
            select_platform_installer(&assets, "windows", "x86_64")
                .unwrap()
                .name,
            "OxEnv_0.1.2_x64-setup.exe"
        );
        assert_eq!(
            select_platform_installer(&assets, "macos", "aarch64")
                .unwrap()
                .name,
            "OxEnv_0.1.2_aarch64.dmg"
        );
        assert_eq!(
            select_platform_installer(&assets, "macos", "x86_64")
                .unwrap()
                .name,
            "OxEnv_0.1.2_x64.dmg"
        );
        assert_eq!(
            select_platform_installer(&assets, "linux", "x86_64")
                .unwrap()
                .name,
            "OxEnv_0.1.2_amd64.AppImage"
        );
    }

    #[test]
    fn parses_expanded_assets_html_with_sha256() {
        let win_hash = "e1ab9859aca1f31890030bd4bf99f29f04877098b29a7ce735710f7354fa9b5c";
        let cli_hash = "1111111111111111111111111111111111111111111111111111111111111111";
        let html = format!(
            r#"<ul>
<li><a href="/radiumCN/oxenv/releases/download/v0.1.5/oxenv-cli-windows-x86_64.zip">cli</a><span>sha256:{cli_hash}</span></li>
<li><a href="/radiumCN/oxenv/releases/download/v0.1.5/OxEnv_0.1.5_x64-setup.exe">setup</a><span>sha256:{win_hash}</span></li>
</ul>"#
        );
        let rows = parse_expanded_assets_html(&html, OXENV_REPO);
        assert_eq!(rows.len(), 2);
        let picked = select_platform_installer(&rows, "windows", "x86_64").unwrap();
        assert_eq!(picked.name, "OxEnv_0.1.5_x64-setup.exe");
        assert_eq!(
            picked.url,
            "https://github.com/radiumCN/oxenv/releases/download/v0.1.5/OxEnv_0.1.5_x64-setup.exe"
        );
        assert_eq!(picked.sha256.as_deref(), Some(win_hash));
    }
}
