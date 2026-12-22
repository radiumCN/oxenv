use thiserror::Error;

/// Unified error type returned by `oxenv-core`.
#[derive(Debug, Error)]
pub enum OxEnvError {
    #[error("unknown service id: {0}")]
    UnknownService(String),

    #[error("service '{0}' is not installed or binary not found on PATH")]
    ServiceNotInstalled(String),

    #[error("service '{0}' is already running (pid {1})")]
    ServiceAlreadyRunning(String, u32),

    #[error("service '{0}' is not currently running")]
    ServiceNotRunning(String),

    #[error("service '{service}' cannot be started without an executable command")]
    ServiceNotRunnable { service: String },

    #[error("version '{version}' for '{service}' is not installed under OXENV_HOME/apps")]
    VersionNotInstalled { service: String, version: String },

    #[error("invalid version identifier: {0}")]
    InvalidVersion(String),

    #[error("sha256 mismatch: expected {expected}, got {actual}")]
    ChecksumMismatch { expected: String, actual: String },

    #[error("unsafe archive entry rejected: {0}")]
    UnsafeArchivePath(String),

    #[error("unsupported archive format: {0}")]
    UnsupportedArchive(String),

    #[error("unsupported shell '{0}' (supported: powershell, bash, zsh, fish)")]
    UnsupportedShell(String),

    #[error("network error: {0}")]
    Network(String),

    #[error("insecure download URL rejected: {0} (https required)")]
    InsecureUrl(String),

    #[error("no downloadable release found for '{service}' version '{version}' on {platform}")]
    ReleaseNotFound {
        service: String,
        version: String,
        platform: String,
    },

    #[error("version '{version}' for '{service}' is already installed at {path}")]
    VersionAlreadyInstalled {
        service: String,
        version: String,
        path: String,
    },

    #[error("project not found: {0}")]
    ProjectNotFound(String),

    #[error("site not found: {0}")]
    SiteNotFound(String),

    #[error("invalid domain name: {0}")]
    InvalidDomain(String),

    #[error("invalid upstream URL: {0}")]
    InvalidUpstream(String),

    #[error(
        "permission denied accessing {path}; run with elevated privileges or use `oxenv hosts preview`"
    )]
    PermissionDenied { path: String },

    #[error("project config '{0}' not found in current or parent directories")]
    ProjectConfigNotFound(String),

    #[error("invalid path: {0}")]
    InvalidPath(String),

    #[error("io error at {path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },

    #[error("serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("toml serialize error: {0}")]
    TomlSerialize(#[from] toml::ser::Error),

    #[error("toml parse error: {0}")]
    TomlDeserialize(#[from] toml::de::Error),

    #[error("archive error: {0}")]
    Archive(String),

    #[error("process error: {0}")]
    Process(String),
}

pub type Result<T> = std::result::Result<T, OxEnvError>;
