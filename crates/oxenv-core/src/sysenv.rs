use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::error::{OxEnvError, Result};

pub const ENV_BEGIN_MARKER: &str = "# BEGIN OXENV ENV";
pub const ENV_END_MARKER: &str = "# END OXENV ENV";

/// Return the standard ecosystem home environment variable for a runtime service.
pub fn recommended_home_env(service_id: &str) -> Option<&'static str> {
    match service_id {
        "go" => Some("GOROOT"),
        "java" => Some("JAVA_HOME"),
        "node" => Some("NODE_HOME"),
        "bun" => Some("BUN_INSTALL"),
        "deno" => Some("DENO_INSTALL"),
        "flutter" => Some("FLUTTER_ROOT"),
        "php" => Some("PHP_HOME"),
        _ => None,
    }
}

/// Validate an environment variable name to prevent shell/registry injection.
pub fn validate_env_key(key: &str) -> Result<String> {
    let trimmed = key.trim();
    let mut chars = trimmed.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' => {}
        _ => {
            return Err(OxEnvError::InvalidPath(format!(
                "invalid environment variable name: '{key}'"
            )));
        }
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(OxEnvError::InvalidPath(format!(
            "invalid environment variable name: '{key}'"
        )));
    }
    Ok(trimmed.to_string())
}

/// Validate an environment variable value (reject NUL bytes and line breaks).
pub fn validate_env_value(value: &str) -> Result<()> {
    if value.contains('\0') || value.contains('\n') || value.contains('\r') {
        return Err(OxEnvError::InvalidPath(
            "environment variable value must not contain newlines or NUL bytes".into(),
        ));
    }
    Ok(())
}

/// Render a managed POSIX shell environment block for Unix rc files.
pub fn render_unix_env_block(
    vars: &BTreeMap<String, String>,
    path_entries: &[PathBuf],
) -> Result<String> {
    if vars.is_empty() && path_entries.is_empty() {
        return Ok(String::new());
    }
    let mut lines = Vec::new();
    lines.push(ENV_BEGIN_MARKER.to_string());
    if !path_entries.is_empty() {
        let joined = path_entries
            .iter()
            .map(|p| p.display().to_string())
            .collect::<Vec<_>>()
            .join(":");
        lines.push(format!("export PATH={}:\"$PATH\"", posix_quote(&joined)));
    }
    for (k, v) in vars {
        let key = validate_env_key(k)?;
        validate_env_value(v)?;
        lines.push(format!("export {key}={}", posix_quote(v)));
    }
    lines.push(ENV_END_MARKER.to_string());
    Ok(lines.join("\n"))
}

/// Merge the managed OxEnv environment block idempotently into existing shell rc text.
pub fn merge_unix_rc_content(
    existing: &str,
    vars: &BTreeMap<String, String>,
    path_entries: &[PathBuf],
) -> Result<String> {
    let block = render_unix_env_block(vars, path_entries)?;
    let mut preserved = Vec::new();
    let mut inside = false;
    for line in existing.lines() {
        let trimmed = line.trim();
        if trimmed == ENV_BEGIN_MARKER {
            inside = true;
            continue;
        }
        if trimmed == ENV_END_MARKER {
            inside = false;
            continue;
        }
        if !inside {
            preserved.push(line);
        }
    }
    while preserved.last().is_some_and(|l| l.trim().is_empty()) {
        preserved.pop();
    }
    let mut out = preserved.join("\n");
    if !out.is_empty() {
        out.push('\n');
    }
    if !block.is_empty() {
        if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(&block);
        out.push('\n');
    }
    Ok(out)
}

/// Write or remove a user-scoped environment variable persistently on the host OS.
/// Passing `value = None` deletes the variable.
pub fn write_user_env_var(key: &str, value: Option<&str>) -> Result<()> {
    let key = validate_env_key(key)?;
    if let Some(v) = value {
        validate_env_value(v)?;
    }

    #[cfg(windows)]
    {
        windows_set_user_env(&key, value)
    }
    #[cfg(not(windows))]
    {
        let _ = (key, value);
        // On Unix, the caller passes the full managed map to `sync_unix_rc_env`.
        Ok(())
    }
}

/// Prepend or remove a directory from the user-level persistent `PATH` (never touches system PATH).
/// Returns `true` if `PATH` was modified.
pub fn update_user_path(dir: &Path, add: bool) -> Result<bool> {
    let dir_str = dir.display().to_string();
    validate_env_value(&dir_str)?;

    #[cfg(windows)]
    {
        windows_update_user_path(&dir_str, add)
    }
    #[cfg(not(windows))]
    {
        let _ = (dir_str, add);
        Ok(true)
    }
}

/// Persist the full managed user env var map and PATH entries into the Unix shell profile.
#[cfg(not(windows))]
pub fn sync_unix_rc_env(
    vars: &BTreeMap<String, String>,
    path_entries: &[PathBuf],
) -> Result<PathBuf> {
    let home = dirs::home_dir()
        .ok_or_else(|| OxEnvError::InvalidPath("cannot determine home directory".into()))?;
    let shell_env = std::env::var("SHELL").unwrap_or_default();
    let prefers_zsh = cfg!(target_os = "macos") || shell_env.contains("zsh");
    let rc_path = if home.join(".zshrc").exists() || prefers_zsh {
        home.join(".zshrc")
    } else if home.join(".bashrc").exists() {
        home.join(".bashrc")
    } else {
        home.join(".profile")
    };
    let existing = std::fs::read_to_string(&rc_path).unwrap_or_default();
    let merged = merge_unix_rc_content(&existing, vars, path_entries)?;
    std::fs::write(&rc_path, merged).map_err(|source| OxEnvError::Io {
        path: rc_path.display().to_string(),
        source,
    })?;
    Ok(rc_path)
}

