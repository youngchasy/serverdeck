use std::{collections::HashMap, io::Read};

use anyhow::{bail, Context, Result};
use chrono::{DateTime, NaiveDateTime, Utc};
use regex::Regex;
use ssh2::Session;
use uuid::Uuid;

use crate::models::{ActivityEvent, CommandResult, ServerMetrics, ServiceInfo};

const OUTPUT_LIMIT: u64 = 4 * 1024 * 1024;

const METRICS_SCRIPT: &str = r#"LC_ALL=C
read_cpu() {
  awk 'NR==1 { total=0; for(i=2;i<=NF;i++) total+=$i; print total, $5+$6 }' /proc/stat
}
read_net() {
  awk 'NR>2 { gsub(":", "", $1); rx+=$2; tx+=$10 } END { print rx+0, tx+0 }' /proc/net/dev
}
set -- $(read_cpu); total1=$1; idle1=$2
set -- $(read_net); rx1=$1; tx1=$2
sleep 0.25
set -- $(read_cpu); total2=$1; idle2=$2
set -- $(read_net); rx2=$1; tx2=$2
cpu=$(awk -v total="$((total2-total1))" -v idle="$((idle2-idle1))" 'BEGIN { if (total <= 0) print 0; else printf "%.2f", (total-idle)*100/total }')
mem_total=$(awk '/^MemTotal:/ { printf "%.0f", $2*1024 }' /proc/meminfo)
mem_available=$(awk '/^MemAvailable:/ { printf "%.0f", $2*1024 }' /proc/meminfo)
mem_used=$((mem_total-mem_available))
swap_total=$(awk '/^SwapTotal:/ { printf "%.0f", $2*1024 }' /proc/meminfo)
swap_free=$(awk '/^SwapFree:/ { printf "%.0f", $2*1024 }' /proc/meminfo)
swap_used=$((swap_total-swap_free))
set -- $(df -B1 -P / | awk 'NR==2 { print $3, $2 }'); disk_used=$1; disk_total=$2
set -- $(cat /proc/loadavg); load1=$1; load5=$2; load15=$3
uptime_seconds=$(awk '{ printf "%.0f", $1 }' /proc/uptime)
network_rx=$(( (rx2-rx1)*4 )); network_tx=$(( (tx2-tx1)*4 ))
process_count=$(ps -e --no-headers 2>/dev/null | wc -l | tr -d ' ')
cpu_cores=$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc 2>/dev/null || echo 1)
if command -v apt >/dev/null 2>&1; then
  pending_updates=$(timeout 8 apt list --upgradable 2>/dev/null | awk 'NR>1 { n++ } END { print n+0 }')
else
  pending_updates=0
fi
if [ -f /var/run/reboot-required ]; then reboot_required=true; else reboot_required=false; fi
os_name=$(awk -F= '/^PRETTY_NAME=/ { value=substr($0, index($0,"=")+1); gsub(/^"|"$/, "", value); print value }' /etc/os-release 2>/dev/null)
[ -n "$os_name" ] || os_name=$(uname -s)
printf 'hostname=%s\n' "$(hostname 2>/dev/null || echo unknown)"
printf 'os_name=%s\n' "$os_name"
printf 'kernel=%s\n' "$(uname -r)"
printf 'architecture=%s\n' "$(uname -m)"
printf 'cpu_percent=%s\n' "$cpu"
printf 'cpu_cores=%s\n' "$cpu_cores"
printf 'memory_used=%s\n' "$mem_used"
printf 'memory_total=%s\n' "$mem_total"
printf 'swap_used=%s\n' "$swap_used"
printf 'swap_total=%s\n' "$swap_total"
printf 'disk_used=%s\n' "$disk_used"
printf 'disk_total=%s\n' "$disk_total"
printf 'load1=%s\n' "$load1"
printf 'load5=%s\n' "$load5"
printf 'load15=%s\n' "$load15"
printf 'uptime_seconds=%s\n' "$uptime_seconds"
printf 'network_rx=%s\n' "$network_rx"
printf 'network_tx=%s\n' "$network_tx"
printf 'process_count=%s\n' "$process_count"
printf 'pending_updates=%s\n' "$pending_updates"
printf 'reboot_required=%s\n' "$reboot_required"
"#;

pub fn execute(session: &Session, command: &str) -> Result<CommandResult> {
    let mut channel = session
        .channel_session()
        .context("Не удалось открыть SSH-канал")?;
    channel
        .exec(command)
        .context("Сервер отклонил выполнение команды")?;

    let mut stdout_bytes = Vec::new();
    channel
        .by_ref()
        .take(OUTPUT_LIMIT)
        .read_to_end(&mut stdout_bytes)
        .context("Ошибка чтения stdout")?;
    let mut stderr_bytes = Vec::new();
    {
        let mut stderr = channel.stderr();
        stderr
            .by_ref()
            .take(OUTPUT_LIMIT)
            .read_to_end(&mut stderr_bytes)
            .context("Ошибка чтения stderr")?;
    }
    channel.wait_close().context("SSH-канал закрыт с ошибкой")?;
    let exit_status = channel.exit_status().unwrap_or(-1);

    Ok(CommandResult {
        stdout: String::from_utf8_lossy(&stdout_bytes).into_owned(),
        stderr: String::from_utf8_lossy(&stderr_bytes).into_owned(),
        exit_status,
    })
}

