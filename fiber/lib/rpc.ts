// Truce: minimal typed JSON-RPC client for Fiber (fnn v0.10.1).
// All u64/u128 values on the wire are 0x-hex strings; amounts are in shannons (1 CKB = 1e8).
import { ccc } from "@ckb-ccc/core";
import { createHash, randomBytes } from "node:crypto";
import WebSocket from "ws";

export type Hex = `0x${string}`;
export type Pubkey = string; // 33-byte compressed secp256k1, hex WITHOUT 0x
export type HashAlgorithm = "ckb_hash" | "sha256";
export type Currency = "Fibb" | "Fibt" | "Fibd";
export type InvoiceStatus = "Open" | "Cancelled" | "Expired" | "Received" | "Paid";
export type PaymentStatus = "Created" | "Inflight" | "Success" | "Failed";
export interface Script { code_hash: Hex; hash_type: "type" | "data" | "data1" | "data2"; args: Hex }
export interface OutPoint { tx_hash: Hex; index: Hex }

export interface NodeInfo {
  version: string; commit_hash: string; pubkey: Pubkey; node_name?: string; addresses: string[];
  chain_hash: Hex; open_channel_auto_accept_min_ckb_funding_amount: Hex; auto_accept_channel_ckb_funding_amount: Hex;
  default_funding_lock_script: Script; tlc_expiry_delta: Hex; tlc_min_value: Hex; tlc_fee_proportional_millionths: Hex;
  channel_count: Hex; pending_channel_count: Hex; peers_count: Hex;
}
export interface Htlc { id: Hex; amount: Hex; payment_hash: Hex; expiry: Hex; forwarding_channel_id?: Hex; forwarding_tlc_id?: Hex; status: unknown }
export interface Channel {
  channel_id: Hex; is_public: boolean; is_acceptor: boolean; is_one_way: boolean; channel_outpoint?: Hex | null;
  pubkey: Pubkey; funding_udt_type_script?: Script | null; state: { state_name: string; state_flags?: unknown };
  local_balance: Hex; offered_tlc_balance: Hex; remote_balance: Hex; received_tlc_balance: Hex;
  pending_tlcs: Htlc[]; latest_commitment_transaction_hash?: Hex | null; created_at: Hex; enabled: boolean;
  tlc_expiry_delta: Hex; tlc_fee_proportional_millionths: Hex; shutdown_transaction_hash?: Hex | null; failure_detail?: string | null;
}
export interface InvoiceResult { invoice_address: string; invoice: any; status?: InvoiceStatus }
export interface PaymentResult {
  payment_hash: Hex; payment_preimage?: Hex | null; status: PaymentStatus; created_at: Hex; last_updated_at: Hex;
  failed_error?: string | null; fee: Hex; routers?: unknown[];
}
export interface NewInvoiceParams {
  amount: bigint; currency?: Currency; description?: string;
  payment_preimage?: Hex; payment_hash?: Hex; // hash only => HOLD invoice
  expiry?: number; // seconds (ignored by fnn once status is Received)
  final_expiry_delta?: number; // ms, >= 160 min (9_600_000), <= 14 days
  hash_algorithm?: HashAlgorithm; allow_mpp?: boolean; fallback_address?: string;
}
export interface SendPaymentParams {
  invoice?: string; target_pubkey?: Pubkey; amount?: bigint; payment_hash?: Hex;
  final_tlc_expiry_delta?: number; tlc_expiry_limit?: number; timeout?: number;
  max_fee_amount?: bigint; max_fee_rate?: number; keysend?: boolean; dry_run?: boolean;
  custom_records?: Record<string, Hex>; max_parts?: number;
}

export const CKB = 100_000_000n;
export const ckb = (n: number | bigint) => BigInt(n) * CKB;
export const toHex = (n: number | bigint): Hex => `0x${BigInt(n).toString(16)}`;
export const fromHex = (h: Hex | string | null | undefined): bigint => (h ? BigInt(h) : 0n);
export const shannonToCkb = (s: bigint) => Number(s) / 1e8;

