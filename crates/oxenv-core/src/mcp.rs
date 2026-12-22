use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::OxEnvEngine;

pub const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

#[derive(Debug, Deserialize)]
struct JsonRpcRequest {
    #[allow(dead_code)]
    jsonrpc: String,
    #[serde(default)]
    id: Option<Value>,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Debug, Serialize)]
struct JsonRpcResponse {
    jsonrpc: &'static str,
    id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<JsonRpcError>,
}

#[derive(Debug, Serialize)]
struct JsonRpcError {
    code: i64,
    message: String,
}

impl JsonRpcResponse {
    fn ok(id: Value, result: Value) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: Some(result),
            error: None,
        }
    }

    fn err(id: Value, code: i64, message: impl Into<String>) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: None,
            error: Some(JsonRpcError {
                code,
                message: message.into(),
            }),
        }
    }
}

/// Run the OxEnv MCP server over line-delimited JSON-RPC stdio until EOF.
pub fn run_mcp_stdio<R: BufRead, W: Write>(
    engine: &OxEnvEngine,
    reader: R,
    mut writer: W,
) -> std::io::Result<()> {
    for line in reader.lines() {
        let line = line?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some(response) = handle_mcp_message(engine, trimmed) {
            let encoded = serde_json::to_string(&response)?;
            writeln!(writer, "{encoded}")?;
            writer.flush()?;
        }
    }
    Ok(())
}

/// Process a single JSON-RPC message string and return a response (if not a notification).
pub fn handle_mcp_message(engine: &OxEnvEngine, raw: &str) -> Option<Value> {
    let req: JsonRpcRequest = match serde_json::from_str(raw) {
        Ok(r) => r,
        Err(err) => {
            return Some(
                serde_json::to_value(JsonRpcResponse::err(
                    Value::Null,
                    -32700,
                    format!("parse error: {err}"),
                ))
                .expect("serialize error"),
            );
        }
    };

    // Notifications carry no `id` and expect no reply.
    let id = req.id?;

    let resp = match req.method.as_str() {
        "initialize" => JsonRpcResponse::ok(
            id,
            json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {}
                },
                "serverInfo": {
                    "name": "oxenv",
                    "version": env!("CARGO_PKG_VERSION")
                }
            }),
        ),
        "ping" => JsonRpcResponse::ok(id, json!({})),
        "tools/list" => JsonRpcResponse::ok(id, json!({ "tools": mcp_tool_definitions() })),
        "tools/call" => {
            let name = req
                .params
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default();
            let args = req
                .params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            JsonRpcResponse::ok(id, dispatch_tool_call(engine, name, &args))
        }
        other => JsonRpcResponse::err(id, -32601, format!("method not found: {other}")),
    };

    Some(serde_json::to_value(resp).expect("serialize response"))
}

/// Tool schema definitions exposed to MCP clients.
pub fn mcp_tool_definitions() -> Value {
    json!([
        {
            "name": "oxenv_doctor",
            "description": "Inspect host OS, memory, CPUs, OXENV_HOME, installed services, running daemons, and local version count.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "oxenv_list_services",
            "description": "List all catalog runtimes, web servers, databases, caches, and tools with status, origin (managed/external), port, PID, and version.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "oxenv_list_ports",
            "description": "Inspect listening status, PID, process name, and origin for default local development ports.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "oxenv_list_versions",
            "description": "List side-by-side runtime versions installed under OXENV_HOME/apps.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "service_id": { "type": "string", "description": "Optional service id filter (e.g. node, go)" }
                }
            }
        },
        {
            "name": "oxenv_list_sites",
            "description": "List configured local reverse proxy sites and TLS status.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false }
        },
        {
            "name": "oxenv_resolve_env",
            "description": "Resolve the nearest .oxenv.toml and active runtime PATH entries for a directory.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Directory path (defaults to current working directory)" }
                }
            }
        },
        {
            "name": "oxenv_service_logs",
            "description": "Return recent log lines for a managed service.",
            "inputSchema": {
                "type": "object",
                "required": ["service_id"],
                "properties": {
                    "service_id": { "type": "string" },
                    "lines": { "type": "integer", "minimum": 1, "maximum": 500, "default": 50 }
                }
            }
        },
        {
            "name": "oxenv_start_service",
            "description": "Start a managed daemon service using its PATH binary.",
            "inputSchema": {
                "type": "object",
                "required": ["service_id"],
                "properties": {
                    "service_id": { "type": "string" }
                }
            }
        },
        {
            "name": "oxenv_stop_service",
            "description": "Stop a daemon service managed by OxEnv (never terminates external processes).",
            "inputSchema": {
                "type": "object",
                "required": ["service_id"],
                "properties": {
                    "service_id": { "type": "string" }
                }
            }
        },
        {
            "name": "oxenv_restart_service",
            "description": "Restart a daemon service managed by OxEnv.",
            "inputSchema": {
                "type": "object",
                "required": ["service_id"],
                "properties": {
                    "service_id": { "type": "string" }
                }
            }
        }
    ])
}

