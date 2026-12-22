use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::OxEnvPaths;
use crate::detector::find_binary;
use crate::error::{OxEnvError, Result};
use crate::template::prepare_service_launch;
use crate::version::list_installed_versions;

const MAX_CLI_OUTPUT_BYTES: usize = 512 * 1024;
const MAX_RESP_BULK_BYTES: usize = 1024 * 1024;
const MAX_RESP_ARRAY_LEN: usize = 2048;

/// Connection parameters for local MySQL / MariaDB / PostgreSQL management.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqlConnection {
    pub host: String,
    pub port: u16,
    pub user: String,
    #[serde(default)]
    pub password: String,
}

/// Summary row for a single SQL database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatabaseEntry {
    pub name: String,
    pub size: Option<String>,
    pub is_system: bool,
}

/// Result of executing a SQL statement or Redis command.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueryResult {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub raw: String,
}

/// Connection parameters for the native RESP2 Redis browser.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedisConnection {
    pub host: String,
    pub port: u16,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub db: u8,
}

/// Overview snapshot returned when connecting to Redis.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedisServerInfo {
    pub version: Option<String>,
    pub used_memory_human: Option<String>,
    pub connected_clients: Option<String>,
    pub db_size: u64,
}

/// Metadata row returned by `SCAN`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedisKeySummary {
    pub key: String,
    pub key_type: String,
    pub ttl: i64,
}

/// Full value payload for a selected Redis key.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedisKeyDetail {
    pub key: String,
    pub key_type: String,
    pub ttl: i64,
    pub value: serde_json::Value,
}

/// Validate a SQL database or username identifier to prevent injection.
pub fn validate_sql_identifier(name: &str) -> Result<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return Err(OxEnvError::InvalidPath(format!(
            "invalid identifier '{name}': length must be 1..=64"
        )));
    }
    let mut chars = trimmed.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' => {}
        _ => {
            return Err(OxEnvError::InvalidPath(format!(
                "invalid identifier '{name}': must start with a letter or '_'"
            )));
        }
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(OxEnvError::InvalidPath(format!(
            "invalid identifier '{name}': only letters, digits, '_' and '-' allowed"
        )));
    }
    Ok(trimmed.to_string())
}

fn validate_host(host: &str) -> Result<String> {
    let trimmed = host.trim();
    if trimmed.is_empty()
        || trimmed.contains(['\0', '\r', '\n', ' ', ';'])
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':' || c == '_')
    {
        return Err(OxEnvError::InvalidPath(format!("invalid host '{host}'")));
    }
    Ok(trimmed.to_string())
}

fn sql_escape_literal(value: &str) -> Result<String> {
    if value.contains('\0') || value.contains('\r') || value.contains('\n') {
        return Err(OxEnvError::InvalidPath(
            "password must not contain newlines or NUL bytes".into(),
        ));
    }
    Ok(value.replace('\\', "\\\\").replace('\'', "''"))
}

fn is_system_database(service_id: &str, name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    match service_id {
        "mysql" | "mariadb" => matches!(
            lower.as_str(),
            "mysql" | "information_schema" | "performance_schema" | "sys"
        ),
        "postgres" => matches!(lower.as_str(), "postgres" | "template0" | "template1"),
        _ => false,
    }
}

/// Resolve a service binary by checking OxEnv-managed installs first, then system `PATH`.
pub fn resolve_service_tool(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    bin_names: &[&str],
) -> Option<PathBuf> {
    if let Ok(installed) = list_installed_versions(paths, service_id, default_version) {
        let ordered = default_version
            .and_then(|d| installed.iter().find(|v| v.version == d))
            .into_iter()
            .chain(
                installed
                    .iter()
                    .filter(|v| Some(v.version.as_str()) != default_version),
            );
        for ver in ordered {
            for name in bin_names {
                let exe = if cfg!(windows) && !name.ends_with(".exe") {
                    format!("{name}.exe")
                } else {
                    (*name).to_string()
                };
                for candidate in [ver.bin_dir.join(&exe), ver.path.join(&exe)] {
                    if candidate.is_file() {
                        return Some(candidate);
                    }
                }
            }
        }
    }
    find_binary(bin_names)
}

