# Truce: Fiber testnet payment backbone (NOTES)

Status 2026-12-14 (UTC): 5 fnn v0.10.1 nodes running on CKB testnet (Pudge), 5 channels open, hold-invoice
lifecycle proven end to end (including an organizer restart mid-hold), ballots of 90 / 180 / 240 concurrent
entries (and 250 with pinned routes = the 2 x 125 TLC cap) locked, drawn, settled and released with zero settle
or release failures and zero HTTP 429s. Nodes left running. Everything is reproducible from the scripts below.

## Layout

```
truce/fiber/
  bin/fnn, bin/fnn-cli          fnn v0.10.1 (d9b6bbd), x86_64-linux-portable release asset (gitignored)
  config/testnet.base.yml       bundled config/testnet/config.yml from the release
  nodes/<name>/config.yml       rendered by scripts/gen-configs.py (ports, name, rpc modules, ckb proxy)
  nodes/<name>/ckb/key          node wallet key; fnn encrypts it in place on first start (gitignored)
  nodes/<name>/fiber/           fnn store + node identity key `sk` (gitignored)
  nodes.json                    PUBLIC node info: name, ports, testnet address, lock args
  channels.json                 PUBLIC channel table (ids, outpoints, funding tx hashes)
  .secrets/                     plain key backups + FIBER_SECRET_KEY_PASSWORD (gitignored, 0700/0600)
  lib/rpc.ts                    typed JSON-RPC client + payment-hash helpers + pubsub
  lib/topology.ts               node registry, balance printer
  scripts/nodes.sh              start|stop|restart|status|logs (nohup, PID files) + IPv4 CKB proxy
  scripts/ckb-proxy.mjs         127.0.0.1:8114 -> testnet.ckbapp.dev / testnet.ckb.dev over IPv4
  scripts/gen-keys.ts           generate keys + addresses (idempotent)
  scripts/split-cells.ts        split a node's CKB into several cells (big cell first)
  scripts/setup-channels.ts     connect peers, open channels, wait ready, write channels.json (idempotent)
  scripts/spike-hold.ts         hold invoice lifecycle proof (settle one, cancel one) [RESTART_ORGANIZER=1]
  scripts/spike-ballot.ts       N concurrent entries, draw, settle winners, cancel losers, timings
  runs/                         logs + JSON results of every spike run
```

Key backups were also appended to the user's two wallet backup files (`~/.wallet-backup/...` and
`Documents\hackathon-wallets-recovery\...`), labelled `Truce / CKB Fiber hackathon`.

## Quick start (from a cold machine state)

```bash
cd truce/fiber
pnpm install
scripts/nodes.sh start            # starts ckb-proxy + 5 nodes
scripts/nodes.sh status
npx tsx scripts/spike-hold.ts fan1 10
npx tsx scripts/spike-ballot.ts 90 30 10      # N winners amountCkb ; env CONC=40 recommended
scripts/nodes.sh stop
```

From scratch (new keys): `npx tsx scripts/gen-keys.ts` -> claim faucet (below) -> `python3 -I scripts/gen-configs.py`
-> `scripts/nodes.sh start` -> `npx tsx scripts/split-cells.ts hub 8 500` -> `npx tsx scripts/setup-channels.ts`.

## Nodes (public info only)

| node | RPC | P2P | pubkey | testnet address |
|---|---|---|---|---|
| organizer | 127.0.0.1:8327 | 127.0.0.1:8328 | 03a2eb605c063a79784a858bfd8a0985d6943042081496a244b44e2434c584f4d4 | ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgakla42w5cy0u3urvh84awdrfd9xg8n7g9kmsnc |
| hub | 127.0.0.1:8337 | 127.0.0.1:8338 | 031a62c047cb3087bb6dc53b46e319ec769392ad419565d72f2b8f69e70e1b7528 | ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqdvhu3gk7f50c00ep6jkx6v99vzw2klvhqljjgn5 |
| fan1 | 127.0.0.1:8347 | 127.0.0.1:8348 | 02591e2f7d7b2ec2064aab6dfb055c564e76e1861b30804564e5f62146850296af | ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqfjjtkl45swmsgg6pjjs6k9ezfkylj6ykqjqfvqh |
| fan2 | 127.0.0.1:8357 | 127.0.0.1:8358 | 034a099f035832d86db9a688706ce09bac63f1f252e891a469a8f1a9b43007a250 | ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqfgmw454tmlhczfkrxz549csfzy6wh84wg05k069 |
| fan3 | 127.0.0.1:8367 | 127.0.0.1:8368 | 0261ca8024c3448c5c180f9e3688ece33c6d4d8e231b1f9998b9c895ccb8fb558e | ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqdnrzmytx7lptxnzk6uttkyyyr00n356qgn8gnx6 |

