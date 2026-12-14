# Truce

**Ticket ballots where entering doesn't cost you anything. Built on Fiber hold invoices.**

Live on CKB testnet: **https://truce-ballot.vercel.app**

When a big show goes on sale, everyone races for the same seats. The site crashes, bots win, and fans
pay resale prices. Some sellers run a ballot instead, but then everyone pays up front and the people who
lose wait days or weeks for a refund.

With Truce, entering a ballot **locks** the ticket price in your Fiber channel without paying it. When
entries close, a CKB block that doesn't exist yet picks the winners. Winners are paid for in under a
second. Everyone else's lock is cancelled, so their money was never spent and there is no refund to
wait for. Anyone can re-run the draw in their browser and get the same winners.

```
 fan ──hold invoice──▶ hub ──▶ organiser         entries close: list fingerprint published,
  │   (locked, not paid)                          draw block named = tip + 3
  │
  ├─ won:  organiser settles ─▶ payment completes, preimage reaches the fan = the ticket (QR)
  └─ lost: organiser cancels ─▶ held payment fails back, nothing ever moved, nothing to refund
```

## Try it (about 4 minutes)

1. Open **/b/live** and press **Lock 25 CKB**. A real hold invoice is paid over Fiber, and your entry
   lights up in about 0.1–0.3 s.
2. Entries close every 3 minutes. The page names the draw block, 3 blocks ahead of the current tip, and
   waits for it to be mined.
3. **Won:** your payment is settled and the preimage comes back to you. That preimage is your ticket,
   shown as a QR on a holographic TRUCE ticket. **Lost:** your hold is cancelled, usually within about
   1 s of the draw.
4. Open **/verify** for any drawn ballot. Your browser fetches the block hash from a public CKB node
   (testnet.ckb.dev, not our server), recomputes the ranking and shows MATCH or MISMATCH.
5. Open **/gate** to scan or paste a winning ticket. It admits the ticket once and refuses it after
   that.
6. Open **/organise** to run your own ballot: choose the seats and price, watch every hold land on the
   organiser desk, then press *Close entries & draw*.