#[cfg(windows)]
fn suppress_window(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn suppress_window(_cmd: &mut Command) {}

/// Initialize a local MySQL/MariaDB data directory and optionally set the initial `root` password
/// via a temporary `--init-file` (never passing passwords on the command line).
pub fn init_mysql_data_dir(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    root_password: &str,
) -> Result<PathBuf> {
    let plan = prepare_service_launch(paths, service_id, &[])?;
    let data_dir = plan
        .data_dir
        .ok_or_else(|| OxEnvError::Process("missing MySQL data directory".into()))?;
    let conf = plan
        .config_file
        .ok_or_else(|| OxEnvError::Process("missing MySQL configuration file".into()))?;

    let is_mariadb = service_id == "mariadb";
    let init_bins: &[&str] = if is_mariadb {
        &[
            "mariadb-install-db",
            "mysql_install_db",
            "mariadbd",
            "mysqld",
        ]
    } else {
        &["mysqld"]
    };
    let bin = resolve_service_tool(paths, service_id, default_version, init_bins)
        .ok_or_else(|| OxEnvError::ServiceNotInstalled(service_id.into()))?;

    // Only skip if system tables already exist.
    if data_dir.join("mysql").is_dir() {
        return Err(OxEnvError::Process(format!(
            "data directory '{}' is already initialized",
            data_dir.display()
        )));
    }
    std::fs::create_dir_all(&data_dir).map_err(|source| OxEnvError::Io {
        path: data_dir.display().to_string(),
        source,
    })?;

    let escaped_pw = if root_password.is_empty() {
        None
    } else {
        Some(sql_escape_literal(root_password)?)
    };

    let mut init_sql_path: Option<PathBuf> = None;
    let mut cmd = Command::new(&bin);
    suppress_window(&mut cmd);

    let bin_name = bin
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if bin_name.contains("install-db") || bin_name.contains("install_db") {
        cmd.arg(format!("--datadir={}", data_dir.display()));
        if let Some(pw) = &escaped_pw {
            cmd.arg(format!("--password={pw}"));
        }
    } else {
        cmd.arg(format!("--defaults-file={}", conf.display()))
            .arg("--initialize-insecure")
            .arg(format!("--datadir={}", data_dir.display()));

        if let Some(pw) = &escaped_pw {
            let tmp_dir = paths.cache_dir.join("tmp");
            std::fs::create_dir_all(&tmp_dir).map_err(|source| OxEnvError::Io {
                path: tmp_dir.display().to_string(),
                source,
            })?;
            let tmp_sql = tmp_dir.join(format!("oxenv-mysql-init-{}.sql", Uuid::new_v4()));
            let sql = format!(
                "ALTER USER 'root'@'localhost' IDENTIFIED BY '{pw}';\n\
                 CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY '{pw}';\n\
                 ALTER USER 'root'@'127.0.0.1' IDENTIFIED BY '{pw}';\n\
                 GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;\n\
                 FLUSH PRIVILEGES;\n"
            );
            std::fs::write(&tmp_sql, sql).map_err(|source| OxEnvError::Io {
                path: tmp_sql.display().to_string(),
                source,
            })?;
            cmd.arg(format!("--init-file={}", tmp_sql.display()));
            init_sql_path = Some(tmp_sql);
        }
    }

    let output = cmd
        .output()
        .map_err(|e| OxEnvError::Process(format!("failed to initialize {service_id}: {e}")));

    if let Some(tmp) = init_sql_path {
        let _ = std::fs::remove_file(tmp);
    }

    let output = output?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let msg = if !stderr.trim().is_empty() {
            stderr.trim()
        } else {
            stdout.trim()
        };
        return Err(OxEnvError::Process(format!(
            "{service_id} initialization failed: {msg}"
        )));
    }

    Ok(data_dir)
}

