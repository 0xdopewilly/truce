// IPv4-only forwarder for the CKB testnet JSON-RPC.
// Why: WSL has no IPv6 route, and fnn's HTTP client sometimes picks the AAAA record of
// testnet.ckbapp.dev and fails with "Network is unreachable (os error 101)" (no fallback).
// fnn nodes point ckb.rpc_url at http://127.0.0.1:8114 and this forwards over IPv4 with failover.
import http from "node:http";
import https from "node:https";

const PORT = Number(process.env.CKB_PROXY_PORT ?? 8114);
const UPSTREAMS = (process.env.CKB_UPSTREAMS ?? "https://testnet.ckbapp.dev/,https://testnet.ckb.dev/rpc").split(",");
const agent = new https.Agent({ keepAlive: true, family: 4, maxSockets: 64 });
let calls = 0, fails = 0;

function forward(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({ hostname: u.hostname, path: u.pathname, method: "POST", agent, family: 4, timeout: 30_000,
      headers: { "content-type": "application/json", "content-length": body.length } }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c));
      res.on("end", () => (res.statusCode >= 500 || res.statusCode === 429) ? reject(new Error(`HTTP ${res.statusCode}`)) : resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject); req.end(body);
  });
}

http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const body = Buffer.concat(chunks); calls++;
    for (let attempt = 0; attempt < 6; attempt++) {
      const url = UPSTREAMS[attempt % UPSTREAMS.length];
      try {
        const r = await forward(url, body);
        res.writeHead(r.status, { "content-type": "application/json" }); res.end(r.body); return;
      } catch (e) {
        fails++; console.error(new Date().toISOString(), `upstream ${url} failed (${e.message}), attempt ${attempt + 1}`);
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
      }
    }
    res.writeHead(502); res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "ckb upstream unavailable" } }));
  });
}).listen(PORT, "127.0.0.1", () => console.log(`ckb-proxy on 127.0.0.1:${PORT} -> ${UPSTREAMS.join(" | ")}`));
setInterval(() => console.log(new Date().toISOString(), `calls ${calls} upstream-fails ${fails}`), 600_000).unref();