fn dispatch_tool_call(engine: &OxEnvEngine, name: &str, args: &Value) -> Value {
    let result = match name {
        "oxenv_doctor" => engine
            .host_summary()
            .and_then(|v| Ok(serde_json::to_value(v)?)),
        "oxenv_list_services" => engine
            .list_services()
            .and_then(|v| Ok(serde_json::to_value(v)?)),
        "oxenv_list_ports" => engine
            .list_ports()
            .and_then(|v| Ok(serde_json::to_value(v)?)),
        "oxenv_list_versions" => {
            let service_id = args.get("service_id").and_then(Value::as_str);
            engine
                .list_versions(service_id)
                .and_then(|v| Ok(serde_json::to_value(v)?))
        }
        "oxenv_list_sites" => engine
            .list_sites()
            .and_then(|v| Ok(serde_json::to_value(v)?)),
        "oxenv_resolve_env" => {
            let target = args
                .get("path")
                .and_then(Value::as_str)
                .map(PathBuf::from)
                .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
            engine
                .resolve_env(&target)
                .and_then(|v| Ok(serde_json::to_value(v)?))
        }
        "oxenv_service_logs" => match args.get("service_id").and_then(Value::as_str) {
            Some(service_id) => {
                let lines = args
                    .get("lines")
                    .and_then(Value::as_u64)
                    .map(|n| n.clamp(1, 500) as usize)
                    .unwrap_or(50);
                engine
                    .service_logs(service_id, lines)
                    .and_then(|v| Ok(serde_json::to_value(v)?))
            }
            None => return tool_error("missing required argument 'service_id'"),
        },
        "oxenv_start_service" => match args.get("service_id").and_then(Value::as_str) {
            Some(service_id) => engine
                .start_service(service_id, None, Vec::new())
                .and_then(|v| Ok(serde_json::to_value(v)?)),
            None => return tool_error("missing required argument 'service_id'"),
        },
        "oxenv_stop_service" => match args.get("service_id").and_then(Value::as_str) {
            Some(service_id) => engine
                .stop_service(service_id)
                .map(|pid| json!({ "service_id": service_id, "stopped_pid": pid })),
            None => return tool_error("missing required argument 'service_id'"),
        },
        "oxenv_restart_service" => match args.get("service_id").and_then(Value::as_str) {
            Some(service_id) => engine
                .restart_service(service_id)
                .and_then(|v| Ok(serde_json::to_value(v)?)),
            None => return tool_error("missing required argument 'service_id'"),
        },
        other => return tool_error(&format!("unknown tool '{other}'")),
    };

    match result {
        Ok(val) => {
            let text = serde_json::to_string_pretty(&val).unwrap_or_else(|_| val.to_string());
            json!({
                "content": [{ "type": "text", "text": text }],
                "isError": false
            })
        }
        Err(err) => tool_error(&err.to_string()),
    }
}

fn tool_error(msg: &str) -> Value {
    json!({
        "content": [{ "type": "text", "text": msg }],
        "isError": true
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::OxEnvPaths;

    #[test]
    fn handles_mcp_initialize_list_and_call() {
        let temp = std::env::temp_dir().join(format!("oxenv-mcp-{}", uuid::Uuid::new_v4()));
        let engine = OxEnvEngine::with_paths(OxEnvPaths::from_root(temp.clone())).expect("engine");

        let init = handle_mcp_message(
            &engine,
            r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#,
        )
        .expect("init response");
        assert_eq!(init["result"]["protocolVersion"], MCP_PROTOCOL_VERSION);
        assert_eq!(init["result"]["serverInfo"]["name"], "oxenv");

        let notif = handle_mcp_message(
            &engine,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
        );
        assert!(notif.is_none());

        let list = handle_mcp_message(&engine, r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#)
            .expect("list response");
        let tools = list["result"]["tools"].as_array().expect("tools array");
        assert!(tools.iter().any(|t| t["name"] == "oxenv_doctor"));

        let call = handle_mcp_message(
            &engine,
            r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"oxenv_list_sites","arguments":{}}}"#,
        )
        .expect("call response");
        assert_eq!(call["result"]["isError"], false);

        let unknown = handle_mcp_message(
            &engine,
            r#"{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"nope","arguments":{}}}"#,
        )
        .expect("unknown response");
        assert_eq!(unknown["result"]["isError"], true);

        let _ = std::fs::remove_dir_all(&temp);
    }
}
