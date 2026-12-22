use serde::{Deserialize, Serialize};

/// High-level category for managed runtimes, servers, databases, and dev tools.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ServiceCategory {
    Runtime,
    WebServer,
    Database,
    Cache,
    Tool,
}

impl ServiceCategory {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Runtime => "runtime",
            Self::WebServer => "web_server",
            Self::Database => "database",
            Self::Cache => "cache",
            Self::Tool => "tool",
        }
    }
}

/// Static definition of a service or runtime supported by OxEnv.
#[derive(Debug, Clone, Serialize)]
pub struct ServiceSpec {
    pub id: &'static str,
    pub name: &'static str,
    pub category: ServiceCategory,
    pub description: &'static str,
    /// Executable names checked in order on `PATH` and common install locations.
    pub binaries: &'static [&'static str],
    /// Arguments passed to inspect the installed version.
    pub version_args: &'static [&'static str],
    /// Default TCP port for daemon services (`None` for CLI runtimes).
    pub default_port: Option<u16>,
    /// Whether this item represents a long-running background daemon.
    pub is_daemon: bool,
    /// Official homepage for documentation and downloads.
    pub homepage: &'static str,
}

/// Built-in catalog of common local development runtimes and services.
pub fn builtin_catalog() -> Vec<ServiceSpec> {
    vec![
        ServiceSpec {
            id: "node",
            name: "Node.js",
            category: ServiceCategory::Runtime,
            description: "JavaScript runtime built on V8",
            binaries: &["node"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://nodejs.org",
        },
        ServiceSpec {
            id: "bun",
            name: "Bun",
            category: ServiceCategory::Runtime,
            description: "All-in-one JavaScript runtime & toolkit",
            binaries: &["bun"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://bun.sh",
        },
        ServiceSpec {
            id: "deno",
            name: "Deno",
            category: ServiceCategory::Runtime,
            description: "Secure TypeScript and JavaScript runtime",
            binaries: &["deno"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://deno.com",
        },
        ServiceSpec {
            id: "rust",
            name: "Rust",
            category: ServiceCategory::Runtime,
            description: "Systems programming toolchain (rustc)",
            binaries: &["rustc"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://www.rust-lang.org",
        },
        ServiceSpec {
            id: "go",
            name: "Go",
            category: ServiceCategory::Runtime,
            description: "Go programming language toolchain",
            binaries: &["go"],
            version_args: &["version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://go.dev",
        },
        ServiceSpec {
            id: "python",
            name: "Python",
            category: ServiceCategory::Runtime,
            description: "Python interpreter and ecosystem",
            binaries: &["python3", "python"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://www.python.org",
        },
        ServiceSpec {
            id: "php",
            name: "PHP",
            category: ServiceCategory::Runtime,
            description: "General-purpose web scripting runtime",
            binaries: &["php"],
            version_args: &["--version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://www.php.net",
        },
        ServiceSpec {
            id: "java",
            name: "Java",
            category: ServiceCategory::Runtime,
            description: "JDK runtime and compiler",
            binaries: &["java"],
            version_args: &["-version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://adoptium.net",
        },
        ServiceSpec {
            id: "nginx",
            name: "Nginx",
            category: ServiceCategory::WebServer,
            description: "High-performance HTTP server and reverse proxy",
            binaries: &["nginx"],
            version_args: &["-v"],
            default_port: Some(80),
            is_daemon: true,
            homepage: "https://nginx.org",
        },
        ServiceSpec {
            id: "caddy",
            name: "Caddy",
            category: ServiceCategory::WebServer,
            description: "Modern web server with automatic HTTPS",
            binaries: &["caddy"],
            version_args: &["version"],
            default_port: Some(8080),
            is_daemon: true,
            homepage: "https://caddyserver.com",
        },
        ServiceSpec {
            id: "postgres",
            name: "PostgreSQL",
            category: ServiceCategory::Database,
            description: "Advanced open-source relational database",
            binaries: &["postgres", "psql"],
            version_args: &["--version"],
            default_port: Some(5432),
            is_daemon: true,
            homepage: "https://www.postgresql.org",
        },
        ServiceSpec {
            id: "mysql",
            name: "MySQL",
            category: ServiceCategory::Database,
            description: "Popular relational database server",
            binaries: &["mysqld", "mysql"],
            version_args: &["--version"],
            default_port: Some(3306),
            is_daemon: true,
            homepage: "https://dev.mysql.com",
        },
        ServiceSpec {
            id: "redis",
            name: "Redis",
            category: ServiceCategory::Cache,
            description: "In-memory data structure store",
            binaries: &["redis-server", "redis-cli"],
            version_args: &["--version"],
            default_port: Some(6379),
            is_daemon: true,
            homepage: "https://redis.io",
        },
        ServiceSpec {
            id: "mongodb",
            name: "MongoDB",
            category: ServiceCategory::Database,
            description: "Document-oriented NoSQL database",
            binaries: &["mongod", "mongosh"],
            version_args: &["--version"],
            default_port: Some(27017),
            is_daemon: true,
            homepage: "https://www.mongodb.com",
        },
        ServiceSpec {
            id: "mailpit",
            name: "Mailpit",
            category: ServiceCategory::Tool,
            description: "Local SMTP testing server and web UI",
            binaries: &["mailpit"],
            version_args: &["version"],
            default_port: Some(8025),
            is_daemon: true,
            homepage: "https://mailpit.axllent.org",
        },
        ServiceSpec {
            id: "mkcert",
            name: "mkcert",
            category: ServiceCategory::Tool,
            description: "Zero-config local trusted TLS certificates",
            binaries: &["mkcert"],
            version_args: &["-version"],
            default_port: None,
            is_daemon: false,
            homepage: "https://github.com/FiloSottile/mkcert",
        },
    ]
}

/// Look up a service specification by id.
pub fn find_spec(id: &str) -> Option<ServiceSpec> {
    builtin_catalog().into_iter().find(|s| s.id == id)
}
