#!/usr/bin/env bash
# Keeps the hosted Truce demo up: five Fiber nodes + CKB proxy, the Truce API, and a Cloudflare
# quick tunnel to it. Quick tunnel URLs change when the tunnel restarts, so when that happens this
# re-points the Vercel site (TRUCE_API) and redeploys it. Safe to run any time; cron runs it every 2 min.
#   ops/keepalive.sh          check and repair
#   ops/keepalive.sh status   print what is up
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN="$ROOT/ops/run"; mkdir -p "$RUN"
export PATH="$HOME/.local/opt/node/bin:$HOME/.local/share/pnpm/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
SITE="${TRUCE_SITE:-https://truce-ballot.vercel.app}"
API_LOCAL="http://127.0.0.1:8740"
# the lock fd is closed (9>&-) for every service started below, or they would hold it forever
exec 9>"$RUN/lock"; flock -n 9 || exit 0

log() { echo "$(date -u +%FT%TZ) $*" >>"$RUN/keepalive.log"; }
ok() { curl -sf -m "${2:-8}" -o /dev/null "$1/api/health"; }
# check a tunnel URL with an address from public DNS: the Windows resolver behind WSL caches
# "no such name" for minutes, so a fresh tunnel can look dead from here while the world can reach it
tok() {
  local h="${1#https://}" ip
  ip=$(curl -s -m 6 -H 'accept: application/dns-json' "https://1.1.1.1/dns-query?name=$h&type=A" | grep -oE '"data":"[0-9.]+"' | head -1 | cut -d'"' -f4)
  if [[ -n "$ip" ]]; then curl -sf -m "${2:-8}" --resolve "$h:443:$ip" -o /dev/null "$1/api/health"; else ok "$1" "${2:-8}"; fi
}
alive() { [[ -f "$RUN/$1.pid" ]] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }
# each service runs in its own session, so stopping it takes its whole process group
stop() { alive "$1" && kill -- "-$(cat "$RUN/$1.pid")" 2>/dev/null; rm -f "$RUN/$1.pid"; }
strikes() { local f="$RUN/$1.strikes" n; n=$(( $(cat "$f" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$f"; echo "$n"; }
clear_strikes() { rm -f "$RUN/$1.strikes"; }

if [[ "${1:-}" == "status" ]]; then
  "$ROOT/fiber/scripts/nodes.sh" status
  alive api && echo "api        up  pid $(cat "$RUN/api.pid")" || echo "api        not started by keepalive"
  ok "$API_LOCAL" 4 && echo "api health ok" || echo "api health FAIL"
  alive tunnel && echo "tunnel     up  pid $(cat "$RUN/tunnel.pid")  $(cat "$RUN/tunnel.url" 2>/dev/null)" || echo "tunnel     down"
  echo "deployed   $(cat "$RUN/deployed.url" 2>/dev/null || echo none)"
  ok "$SITE" 15 && echo "site api   ok" || echo "site api   FAIL"
  exit 0
fi

# 1. Fiber nodes and the CKB proxy (nodes.sh skips the ones already running)
"$ROOT/fiber/scripts/nodes.sh" start >>"$RUN/nodes.log" 2>&1 9>&- || log "nodes.sh start failed"

# 2. API: restart after two failed checks in a row
if ok "$API_LOCAL" 6; then clear_strikes api
elif [[ $(strikes api) -ge 2 ]] || ! ss -ltn | grep -q ':8740 '; then
  log "api down, (re)starting"; stop api
  # a hung API can outlive stop(): free the port before starting a new one, or the new one dies on EADDRINUSE
  for _ in $(seq 1 15); do ss -ltn | grep -q '127.0.0.1:8740 ' || break; sleep 1; done
  if ss -ltnp 2>/dev/null | grep -q '127.0.0.1:8740 '; then
    pid=$(ss -ltnp 2>/dev/null | grep '127.0.0.1:8740 ' | grep -oE 'pid=[0-9]+' | head -n 1 | cut -d= -f2)
    [[ -n "$pid" ]] && { log "port 8740 still held by pid $pid, killing it"; kill -KILL "$pid" 2>/dev/null; sleep 1; }
  fi
  ( cd "$ROOT/server" || exit 1; ROLL_MS="${ROLL_MS:-180000}" setsid nohup node_modules/.bin/tsx src/server.ts >>"$RUN/api.log" 2>&1 9>&- & echo $! >"$RUN/api.pid" )
  for _ in $(seq 1 40); do ok "$API_LOCAL" 2 && break; sleep 1; done
  clear_strikes api
fi

# 3. Tunnel: restart if the process died or its URL failed three checks in a row
url="$(cat "$RUN/tunnel.url" 2>/dev/null || true)"
if alive tunnel && [[ -n "$url" ]] && tok "$url" 12; then clear_strikes tunnel
elif ! alive tunnel || [[ -z "$url" ]] || [[ $(strikes tunnel) -ge 3 ]]; then
  log "tunnel down, (re)starting"; stop tunnel; : >"$RUN/tunnel.log"
  setsid nohup cloudflared tunnel --no-autoupdate --url "$API_LOCAL" >>"$RUN/tunnel.log" 2>&1 9>&- & echo $! >"$RUN/tunnel.pid"
  url=""
  for _ in $(seq 1 30); do url="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$RUN/tunnel.log" | grep -v '^https://api\.' | head -1)"; [[ -n "$url" ]] && break; sleep 1; done
  if [[ -z "$url" ]]; then log "tunnel gave no URL"; exit 1; fi
  # a quick tunnel can register but never get its DNS name; drop it so the next run asks for another
  up=""; for _ in $(seq 1 60); do tok "$url" 5 && { up=1; break; }; sleep 2; done
  if [[ -z "$up" ]]; then log "tunnel $url never became reachable, dropping it"; stop tunnel; rm -f "$RUN/tunnel.url"; exit 1; fi
  echo "$url" >"$RUN/tunnel.url"; clear_strikes tunnel; log "tunnel up at $url"
fi

# 4. Site: redeploy whenever it points somewhere other than the live tunnel
url="$(cat "$RUN/tunnel.url" 2>/dev/null || true)"
if [[ -n "$url" && "$url" != "$(cat "$RUN/deployed.url" 2>/dev/null)" ]] && tok "$url" 12; then
  log "re-pointing $SITE at $url"
  cd "$ROOT/web" || exit 1
  vercel env rm TRUCE_API production --yes >>"$RUN/deploy.log" 2>&1
  if printf '%s' "$url" | vercel env add TRUCE_API production >>"$RUN/deploy.log" 2>&1 && vercel --prod --yes >>"$RUN/deploy.log" 2>&1; then
    echo "$url" >"$RUN/deployed.url"; log "deployed"
  else
    log "deploy failed (see deploy.log)"
  fi
fi
