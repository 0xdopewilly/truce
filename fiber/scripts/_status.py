import json, sys
n, pid, port, raw = sys.argv[1:5]
try:
    r = json.loads(raw)["result"]
    h = lambda k: int(r[k], 16)
    print(f"{n:10} up  pid {pid:>7}  rpc {port}  pubkey {r['pubkey'][:16]}..  channels {h('channel_count')}  pending {h('pending_channel_count')}  peers {h('peers_count')}")
except Exception:
    print(f"{n:10} up  pid {pid:>7}  rpc {port}  (rpc not ready: {raw[:120]!r})")
