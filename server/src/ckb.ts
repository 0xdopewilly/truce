// Just enough CKB JSON-RPC for the draw: the tip and a block's hash.
const URL_ = process.env.CKB_RPC ?? "http://127.0.0.1:8114";
let id = 0;
async function call<T>(method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), signal: AbortSignal.timeout(15_000) });
  const body = await res.json() as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}
export const tipNumber = async () => Number(BigInt(await call<string>("get_tip_block_number")));
export const blockHash = (n: number) => call<`0x${string}` | null>("get_block_hash", [`0x${n.toString(16)}`]);
export const EXPLORER = "https://pudge.explorer.nervos.org";
