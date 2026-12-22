use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus};

use serde::{Deserialize, Serialize};

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};
use crate::project::find_project_config;
use crate::state::OxEnvState;
use crate::version::{list_installed_versions, match_version};

/// Supported shell dialects for `oxenv env` and `oxenv hook`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellKind {
    PowerShell,
    Bash,
    Zsh,
    Fish,
}

impl ShellKind {
    pub fn parse(raw: &str) -> Result<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "powershell" | "pwsh" | "ps1" => Ok(Self::PowerShell),
            "bash" | "sh" => Ok(Self::Bash),
            "zsh" => Ok(Self::Zsh),
            "fish" => Ok(Self::Fish),
            other => Err(OxEnvError::UnsupportedShell(other.to_string())),
        }
    }
}

/// Resolution result for a specific runtime version inside `ResolvedEnv`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedRuntime {
    pub service_id: String,
    pub requested: String,
    pub resolved_version: String,
    pub bin_dir: PathBuf,
    /// `"project"` when pinned in `.oxenv.toml`, or `"default"` when from global defaults.
    pub source: String,
}

/// Effective environment computed from the nearest `.oxenv.toml` and global defaults.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResolvedEnv {
    pub project_name: Option<String>,
    pub project_root: Option<PathBuf>,
    pub config_path: Option<PathBuf>,
    pub prepend_paths: Vec<PathBuf>,
    pub resolved_runtimes: Vec<ResolvedRuntime>,
    pub missing_runtimes: BTreeMap<String, String>,
    pub env_vars: BTreeMap<String, String>,
}

/// Resolve directory-scoped environment variables and runtime `bin/` paths.
pub fn resolve_env(
    paths: &OxEnvPaths,
    state: &OxEnvState,
    start_dir: &Path,
) -> Result<ResolvedEnv> {
    let mut resolved = ResolvedEnv::default();
    let discovered = find_project_config(start_dir)?;

    if let Some(proj) = discovered {
        resolved.project_name = Some(proj.config.name);
        resolved.project_root = Some(proj.root_dir);
        resolved.config_path = Some(proj.config_path);
        resolved.env_vars = proj.config.env;

        for (service_id, requested) in proj.config.runtimes {
            let installed = list_installed_versions(
                paths,
                &service_id,
                state.default_versions.get(&service_id).map(String::as_str),
            )?;
            if let Some(matched) = match_version(&installed, &requested) {
                resolved.prepend_paths.push(matched.bin_dir.clone());
                resolved.resolved_runtimes.push(ResolvedRuntime {
                    service_id,
                    requested,
                    resolved_version: matched.version.clone(),
                    bin_dir: matched.bin_dir.clone(),
                    source: "project".to_string(),
                });
            } else {
                resolved.missing_runtimes.insert(service_id, requested);
            }
        }
    }

    // Apply global defaults for runtimes not already resolved by the project config.
    for (service_id, default_ver) in &state.default_versions {
        let already_handled = resolved
            .resolved_runtimes
            .iter()
            .any(|r| r.service_id == *service_id)
            || resolved.missing_runtimes.contains_key(service_id);
        if already_handled {
            continue;
        }
        let installed = list_installed_versions(paths, service_id, Some(default_ver))?;
        if let Some(matched) = match_version(&installed, default_ver) {
            resolved.prepend_paths.push(matched.bin_dir.clone());
            resolved.resolved_runtimes.push(ResolvedRuntime {
                service_id: service_id.clone(),
                requested: default_ver.clone(),
                resolved_version: matched.version.clone(),
                bin_dir: matched.bin_dir.clone(),
                source: "default".to_string(),
            });
        }
    }

    Ok(resolved)
}

/// Build the merged `PATH` string with `prepend_paths` placed ahead of existing entries.
pub fn merged_path(prepend_paths: &[PathBuf]) -> Result<std::ffi::OsString> {
    let mut entries = prepend_paths.to_vec();
    if let Some(existing) = std::env::var_os("PATH") {
        entries.extend(std::env::split_paths(&existing));
    }
    std::env::join_paths(entries).map_err(|err| OxEnvError::InvalidPath(err.to_string()))
}

/// Execute a command inside the resolved environment without mutating global system state.
pub fn exec_in_env(resolved: &ResolvedEnv, program: &str, args: &[String]) -> Result<ExitStatus> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    if !resolved.prepend_paths.is_empty() {
        cmd.env("PATH", merged_path(&resolved.prepend_paths)?);
    }
    for (key, value) in &resolved.env_vars {
        cmd.env(key, value);
    }
    cmd.status()
        .map_err(|err| OxEnvError::Process(format!("failed to execute '{program}': {err}")))
}