/** Fiber's default hash_algorithm `ckb_hash` = blake2b-256 with personalization "ckb-default-hash". */
export function paymentHash(preimage: Hex, algo: HashAlgorithm = "ckb_hash"): Hex {
  if (algo === "sha256") return `0x${createHash("sha256").update(Buffer.from(preimage.slice(2), "hex")).digest("hex")}`;
  return ccc.hashCkb(preimage) as Hex;
}
export const randomPreimage = (): Hex => `0x${randomBytes(32).toString("hex")}`;

/** tentacle PeerId = base58(0x12 0x20 || sha256(compressed pubkey)). */
export function peerIdFromPubkey(pubkey: Pubkey): string {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const buf = Buffer.concat([Buffer.from([0x12, 0x20]), createHash("sha256").update(Buffer.from(pubkey, "hex")).digest()]);
  let x = BigInt("0x" + buf.toString("hex")), s = "";
  while (x > 0n) { s = A[Number(x % 58n)] + s; x /= 58n; }
  return s;
}
export const localMultiaddr = (p2pPort: number, pubkey: Pubkey) => `/ip4/127.0.0.1/tcp/${p2pPort}/p2p/${peerIdFromPubkey(pubkey)}`;

export class RpcError extends Error {
  constructor(public method: string, public code: number, message: string, public data?: unknown) {
    super(`${method}: [${code}] ${message}${data ? ` ${JSON.stringify(data)}` : ""}`);
  }
}

/** Tiny semaphore so a burst of calls never exceeds `max` in flight (fiber issue #1742: 429s at ~110 concurrent). */
class Limiter {
  private active = 0; private q: (() => void)[] = [];
  constructor(private max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.q.push(r));
    this.active++;
    try { return await fn(); } finally { this.active--; this.q.shift()?.(); }
  }
}

export interface RpcStats { calls: number; http429: number; retries: number; errors: number }

export class FiberRpc {
  private id = 0;
  private limiter: Limiter;
  stats: RpcStats = { calls: 0, http429: 0, retries: 0, errors: 0 }; // http429 also counts 503
  name: string;
  // Retries (transport errors, 429/503) are safe: fnn rejects a duplicate send_payment / new_invoice for the
  // same payment_hash, and settle/cancel on an already-final invoice just return an error.
  constructor(public url: string, opts: { maxInFlight?: number; name?: string } = {}) {
    this.limiter = new Limiter(opts.maxInFlight ?? 16);
    this.name = opts.name ?? url;
  }