Funding (faucet, 2026-12-14): hub 100,000 CKB; organizer, fan1, fan2, fan3 10,000 CKB each.

## Channel table (fan -> hub -> organizer)

| channel | funded by | capacity | channel_id | funding tx |
|---|---|---|---|---|
| fan1 -> hub | fan1 | 3,000 (+100 hub reserve) | 0xda0f169d682b84e8d382556668c2c5741fdd6382879d627b7cf01b4e27561ab7 | [0x0d767244…cdc1](https://pudge.explorer.nervos.org/transaction/0x0d767244debb91b70e1f150c49468ac48e3c1a9bfe2fe0357447447b14c7cdc1) |
| fan2 -> hub | fan2 | 3,000 (+100) | 0x34cc4bf46ff6a747be715794ae1e9de90e4b5036a1927971bc17b52b493b117f | [0x9c80892b…9544](https://pudge.explorer.nervos.org/transaction/0x9c80892b941748302cb575f4c7ab1c55fee0064c4edd97ff03926109ba409544) |
| fan3 -> hub | fan3 | 3,000 (+100) | 0xdc265bb8c04ecaac7e6abe9b8380927ddc2eaa00d5dc6b72fde7018925df3196 | [0x1d3cdf7e…1a9c](https://pudge.explorer.nervos.org/transaction/0x1d3cdf7eabec353410c9509d8874b77d440b51a5369b1ec56ab9c44250d61a9c) |
| hub -> organizer #1 | hub | 10,000 (+100 organizer reserve) | 0x085789ad0737ab78aee962c3ba33a4f76cda33548faaf0e25bebf795e41bcb90 | [0x3b7c024d…b8f9](https://pudge.explorer.nervos.org/transaction/0x3b7c024d72f63d9ea1b5338d9f6d5d3262297e53bba330731e75a6b0df4cb8f9) |
| hub -> organizer #2 | hub | 5,000 (+100) | 0x2484b6cd9988c303c6e059ddcabd6a4ee44cb048c4e5359c697cf321a7ed00ee | [0xc7677b9a…e048](https://pudge.explorer.nervos.org/transaction/0xc7677b9aa52bfcd317dcf35d9687740e5d9673dcc51add09703541c6fd53e048) |

Cell-split txs: hub [0xe4b3b179…](https://pudge.explorer.nervos.org/transaction/0xe4b3b179278db0c2a5322ae703fe428f70fb73ad1e8532ad041d1853a0ca0af2),
[0xb35b0941…](https://pudge.explorer.nervos.org/transaction/0xb35b09410c7449f8bf53f7baff76971b612b64439f63ad3c9db221d7ed5bd98d);
organizer [0x51c74668…](https://pudge.explorer.nervos.org/transaction/0x51c74668698d86d47683f93a06cabb7dca465e7b64fdcfbeeaecc1e66d6d5be2).

`local_balance` excludes the opener's ~100 CKB reserve (3,000 funded shows as 2,900 local). The acceptor's
auto-funded 100 CKB is pure reserve (shows as remote 0).

**Two channels between the same pair are allowed** (hub -> organizer has two). The router spreads TLCs across
them: 90 entries went 45/45, 180 went 83/97, 240 went 122/118. Each channel direction caps at 125 in-flight
TLCs, so concurrent holds per organizer link = 125 x number of parallel channels (see the 270 run below).

## Working config (diff vs bundled testnet config)

```yaml
fiber:
  listening_addr: "/ip4/127.0.0.1/tcp/<p2p>"      # 8328/8338/8348/8358/8368
  announced_node_name: "truce-<name>"
  announce_listening_addr: false                  # nodes are behind NAT; local peering by explicit multiaddr
rpc:
  listening_addr: "127.0.0.1:<rpc>"               # 8327/8337/8347/8357/8367
  enabled_modules: [channel, graph, payment, info, invoice, peer, pubsub]
ckb:
  rpc_url: "http://127.0.0.1:8114"                # scripts/ckb-proxy.mjs (IPv4) -> https://testnet.ckbapp.dev/
```

Start: `FIBER_SECRET_KEY_PASSWORD=<.secrets/password> RUST_LOG=info fnn -c nodes/<n>/config.yml -d nodes/<n>`.
Key file: `nodes/<n>/ckb/key` = 64 hex chars, **no 0x** (fnn refuses 0x); fnn encrypts it in place on first start.
Defaults kept: auto-accept any channel funded with >= 100 CKB, acceptor auto-funds 100 CKB
(`open_channel_auto_accept_min_ckb_funding_amount` = `auto_accept_channel_ckb_funding_amount` = 0x2540be400);
forwarding fee 0.1% (`tlc_fee_proportional_millionths` 1000); channel `tlc_expiry_delta` 4 h.

Local peering: node_info returns no addresses (not announced), so build the multiaddr yourself:
`/ip4/127.0.0.1/tcp/<p2p>/p2p/<peerId>` where peerId = base58(0x12 0x20 || sha256(33-byte pubkey))
(`peerIdFromPubkey` in lib/rpc.ts; checked against a bootnode's real id).

## Faucet (programmatic, no captcha)

The faucet UI (faucet.nervos.org) posts to `https://faucet-api.nervos.org/claim_events`:

```bash
curl -X POST https://faucet-api.nervos.org/claim_events -H 'content-type: application/json' \
  -d '{"claim_event":{"address_hash":"ckt1…","amount":"100000"}}'     # amount "10000" or "100000"
# status: GET https://faucet-api.nervos.org/claim_events?address_hash=ckt1…  (userAccount.remaining)
```

Claims landed on chain within ~1 minute. Limit 300,000 CKB per address per month.

## RPC payloads (all u64/u128 are 0x-hex; amounts in shannons, 1 CKB = 0x5f5e100)

Hold invoice (organizer): hash only, preimage never leaves the app until the draw.
```json
{"method":"new_invoice","params":[{"amount":"0x3b9aca00","currency":"Fibt","description":"truce <ballot> #12",
  "payment_hash":"0x<ckb_hash(preimage)>","hash_algorithm":"ckb_hash",
  "expiry":"0xe10","final_expiry_delta":"0xdbba00"}]}
-> {"invoice_address":"fibt10…","invoice":{…}}
```
Pay (fan):
```json
{"method":"send_payment","params":[{"invoice":"fibt10…","tlc_expiry_limit":"0x2932e00"}]}
-> {"payment_hash":"0x…","status":"Created","fee":"0xf4240",…}     # status goes Inflight while held
```
`get_invoice {payment_hash}` -> `status` Open | Received | Paid | Cancelled | Expired.
`settle_invoice {payment_hash, payment_preimage}` -> null (only while Received). Payer then sees
`get_payment.status = "Success"` and `payment_preimage` = our preimage (the ticket receipt).
`cancel_invoice {payment_hash}` -> invoice Cancelled; payer `status = "Failed"`, `failed_error = "InvoiceCancelled"`.
`settle_invoice` after cancel is refused: `[-32000] Invoice is already cancelled`.

Payment hash: fnn's default `hash_algorithm` `ckb_hash` = blake2b-256 with personalization `ckb-default-hash`
(`ccc.hashCkb(preimage)`). Verified: fnn's own hash for a preimage invoice equals `paymentHash(p, "ckb_hash")`.
`sha256` is also supported if the invoice says `hash_algorithm: "sha256"` (useful for BTC/Lightning-compatible receipts).

Pubsub (needs module `pubsub`): WebSocket to the RPC port, send
`{"jsonrpc":"2.0","id":1,"method":"subscribe_store_changes","params":[]}`; notifications carry
`params.result` = one of `{PutCkbInvoiceStatus:{payment_hash,invoice_status}}`, `{PutPreimage:…}`,
`{PutPaymentSession:…}`, `{PutAttempt:…}`. Observed order per entry: Open -> Received -> Paid / Cancelled,
within ~50-100 ms of the state change. (`FiberRpc.subscribeStoreChanges` in lib/rpc.ts.)

## Proof 1: hold lifecycle (`scripts/spike-hold.ts`, runs/spike-hold.log, runs/spike-hold-restart.log)

fan1 pays two 10 CKB hold invoices through the hub (fee 0.01 CKB each = hub's 0.1%):

| step | result | time |
|---|---|---|
| new_invoice x2 (hash only) | Open | ~5 ms each |
| send_payment x2 | Created, then Inflight while held | returns in ~15 ms |
| organizer get_invoice | **Received** (both), payer Inflight, 10 CKB shown as `offered`/`received` TLC balance | 0.28 s after send |
| duplicate send_payment, same invoice | refused: `Payment session already exists` | |
| duplicate new_invoice, same hash | refused: `invoice already exists` | |
| settle_invoice #1 | payer **Success**, `payment_preimage` == our preimage (ticket receipt); invoice **Paid** | 0.26 s |
| cancel_invoice #2 | payer **Failed** `InvoiceCancelled`; invoice **Cancelled**; payer balance back | 0.26 s |
| settle after cancel | refused: `Invoice is already cancelled` | |
| organizer restart while both held (RESTART_ORGANIZER=1) | both still Received after restart, payer still Inflight; settle + cancel then worked normally | node back + channels ready in 4.7 s |

Balances: fan1 2900.00 -> 2889.99 (one 10 CKB win + 0.01 fee), organizer +10, hub +0.01. The cancelled entry
never moved.

## Proof 2: ballots (`scripts/spike-ballot.ts`, runs/spike-ballot-*.log + runs/ballot-*.json)

10 CKB per entry, entries round-robin over fan1/fan2/fan3, winners = N/3, hold window 4 h.
"lock all" = first send_payment to last invoice Received. "settle" = first settle_invoice call to last winner
payment Success at the fan. "release" = first cancel_invoice to last loser payment Failed at the fan.

| N | per-node RPC concurrency | routing | locked | lock all | per-entry lock p50 / p95 | settle winners | release losers | HTTP 429 |
|---|---|---|---|---|---|---|---|---|
| 90 | 12 | router | 90/90 | 0.98 s | 0.83 / 0.89 s | 30 in 0.71 s | 60 in 0.82 s | 0 |
| 180 | 12 | router | 180/180 | 6.29 s | 5.51 / 6.19 s | 60 in 5.25 s | 120 in 5.32 s | 0 |
| 180 | 40 | router | 180/180 | 2.96 s | 2.61 / 2.85 s | 60 in 2.73 s | 120 in 3.02 s | 0 |
| 180 | 150 | router | 180/180 | 4.65 s | 4.25 / 4.26 s | 60 in 3.64 s | 120 in 7.03 s | 0 |
| 240 | 40 | router | 240/240 | 3.63 s | 3.33 / 3.53 s | 80 in 2.15 s | 160 in 3.90 s | 0 |
| 270 | 40 | router | 250/270 (2x125 full) | n/a | 7.5 / 7.8 s | 90 in 2.10 s | 160 in 4.69 s | 0 |
| 270 | 40 | router (2nd try) | **206/270** | 8.36 s | 5.80 / 7.28 s | 90 in 3.49 s | 116 in 2.16 s | 0 |
| 250 | 40 | **pinned (PIN=1)** | **250/250** (125+125) | 4.73 s | 4.14 / 4.61 s | 84 in 5.80 s | 166 in 9.50 s | 0 |

Zero settle failures and zero release anomalies in every run; every loser's failure reason was `InvoiceCancelled`.
The CKB testnet RPC is not touched by payments at all (only by channel opens/closes): the proxy logged 0 upstream
failures.

What the runs show:
- **Concurrency sweet spot is ~40 in-flight RPC calls per node.** 12 is slower, 150 is slower again (fnn queues
  internally). No HTTP 429 at any level here, including 150 concurrent per node (issue #1742 did not reproduce
  on loopback; keep the limiter anyway, lib/rpc.ts retries 429/503 with backoff).
- **125 in-flight TLCs per channel direction is a hard cap.** Above it the hub logs `TlcNumberExceedLimit` ->
  `TemporaryChannelFailure`, and the payer ends with `Failed to build route, PathFind error: no path found`
  (fails fast; the organizer's invoice stays Open, so cancel it).
- **Do not trust the router to fill parallel channels near the cap.** Second 270 run: the router piled onto the
  bigger channel, it hit 125, the payers learned the failure and then refused the hub->organizer hop entirely
  ("no path found") while the other channel still had 44 free slots: 206 locked instead of 250.
- **Pinned routes fix it.** `build_router` with `hops_info` naming the exact fan->hub and hub->organizer channel
  outpoints, then `send_payment_with_router {router, invoice}`, round-robin over the organizer channels: 250/250,
  exactly 125+125. This is what the app should do once a ballot may exceed ~100 concurrent holds per channel.
- Removed TLCs linger in `list_channels.pending_tlcs` with status `RemoveAckConfirmed` for a while; they are
  finished (balances already final) and did not block later runs. Count only `Committed` ones as held.

## Hold timing rules (from fnn v0.10.1 source, verified where noted)

- `final_expiry_delta` (invoice, ms): min 160 min (9,600,000), max 14 days. We use 4 h in the spikes.
- The receiver **fails a held TLC back automatically** when `tlc.expiry < now + 160 min + 60 s`
  (`maintain_expiring_received_tlcs`: 2/3 of the 1-epoch commitment delay + one maintenance tick).
  So the **usable hold window is about `final_expiry_delta - 161 min`**: 4 h gives ~79 min, 24 h gives ~21 h.
  For a ballot open D hours, set `final_expiry_delta >= D + draw time + 3 h buffer`, capped at 14 days.
- The hub force-closes its hub->organizer channel if an offered TLC gets within 160 min of expiry and the
  organizer has not resolved it. The organizer fails back at 161 min, one minute earlier: so the organizer node
  must be up near those deadlines. **Always settle/cancel well before `final_expiry_delta - 3 h`.**
- Invoice `expiry` (seconds) only limits how long it can be PAID. Once Received, fnn ignores it
  (`timeout_hold_tlc` returns early for Received invoices; read from source, not waited out); only the TLC
  expiry above matters. Cancel on our own timer.
- Payer: pass `tlc_expiry_limit` (ms) >= `final_expiry_delta` + hub's channel `tlc_expiry_delta` (4 h);
  we use `final_expiry_delta + 8 h`. Max 14 days. Default is 14 days, which would let the route lock funds for
  far longer than needed.
- `send_payment.timeout` is stored but, per source, not used to fail a held payment (we omit it).
- Held TLCs survive an organizer restart (store-persisted hold set; verified). Pubsub WebSockets do not: reconnect.

## Gotchas hit and fixes

1. **IPv6 "Network is unreachable (os error 101)"**: testnet.ckbapp.dev has AAAA records, WSL has no IPv6
   route, and fnn's HTTP client sometimes picks the AAAA and fails without falling back (seen in gossip
   verification within minutes of start). Fix: `scripts/ckb-proxy.mjs` on 127.0.0.1:8114 forwards over IPv4 with
   failover to testnet.ckb.dev; nodes use `ckb.rpc_url: http://127.0.0.1:8114`. 0 upstream failures since.
2. **Acceptor funding starved -> FUNDING_ABORTED**: the hub auto-accepts fan channels and must add 100 CKB of its
   own. With one big cell, the first funding tx locks it and every concurrent accept fails with
   `capacity not enough: need more capacity, value=100.0` (fan side sees `Received TxAbort from peer`).
   Fix: split the hub's CKB into several cells (`scripts/split-cells.ts hub 8 500`).
3. **…and cell order matters**: ckb-sdk picks cells in indexer order. With small cells first, a 5,000 CKB
   hub-funded open swept all 9 cells (10 inputs) and starved the accepts again. Fix: put the big cell FIRST
   (split-cells now does), and never run a large hub-funded open at the same time as accepts
   (setup-channels opens fan channels first, then hub->organizer).
4. **nodes.sh PID bug**: `( cd … && nohup fnn & echo $! )` recorded the wrapper subshell PID, so stop killed
   the wrapper and fnn kept the store LOCK. Fix: `( cd … && exec env … nohup fnn … ) & echo $!`.
5. Key file must be hex WITHOUT `0x` (fnn errors on 0x); fnn rewrites it encrypted, so keep the plain copy.
6. No "Failed to build route" during setup: fan channels were usable immediately because hub->organizer had been
   public for ~10 min. A brand-new hub->organizer channel may need a few minutes of gossip before routes find it;
   spike-hold retries route errors every 10 s for up to 5 min.

## Channel open timings

fan->hub (3 in parallel): ChannelReady ~96 s after `open_channel`. hub->organizer 10,000: ~60 s. Funding tx
build alone takes ~15-17 s (`CkbChainActor Fund elapsed_ms ~16000`). Faucet claims arrive in < 1 min.

## Liquidity after all runs (2026-12-14 19:45 UTC)

| channel | sender side local | receiver side local |
|---|---|---|
| fan1 -> hub | fan1 918 | hub 1,982 |
| fan2 -> hub | fan2 1,018 | hub 1,882 |
| fan3 -> hub | fan3 1,198 | hub 1,702 |
| hub -> organizer #1 | hub 7,200 | organizer 2,700 |
| hub -> organizer #2 | hub 2,040 | organizer 2,860 |

On-chain: hub 84,700, organizer 9,800, fans 7,000 each. One ballot of N entries x A CKB needs N/3 x A x 1.001 of
fan-side local balance per fan while held (only winners actually pay). Liquidity flows one way (fans -> organizer);
for long demos open more fan channels (fans have 7,000 on-chain each) or close/reopen.

## What the app layer should call

Organizer service (RPC 127.0.0.1:8327):
1. Entry: generate `preimage` (32 random bytes, keep secret, store encrypted), `payment_hash = ckb_hash(preimage)`.
   `new_invoice {amount, currency:"Fibt", payment_hash, hash_algorithm:"ckb_hash", expiry: <pay-by seconds>,
   final_expiry_delta: <ballot length + draw + 3 h>, description}` -> give `invoice_address` to the fan.
2. Watch: `subscribe_store_changes` (WebSocket, module pubsub) for `PutCkbInvoiceStatus`; fall back to
   `get_invoice` polling every few seconds and after any reconnect. `Received` = entry locked (counts in the draw).
3. Close: freeze the set of `Received` hashes, publish them (sorted) + seed, draw (see spike-ballot: sha256 chain
   Fisher-Yates over sorted hashes), then `settle_invoice {payment_hash, payment_preimage}` for winners and
   `cancel_invoice {payment_hash}` for losers and for any still-Open entries. Rate-limit to ~40 in flight.
4. Ticket = preimage: the winner's own node returns it in `get_payment.payment_preimage`; anyone can check
   `ckb_hash(preimage) == payment_hash` against the published list.
5. Admission control: at most 125 held entries per hub->organizer channel (keep ~10% slack). Above ~100 per
   channel, pin routes (`build_router` + `send_payment_with_router`) or add parallel channels.

Fan side (our demo fans, RPC 8347/8357/8367): `send_payment {invoice, tlc_expiry_limit: final_expiry_delta + 8h}`
or pinned `build_router {amount, final_tlc_expiry_delta, hops_info:[{pubkey:hub, channel_outpoint:<fan->hub>},
{pubkey:organizer, channel_outpoint:<hub->organizer #k>}]}` -> `send_payment_with_router {router: router_hops,
invoice}`. Poll `get_payment` (Inflight = held; Success + preimage = won; Failed InvoiceCancelled = released).

TypeScript: `import { FiberRpc, paymentHash, randomPreimage, ckb } from "truce/fiber/lib/rpc.ts"` (typed wrappers for
node_info, list_peers, connect_peer, list_channels, open_channel, accept_channel, shutdown_channel, new_invoice /
newHoldInvoice, get_invoice, parse_invoice, settle_invoice, cancel_invoice, send_payment, get_payment, list_payments,
build_router, send_payment_with_router, graph_nodes/graph_channels, subscribeStoreChanges, waitInvoice, waitPayment).

## Recommendations / open items

- The organizer holds other people's locked funds: set `fiber.store_sync_writes: true` on it for real use.
- Real fans would pay from their own Fiber wallets/nodes; then pinning is not available to us, so keep each
  organizer link under ~110 holds and add parallel hub->organizer channels as the ballot grows.
- Known issues not hit here: #1791 (link outage during a pending update can force-close; an organizer restart
  with only held TLCs was fine), #1785 (stuck NegotiatingFunding; our failures were the funding-cell ones above),
  #1742 (429 at ~110 workers; not reproduced).
