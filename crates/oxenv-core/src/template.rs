use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::config::OxEnvPaths;
use crate::detector::find_binary;
use crate::error::{OxEnvError, Result};
use crate::proxy::{SiteRecord, sync_proxy_configs};

/// Structured view of a daemon's primary managed configuration file.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServiceConfigFile {
    pub service_id: String,
    pub path: Option<String>,
    pub supported: bool,
    pub content: String,
}

/// Return the strictly allowlisted primary configuration file path for a supported service.
pub fn primary_config_path(paths: &OxEnvPaths, service_id: &str) -> Option<PathBuf> {
    let cfg_dir = paths.service_config_dir(service_id);
    match service_id {
        "caddy" => Some(cfg_dir.join("Caddyfile")),
        "nginx" => Some(cfg_dir.join("nginx.conf")),
        "redis" => Some(cfg_dir.join("redis.conf")),
        "mysql" | "mariadb" => Some(cfg_dir.join("my.cnf")),
        "mongodb" => Some(cfg_dir.join("mongod.conf")),
        _ => None,
    }
}

/// Read a service's primary managed configuration file, generating the default template if absent.
pub fn read_service_config(
    paths: &OxEnvPaths,
    service_id: &str,
    sites: &[SiteRecord],
) -> Result<ServiceConfigFile> {
    let Some(path) = primary_config_path(paths, service_id) else {
        return Ok(ServiceConfigFile {
            service_id: service_id.to_string(),
            path: None,
            supported: false,
            content: String::new(),
        });
    };
    if !path.is_file() {
        let _ = prepare_service_launch(paths, service_id, sites)?;
    }
    let content = std::fs::read_to_string(&path).unwrap_or_default();
    Ok(ServiceConfigFile {
        service_id: service_id.to_string(),
        path: Some(path.display().to_string()),
        supported: true,
        content,
    })
}

/// Overwrite a service's allowlisted primary configuration file.
pub fn save_service_config(
    paths: &OxEnvPaths,
    service_id: &str,
    content: &str,
) -> Result<ServiceConfigFile> {
    let Some(path) = primary_config_path(paths, service_id) else {
        return Err(OxEnvError::Process(format!(
            "service '{service_id}' does not have an editable configuration template"
        )));
    };
    if let Some(parent) = path.parent() {
        ensure_dir(parent)?;
    }
    write_file(&path, content)?;
    Ok(ServiceConfigFile {
        service_id: service_id.to_string(),
        path: Some(path.display().to_string()),
        supported: true,
        content: content.to_string(),
    })
}

/// Restore a service's primary configuration file to its default OxEnv template.
pub fn reset_service_config(
    paths: &OxEnvPaths,
    service_id: &str,
    sites: &[SiteRecord],
) -> Result<ServiceConfigFile> {
    let Some(path) = primary_config_path(paths, service_id) else {
        return Err(OxEnvError::Process(format!(
            "service '{service_id}' does not have an editable configuration template"
        )));
    };
    if path.exists() {
        std::fs::remove_file(&path).map_err(|source| OxEnvError::Io {
            path: path.display().to_string(),
            source,
        })?;
    }
    read_service_config(paths, service_id, sites)
}

/// Concrete launch command, arguments, and prepared config/data paths for a daemon service.
#[derive(Debug, Clone)]
pub struct ServiceLaunchPlan {
    pub args: Vec<String>,
    pub working_dir: Option<PathBuf>,
    pub config_file: Option<PathBuf>,
    pub data_dir: Option<PathBuf>,
}