/// Render shell statements that activate `ResolvedEnv` in the caller's shell session.
pub fn render_shell_script(resolved: &ResolvedEnv, shell: ShellKind) -> String {
    let mut lines = Vec::new();
    match shell {
        ShellKind::PowerShell => {
            if !resolved.prepend_paths.is_empty() {
                let prefix = resolved
                    .prepend_paths
                    .iter()
                    .map(|p| p.display().to_string())
                    .collect::<Vec<_>>()
                    .join(";");
                lines.push(format!(
                    "$env:PATH = {} + ';' + $env:PATH",
                    ps_quote(&prefix)
                ));
            }
            for (k, v) in &resolved.env_vars {
                if is_safe_env_key(k) {
                    lines.push(format!("$env:{k} = {}", ps_quote(v)));
                }
            }
        }
        ShellKind::Bash | ShellKind::Zsh => {
            if !resolved.prepend_paths.is_empty() {
                let prefix = resolved
                    .prepend_paths
                    .iter()
                    .map(|p| p.display().to_string())
                    .collect::<Vec<_>>()
                    .join(":");
                lines.push(format!("export PATH={}:\"$PATH\"", posix_quote(&prefix)));
            }
            for (k, v) in &resolved.env_vars {
                if is_safe_env_key(k) {
                    lines.push(format!("export {k}={}", posix_quote(v)));
                }
            }
        }
        ShellKind::Fish => {
            for p in resolved.prepend_paths.iter().rev() {
                lines.push(format!(
                    "fish_add_path --prepend {}",
                    fish_quote(&p.display().to_string())
                ));
            }
            for (k, v) in &resolved.env_vars {
                if is_safe_env_key(k) {
                    lines.push(format!("set -gx {k} {}", fish_quote(v)));
                }
            }
        }
    }
    lines.join("\n")
}

/// Render a lightweight shell hook snippet that reloads OxEnv when changing directories.
pub fn render_hook_script(shell: ShellKind) -> &'static str {
    match shell {
        ShellKind::PowerShell => {
            r#"# Add to your PowerShell $PROFILE:
function global:__oxenv_hook {
  $out = oxenv env --shell powershell 2>$null
  if ($LASTEXITCODE -eq 0 -and $out) {
    Invoke-Expression ($out -join "`n")
  }
}
__oxenv_hook"#
        }
        ShellKind::Bash => {
            r#"# Add to your ~/.bashrc:
__oxenv_hook() {
  local out
  out="$(oxenv env --shell bash 2>/dev/null)" || return 0
  if [ -n "$out" ]; then eval "$out"; fi
}
PROMPT_COMMAND="__oxenv_hook${PROMPT_COMMAND:+;$PROMPT_COMMAND}""#
        }
        ShellKind::Zsh => {
            r#"# Add to your ~/.zshrc:
__oxenv_hook() {
  local out
  out="$(oxenv env --shell zsh 2>/dev/null)" || return 0
  if [[ -n "$out" ]]; then eval "$out"; fi
}
autoload -U add-zsh-hook
add-zsh-hook chpwd __oxenv_hook
__oxenv_hook"#
        }
        ShellKind::Fish => {
            r#"# Add to your ~/.config/fish/config.fish:
function __oxenv_hook --on-variable PWD
  oxenv env --shell fish 2>/dev/null | source
end
__oxenv_hook"#
        }
    }
}

fn is_safe_env_key(key: &str) -> bool {
    let mut chars = key.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn posix_quote(val: &str) -> String {
    format!("'{}'", val.replace('\'', "'\\''"))
}

fn ps_quote(val: &str) -> String {
    format!("'{}'", val.replace('\'', "''"))
}

fn fish_quote(val: &str) -> String {
    format!("'{}'", val.replace('\\', "\\\\").replace('\'', "\\'"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::ProjectConfig;

    #[test]
    fn renders_escaped_shell_scripts() {
        let mut env = ResolvedEnv::default();
        env.prepend_paths.push(PathBuf::from("/opt/node/22/bin"));
        env.env_vars.insert("APP_NAME".into(), "it's ok".into());
        env.env_vars.insert("BAD;KEY".into(), "ignored".into());

        let ps = render_shell_script(&env, ShellKind::PowerShell);
        assert!(ps.contains("$env:APP_NAME = 'it''s ok'"));
        assert!(!ps.contains("BAD;KEY"));

        let bash = render_shell_script(&env, ShellKind::Bash);
        assert!(bash.contains("export APP_NAME='it'\\''s ok'"));
        assert!(!bash.contains("BAD;KEY"));

        let fish = render_shell_script(&env, ShellKind::Fish);
        assert!(fish.contains("set -gx APP_NAME 'it\\'s ok'"));
    }

    #[test]
    fn resolves_project_and_default_versions() {
        let temp = std::env::temp_dir().join(format!("oxenv-env-{}", uuid::Uuid::new_v4()));
        let home = temp.join("home");
        let project_dir = temp.join("repo");
        let paths = OxEnvPaths::from_root(home);
        std::fs::create_dir_all(paths.service_version_dir("node", "22.14.0").join("bin"))
            .expect("node bin");
        std::fs::create_dir_all(paths.service_version_dir("go", "1.24.0").join("bin"))
            .expect("go bin");

        let mut cfg = ProjectConfig::template("env-demo");
        cfg.runtimes.clear();
        cfg.runtimes.insert("node".into(), "22".into());
        cfg.runtimes.insert("python".into(), "3.12".into());
        cfg.env.insert("APP_ENV".into(), "dev".into());
        cfg.write_to_dir(&project_dir).expect("write toml");

        let mut state = OxEnvState::default();
        state.set_default_version("go", "1.24.0");

        let resolved = resolve_env(&paths, &state, &project_dir).expect("resolve");
        assert_eq!(resolved.project_name.as_deref(), Some("env-demo"));
        assert_eq!(
            resolved.missing_runtimes.get("python").map(String::as_str),
            Some("3.12")
        );
        assert!(
            resolved
                .resolved_runtimes
                .iter()
                .any(|r| r.service_id == "node" && r.source == "project")
        );
        assert!(
            resolved
                .resolved_runtimes
                .iter()
                .any(|r| r.service_id == "go" && r.source == "default")
        );

        let _ = std::fs::remove_dir_all(&temp);
    }
}
