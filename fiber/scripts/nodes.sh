#!/usr/bin/env bash
# Truce Fiber testnet nodes: start | stop | restart | status | logs [name] [lines]
# Usage: scripts/nodes.sh start [name...]   (no names = all five)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ALL=(organizer hub fan1 fan2 fan3)
FNN="$ROOT/bin/fnn"
PASS_FILE="$ROOT/.secrets/password"
rpc_port() { python3 -I -c "import json,sys;print([n['rpc'] for n in json.load(open(sys.argv[1])) if n['name']==sys.argv[2]][0])" "$ROOT/nodes.json" "$1"; }
pid_of() { local f="$ROOT/nodes/$1/fnn.pid"; [[ -f "$f" ]] && cat "$f" || true; }
alive() { local p; p="$(pid_of "$1")"; [[ -n "$p" ]] && kill -0 "$p" 2>/dev/null; }

proxy_start() {
  local f="$ROOT/runs/ckb-proxy.pid"; mkdir -p "$ROOT/runs"
  if [[ -f "$f" ]] && kill -0 "$(cat "$f")" 2>/dev/null; then return; fi
  nohup node "$ROOT/scripts/ckb-proxy.mjs" >>"$ROOT/runs/ckb-proxy.log" 2>&1 & echo $! >"$f"
  for _ in $(seq 1 20); do curl -s -m 1 -o /dev/null http://127.0.0.1:8114 -d '{}' && break; sleep 0.25; done
  echo "ckb-proxy started (pid $(cat "$f"), 127.0.0.1:8114)"
}
proxy_stop() { local f="$ROOT/runs/ckb-proxy.pid"; [[ -f "$f" ]] && kill "$(cat "$f")" 2>/dev/null; rm -f "$f"; echo "ckb-proxy stopped"; }

start() {
  local n="$1" d="$ROOT/nodes/$1"
  proxy_start
  if alive "$n"; then echo "$n already running (pid $(pid_of "$n"))"; return; fi
  [[ -f "$d/config.yml" ]] || { echo "missing $d/config.yml (run scripts/gen-configs.py)"; exit 1; }
  # exec => the recorded PID is fnn itself (not a wrapper subshell)
  ( cd "$d" && exec env FIBER_SECRET_KEY_PASSWORD="$(cat "$PASS_FILE")" RUST_LOG="${RUST_LOG:-info}" \
      nohup "$FNN" -c "$d/config.yml" -d "$d" >>"$d/fnn.log" 2>&1 ) &
  echo $! >"$d/fnn.pid"; sleep 0.3
  echo "$n started (pid $(pid_of "$n"), rpc 127.0.0.1:$(rpc_port "$n"))"
}

stop() {
  local n="$1" p; p="$(pid_of "$n")"
  if [[ -z "$p" ]] || ! kill -0 "$p" 2>/dev/null; then echo "$n not running"; rm -f "$ROOT/nodes/$n/fnn.pid"; return; fi
  kill "$p"; for _ in $(seq 1 30); do kill -0 "$p" 2>/dev/null || break; sleep 0.5; done
  kill -0 "$p" 2>/dev/null && { echo "$n did not exit, SIGKILL"; kill -9 "$p"; }
  rm -f "$ROOT/nodes/$n/fnn.pid"; echo "$n stopped"
}

status() {
  local n="$1" port; port="$(rpc_port "$n")"
  if alive "$n"; then
    local info
    info="$(curl -s -m 5 -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' "http://127.0.0.1:$port" || true)"
    python3 -I "$ROOT/scripts/_status.py" "$n" "$(pid_of "$n")" "$port" "$info"
  else
    printf '%-10s down\n' "$n"
  fi
}

cmd="${1:-status}"; shift || true
names=("$@"); [[ ${#names[@]} -eq 0 ]] && names=("${ALL[@]}")
case "$cmd" in
  start)   for n in "${names[@]}"; do start "$n"; done ;;
  stop)    for n in "${names[@]}"; do stop "$n"; done; [[ $# -eq 0 ]] && proxy_stop ;;
  restart) for n in "${names[@]}"; do stop "$n"; start "$n"; done ;;
  status)  f="$ROOT/runs/ckb-proxy.pid"; if [[ -f "$f" ]] && kill -0 "$(cat "$f")" 2>/dev/null; then echo "ckb-proxy  up  pid $(cat "$f")"; else echo "ckb-proxy  down"; fi
           for n in "${names[@]}"; do status "$n"; done ;;
  logs)    n="${names[0]}"; [[ ${#names[@]} -eq ${#ALL[@]} ]] && n=hub; tail -n "${LINES_N:-60}" "$ROOT/nodes/$n/fnn.log" ;;
  *) echo "usage: $0 start|stop|restart|status|logs [name...]"; exit 1 ;;
esac