#[cfg(windows)]
fn windows_set_user_env(key: &str, value: Option<&str>) -> Result<()> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut cmd = Command::new("powershell");
    cmd.creation_flags(CREATE_NO_WINDOW)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "[Environment]::SetEnvironmentVariable($env:OXENV_TARGET_KEY, $env:OXENV_TARGET_VAL, 'User')",
        ])
        .env("OXENV_TARGET_KEY", key);

    match value {
        Some(val) => {
            cmd.env("OXENV_TARGET_VAL", val);
        }
        None => {
            cmd.env_remove("OXENV_TARGET_VAL");
        }
    }

    let output = cmd
        .output()
        .map_err(|e| OxEnvError::Process(format!("failed to invoke powershell: {e}")))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(OxEnvError::Process(format!(
            "failed to update user environment variable '{key}': {}",
            stderr.trim()
        )));
    }
    Ok(())
}

#[cfg(windows)]
fn windows_update_user_path(dir: &str, add: bool) -> Result<bool> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let script = r#"
$target = $env:OXENV_TARGET_DIR.TrimEnd('\')
$raw = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($null -eq $raw) { $raw = '' }
$parts = @($raw -split ';' | Where-Object { $_ -ne '' })
$norm = $target.ToLowerInvariant()
$filtered = @($parts | Where-Object { $_.TrimEnd('\').ToLowerInvariant() -ne $norm })
if ($env:OXENV_PATH_MODE -eq 'add') {
  if ($parts.Count -eq $filtered.Count) {
    $next = (@($target) + $filtered) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $next, 'User')
    Write-Output 'CHANGED'
  } else {
    Write-Output 'UNCHANGED'
  }
} else {
  if ($parts.Count -ne $filtered.Count) {
    $next = $filtered -join ';'
    [Environment]::SetEnvironmentVariable('Path', $next, 'User')
    Write-Output 'CHANGED'
  } else {
    Write-Output 'UNCHANGED'
  }
}
"#;

    let output = Command::new("powershell")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("OXENV_TARGET_DIR", dir)
        .env("OXENV_PATH_MODE", if add { "add" } else { "remove" })
        .output()
        .map_err(|e| OxEnvError::Process(format!("failed to invoke powershell: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(OxEnvError::Process(format!(
            "failed to update user PATH: {}",
            stderr.trim()
        )));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(stdout.trim() == "CHANGED")
}

/// Read the current user-level `PATH` entries (never returns system-wide PATH).
pub fn read_user_path_entries() -> Vec<String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        // `reg query` is ~50x faster than cold-starting powershell.exe on Windows.
        let Ok(output) = Command::new("reg")
            .creation_flags(CREATE_NO_WINDOW)
            .args(["query", "HKCU\\Environment", "/v", "Path"])
            .output()
        else {
            return Vec::new();
        };
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            let trimmed = line.trim();
            if trimmed.to_ascii_lowercase().starts_with("path ") {
                let parts: Vec<&str> = trimmed.splitn(3, char::is_whitespace).collect();
                if let Some(val) = parts.get(2) {
                    return val
                        .trim()
                        .split(';')
                        .filter(|s| !s.is_empty())
                        .map(ToOwned::to_owned)
                        .collect();
                }
            }
        }
        Vec::new()
    }
    #[cfg(not(windows))]
    {
        std::env::var("PATH")
            .unwrap_or_default()
            .split(':')
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect()
    }
}

fn posix_quote(val: &str) -> String {
    format!("'{}'", val.replace('\'', "'\\''"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_env_keys_and_values() {
        assert_eq!(validate_env_key("JAVA_HOME").unwrap(), "JAVA_HOME");
        assert_eq!(validate_env_key("  _FOO_2 ").unwrap(), "_FOO_2");
        assert!(validate_env_key("1BAD").is_err());
        assert!(validate_env_key("BAD;KEY").is_err());
        assert!(validate_env_value("ok/path").is_ok());
        assert!(validate_env_value("bad\nline").is_err());
    }

    #[test]
    fn merges_unix_rc_env_block_idempotently() {
        let base = "export FOO=bar\n";
        let mut vars = BTreeMap::new();
        vars.insert("JAVA_HOME".into(), "/opt/java/21".into());
        let paths = vec![PathBuf::from("/opt/node/22/bin")];

        let once = merge_unix_rc_content(base, &vars, &paths).expect("merge");
        assert!(once.contains("export FOO=bar"));
        assert!(once.contains("export JAVA_HOME='/opt/java/21'"));
        assert!(once.contains("export PATH='/opt/node/22/bin':\"$PATH\""));

        let twice = merge_unix_rc_content(&once, &vars, &paths).expect("merge2");
        assert_eq!(once, twice);

        let cleared = merge_unix_rc_content(&twice, &BTreeMap::new(), &[]).expect("clear");
        assert!(!cleared.contains(ENV_BEGIN_MARKER));
        assert!(cleared.contains("export FOO=bar"));
    }
}