pub fn metrics(session: &Session) -> Result<ServerMetrics> {
    let result = execute(session, METRICS_SCRIPT)?;
    if result.exit_status != 0 {
        bail!("Не удалось собрать метрики: {}", result.stderr.trim());
    }
    let values: HashMap<&str, &str> = result
        .stdout
        .lines()
        .filter_map(|line| line.split_once('='))
        .collect();

    let text = |key: &str, fallback: &str| {
        values
            .get(key)
            .map(|value| value.trim().to_string())
            .unwrap_or_else(|| fallback.to_string())
    };
    let number = |key: &str| {
        values
            .get(key)
            .and_then(|value| value.trim().parse::<f64>().ok())
            .unwrap_or(0.0)
    };

    Ok(ServerMetrics {
        timestamp: Utc::now().timestamp_millis(),
        hostname: text("hostname", "unknown"),
        os_name: text("os_name", "Linux"),
        kernel: text("kernel", "unknown"),
        architecture: text("architecture", "unknown"),
        cpu_percent: number("cpu_percent"),
        cpu_cores: number("cpu_cores") as u32,
        memory_used: number("memory_used") as u64,
        memory_total: number("memory_total") as u64,
        swap_used: number("swap_used") as u64,
        swap_total: number("swap_total") as u64,
        disk_used: number("disk_used") as u64,
        disk_total: number("disk_total") as u64,
        load1: number("load1"),
        load5: number("load5"),
        load15: number("load15"),
        uptime_seconds: number("uptime_seconds") as u64,
        network_rx: number("network_rx") as u64,
        network_tx: number("network_tx") as u64,
        process_count: number("process_count") as u32,
        pending_updates: number("pending_updates") as u32,
        reboot_required: values
            .get("reboot_required")
            .map(|value| value.trim() == "true")
            .unwrap_or(false),
    })
}

pub fn activity(session: &Session, server_id: &str, since_hours: u32) -> Result<Vec<ActivityEvent>> {
    let hours = since_hours.clamp(1, 24 * 31);
    let command = format!(
        "LC_ALL=C; if command -v journalctl >/dev/null 2>&1; then {{ journalctl --no-pager -o short-iso --since '-{hours} hours' -n 500 -u ssh.service -u sshd.service -u fail2ban.service; journalctl --no-pager -o short-iso --since '-{hours} hours' -n 200 _COMM=sudo; }} 2>/dev/null | sort -u | tail -n 500; elif test -r /var/log/auth.log; then tail -n 500 /var/log/auth.log; fi"
    );
    let result = execute(session, &command)?;
    Ok(parse_activity(&result.stdout, server_id))
}

fn parse_activity(log: &str, server_id: &str) -> Vec<ActivityEvent> {
    let accepted = Regex::new(r"Accepted\s+(\S+)\s+for\s+(\S+)\s+from\s+([0-9A-Fa-f:.]+)\s+port\s+(\d+)").expect("valid regex");
    let failed = Regex::new(r"Failed\s+(\S+)\s+for\s+(?:invalid user\s+)?(\S+)\s+from\s+([0-9A-Fa-f:.]+)\s+port\s+(\d+)").expect("valid regex");
    let invalid = Regex::new(r"Invalid user\s+(\S+)\s+from\s+([0-9A-Fa-f:.]+)(?:\s+port\s+(\d+))?").expect("valid regex");
    let banned = Regex::new(r"(?:Ban|ban)\s+([0-9A-Fa-f:.]+)").expect("valid regex");
    let sudo = Regex::new(r"sudo(?:\[\d+\])?:\s+(\S+)\s+:.*COMMAND=(.+)$").expect("valid regex");

    let mut events = Vec::new();
    for line in log.lines().rev() {
        let timestamp = parse_log_timestamp(line);
        let event = if let Some(captures) = accepted.captures(line) {
            Some(ActivityEvent {
                id: Uuid::new_v4().to_string(),
                timestamp,
                kind: "success".to_string(),
                user: captures[2].to_string(),
                source_ip: Some(captures[3].to_string()),
                auth_method: Some(captures[1].to_string()),
                message: "Успешный SSH-вход".to_string(),
                server_id: server_id.to_string(),
                port: captures[4].parse().ok(),
            })
        } else if let Some(captures) = failed.captures(line) {
            let invalid_user = line.contains("invalid user");
            Some(ActivityEvent {
                id: Uuid::new_v4().to_string(),
                timestamp,
                kind: if invalid_user { "invalid-user" } else { "failure" }.to_string(),
                user: captures[2].to_string(),
                source_ip: Some(captures[3].to_string()),
                auth_method: Some(captures[1].to_string()),
                message: if invalid_user {
                    "Попытка входа несуществующего пользователя"
                } else {
                    "SSH-аутентификация отклонена"
                }
                .to_string(),
                server_id: server_id.to_string(),
                port: captures[4].parse().ok(),
            })
        } else if let Some(captures) = invalid.captures(line) {
            Some(ActivityEvent {
                id: Uuid::new_v4().to_string(),
                timestamp,
                kind: "invalid-user".to_string(),
                user: captures[1].to_string(),
                source_ip: Some(captures[2].to_string()),
                auth_method: None,
                message: "Попытка входа несуществующего пользователя".to_string(),
                server_id: server_id.to_string(),
                port: captures.get(3).and_then(|value| value.as_str().parse().ok()),
            })
        } else if let Some(captures) = banned.captures(line) {
            Some(ActivityEvent {
                id: Uuid::new_v4().to_string(),
                timestamp,
                kind: "blocked".to_string(),
                user: "unknown".to_string(),
                source_ip: Some(captures[1].to_string()),
                auth_method: None,
                message: "Адрес заблокирован fail2ban".to_string(),
                server_id: server_id.to_string(),
                port: None,
            })
        } else if let Some(captures) = sudo.captures(line) {
            Some(ActivityEvent {
                id: Uuid::new_v4().to_string(),
                timestamp,
                kind: "sudo".to_string(),
                user: captures[1].to_string(),
                source_ip: None,
                auth_method: None,
                message: format!("sudo: {}", captures[2].trim()),
                server_id: server_id.to_string(),
                port: None,
            })
        } else {
            None
        };
        if let Some(event) = event {
            events.push(event);
            if events.len() >= 300 {
                break;
            }
        }
    }
    events
}