/// Run a SQL statement through `mysql` or `psql`, passing the password only via environment variable.
fn run_sql_cli(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
    database: Option<&str>,
    sql: &str,
) -> Result<String> {
    let host = validate_host(&conn.host)?;
    let user = validate_sql_identifier(&conn.user)?;
    let db = match database {
        Some(d) if !d.trim().is_empty() => Some(validate_sql_identifier(d)?),
        _ => None,
    };

    let mut cmd = match service_id {
        "mysql" | "mariadb" => {
            let bins: &[&str] = if service_id == "mariadb" {
                &["mariadb", "mysql"]
            } else {
                &["mysql"]
            };
            let cli = resolve_service_tool(paths, service_id, default_version, bins)
                .ok_or_else(|| OxEnvError::ServiceNotInstalled(service_id.into()))?;
            let mut c = Command::new(cli);
            c.args([
                "-h",
                &host,
                "-P",
                &conn.port.to_string(),
                "-u",
                &user,
                "--batch",
                "--raw",
                "--connect-timeout=5",
                "-e",
                sql,
            ]);
            if let Some(d) = db {
                c.arg(d);
            }
            if !conn.password.is_empty() {
                c.env("MYSQL_PWD", &conn.password);
            }
            c
        }
        "postgres" => {
            let cli = resolve_service_tool(paths, "postgres", default_version, &["psql"])
                .ok_or_else(|| OxEnvError::ServiceNotInstalled("psql".into()))?;
            let mut c = Command::new(cli);
            c.args([
                "-h",
                &host,
                "-p",
                &conn.port.to_string(),
                "-U",
                &user,
                "-w",
                "-v",
                "ON_ERROR_STOP=1",
                "-P",
                "pager=off",
                "-F",
                "\t",
                "-A",
                "-c",
                sql,
            ]);
            if let Some(d) = db {
                c.args(["-d", &d]);
            } else {
                c.args(["-d", "postgres"]);
            }
            if !conn.password.is_empty() {
                c.env("PGPASSWORD", &conn.password);
            }
            c.env("PGCONNECT_TIMEOUT", "5");
            c
        }
        other => {
            return Err(OxEnvError::Process(format!(
                "SQL management is not supported for '{other}'"
            )));
        }
    };

    suppress_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| OxEnvError::Process(format!("failed executing {service_id} client: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let msg = stderr.trim();
        return Err(OxEnvError::Process(if msg.is_empty() {
            format!("{service_id} exited with status {}", output.status)
        } else {
            msg.to_string()
        }));
    }

    let mut stdout = output.stdout;
    if stdout.len() > MAX_CLI_OUTPUT_BYTES {
        stdout.truncate(MAX_CLI_OUTPUT_BYTES);
    }
    Ok(String::from_utf8_lossy(&stdout).to_string())
}

fn parse_tsv(raw: &str) -> QueryResult {
    let mut lines = raw.lines().filter(|l| !l.is_empty());
    let Some(header) = lines.next() else {
        return QueryResult {
            columns: Vec::new(),
            rows: Vec::new(),
            raw: raw.trim().to_string(),
        };
    };
    let columns: Vec<String> = header.split('\t').map(ToOwned::to_owned).collect();
    let rows: Vec<Vec<String>> = lines
        .take(500)
        .filter(|l| {
            !(l.starts_with('(') && l.ends_with("rows)"))
                && !(l.starts_with('(') && l.ends_with("row)"))
        })
        .map(|l| l.split('\t').map(ToOwned::to_owned).collect())
        .collect();
    QueryResult {
        columns,
        rows,
        raw: raw.trim().to_string(),
    }
}

/// List databases on a running MySQL / MariaDB / PostgreSQL server.
pub fn list_databases(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
) -> Result<Vec<DatabaseEntry>> {
    let sql = match service_id {
        "mysql" | "mariadb" => {
            "SELECT schema_name, ROUND(IFNULL(SUM(data_length + index_length), 0) / 1024 / 1024, 2) AS size_mb \
             FROM information_schema.schemata s \
             LEFT JOIN information_schema.tables t ON t.table_schema = s.schema_name \
             GROUP BY s.schema_name ORDER BY s.schema_name;"
        }
        "postgres" => {
            "SELECT datname, pg_size_pretty(pg_database_size(datname)) AS size \
             FROM pg_database WHERE NOT datistemplate ORDER BY datname;"
        }
        other => {
            return Err(OxEnvError::Process(format!(
                "unsupported SQL service '{other}'"
            )));
        }
    };
    let raw = run_sql_cli(paths, service_id, default_version, conn, None, sql)?;
    let parsed = parse_tsv(&raw);
    let mut entries = Vec::new();
    for row in parsed.rows {
        let Some(name) = row.first().map(|s| s.trim()).filter(|s| !s.is_empty()) else {
            continue;
        };
        let size = row.get(1).map(|s| {
            let trimmed = s.trim();
            if service_id == "postgres" {
                trimmed.to_string()
            } else {
                format!("{trimmed} MB")
            }
        });
        entries.push(DatabaseEntry {
            name: name.to_string(),
            size,
            is_system: is_system_database(service_id, name),
        });
    }
    Ok(entries)
}

/// Create a new UTF-8 database on MySQL / MariaDB / PostgreSQL.
pub fn create_database(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
    db_name: &str,
) -> Result<()> {
    let name = validate_sql_identifier(db_name)?;
    let sql = match service_id {
        "mysql" | "mariadb" => {
            format!("CREATE DATABASE `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        }
        "postgres" => format!("CREATE DATABASE \"{name}\" ENCODING 'UTF8';"),
        other => {
            return Err(OxEnvError::Process(format!(
                "unsupported SQL service '{other}'"
            )));
        }
    };
    let _ = run_sql_cli(paths, service_id, default_version, conn, None, &sql)?;
    Ok(())
}

/// Drop a non-system database on MySQL / MariaDB / PostgreSQL.
pub fn drop_database(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
    db_name: &str,
) -> Result<()> {
    let name = validate_sql_identifier(db_name)?;
    if is_system_database(service_id, &name) {
        return Err(OxEnvError::Process(format!(
            "refusing to drop system database '{name}'"
        )));
    }
    let sql = match service_id {
        "mysql" | "mariadb" => format!("DROP DATABASE `{name}`;"),
        "postgres" => format!("DROP DATABASE \"{name}\";"),
        other => {
            return Err(OxEnvError::Process(format!(
                "unsupported SQL service '{other}'"
            )));
        }
    };
    let _ = run_sql_cli(paths, service_id, default_version, conn, None, &sql)?;
    Ok(())
}

/// Execute a SQL query against a selected database and return tabular results.
pub fn query_database(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
    database: Option<&str>,
    sql: &str,
) -> Result<QueryResult> {
    let trimmed = sql.trim();
    if trimmed.is_empty() {
        return Err(OxEnvError::InvalidPath("SQL query is empty".into()));
    }
    let raw = run_sql_cli(paths, service_id, default_version, conn, database, trimmed)?;
    Ok(parse_tsv(&raw))
}

/// Update the password for a SQL account (`root` on MySQL/MariaDB or `postgres`/role on PostgreSQL).
pub fn change_sql_password(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
    conn: &SqlConnection,
    target_user: &str,
    new_password: &str,
) -> Result<()> {
    let user = validate_sql_identifier(target_user)?;
    let pw = sql_escape_literal(new_password)?;
    let sql = match service_id {
        "mysql" | "mariadb" => {
            format!("ALTER USER '{user}'@'localhost' IDENTIFIED BY '{pw}'; FLUSH PRIVILEGES;")
        }
        "postgres" => format!("ALTER USER \"{user}\" WITH PASSWORD '{pw}';"),
        other => {
            return Err(OxEnvError::Process(format!(
                "unsupported SQL service '{other}'"
            )));
        }
    };
    let _ = run_sql_cli(paths, service_id, default_version, conn, None, &sql)?;
    Ok(())
}

// ============================================================================
// Pure-Rust RESP2 Redis Client (zero external CLI required)
// ============================================================================

#[derive(Debug, Clone, PartialEq)]
enum RespValue {
    Simple(String),
    Error(String),
    Integer(i64),
    Bulk(Option<Vec<u8>>),
    Array(Option<Vec<RespValue>>),
}

impl RespValue {
    fn as_lossy_string(&self) -> String {
        match self {
            Self::Simple(s) | Self::Error(s) => s.clone(),
            Self::Integer(n) => n.to_string(),
            Self::Bulk(Some(b)) => String::from_utf8_lossy(b).to_string(),
            Self::Bulk(None) | Self::Array(None) => "(nil)".to_string(),
            Self::Array(Some(items)) => items
                .iter()
                .map(Self::as_lossy_string)
                .collect::<Vec<_>>()
                .join("\n"),
        }
    }

    fn to_json(&self) -> serde_json::Value {
        match self {
            Self::Simple(s) => serde_json::Value::String(s.clone()),
            Self::Error(e) => serde_json::json!({ "error": e }),
            Self::Integer(n) => serde_json::json!(n),
            Self::Bulk(Some(b)) => {
                serde_json::Value::String(String::from_utf8_lossy(b).to_string())
            }
            Self::Bulk(None) | Self::Array(None) => serde_json::Value::Null,
            Self::Array(Some(items)) => {
                serde_json::Value::Array(items.iter().map(Self::to_json).collect())
            }
        }
    }
}

struct RedisClient {
    reader: BufReader<TcpStream>,
}

impl RedisClient {
    fn connect(conn: &RedisConnection) -> Result<Self> {
        let host = validate_host(&conn.host)?;
        let addr = format!("{host}:{}", conn.port)
            .to_socket_addrs()
            .map_err(|e| OxEnvError::Network(format!("invalid Redis address: {e}")))?
            .next()
            .ok_or_else(|| OxEnvError::Network("failed resolving Redis address".into()))?;
        let stream = TcpStream::connect_timeout(&addr, Duration::from_secs(3))
            .map_err(|e| OxEnvError::Network(format!("failed connecting to Redis: {e}")))?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

        let mut client = Self {
            reader: BufReader::new(stream),
        };
        if !conn.password.is_empty() {
            client.call(&["AUTH", &conn.password])?;
        }
        if conn.db > 0 {
            let db_str = conn.db.to_string();
            client.call(&["SELECT", &db_str])?;
        }
        Ok(client)
    }

    fn call(&mut self, args: &[&str]) -> Result<RespValue> {
        let mut buf = format!("*{}\r\n", args.len()).into_bytes();
        for arg in args {
            let bytes = arg.as_bytes();
            buf.extend_from_slice(format!("${}\r\n", bytes.len()).as_bytes());
            buf.extend_from_slice(bytes);
            buf.extend_from_slice(b"\r\n");
        }
        {
            let stream = self.reader.get_mut();
            stream
                .write_all(&buf)
                .map_err(|e| OxEnvError::Network(format!("Redis write error: {e}")))?;
            stream
                .flush()
                .map_err(|e| OxEnvError::Network(format!("Redis flush error: {e}")))?;
        }
        let val = self.read_value()?;
        if let RespValue::Error(msg) = val {
            return Err(OxEnvError::Process(format!("Redis error: {msg}")));
        }
        Ok(val)
    }

    fn read_line_crlf(&mut self) -> Result<String> {
        let mut line = String::new();
        let n = self
            .reader
            .read_line(&mut line)
            .map_err(|e| OxEnvError::Network(format!("Redis read error: {e}")))?;
        if n == 0 {
            return Err(OxEnvError::Network("Redis closed the connection".into()));
        }
        while line.ends_with('\n') || line.ends_with('\r') {
            line.pop();
        }
        Ok(line)
    }

    fn read_value(&mut self) -> Result<RespValue> {
        let line = self.read_line_crlf()?;
        let (prefix, rest) = line
            .split_at_checked(1)
            .ok_or_else(|| OxEnvError::Network("empty RESP frame".into()))?;
        match prefix {
            "+" => Ok(RespValue::Simple(rest.to_string())),
            "-" => Ok(RespValue::Error(rest.to_string())),
            ":" => {
                let n = rest
                    .parse::<i64>()
                    .map_err(|e| OxEnvError::Network(format!("invalid RESP integer: {e}")))?;
                Ok(RespValue::Integer(n))
            }
            "$" => {
                let len = rest
                    .parse::<i64>()
                    .map_err(|e| OxEnvError::Network(format!("invalid RESP bulk length: {e}")))?;
                if len < 0 {
                    return Ok(RespValue::Bulk(None));
                }
                let ulen = len as usize;
                if ulen > MAX_RESP_BULK_BYTES {
                    return Err(OxEnvError::Process(
                        "Redis value exceeds 1 MB preview limit".into(),
                    ));
                }
                let mut data = vec![0u8; ulen];
                self.reader
                    .read_exact(&mut data)
                    .map_err(|e| OxEnvError::Network(format!("Redis bulk read error: {e}")))?;
                let mut crlf = [0u8; 2];
                self.reader
                    .read_exact(&mut crlf)
                    .map_err(|e| OxEnvError::Network(format!("Redis CRLF read error: {e}")))?;
                Ok(RespValue::Bulk(Some(data)))
            }
            "*" => {
                let len = rest
                    .parse::<i64>()
                    .map_err(|e| OxEnvError::Network(format!("invalid RESP array length: {e}")))?;
                if len < 0 {
                    return Ok(RespValue::Array(None));
                }
                let ulen = (len as usize).min(MAX_RESP_ARRAY_LEN);
                let mut items = Vec::with_capacity(ulen);
                for _ in 0..ulen {
                    items.push(self.read_value()?);
                }
                Ok(RespValue::Array(Some(items)))
            }
            other => Err(OxEnvError::Network(format!(
                "unsupported RESP prefix '{other}'"
            ))),
        }
    }
}

/// Inspect Redis server version, memory usage, client count, and current DB key count.
pub fn redis_server_info(conn: &RedisConnection) -> Result<RedisServerInfo> {
    let mut client = RedisClient::connect(conn)?;
    let info_raw = client.call(&["INFO"])?.as_lossy_string();
    let mut version = None;
    let mut used_memory_human = None;
    let mut connected_clients = None;
    for line in info_raw.lines() {
        if let Some(v) = line.strip_prefix("redis_version:") {
            version = Some(v.trim().to_string());
        } else if let Some(v) = line.strip_prefix("used_memory_human:") {
            used_memory_human = Some(v.trim().to_string());
        } else if let Some(v) = line.strip_prefix("connected_clients:") {
            connected_clients = Some(v.trim().to_string());
        }
    }
    let db_size = match client.call(&["DBSIZE"])? {
        RespValue::Integer(n) if n >= 0 => n as u64,
        _ => 0,
    };
    Ok(RedisServerInfo {
        version,
        used_memory_human,
        connected_clients,
        db_size,
    })
}

/// Safely list Redis keys matching `pattern` using non-blocking `SCAN` (never `KEYS *`).
pub fn redis_scan_keys(
    conn: &RedisConnection,
    pattern: &str,
    limit: usize,
) -> Result<Vec<RedisKeySummary>> {
    let mut client = RedisClient::connect(conn)?;
    let pat = if pattern.trim().is_empty() {
        "*"
    } else {
        pattern.trim()
    };
    let cap = limit.clamp(1, 200);
    let mut cursor = "0".to_string();
    let mut keys: Vec<String> = Vec::new();

    for _ in 0..10 {
        let resp = client.call(&["SCAN", &cursor, "MATCH", pat, "COUNT", "100"])?;
        let RespValue::Array(Some(parts)) = resp else {
            break;
        };
        if parts.len() < 2 {
            break;
        }
        cursor = parts[0].as_lossy_string();
        if let RespValue::Array(Some(batch)) = &parts[1] {
            for item in batch {
                let k = item.as_lossy_string();
                if !keys.contains(&k) {
                    keys.push(k);
                    if keys.len() >= cap {
                        break;
                    }
                }
            }
        }
        if cursor == "0" || keys.len() >= cap {
            break;
        }
    }

    keys.sort();
    let mut summaries = Vec::with_capacity(keys.len());
    for key in keys {
        let key_type = client
            .call(&["TYPE", &key])
            .map(|r| r.as_lossy_string())
            .unwrap_or_else(|_| "unknown".to_string());
        let ttl = match client.call(&["TTL", &key]) {
            Ok(RespValue::Integer(n)) => n,
            _ => -1,
        };
        summaries.push(RedisKeySummary { key, key_type, ttl });
    }
    Ok(summaries)
}

/// Read a single Redis key's value across `string`, `hash`, `list`, `set`, and `zset`.
pub fn redis_get_key(conn: &RedisConnection, key: &str) -> Result<RedisKeyDetail> {
    let mut client = RedisClient::connect(conn)?;
    let key_type = client.call(&["TYPE", key])?.as_lossy_string();
    let ttl = match client.call(&["TTL", key])? {
        RespValue::Integer(n) => n,
        _ => -1,
    };
    let value = match key_type.as_str() {
        "string" => client.call(&["GET", key])?.to_json(),
        "list" => client.call(&["LRANGE", key, "0", "199"])?.to_json(),
        "set" => client.call(&["SMEMBERS", key])?.to_json(),
        "zset" => {
            let raw = client.call(&["ZRANGE", key, "0", "199", "WITHSCORES"])?;
            let mut pairs = Vec::new();
            if let RespValue::Array(Some(items)) = raw {
                for chunk in items.chunks(2) {
                    if chunk.len() == 2 {
                        pairs.push(serde_json::json!({
                            "member": chunk[0].as_lossy_string(),
                            "score": chunk[1].as_lossy_string(),
                        }));
                    }
                }
            }
            serde_json::Value::Array(pairs)
        }
        "hash" => {
            let raw = client.call(&["HGETALL", key])?;
            let mut map = serde_json::Map::new();
            if let RespValue::Array(Some(items)) = raw {
                for chunk in items.chunks(2) {
                    if chunk.len() == 2 {
                        map.insert(chunk[0].as_lossy_string(), chunk[1].to_json());
                    }
                }
            }
            serde_json::Value::Object(map)
        }
        "none" => return Err(OxEnvError::Process(format!("key '{key}' does not exist"))),
        other => serde_json::json!({ "unsupported_type": other }),
    };

    Ok(RedisKeyDetail {
        key: key.to_string(),
        key_type,
        ttl,
        value,
    })
}

/// Create or update a Redis string key with an optional TTL in seconds.
pub fn redis_set_string(
    conn: &RedisConnection,
    key: &str,
    value: &str,
    ttl_seconds: Option<u64>,
) -> Result<()> {
    if key.is_empty() {
        return Err(OxEnvError::InvalidPath(
            "Redis key must not be empty".into(),
        ));
    }
    let mut client = RedisClient::connect(conn)?;
    if let Some(ttl) = ttl_seconds
        && ttl > 0
    {
        let ttl_str = ttl.to_string();
        client.call(&["SET", key, value, "EX", &ttl_str])?;
    } else {
        client.call(&["SET", key, value])?;
    }
    Ok(())
}

/// Delete a single Redis key.
pub fn redis_delete_key(conn: &RedisConnection, key: &str) -> Result<bool> {
    let mut client = RedisClient::connect(conn)?;
    match client.call(&["DEL", key])? {
        RespValue::Integer(n) => Ok(n > 0),
        _ => Ok(false),
    }
}

/// Execute a whitespace-separated Redis command (supports quoted strings).
pub fn redis_exec_command(conn: &RedisConnection, command: &str) -> Result<String> {
    let tokens = split_command_args(command);
    if tokens.is_empty() {
        return Err(OxEnvError::InvalidPath("Redis command is empty".into()));
    }
    let refs: Vec<&str> = tokens.iter().map(String::as_str).collect();
    let mut client = RedisClient::connect(conn)?;
    let resp = client.call(&refs)?;
    Ok(resp.as_lossy_string())
}

fn split_command_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut escape = false;

    for ch in input.trim().chars() {
        if escape {
            current.push(ch);
            escape = false;
            continue;
        }
        if ch == '\\' {
            escape = true;
            continue;
        }
        if let Some(q) = quote {
            if ch == q {
                quote = None;
            } else {
                current.push(ch);
            }
            continue;
        }
        if ch == '"' || ch == '\'' {
            quote = Some(ch);
        } else if ch.is_whitespace() {
            if !current.is_empty() {
                args.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;
    use std::thread;

    use super::*;

    #[test]
    fn validates_sql_identifiers_strictly() {
        assert!(validate_sql_identifier("app_db").is_ok());
        assert!(validate_sql_identifier("my-dev-db").is_ok());
        assert!(validate_sql_identifier("bad; DROP TABLE x").is_err());
        assert!(validate_sql_identifier("1leading_digit").is_err());
        assert!(validate_sql_identifier("").is_err());
    }

    #[test]
    fn splits_redis_command_with_quotes() {
        let args = split_command_args("SET \"user:1\" \"hello world\" EX 60");
        assert_eq!(args, vec!["SET", "user:1", "hello world", "EX", "60"]);
    }

    #[test]
    fn communicates_with_loopback_resp2_redis() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let port = listener.local_addr().expect("addr").port();
        let server = thread::spawn(move || {
            let (stream, _) = listener.accept().expect("accept");
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            // Drain incoming command array and reply with `+PONG`
            reader.read_line(&mut line).expect("read *");
            let count: usize = line.trim().trim_start_matches('*').parse().unwrap();
            for _ in 0..count {
                line.clear();
                reader.read_line(&mut line).expect("read $");
                let len: usize = line.trim().trim_start_matches('$').parse().unwrap();
                let mut buf = vec![0u8; len + 2];
                reader.read_exact(&mut buf).expect("read arg");
            }
            reader
                .get_mut()
                .write_all(b"+PONG\r\n")
                .expect("write pong");
        });

        let conn = RedisConnection {
            host: "127.0.0.1".into(),
            port,
            password: String::new(),
            db: 0,
        };
        let out = redis_exec_command(&conn, "PING").expect("ping");
        assert_eq!(out, "PONG");
        server.join().expect("server");
    }
}
