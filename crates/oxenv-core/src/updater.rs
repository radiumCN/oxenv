use std::cmp::Ordering;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{OxEnvError, Result};
use crate::manifest::parse_github_atom_entries;

pub const OXENV_REPO: &str = "radiumCN/oxenv";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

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
}

#[derive(Debug, Deserialize)]
struct LatestReleaseRow {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    body: Option<String>,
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

/// Check GitHub Releases for a newer OxEnv version (falls back to Atom feed on API rate limits).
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
                    Ok(UpdateInfo {
                        current_version: CURRENT_VERSION.to_string(),
                        latest_version: Some(latest),
                        update_available,
                        release_url: format!("{repo_releases_url}/tag/{tag}"),
                        published_at,
                        notes: None,
                        has_published_release: true,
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
}