fn parse_log_timestamp(line: &str) -> i64 {
    let token = line.split_whitespace().next().unwrap_or_default();
    if let Ok(value) = DateTime::parse_from_rfc3339(token) {
        return value.timestamp_millis();
    }
    for format in ["%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S%.f%z"] {
        if let Ok(value) = DateTime::parse_from_str(token, format) {
            return value.timestamp_millis();
        }
    }
    if let Ok(value) = NaiveDateTime::parse_from_str(token, "%Y-%m-%dT%H:%M:%S") {
        return value.and_utc().timestamp_millis();
    }
    Utc::now().timestamp_millis()
}

pub fn services(session: &Session) -> Result<Vec<ServiceInfo>> {
    let units = execute(
        session,
        "LC_ALL=C systemctl list-units --type=service --all --no-legend --no-pager --plain 2>/dev/null | head -n 300",
    )?;
    if units.exit_status != 0 {
        bail!("systemd недоступен: {}", units.stderr.trim());
    }
    let files = execute(
        session,
        "LC_ALL=C systemctl list-unit-files --type=service --no-legend --no-pager 2>/dev/null | head -n 500",
    )?;
    let enabled: HashMap<&str, bool> = files
        .stdout
        .lines()
        .filter_map(|line| {
            let mut fields = line.split_whitespace();
            Some((fields.next()?, matches!(fields.next()?, "enabled" | "enabled-runtime")))
        })
        .collect();

    let mut result = Vec::new();
    for line in units.stdout.lines() {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.len() < 5 {
            continue;
        }
        let active = fields[2];
        let sub_state = fields[3];
        let state = if active == "failed" || sub_state == "failed" {
            "failed"
        } else if active == "active" {
            if sub_state == "running" || sub_state == "exited" {
                "running"
            } else {
                "activating"
            }
        } else if active == "activating" {
            "activating"
        } else {
            "stopped"
        };
        result.push(ServiceInfo {
            name: fields[0].to_string(),
            description: fields[4..].join(" "),
            state: state.to_string(),
            sub_state: sub_state.to_string(),
            enabled: enabled.get(fields[0]).copied(),
        });
    }
    result.sort_by(|a, b| {
        let a_rank = if a.state == "failed" { 0 } else if a.state == "running" { 1 } else { 2 };
        let b_rank = if b.state == "failed" { 0 } else if b.state == "running" { 1 } else { 2 };
        a_rank.cmp(&b_rank).then_with(|| a.name.cmp(&b.name))
    });
    Ok(result)
}

pub fn service_action(session: &Session, service_name: &str, action: &str) -> Result<CommandResult> {
    let valid_name = Regex::new(r"^[A-Za-z0-9@_.:-]{1,128}$").expect("valid regex");
    if !valid_name.is_match(service_name) {
        bail!("Недопустимое имя службы");
    }
    if !matches!(action, "start" | "stop" | "restart") {
        bail!("Недопустимое действие со службой");
    }
    execute(
        session,
        &format!(
            "if [ \"$(id -u)\" -eq 0 ]; then systemctl {action} -- {service_name}; else sudo -n systemctl {action} -- {service_name}; fi"
        ),
    )
}