/// Prepare default config/data files and arguments for a managed daemon when no `--cmd` override is used.
pub fn prepare_service_launch(
    paths: &OxEnvPaths,
    service_id: &str,
    sites: &[SiteRecord],
) -> Result<ServiceLaunchPlan> {
    match service_id {
        "caddy" => {
            let cfg_dir = paths.service_config_dir("caddy");
            ensure_dir(&cfg_dir)?;
            let caddyfile = cfg_dir.join("Caddyfile");
            if !caddyfile.exists() {
                sync_proxy_configs(paths, sites)?;
            }
            Ok(ServiceLaunchPlan {
                args: vec![
                    "run".into(),
                    "--config".into(),
                    caddyfile.display().to_string(),
                ],
                working_dir: Some(cfg_dir),
                config_file: Some(caddyfile),
                data_dir: None,
            })
        }
        "nginx" => {
            let cfg_dir = paths.service_config_dir("nginx");
            ensure_dir(&cfg_dir)?;
            let include_conf = cfg_dir.join("oxenv.conf");
            if !include_conf.exists() {
                sync_proxy_configs(paths, sites)?;
            }
            let main_conf = cfg_dir.join("nginx.conf");
            if !main_conf.exists() {
                let content = render_base_nginx_conf(paths, &include_conf);
                write_file(&main_conf, &content)?;
            }
            ensure_dir(&paths.logs_dir)?;
            ensure_dir(&paths.run_dir)?;
            Ok(ServiceLaunchPlan {
                args: vec![
                    "-p".into(),
                    cfg_dir.display().to_string(),
                    "-c".into(),
                    main_conf.display().to_string(),
                    "-g".into(),
                    "daemon off;".into(),
                ],
                working_dir: Some(cfg_dir),
                config_file: Some(main_conf),
                data_dir: None,
            })
        }
        "redis" => {
            let cfg_dir = paths.service_config_dir("redis");
            let data_dir = paths.service_data_dir("redis", "default");
            ensure_dir(&cfg_dir)?;
            ensure_dir(&data_dir)?;
            let conf = cfg_dir.join("redis.conf");
            if !conf.exists() {
                let content = format!(
                    "# Generated by OxEnv\nbind 127.0.0.1\nport 6379\ndir \"{}\"\ndaemonize no\n",
                    data_dir.display().to_string().replace('\\', "/")
                );
                write_file(&conf, &content)?;
            }
            Ok(ServiceLaunchPlan {
                args: vec![conf.display().to_string()],
                working_dir: Some(data_dir.clone()),
                config_file: Some(conf),
                data_dir: Some(data_dir),
            })
        }
        "mailpit" => Ok(ServiceLaunchPlan {
            args: vec![
                "--smtp".into(),
                "127.0.0.1:1025".into(),
                "--listen".into(),
                "127.0.0.1:8025".into(),
            ],
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
        "apache" => Ok(ServiceLaunchPlan {
            args: vec!["-DFOREGROUND".into()],
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
        "memcached" => Ok(ServiceLaunchPlan {
            args: vec!["-l".into(), "127.0.0.1".into(), "-p".into(), "11211".into()],
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
        "http_server" => Ok(ServiceLaunchPlan {
            args: vec!["-p".into(), "8080".into()],
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
        "tomcat" => Ok(ServiceLaunchPlan {
            args: vec!["run".into()],
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
        "postgres" => {
            let data_dir = paths.service_data_dir("postgres", "default");
            if !data_dir.join("PG_VERSION").is_file() {
                return Err(OxEnvError::Process(format!(
                    "PostgreSQL data directory '{}' is not initialized. Run `initdb -D \"{}\"` or pass `--cmd` override.",
                    data_dir.display(),
                    data_dir.display()
                )));
            }
            Ok(ServiceLaunchPlan {
                args: vec!["-D".into(), data_dir.display().to_string()],
                working_dir: Some(data_dir.clone()),
                config_file: None,
                data_dir: Some(data_dir),
            })
        }
        "mysql" | "mariadb" => {
            let cfg_dir = paths.service_config_dir(service_id);
            let data_dir = paths.service_data_dir(service_id, "default");
            ensure_dir(&cfg_dir)?;
            ensure_dir(&data_dir)?;
            let conf = cfg_dir.join("my.cnf");
            if !conf.exists() {
                let data_str = data_dir.display().to_string().replace('\\', "/");
                let content = format!(
                    "# Generated by OxEnv\n[mysqld]\nbind-address=127.0.0.1\nport=3306\ndatadir={data_str}\n"
                );
                write_file(&conf, &content)?;
            }
            Ok(ServiceLaunchPlan {
                args: vec![format!("--defaults-file={}", conf.display())],
                working_dir: Some(data_dir.clone()),
                config_file: Some(conf),
                data_dir: Some(data_dir),
            })
        }
        "mongodb" => {
            let cfg_dir = paths.service_config_dir("mongodb");
            let data_dir = paths.service_data_dir("mongodb", "default");
            ensure_dir(&cfg_dir)?;
            ensure_dir(&data_dir)?;
            let conf = cfg_dir.join("mongod.conf");
            if !conf.exists() {
                let data_str = data_dir.display().to_string().replace('\\', "/");
                let content = format!(
                    "# Generated by OxEnv\nstorage:\n  dbPath: \"{data_str}\"\nnet:\n  bindIp: 127.0.0.1\n  port: 27017\n"
                );
                write_file(&conf, &content)?;
            }
            Ok(ServiceLaunchPlan {
                args: vec!["--config".into(), conf.display().to_string()],
                working_dir: Some(data_dir.clone()),
                config_file: Some(conf),
                data_dir: Some(data_dir),
            })
        }
        "rabbitmq" => {
            let data_dir = paths.service_data_dir("rabbitmq", "default");
            ensure_dir(&data_dir)?;
            Ok(ServiceLaunchPlan {
                args: Vec::new(),
                working_dir: Some(data_dir.clone()),
                config_file: None,
                data_dir: Some(data_dir),
            })
        }
        _ => Ok(ServiceLaunchPlan {
            args: Vec::new(),
            working_dir: None,
            config_file: None,
            data_dir: None,
        }),
    }
}

/// Render a minimal self-contained `nginx.conf` that includes OxEnv's managed `oxenv.conf`.
pub fn render_base_nginx_conf(paths: &OxEnvPaths, include_conf: &Path) -> String {
    let pid = paths
        .pid_file("nginx")
        .display()
        .to_string()
        .replace('\\', "/");
    let err_log = paths
        .log_file("nginx")
        .display()
        .to_string()
        .replace('\\', "/");
    let inc = include_conf.display().to_string().replace('\\', "/");
    format!(
        "# Generated by OxEnv\n\
worker_processes 1;\n\
pid \"{pid}\";\n\
error_log \"{err_log}\";\n\
\n\
events {{\n\
  worker_connections 1024;\n\
}}\n\
\n\
http {{\n\
  default_type application/octet-stream;\n\
  sendfile on;\n\
  keepalive_timeout 65;\n\
  include \"{inc}\";\n\
}}\n"
    )
}

/// Initialize an isolated UTF-8 PostgreSQL cluster under `OXENV_HOME/data/postgres/<instance>`.
pub fn init_postgres_data_dir(paths: &OxEnvPaths, instance: &str) -> Result<PathBuf> {
    init_postgres_data_dir_with_auth(paths, instance, "postgres", "")
}

/// Initialize an isolated UTF-8 PostgreSQL cluster with a custom superuser and optional password
/// (passed via a temporary `--pwfile` that is removed immediately after `initdb` returns).
pub fn init_postgres_data_dir_with_auth(
    paths: &OxEnvPaths,
    instance: &str,
    username: &str,
    password: &str,
) -> Result<PathBuf> {
    let user = crate::db::validate_sql_identifier(username)?;
    let data_dir = paths.service_data_dir("postgres", instance);
    if data_dir.join("PG_VERSION").is_file() {
        return Ok(data_dir);
    }
    let initdb = crate::db::resolve_service_tool(paths, "postgres", None, &["initdb"])
        .or_else(|| find_binary(&["initdb"]))
        .ok_or_else(|| OxEnvError::ServiceNotInstalled("initdb".into()))?;
    ensure_dir(&data_dir)?;

    let mut pw_file: Option<PathBuf> = None;
    let mut cmd = Command::new(initdb);
    cmd.args([
        "-D",
        &data_dir.display().to_string(),
        "-U",
        &user,
        "--encoding=UTF8",
        "--locale=C",
    ]);
    if !password.is_empty() {
        let tmp_dir = paths.cache_dir.join("tmp");
        ensure_dir(&tmp_dir)?;
        let tmp = tmp_dir.join(format!("oxenv-pg-pw-{}.txt", uuid::Uuid::new_v4()));
        write_file(&tmp, password)?;
        cmd.args(["--auth=scram-sha-256", "--pwfile"]);
        cmd.arg(&tmp);
        pw_file = Some(tmp);
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd
        .output()
        .map_err(|e| OxEnvError::Process(format!("failed to execute initdb: {e}")));

    if let Some(tmp) = pw_file {
        let _ = std::fs::remove_file(tmp);
    }

    let output = output?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(OxEnvError::Process(format!(
            "initdb failed: {}",
            stderr.trim()
        )));
    }

    Ok(data_dir)
}

fn ensure_dir(dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dir).map_err(|source| OxEnvError::Io {
        path: dir.display().to_string(),
        source,
    })
}

fn write_file(path: &Path, content: &str) -> Result<()> {
    std::fs::write(path, content).map_err(|source| OxEnvError::Io {
        path: path.display().to_string(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prepares_caddy_nginx_and_redis_templates() {
        let temp = std::env::temp_dir().join(format!("oxenv-tpl-{}", uuid::Uuid::new_v4()));
        let paths = OxEnvPaths::from_root(temp.clone());
        paths.ensure_dirs().expect("dirs");

        let caddy = prepare_service_launch(&paths, "caddy", &[]).expect("caddy");
        assert!(caddy.config_file.as_ref().unwrap().is_file());
        assert_eq!(caddy.args[0], "run");

        let nginx = prepare_service_launch(&paths, "nginx", &[]).expect("nginx");
        let nginx_conf = std::fs::read_to_string(nginx.config_file.unwrap()).expect("read nginx");
        assert!(nginx_conf.contains("oxenv.conf"));

        let redis = prepare_service_launch(&paths, "redis", &[]).expect("redis");
        let redis_conf = std::fs::read_to_string(redis.config_file.unwrap()).expect("read redis");
        assert!(redis_conf.contains("port 6379"));

        let mailpit = prepare_service_launch(&paths, "mailpit", &[]).expect("mailpit");
        assert!(mailpit.args.contains(&"127.0.0.1:8025".to_string()));

        let pg_err = prepare_service_launch(&paths, "postgres", &[]).expect_err("uninit pg");
        assert!(pg_err.to_string().contains("initdb"));

        let mysql = prepare_service_launch(&paths, "mysql", &[]).expect("mysql");
        let my_cnf = std::fs::read_to_string(mysql.config_file.unwrap()).expect("read my.cnf");
        assert!(my_cnf.contains("bind-address=127.0.0.1"));

        let mariadb = prepare_service_launch(&paths, "mariadb", &[]).expect("mariadb");
        assert!(mariadb.config_file.as_ref().unwrap().is_file());

        let mongo = prepare_service_launch(&paths, "mongodb", &[]).expect("mongodb");
        let mongo_conf =
            std::fs::read_to_string(mongo.config_file.unwrap()).expect("read mongod.conf");
        assert!(mongo_conf.contains("27017"));

        let rabbit = prepare_service_launch(&paths, "rabbitmq", &[]).expect("rabbitmq");
        assert!(rabbit.data_dir.as_ref().unwrap().is_dir());

        let loaded = read_service_config(&paths, "nginx", &[]).expect("read nginx cfg");
        assert!(loaded.supported && loaded.content.contains("oxenv.conf"));
        let saved = save_service_config(&paths, "nginx", "# custom nginx\n").expect("save");
        assert_eq!(saved.content, "# custom nginx\n");
        let reset = reset_service_config(&paths, "nginx", &[]).expect("reset");
        assert!(reset.content.contains("oxenv.conf"));

        let unsupported = read_service_config(&paths, "node", &[]).expect("unsupported");
        assert!(!unsupported.supported);

        let _ = std::fs::remove_dir_all(&temp);
    }
}