Live totals come straight from the node: [`/api/stats`](https://truce-ballot.vercel.app/api/stats).
At the time of writing (Dec 14), 35 draws had run with 1,655 holds placed, 409 winners paid and 1,202
holds cancelled, and **0 refunds owed**. Median times were 0.12 s to lock an entry, 0.62 s to settle
every winner and 0.81 s to cancel every losing hold.

## What is real and what is demo

| Real | Demo (declared) |
|---|---|
| 5 `fnn` v0.10.1 nodes on CKB testnet (organiser, hub, three fan wallets), with channels funded on chain (table in [`fiber/NOTES.md`](fiber/NOTES.md)) | **Your entry is paid by one of three demo wallet nodes that we run.** Browsers can't hold a Fiber channel reliably yet, so the site's *Lock* button tells a fan node to pay. |
| Every entry is a real hold invoice (`new_invoice` with a `payment_hash` only) paid over a pinned route | **The crowd:** the other entries in each public ballot come from the same three fan nodes. |
| Winners are `settle_invoice`d and losers `cancel_invoice`d, with timings measured on the nodes | **Demo upkeep:** after each draw, the organiser node sends the winners' money back to the fan nodes so the demo can run all week. A real organiser keeps it. |
| The draw seed is a real CKB testnet block hash, named after entries close | The shows and venues are fictional. |
| The ticket is the real payment preimage the payer node received, and the gate checks it | Testnet CKB only. |

Hosting: the site is on Vercel. It proxies `/api/*` through a Cloudflare tunnel to the Truce API, which
runs next to the five nodes on one machine. Only the API is exposed; the nodes' RPC ports stay bound to
127.0.0.1. If that machine is offline, the site says so, and every past draw can still be checked by
hand from the published data.

## The draw, and why the organiser can't rig it

- **At close** the organiser publishes `list_hash = ckb_hash(sorted payment hashes)`, the entry count and
  `draw_block = tip + 3`. The list is now fixed, and nobody, including us, knows that block's hash yet.
- **When that block exists:** `score_i = ckb_hash(block_hash ‖ payment_hash_i)`. The lowest `seats`
  scores win. Seats are given in rank order.
- `ckb_hash` is blake2b-256 with the personalisation `ckb-default-hash`, the same as CKB itself.
- **/verify** recomputes all of this in the browser, with its own blake2b and a block hash it fetched
  itself, and compares it with what the organiser settled.

Rigging needs one of two things. The organiser could add or drop entries after seeing the block, but
the list fingerprint is published before the block exists. Or they could pick which block to use, but
it is named in advance.

## How it uses Fiber

| Fiber feature | Where |
|---|---|
| **Hold invoices**: `new_invoice` with `payment_hash` (no preimage) and `hash_algorithm: ckb_hash`. The organiser keeps the preimage until the draw. | `server/src/engine.ts` → `enter()` |
| `settle_invoice` for winners and `cancel_invoice` for losers, all at once right after the draw | `engine.ts` → `draw()` |
| **Pinned routes**: `build_router` (hops fan → hub → organiser) then `send_payment_with_router`, spread round-robin over the organiser's two channels | `engine.ts` → `pay()` |
| `subscribe_store_changes` over the pubsub WebSocket (`PutCkbInvoiceStatus` Received) marks an entry *held* the moment its money is locked; a 2 s poll backs it up | `engine.ts` → `init()` |
| On the payer node, `get_payment` returns the preimage once the payment settles; that preimage is the ticket | `engine.ts` → `draw()` |
| A fan can cancel their own hold while entries are open (*Changed your mind?*) | `engine.ts` → `leave()` |

Things we learned the hard way (details in [`fiber/NOTES.md`](fiber/NOTES.md)):

- `final_expiry_delta` must be **at least the channel's `tlc_expiry_delta` (4 h)**. `build_router` spaces
  the hops by the final delta, and below 4 h every pinned route fails with
  `route hop incoming_tlc_expiry is too small`.
- Each channel direction allows **125 in-flight TLCs**, so the number of entries one ballot can hold at
  once is 125 × the organiser's inbound channels. We run two and refuse new entries above 230 in flight.
- Holds of minutes to hours are reliable; multi-day holds are not, because of the expiry deltas. That is
  why public ballots here run for minutes, not weeks.

## Run it yourself

You need Node 22.5+ (for `node:sqlite`), pnpm, the `fnn` v0.10.1 release binary in `fiber/bin/`, and testnet CKB
from the faucet. The faucet is free and its API needs no captcha; see NOTES.

```bash
# 1. Fiber: keys, faucet, five nodes, channels  (full walkthrough in fiber/NOTES.md)
cd fiber && pnpm install
npx tsx scripts/gen-keys.ts            # then claim faucet CKB for each address (NOTES: Faucet)
python3 -I scripts/gen-configs.py && scripts/nodes.sh start
npx tsx scripts/split-cells.ts hub 8 500 && npx tsx scripts/setup-channels.ts

# 2. API on :8740 (public ballots every ROLL_MS; data in server/data/truce.db)
cd ../server && pnpm install && ROLL_MS=180000 npx tsx src/server.ts

# 3. Site on :3000, proxying /api to the API
cd ../web && pnpm install && pnpm build && TRUCE_API=http://127.0.0.1:8740 pnpm start
```

`ops/keepalive.sh` keeps the hosted demo running. It restarts any node, the API or the tunnel that
stops, and re-points Vercel when the tunnel address changes.

## API

| | |
|---|---|
| `GET /api/stats` | Totals and median timings |
| `GET /api/ballots` | The live ballot id plus open and recent ballots |
| `GET /api/ballots/:id` | One ballot: status, list hash, draw block, seed, results (`?entries` adds every entry) |
| `POST /api/ballots/:id/enter` | Enter. Returns the entry and a private token. |
| `GET /api/entries/:id` | Your entry (Bearer token): status, timings, rank, seat, ticket |
| `POST /api/entries/:id/leave` | Cancel your hold while the ballot is open |
| `POST /api/ballots` | Create a ballot (seats, price, crowd, closeIn). Returns the organiser key. |
| `POST /api/ballots/:id/close` | Close and draw (Bearer organiser key) |
| `POST /api/gate` | `{ ticket, admit }`: check a ticket, or admit it once |
| `GET /api/network` | Live channel snapshot |
| `GET /api/ballots/:id/events` | Server-sent events (used locally; the hosted site polls) |

## Layout

```
fiber/   node setup, configs (public parts only), RPC client, spike scripts, NOTES.md
server/  Truce API: engine (ballots, holds, draw, settle/cancel, gate), node:sqlite store, HTTP + SSE
web/     Next.js site: one WebGL stage (three.js) with camera shots per page; Sporting Grotesque,
         Array and Ronzino fonts; lib/draw.ts is the in-browser verifier
ops/     keepalive.sh for the hosted demo
```

## Not solved yet

- **One fan, one entry.** Holds make extra entries expensive to lock but not impossible. A real
  launch would cap entries per verified fan, for example with a signed ID from the seller's account
  system.
- **Wallets.** In production the fan's own wallet pays the hold invoice: a mobile Fiber wallet, or an
  LSP such as the Hosted LSP in fnn v0.11. The server only ever needs the invoice.
- **Mainnet.** Nothing here depends on testnet except the faucet funding.

Keys and node stores are gitignored. The 64-hex values in the committed node configs are public script
hashes.
