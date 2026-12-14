// Generates one secp256k1 key per node (only if missing) and writes:
//   nodes/<name>/ckb/key        plain hex (fnn encrypts it in place on first start)
//   .secrets/<name>.key         plain hex backup (gitignored, chmod 600)
//   nodes.json                  public info only: name, ports, testnet address, lock args
import { ccc } from "@ckb-ccc/core";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const NODES = [
  { name: "organizer", rpc: 8327, p2p: 8328 },
  { name: "hub", rpc: 8337, p2p: 8338 },
  { name: "fan1", rpc: 8347, p2p: 8348 },
  { name: "fan2", rpc: 8357, p2p: 8358 },
  { name: "fan3", rpc: 8367, p2p: 8368 },
];

const client = new ccc.ClientPublicTestnet();
mkdirSync(join(ROOT, ".secrets"), { recursive: true });
chmodSync(join(ROOT, ".secrets"), 0o700);
const out: any[] = [];
for (const n of NODES) {
  const secretPath = join(ROOT, ".secrets", `${n.name}.key`);
  let hex: string;
  if (existsSync(secretPath)) hex = readFileSync(secretPath, "utf8").trim();
  else {
    hex = randomBytes(32).toString("hex");
    writeFileSync(secretPath, hex + "\n", { mode: 0o600 });
  }
  const ckbDir = join(ROOT, "nodes", n.name, "ckb");
  mkdirSync(ckbDir, { recursive: true });
  const keyPath = join(ckbDir, "key");
  if (!existsSync(keyPath)) writeFileSync(keyPath, hex, { mode: 0o600 });
  const signer = new ccc.SignerCkbPrivateKey(client, "0x" + hex);
  const addr = await signer.getRecommendedAddressObj();
  out.push({
    ...n,
    address: addr.toString(),
    lockArgs: addr.script.args,
  });
}
writeFileSync(join(ROOT, "nodes.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out.map(({ name, address }) => ({ name, address })), null, 2));
process.exit(0);