  async call<T = any>(method: string, params?: unknown, retries = 5): Promise<T> {
    return this.limiter.run(async () => {
      for (let attempt = 0; ; attempt++) {
        this.stats.calls++;
        let res: Response;
        try {
          res = await fetch(this.url, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params: params === undefined ? [] : [params] }),
            signal: AbortSignal.timeout(60_000),
          });
        } catch (e) {
          if (attempt < retries) { this.stats.retries++; await sleep(250 * 2 ** attempt); continue; }
          this.stats.errors++; throw e;
        }
        if (res.status === 429 || res.status === 503) {
          this.stats.http429++;
          if (attempt < retries) { this.stats.retries++; await sleep(250 * 2 ** attempt); continue; }
        }
        const text = await res.text();
        let body: any;
        try { body = JSON.parse(text); } catch { this.stats.errors++; throw new RpcError(method, res.status, `HTTP ${res.status}: ${text.slice(0, 200)}`); }
        if (body.error) { this.stats.errors++; throw new RpcError(method, body.error.code, body.error.message, body.error.data); }
        return body.result as T;
      }
    });
  }

  // ---- info / peers / graph
  nodeInfo() { return this.call<NodeInfo>("node_info"); }
  listPeers() { return this.call<{ peers: { pubkey: Pubkey; address: string }[] }>("list_peers"); }
  connectPeer(p: { address?: string; pubkey?: Pubkey; save?: boolean }) { return this.call<null>("connect_peer", p); }
  graphNodes(p: { limit?: number; after?: Hex } = {}) { return this.call<{ nodes: any[]; last_cursor: Hex }>("graph_nodes", { ...p, limit: p.limit !== undefined ? toHex(p.limit) : undefined }); }
  graphChannels(p: { limit?: number; after?: Hex } = {}) { return this.call<{ channels: any[]; last_cursor: Hex }>("graph_channels", { ...p, limit: p.limit !== undefined ? toHex(p.limit) : undefined }); }

  // ---- channels
  listChannels(p: { pubkey?: Pubkey; include_closed?: boolean; only_pending?: boolean } = {}) { return this.call<{ channels: Channel[] }>("list_channels", p).then((r) => r.channels); }
  openChannel(p: { pubkey: Pubkey; funding_amount: bigint; public?: boolean; tlc_expiry_delta?: number; max_tlc_number_in_flight?: number; max_tlc_value_in_flight?: bigint; tlc_fee_proportional_millionths?: bigint }) {
    return this.call<{ temporary_channel_id: Hex }>("open_channel", {
      ...p, funding_amount: toHex(p.funding_amount),
      tlc_expiry_delta: p.tlc_expiry_delta !== undefined ? toHex(p.tlc_expiry_delta) : undefined,
      max_tlc_number_in_flight: p.max_tlc_number_in_flight !== undefined ? toHex(p.max_tlc_number_in_flight) : undefined,
      max_tlc_value_in_flight: p.max_tlc_value_in_flight !== undefined ? toHex(p.max_tlc_value_in_flight) : undefined,
      tlc_fee_proportional_millionths: p.tlc_fee_proportional_millionths !== undefined ? toHex(p.tlc_fee_proportional_millionths) : undefined,
    });
  }
  acceptChannel(p: { temporary_channel_id: Hex; funding_amount: bigint; max_tlc_number_in_flight?: number }) {
    return this.call<{ channel_id: Hex }>("accept_channel", { ...p, funding_amount: toHex(p.funding_amount), max_tlc_number_in_flight: p.max_tlc_number_in_flight !== undefined ? toHex(p.max_tlc_number_in_flight) : undefined });
  }
  shutdownChannel(p: { channel_id: Hex; close_script?: Script; fee_rate?: bigint; force?: boolean }) {
    return this.call<null>("shutdown_channel", { ...p, fee_rate: p.fee_rate !== undefined ? toHex(p.fee_rate) : undefined });
  }

  // ---- invoices (organizer side)
  newInvoice(p: NewInvoiceParams) {
    return this.call<InvoiceResult>("new_invoice", {
      amount: toHex(p.amount), currency: p.currency ?? "Fibt", description: p.description,
      payment_preimage: p.payment_preimage, payment_hash: p.payment_hash,
      expiry: p.expiry !== undefined ? toHex(p.expiry) : undefined,
      final_expiry_delta: p.final_expiry_delta !== undefined ? toHex(p.final_expiry_delta) : undefined,
      hash_algorithm: p.hash_algorithm, allow_mpp: p.allow_mpp, fallback_address: p.fallback_address,
    });
  }
  /** Hold invoice: only the hash goes to fnn; the preimage stays with the app until the draw. */
  newHoldInvoice(p: Omit<NewInvoiceParams, "payment_preimage" | "payment_hash"> & { payment_hash: Hex }) { return this.newInvoice(p); }
  getInvoice(payment_hash: Hex) { return this.call<InvoiceResult & { status: InvoiceStatus }>("get_invoice", { payment_hash }); }
  parseInvoice(invoice: string) { return this.call<{ invoice: any }>("parse_invoice", { invoice }); }
  /** Only valid while status is Received (TLC held). Releases the preimage back along the route. */
  settleInvoice(payment_hash: Hex, payment_preimage: Hex) { return this.call<null>("settle_invoice", { payment_hash, payment_preimage }); }
  /** Open or Received -> Cancelled; held TLC is failed back, payer's funds never move. */
  cancelInvoice(payment_hash: Hex) { return this.call<InvoiceResult>("cancel_invoice", { payment_hash }); }

  // ---- payments (fan side)
  sendPayment(p: SendPaymentParams) {
    return this.call<PaymentResult>("send_payment", {
      invoice: p.invoice, target_pubkey: p.target_pubkey, payment_hash: p.payment_hash, keysend: p.keysend, dry_run: p.dry_run,
      amount: p.amount !== undefined ? toHex(p.amount) : undefined,
      final_tlc_expiry_delta: p.final_tlc_expiry_delta !== undefined ? toHex(p.final_tlc_expiry_delta) : undefined,
      tlc_expiry_limit: p.tlc_expiry_limit !== undefined ? toHex(p.tlc_expiry_limit) : undefined,
      timeout: p.timeout !== undefined ? toHex(p.timeout) : undefined,
      max_fee_amount: p.max_fee_amount !== undefined ? toHex(p.max_fee_amount) : undefined,
      max_fee_rate: p.max_fee_rate !== undefined ? toHex(p.max_fee_rate) : undefined,
      max_parts: p.max_parts !== undefined ? toHex(p.max_parts) : undefined,
      custom_records: p.custom_records,
    });
  }
  getPayment(payment_hash: Hex) { return this.call<PaymentResult>("get_payment", { payment_hash }); }
  listPayments(p: { status?: PaymentStatus; limit?: number; after?: Hex } = {}) {
    return this.call<{ payments: PaymentResult[]; last_cursor?: Hex }>("list_payments", { ...p, limit: p.limit !== undefined ? toHex(p.limit) : undefined });
  }
  buildRouter(p: { amount?: bigint; hops_info: { pubkey: Pubkey; channel_outpoint?: Hex }[]; final_tlc_expiry_delta?: number }) {
    return this.call<{ router_hops: any[] }>("build_router", { ...p, amount: p.amount !== undefined ? toHex(p.amount) : undefined, final_tlc_expiry_delta: p.final_tlc_expiry_delta !== undefined ? toHex(p.final_tlc_expiry_delta) : undefined });
  }
  sendPaymentWithRouter(p: { router: any[]; invoice?: string; payment_hash?: Hex; keysend?: boolean; dry_run?: boolean }) {
    return this.call<PaymentResult>("send_payment_with_router", p);
  }

  /** Poll get_payment until it leaves Created/Inflight (or timeout). */
  async waitPayment(hash: Hex, opts: { timeoutMs?: number; intervalMs?: number; until?: PaymentStatus[] } = {}) {
    const until = opts.until ?? ["Success", "Failed"]; const end = Date.now() + (opts.timeoutMs ?? 120_000);
    for (;;) {
      const p = await this.getPayment(hash);
      if (until.includes(p.status) || Date.now() > end) return p;
      await sleep(opts.intervalMs ?? 500);
    }
  }
  /** Poll get_invoice until status is in `until`. */
  async waitInvoice(hash: Hex, until: InvoiceStatus[], opts: { timeoutMs?: number; intervalMs?: number } = {}) {
    const end = Date.now() + (opts.timeoutMs ?? 120_000);
    for (;;) {
      const r = await this.getInvoice(hash);
      if (until.includes(r.status) || Date.now() > end) return r;
      await sleep(opts.intervalMs ?? 500);
    }
  }

  /**
   * WebSocket subscription to store changes (requires rpc module `pubsub`).
   * Events: PutCkbInvoiceStatus {payment_hash, invoice_status}, PutPreimage, PutPaymentSession, PutAttempt.
   */
  subscribeStoreChanges(onEvent: (ev: any) => void): Promise<{ close: () => void }> {
    const ws = new WebSocket(this.url.replace(/^http/, "ws"));
    return new Promise((resolve, reject) => {
      ws.on("open", () => ws.send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "subscribe_store_changes", params: [] })));
      ws.on("message", (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.id === 1) { if (m.error) reject(new RpcError("subscribe_store_changes", m.error.code, m.error.message)); else resolve({ close: () => ws.close() }); return; }
        if (m.params?.result !== undefined) onEvent(m.params.result);
      });
      ws.on("error", reject);
    });
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Channel balance summary in CKB (local / remote / offered-in-flight / received-in-flight). */
export function channelSummary(c: Channel) {
  return {
    id: c.channel_id.slice(0, 10) + "…", peer: c.pubkey.slice(0, 10) + "…", state: c.state.state_name,
    local: shannonToCkb(fromHex(c.local_balance)), remote: shannonToCkb(fromHex(c.remote_balance)),
    offered: shannonToCkb(fromHex(c.offered_tlc_balance)), received: shannonToCkb(fromHex(c.received_tlc_balance)),
    tlcs: c.pending_tlcs.length,
  };
}
