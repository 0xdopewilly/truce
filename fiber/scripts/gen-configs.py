#!/usr/bin/env python3
"""Render nodes/<name>/config.yml from config/testnet.base.yml + nodes.json (ports)."""
import json, re, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
base = (ROOT / "config/testnet.base.yml").read_text()
nodes = json.loads((ROOT / "nodes.json").read_text())
for n in nodes:
    c = base
    c = c.replace('listening_addr: "/ip4/0.0.0.0/tcp/8228"', f'listening_addr: "/ip4/127.0.0.1/tcp/{n["p2p"]}"')
    c = c.replace('# announced_node_name: "my-fiber-node"', f'announced_node_name: "truce-{n["name"]}"')
    c = c.replace("announce_listening_addr: true", "announce_listening_addr: false")
    c = c.replace('listening_addr: "127.0.0.1:8227"',
                  f'listening_addr: "127.0.0.1:{n["rpc"]}"\n  enabled_modules: [channel, graph, payment, info, invoice, peer, pubsub]')
    c = c.replace('rpc_url: "https://testnet.ckbapp.dev/"', 'rpc_url: "http://127.0.0.1:8114"  # scripts/ckb-proxy.mjs -> testnet.ckbapp.dev over IPv4')
    assert f'127.0.0.1:{n["rpc"]}' in c and "127.0.0.1:8114" in c and f'tcp/{n["p2p"]}' in c
    d = ROOT / "nodes" / n["name"]
    d.mkdir(parents=True, exist_ok=True)
    (d / "config.yml").write_text(c)
    print("wrote", d / "config.yml")
