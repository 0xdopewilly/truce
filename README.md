<div align="center">

# TRUCE

**Ticket ballots where entering doesn't cost you anything.**
Built on Fiber Network hold invoices, with every draw checkable on CKB.

**[Open the live app →](https://truce-ballot.vercel.app)** &nbsp;·&nbsp; **[▶ Watch the 2-minute demo](https://youtu.be/s2Yf5Rtr27w)** &nbsp;·&nbsp; [Try it in 4 minutes](#try-it-in-4-minutes) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [For judges](#for-judges) &nbsp;·&nbsp; [Run it yourself](#run-it-yourself) &nbsp;·&nbsp; [FAQ](#faq)

<img src="docs/img/home.jpg" alt="Truce home page: 'The ticket war ends here.' with live counters for holds placed, seats won, next draw and refunds owed" width="100%">

<sub>Running for real on CKB testnet. Live totals come straight from the node: <a href="https://truce-ballot.vercel.app/api/stats">/api/stats</a></sub>

</div>

---

## Contents

1. [The problem](#the-problem)
2. [The idea, in plain words](#the-idea-in-plain-words)
3. [Try it in 4 minutes](#try-it-in-4-minutes) (with screenshots)
4. [How it works](#how-it-works): hold invoices, the fair draw, the ticket
5. [What is real and what is demo](#what-is-real-and-what-is-demo), and [what happens if the live node is offline](#if-the-live-node-is-offline)
6. [Live numbers](#live-numbers)
7. [How Truce uses Fiber](#how-truce-uses-fiber)
8. [For judges](#for-judges)
9. [Architecture](#architecture)
10. [Run it yourself](#run-it-yourself), and [tests](#tests)
11. [API](#api)
12. [FAQ](#faq)
13. [Glossary](#glossary)
14. [What's next](#whats-next)

---

## The problem

Big sales have a race problem, and the usual fix for it has a money problem.

**The race.** When a big show goes on sale, everyone hits the site in the same second.
**964,439 people** queued online for one BTS date in Jakarta
([CNN Indonesia](https://www.cnnindonesia.com/hiburan/20260619120156-227-1370787/war-tiket-konser-bts-jakarta-day-3-antrean-tembus-960-ribu)),
and Taylor Swift's Eras Tour presale drew **3.5 billion system requests**
([Ticketmaster](https://business.ticketmaster.com/press-release/taylor-swift-the-eras-tour-onsale-explained/)).
The fastest connection or the best bot wins. In the FTC's case against Ticketmaster, five brokers bought
**246,407 tickets with 6,345 accounts** ([FTC](https://www.ftc.gov/node/299426)).

**The fix is a ballot.** You apply, a draw picks the winners, and the winners pay. The FIFA World Cup 2026
draw received **over 500 million ticket requests**
([FIFA](https://inside.fifa.com/media-releases/over-500-million-ticket-requests-world-cup-2026-random-selection-draw)),
and Nike sells its most wanted launches by draw ([Nike](https://www.nike.com/gb/help/a/nike-launch-drawing)).

**But a ballot still has to take the money, and every way it does that costs fans.**

| How the ballot takes the money | Who does it today | What goes wrong |
|---|---|---|
| **Hold every entrant's card at entry**, charge the winners | Nike draws in some regions: *"you'll be required to pre-authorise your payment method prior to submitting your entry"* ([Nike](https://www.nike.com/gb/help/a/nike-launch-drawing)). Sneaker raffles such as Commonwealth: *"For non-winners, the pre-authorization charge will be voided"* ([Commonwealth](https://commonwealth-launches.gorgias.help/en-US/what-is-a-pre-authorization-charge-370806)). | Losers wait for the hold to drop: up to **3–5 working days** at Footpatrol ([Footpatrol](https://blog.footpatrol.com/footpatrol-launches-how-does-pre-auth-work)). Enter five raffles and five holds sit on your card. |
| **Charge only the winners**, after the draw | FIFA World Cup 2026: cards are charged automatically if you win, and can't be changed once applications close ([FIFA help centre](https://gpcustomersupportfwc2026.tickets.fifa.com/hc/en-gb/sections/31506399588637-Random-Selection-Draw)) | Nothing proves a winner can pay. Cards fail after the draw, and the seller has to retry, chase or re-draw. Free entries are also cheap to flood. |
| **Take everyone's money up front, refund the losers** | How oversubscribed share sales used to work. India now *blocks* the money in the applicant's bank account instead (ASBA): *"the funds in the bank account are blocked"*, then only the allotted amount is debited ([Chittorgarh](https://www.chittorgarh.com/keyword/initiation-of-refunds/1097/)). | Every fan's money is tied up, and refunds take days and cost fees. |
| **Every way** | | Fans have to trust that the draw was fair. Nobody can check it. |

The first row is the right idea, and it is already running on cards. It just runs on rails built for hotels
and petrol stations: slow to release, and only for people who have a card. **In Nigeria, 3.2% of adults
have a credit card** ([World Bank Findex 2025](https://api.worldbank.org/v2/country/IDN;NGA/indicator/fin10?source=28&format=json)),
so "pre-authorise your card" isn't an answer for most fans in Lagos.

**Truce is that first row on Fiber.** The hold is released in seconds, not days. No card is
needed. Anyone can check the draw. And the winning payment's secret is the ticket.

**What Truce does not fix**, so nobody has to find it out:

- **A rich scalper.** Locking the price makes a thousand fake entries cost a thousand real deposits, but the
  money comes back, so a buyer with capital can still buy odds. Capping entries per verified fan is a seller
  policy that sits on top (see [What's next](#whats-next)).
- **Resale.** The ticket is a secret, so it can be passed on. That allows face-value transfers, and also
  resale. Checking a name at the gate is the seller's choice.
- **Cancelled shows.** A winner's money is paid to the organiser at the draw. If the show is cancelled later,
  refunding it is still the organiser's job.

## The idea, in plain words

> Truce works like a hotel holding a deposit on your card, with three differences. The hold is released in
> seconds, not a week. The proof that you won *is* your ticket. Anyone can check that the draw was fair.

1. **You enter by locking the ticket price.** Your money moves into a hold. You can't spend it elsewhere,
   which proves you can pay, but it **has not been paid**. It is still yours.
2. **Entries close.** Truce publishes a fingerprint of the full entry list, then names a future CKB
   block, one that doesn't exist yet, to pick the winners.
3. **That block appears.** Its hash decides the order. Nobody could know it in advance, Truce included.
4. **If you win**, the hold completes within seconds. The payment hands you a secret code, and that
   code is your ticket.
5. **If you don't**, the hold is cancelled within seconds. Your money never moved, so there is
   **nothing to refund**.
6. **Anyone can re-run the draw** in their browser and get exactly the same winners.

This is possible because of **Fiber Network**, CKB's payment-channel network. Fiber supports *hold
invoices*: payments that can wait, locked, until the receiver either takes them or sends them back.
That is exactly what a ballot entry is.

---

## Try it in 4 minutes

Everything below is the real app at **https://truce-ballot.vercel.app**, captured from a live run.
A public ballot opens every 3 minutes, and the next one opens the moment the last one closes.

### 1. Enter a ballot

Open **[/b/live](https://truce-ballot.vercel.app/b/live)**. It shows the show, the number of seats, how
many entries are already locked and when entries close. Press **Lock 25 CKB to enter**.

<img src="docs/img/enter.jpg" alt="Ballot page: Static Bloom, 12 locked so far, 10 seats, closes in 09:35, Lock 10 CKB to enter" width="100%">

### 2. Your money is locked, not spent

About 0.1–0.3 s later, your entry is a real hold on Fiber testnet. The page shows the route your money is
locked along (*fan → hub → organiser*), your payment hash, and a countdown.

Under **On the channel**, the page reads your hold straight from the paying node every 2 seconds: the
in-flight payment (TLC) that carries your payment hash, its amount (the price plus the hub's 0.1% fee, which
is only paid if you win) and its status, `Committed`. When the hold is cancelled you watch it leave the
channel. The channel totals count every hold on that demo wallet's channel, not only yours. (Some holds
were stranded when channels force-closed during outages of this PC on Dec 15 and Dec 17; nobody can take
them, and they resolve on chain.)
Changed your mind? You can cancel the hold yourself while entries are still open.

<img src="docs/img/locked.jpg" alt="Locked view: 25 CKB held, still yours, locked along fan1 → hub → organiser. On the channel, read from the node: your hold 25.025 CKB, TLC #4228, status Committed." width="100%">

### 3. The draw waits for a block nobody has seen

When entries close, Truce publishes the entry-list fingerprint and names the draw block: the current
CKB tip + 3. The page shows the chain catching up, block by block.

<img src="docs/img/drawing.jpg" alt="Drawing view: list fingerprint, draw block #23,389,366, chain tip #23,389,363, 3 blocks to go. 'Waiting for a block nobody has seen.'" width="100%">

### 4a. You won: the secret is your ticket

Winners are settled within seconds (**0.84 s** in this run). The payment's secret comes back to your
wallet. That secret is the ticket, shown on the holographic TRUCE ticket with your seat.

<img src="docs/img/won.jpg" alt="Won view: 'Your light was picked.' Paid in 0.84 s, seat SEC A · ROW 01 · SEAT 02, with the 3D TRUCE ticket" width="100%">

Press **Show at the gate** to get the QR code a door scanner reads:

<img src="docs/img/ticket-qr.jpg" alt="QR modal: Ballot 073, ADMIT ONE, SEC A · ROW 01 · SEAT 02" width="100%">

### 4b. You didn't win: nothing to refund

Your hold is cancelled within seconds of the draw, and the channel readout shows your TLC leaving.
You paid nothing, not even a fee. The page puts that next to what a card raffle does: up to 3–5 working
days for the same hold to drop.

<img src="docs/img/lost.jpg" alt="Lost view: Not drawn this time. Your 25 CKB was never paid; the hold was cancelled 2.5 s after the draw. On the channel: your hold 0 CKB, gone. A card raffle takes 3–5 working days; this one took 2.5 s." width="100%">

### 5. The gate admits a ticket once

Open **[/gate](https://truce-ballot.vercel.app/gate)**, then scan the QR code or paste the secret. The gate
hashes it, finds the matching winning entry and admits it. A second scan of the same ticket is refused.

<img src="docs/img/gate.jpg" alt="Gate: 'The secret is the ticket.' ADMIT ONE · Static Bloom · Ballot 073 · SEC A · ROW 01 · SEAT 02" width="100%">

### 6. Check the draw yourself

Open **[/verify](https://truce-ballot.vercel.app/verify)** and pick any drawn ballot. Your browser
fetches the block hash from a **public CKB node** (testnet.ckb.dev, not our server), recomputes every
score with its own blake2b and compares the result with what was paid. It shows **MATCH**, or
MISMATCH if anything was changed.

<img src="docs/img/verify.jpg" alt="Verify: Entry list ✓, Seed ✓ (block from testnet.ckb.dev), Ranking ✓, Outcome ✓, MATCH" width="100%">

### 7. Run your own ballot (organiser view)

Open **[/organise](https://truce-ballot.vercel.app/organise)**, choose the seats, price and closing time,
and you get an organiser desk. Every entry is a light. You can see the money held, then press
**Close entries & draw**.

| Entries landing | Waiting for the block | Done |
|---|---|---|
| <img src="docs/img/desk-open.jpg" alt="Desk with 34 white lights = 34 holds, 340 CKB held"> | <img src="docs/img/desk-drawing.jpg" alt="Desk while drawing: list fingerprint and draw block"> | <img src="docs/img/desk-done.jpg" alt="Desk done: 10 orange lights paid, 24 cancelled; winners settled in 1.6 s"> |
| 34 holds, 340 CKB held on the organiser's node. None of it is the organiser's yet. | List fingerprint published, draw block named | 10 paid in 1.6 s, 24 cancelled in 1.9 s, 0 failures, 0 refunds owed |

### On a phone

The whole flow is built for phones first, because that's where people buy tickets.

<img src="docs/img/phones.jpg" alt="Three phone screens: home, won ticket, verify" width="100%">

---

## How it works

### Hold invoices, explained

A normal Fiber payment is instant and final. A **hold invoice** adds a pause:

```
 normal payment:   fan ──▶ hub ──▶ organiser                  done, final

 hold invoice:     fan ──▶ hub ──▶ organiser                  arrives, but LOCKED
                                      │
                    organiser reveals the secret ──▶  payment completes  (winner)
                    organiser cancels           ──▶  payment unwinds    (everyone else)
```

- The organiser creates an invoice that carries only a **payment hash**, the fingerprint of a secret that only
  the organiser knows.
- The fan pays it. The money travels to the organiser and **stops there, locked**. The organiser can't take
  it without revealing the secret.
- **Settle:** the organiser reveals the secret, the payment completes, and the secret travels back to the fan
  as proof of payment.
- **Cancel:** the organiser sends the payment back, and the fan's money is free again.
- Every hold has an expiry. If the organiser simply vanished, the hold would time out and the money would go
  back to the fan.

A ballot entry needs exactly this. The money is committed but not spent, and it's released to the
right person within seconds.

### The whole flow

```mermaid
sequenceDiagram
    autonumber
    participant F as Fan wallet
    participant N as Hub node
    participant O as Organiser (Truce)
    participant C as CKB chain
    O->>O: make a secret S and its hash P = ckb_hash(S)
    O-->>F: hold invoice for P (ticket price)
    F->>N: pay P
    N->>O: pay P (held, not settled)
    Note over F,O: money is locked along the route, nothing has changed hands
    O->>O: entries close, publish list_hash, name draw block = tip + 3
    O->>C: wait for the draw block
    C-->>O: block hash (unknown to everyone until now)
    O->>O: score every entry: ckb_hash(block hash ‖ P)
    alt among the lowest scores (a winner)
        O->>N: settle with S
        N->>F: settle, F receives S = the ticket
    else everyone else
        O->>N: cancel
        N->>F: cancel, money unlocked, nothing to refund
    end
```

### The fair draw, and why the organiser can't rig it

1. **At close**, Truce publishes `list_hash = ckb_hash(all payment hashes, sorted)`, the entry count and
   `draw_block = current tip + 3`. From this moment the list is fixed.
2. **When that block is mined**, each entry gets a score: `score = ckb_hash(block_hash ‖ payment_hash)`.
3. **The lowest scores win**, one per seat. Seats are handed out in rank order (SEC A · ROW 01 · SEAT 01 first).

`ckb_hash` is blake2b-256 with the personalisation `ckb-default-hash`, the same hash CKB itself uses.

To rig a draw, an organiser would have to do one of these:

| Cheat | Why it fails |
|---|---|
| Add or drop entries after seeing who wins | The list fingerprint was published before the block existed. Any change breaks the MATCH on /verify. |
| Pick a block that gives a result they like | The block number is named before it's mined, and its hash is outside Truce's control. |
| Reorder the winners | Anyone can recompute the scores: the rule is public, and the data is the published list plus a public block hash. |

### The ticket

When a winning hold settles, the fan's wallet receives the payment's **secret (the preimage)**. Only a
winner can have it, because the organiser releases it only by settling that exact payment. The ticket QR
is simply `truce:<secret>`. At the door, the gate hashes the secret, finds the winning entry with that
payment hash, shows the seat, and marks it used. No account, no PDF, and it works once.

### Sales that stay open for weeks

FIFA's 2026 application window ran for a month. A Fiber hold should last hours, not weeks: every hop's
expiry has to cover the whole hold, and a channel force-closes when a hold overruns it (we hit exactly that on
our own testnet nodes after a long outage). Truce's answer for long sales, **designed but not built yet**:

1. **Apply any time.** Applying is free. It reserves your place in the ballot and nothing else.
2. **Lock in the last hour.** In the final hour before the draw, every applicant gets a hold invoice to pay.
   Applications that don't lock by the close are dropped.
3. **Draw as now.** The list fingerprint is published at close, a future block is named, and the holds
   settle or cancel within seconds.

Fans then prove they can pay at the last moment, not weeks earlier, and no hold ever lives longer than
an hour plus the draw.

---

## What is real and what is demo

We want you to know exactly what you're looking at.

| ✅ Real | 🧪 Demo (declared) |
|---|---|
| **5 Fiber nodes** (`fnn` v0.10.1) on CKB testnet: an organiser, a hub and three fan wallets. The channels are funded on chain; the funding transactions are in [`fiber/NOTES.md`](fiber/NOTES.md). | **Your entry is paid by one of three demo wallet nodes that we run.** Browsers can't hold a Fiber channel reliably yet, so the site's *Lock* button asks a fan node to pay. Everything after that is real Fiber. |
| **Every entry is a real hold invoice**, paid over a real route (fan → hub → organiser) | **The crowd:** the other entries in each public ballot come from the same three fan nodes. |
| Winners are really **settled** and losers really **cancelled**. Timings are measured on the nodes. | **Demo upkeep:** after each draw, the organiser node sends the winners' money back to the fan nodes so the demo can keep running all week. A real organiser keeps it. |
| The draw seed is a **real CKB testnet block hash**, named before it exists. /verify fetches it from a public node. | **The shows and venues are fictional.** |
| The ticket is the **real preimage** the payer node received. The gate checks it and admits it once. | **Testnet CKB only** (free from the faucet). |

**Hosting:** the site runs on Vercel. It forwards `/api/*` through a Cloudflare tunnel to the Truce API,
which runs next to the five nodes on one machine. Only the Truce API is exposed; the nodes' own control
ports stay private (bound to 127.0.0.1). A watchdog ([`ops/keepalive.sh`](ops/keepalive.sh), every 2 minutes)
restarts any part that stops and re-points the site when the tunnel's address changes.

### If the live node is offline

The Fiber nodes run on one machine, and that machine is sometimes switched off. Rather than show a dead
page, the site then switches itself to **backup mode**, and says so in a notice and in the top bar
("BACKUP MODE").

| In backup mode | |
|---|---|
| 🧪 **Simulated, in your browser** | Entries, holds, settles and cancels. No Fiber payment sits behind them, and nothing leaves your browser. The crowd is generated, one ballot every 3 minutes, the same as live. |
| ✅ **Still real** | The draw. Each ballot's draw block is a real CKB testnet block, named when entries close and read from a public CKB node ([testnet.ckb.dev](https://testnet.ckb.dev)). Winners are picked with the same rule as live: `ckb_hash(block hash ‖ payment hash)`, lowest scores win. **/verify** re-runs these draws against the public node, exactly as it does live ones. |
| ✅ **Real figures** | The totals on the home page (holds placed, seats won, median times) are the live node's own numbers, saved when the site was last deployed. |
| ⚠️ **Limits** | Your entries, tickets and organiser ballots live in your browser only, so the gate only knows tickets won in the same browser. |

The site checks the live node when a page loads, so live mode comes back on its own once the machine is
on. The code is in [`web/lib/backup.ts`](web/lib/backup.ts) (the rules) and [`web/lib/mode.ts`](web/lib/mode.ts)
(the switch). To try it any time, add `?mode=backup` to a page's address (`?mode=auto` goes back).

The [demo video](https://youtu.be/s2Yf5Rtr27w) shows the live Fiber run: real hold invoices, settles and cancels on the nodes.

## Live numbers

At Dec 17, 21:00 UTC, after three days of a public ballot every 3 minutes (live values at
[`/api/stats`](https://truce-ballot.vercel.app/api/stats)):

| | |
|---|---|
| Draws run | **703** |
| Holds placed on Fiber testnet | **30,601** |
| Winners paid | **8,148** |
| Holds cancelled (losers, nothing paid) | **22,274** |
| Refunds owed | **0** (a losing entry is never paid, so there is nothing to refund) |
| Time to lock an entry | median **0.13 s**, 95% within **0.21 s** |
| Time until every winner of a draw is paid | median **0.62 s**, 95% of draws within **2.0 s**, 99% within 10 s |
| Time until every losing hold is cancelled | median **0.79 s**, 95% of draws within **2.5 s**, 99% within 10 s |
| Entries that failed to lock (nothing moved) | **349**: 303 in one hour on Dec 15 while channels were reopened after an outage, 21 on Dec 14 while tuning expiry deltas, 16 on Dec 17 when this PC lost its network, 9 others |

The slowest 1% of draws all fell inside those outages. When the PC that hosts the nodes lost its network on
Dec 17, two channels were force-closed with holds on them, and two draws (#711, #712) finished on chain
instead of in seconds. The engine now finishes a cut-off draw by itself: it re-sends the settles and cancels the
draw started and reads each payer's real outcome (`reconcile()` in `server/src/engine.ts`).

Before the public demo, a stress test locked **250 entries at once in 4.7 s with zero failures**. Run
logs are in `fiber/runs/`.

---

## How Truce uses Fiber

| Fiber feature | What Truce does with it | Code |
|---|---|---|
| **Hold invoice**: `new_invoice` with a `payment_hash` only and `hash_algorithm: "ckb_hash"` | Every ballot entry. The organiser keeps the preimage until the draw. | `server/src/engine.ts` → `enter()` |
| **Pinned routes**: `build_router` (fan → hub → organiser), then `send_payment_with_router` | Pays each entry on a known path, spread round-robin over the organiser's two channels | `engine.ts` → `pay()` |
| **Store subscription**: `subscribe_store_changes` over the pubsub WebSocket | Marks an entry *held* the moment `PutCkbInvoiceStatus` says Received. A 2 s poll backs it up. | `engine.ts` → `init()` |
| **`settle_invoice`** | Pays every winner, all at once, right after the draw | `engine.ts` → `draw()` |
| **`cancel_invoice`** | Releases every losing hold, all at once. Also used when a fan cancels their own entry. | `engine.ts` → `draw()`, `leave()` |
| **`get_payment`** on the payer node | Confirms the outcome and reads the preimage, which becomes the ticket | `engine.ts` → `draw()` |
| **`list_channels`** | Shows each fan their own hold on the locked screen: the TLC carrying their payment hash, its amount and status, read from the paying node every 2 s. Also the channel snapshot at `/api/network`. | `engine.ts` → `hold()`, `network()` |
| **CKB RPC**: `get_tip_block_number`, `get_block_hash` | Names the draw block and reads its hash as the seed | `server/src/ckb.ts` |

**What we learned building on Fiber** (full notes in [`fiber/NOTES.md`](fiber/NOTES.md)):

- **`final_expiry_delta` must be at least the channel's `tlc_expiry_delta` (4 hours here).** `build_router`
  spaces each hop by the final delta. Below 4 h, every pinned route fails with
  `route hop incoming_tlc_expiry is too small`.
- **Each channel direction can carry at most 125 in-flight payments.** One ballot can therefore hold
  125 × (organiser channels) entries at once. We run two channels and stop taking entries above 230 in flight.
- **Short holds are solid; very long ones aren't.** Holds lasting minutes or hours work reliably. Holds lasting
  days push against the expiry deltas, so public ballots here last minutes. A real sale would use a ballot
  window of hours, or several rounds.
- **WSL has no IPv6,** so the nodes reach CKB through a small IPv4 proxy (`fiber/scripts/ckb-proxy.mjs`).

---

## For judges

**Demo video (2:05):** [https://youtu.be/s2Yf5Rtr27w](https://youtu.be/s2Yf5Rtr27w). **Live app:** [truce-ballot.vercel.app](https://truce-ballot.vercel.app).

How Truce maps to each judging criterion:

| Criterion | Where to see it |
|---|---|
| **Functional completeness** | The full loop is live: enter → hold → close → public seed → settle or cancel → ticket → gate → verify. Organisers can create their own ballots from [/organise](https://truce-ballot.vercel.app/organise). [Try it in 4 minutes](#try-it-in-4-minutes). |
| **User flow and experience** | One button to enter, and every state explained on screen (locked, waiting for the block, won, released). Fans can cancel their own hold, and every page works on a phone. [Screenshots](#try-it-in-4-minutes). |
| **Relevance to Fiber and CKB** | Hold invoices are the product, not a payment add-on. Settle and cancel decide the ballot, the preimage is the ticket, and a CKB block hash is the seed. [How Truce uses Fiber](#how-truce-uses-fiber). |
| **Technical soundness** | Pinned routes, the TLC cap handled, real timings across 700+ draws, a watchdog, and a reconcile loop that finishes a draw an outage cut off. Tests replay two real testnet draws rank by rank and re-read their seeds from a public CKB node; CI runs them on every push and daily. The draw can be checked independently. [Live numbers](#live-numbers), [Tests](#tests), [`fiber/NOTES.md`](fiber/NOTES.md). |
| **User friendliness** | Plain words throughout ("locked, not spent"), no wallet set-up for the demo, and a QR ticket. |
| **Market viability** | Sellers already run this exact model on cards (Nike draws and sneaker raffles hold your card at entry) and live with its costs: days-long releases and card-only access. Ballots are mainstream (500 million FIFA 2026 requests). Business model: a small fee per ticket drawn; losing entries cost no one anything. [The problem](#the-problem). |
| **Documentation quality** | This README, [`fiber/NOTES.md`](fiber/NOTES.md) (node setup, RPC payloads, timing rules) and comments in the code. |
| **Practical usefulness** | Any oversubscribed sale: concerts, football, festivals, limited product drops. |
| **Potential for further development** | Fans paying from their own wallet, one entry per verified fan, face-value resale by passing the secret on, mainnet. [What's next](#whats-next). |

---

## Architecture

```mermaid
flowchart TB
    U["Browser<br/>truce-ballot.vercel.app"] -->|"/api/*"| V["Vercel rewrite"]
    V --> T["Cloudflare tunnel"]
    T --> A["Truce API<br/>node:http + SQLite"]
    U -.->|"/verify reads the block hash itself"| P["testnet.ckb.dev<br/>public CKB node"]
    A -->|"tip, block hash"| K["CKB testnet RPC"]
    A -->|"JSON-RPC + pubsub"| O
    A -->|"JSON-RPC"| F1 & F2 & F3
    subgraph FN["Fiber testnet nodes, one machine"]
        F1[("fan1")] --- H[("hub")]
        F2[("fan2")] --- H
        F3[("fan3")] --- H
        H ===|"2 channels"| O[("organiser")]
    end
```

| Folder | What's inside |
|---|---|
| `fiber/` | Node setup: key generation, configs (public parts only), channel opening, a typed RPC client, stress-test scripts, and `NOTES.md` with everything learned |
| `server/` | The Truce API. `engine.ts` (ballots, holds, close, draw, settle/cancel, gate), `db.ts` (node:sqlite), `server.ts` (HTTP + server-sent events, rate limits), `hash.ts` (ckb_hash, draw order) |
| `web/` | Next.js 16 site. One persistent three.js stage (the "light ocean" crowd) with camera shots per page. `lib/draw.ts` is the in-browser verifier. Fonts: Sporting Grotesque, Array, Ronzino. |
| `ops/` | `keepalive.sh`, the watchdog that keeps the hosted demo running |
| `docs/img/` | Screenshots used in this README |

**Why the site keeps polling the API:** ballots, entries and timings live in SQLite on the API side. The
site polls every 1–2 s. Locally it also listens to server-sent events, but the quick tunnel buffers
those, so the hosted site only polls. Rate limits count each visitor's real IP, read from the first
`x-forwarded-for` hop.

## Run it yourself

**You need:** Node 22.13+ (for `node:sqlite`; we run 24), pnpm, Python 3, the `fnn` v0.10.1 release binary in
`fiber/bin/`, and testnet CKB. The faucet is free, and its API needs no captcha.

```bash
# 1) Fiber nodes and channels (step-by-step detail in fiber/NOTES.md)
cd fiber && pnpm install
npx tsx scripts/gen-keys.ts                 # keys + testnet addresses for 5 nodes
#    claim faucet CKB for each address (see NOTES.md → "Faucet")
python3 -I scripts/gen-configs.py           # renders nodes/<name>/config.yml
scripts/nodes.sh start                      # starts the CKB proxy + 5 nodes
npx tsx scripts/split-cells.ts hub 8 500    # gives the hub several cells to fund channels with
npx tsx scripts/setup-channels.ts           # connects peers, opens fan→hub and hub→organiser channels
scripts/nodes.sh status                     # all five should show their channels

# 2) The Truce API on :8740 (a public ballot every ROLL_MS; data in server/data/truce.db)
cd ../server && pnpm install
ROLL_MS=180000 npx tsx src/server.ts

# 3) The site on :3210, forwarding /api to the API
cd ../web && pnpm install && pnpm build
TRUCE_API=http://127.0.0.1:8740 pnpm start
```

Open http://localhost:3210 and enter the live ballot. To check that Fiber works on its own, without the
site, run `npx tsx scripts/spike-hold.ts fan1 10` in `fiber/`. It pays two hold invoices, settles one and
cancels the other.

To keep everything running unattended, schedule `ops/keepalive.sh` every few minutes with cron. It
restarts any node, the API or the tunnel that stops, and if the tunnel's address changes it points the
Vercel site at the new one. Run `ops/keepalive.sh status` to see what's up.

### Tests

```bash
cd server && pnpm test        # draw rule, list fingerprint and gate; offline
CKB_RPC=1 pnpm test           # also reads each draw block's hash from a public CKB testnet node
```

The draw tests replay two real ballots recorded on testnet: **#676** (the one in the demo video) and **#685**
(run from the organiser desk). From the published entry list and the block hash alone, the list fingerprint,
every rank and the set of winners must come out exactly as Fiber paid them, and the browser's copy of the rule
on /verify must agree with the server's. The gate tests check that a ticket admits once, and that a losing
entry's secret, an unknown secret or the public payment hash never get in. CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml))
runs them, the type checks and the site build on every push and once a day.

## API

All responses are JSON. Public data needs no auth. An entry's private view needs its token, and closing
a ballot needs the organiser key.

| Method & path | What it does |
|---|---|
| `GET /api/stats` | Totals and median timings |
| `GET /api/ballots` | `{ live, ballots }`: the live public ballot id, plus open and recent ballots |
| `GET /api/ballots/:id` | One ballot: status, seats, price, list hash, draw block, seed, results. Add `?entries` for every entry. |
| `POST /api/ballots/:id/enter` | Enter. Returns the entry and a private `token`. |
| `GET /api/entries/:id` | Your entry (`Authorization: Bearer <token>`): status, lock time, rank, seat, ticket |
| `GET /api/entries/:id/hold` | Your hold as the paying node's channel holds it: the TLC with your payment hash, plus that channel's totals (same token) |
| `POST /api/entries/:id/leave` | Cancel your hold while entries are open |
| `POST /api/ballots` | Create a ballot `{ title, venue, seats, price, crowd, closeIn }`. Returns `{ id, key }`. |
| `POST /api/ballots/:id/close` | Close entries and draw (`Authorization: Bearer <key>`) |
| `POST /api/gate` | `{ ticket, admit }`: check a ticket, or admit it once |
| `GET /api/network` | Live channel snapshot: balances and in-flight holds |
| `GET /api/ballots/:id/events` | Server-sent events for one ballot (`/api/events` for all) |

Testnet limits: custom ballots allow up to 40 seats, 20 CKB and 60 demo entries, and at most two can run
at once.

---

## FAQ

**Is this a lottery?**
No. You pay face value, and only if you get a ticket. Nobody loses money for taking part. It is the same
allocation method Wimbledon and FIFA use, minus the payment problems.

**What does it cost a fan?**
If you lose: nothing, not even a fee, because a cancelled hold never completes. If you win: the ticket
price plus the hub's routing fee (0.1% on our testnet hub).

**What if the organiser takes the money and never draws?**
They can't take it. Locked money only moves if the organiser settles, and settling hands the winner their
ticket. If the organiser disappeared, every hold would expire and go back to the fan. Our holds expire
after 4 hours, and draws happen within minutes.

**Could the organiser cancel the whole ballot because they dislike the result?**
They could refuse to settle, but no fan would lose money, and the result would still be public: /verify
shows who should have won. A real deployment would add a public commitment from the organiser to settle
whatever the draw says.

**Could a CKB miner pick the block hash?**
In theory a miner could throw away a block they found to try again, giving up the block reward. For ticket
draws that isn't worth it. A high-value draw could combine several future blocks.

**Can I enter many times?**
Each entry locks the full price, so mass entries need a lot of money locked up. That money comes back,
though, so this alone doesn't stop a determined buyer. A real launch would cap entries per verified fan
(see [What's next](#whats-next)).

**Why not a normal card pre-authorisation?**
Sneaker raffles already do exactly that, and losers wait up to 3–5 working days for the hold to drop
([Footpatrol](https://blog.footpatrol.com/footpatrol-launches-how-does-pre-auth-work)). It also needs a card,
which most fans in Nigeria don't have (3.2% of adults hold a credit card), and nobody can check the draw.
A Fiber hold is released within seconds, and the proof of payment doubles as the ticket.

**How big can a ballot be?**
One channel carries at most 125 holds at once, so capacity grows with the organiser's inbound channels:
two here, so 230 at a time with headroom. The stress test locked 250 entries at once in 4.7 s. Bigger
sales would add channels or hubs, or open entries in waves.

**Where is my ticket kept?**
The secret arrives at the wallet that paid. In this demo that's a fan node we run, so the site shows it to
you. In production it would be your own wallet.

**Why can't I use my own wallet yet?**
A browser can't hold a Fiber channel reliably today. The server side doesn't care who pays: it only needs
its hold invoice paid, so a phone wallet or a hosted Lightning-style service (LSP) slots straight in.

---

## Glossary

| Word | Meaning |
|---|---|
| **CKB** | Nervos's layer-1 blockchain, and its coin. Testnet CKB is free and has no value. |
| **Fiber Network** | CKB's payment-channel network. Payments are off chain, instant and cheap; only channel opening and closing touch the chain. |
| **Channel** | Two nodes lock CKB on chain once and then pay each other off chain as often as they like. |
| **Hub** | A node with channels to many others, so payments can travel through it. |
| **Invoice** | A payment request: amount, recipient, and the hash of a secret. |
| **Hold invoice** | An invoice whose payment waits, locked, until the receiver settles or cancels it. |
| **Preimage / secret** | The secret behind a payment hash. Revealing it completes the payment. In Truce it's the ticket. |
| **Payment hash** | The fingerprint of the secret. It identifies an entry publicly without giving the ticket away. |
| **Settle / cancel** | Complete a held payment (the winner pays) or send it back (the loser keeps their money). |
| **Block hash** | The fingerprint of a CKB block. Nobody can predict it before the block exists, so it makes a fair random seed. |
| **TLC** | A time-locked contract, Fiber's in-flight payment. A held entry is one TLC on each channel along its route. |

## What's next

- **Fans pay from their own wallet:** a mobile Fiber wallet, or fnn v0.11's Hosted LSP. The API only needs its
  invoice paid.
- **One entry per verified fan:** a signed ID from the seller's existing account system, checked at entry.
- **Seller dashboard:** scheduled ballots, multi-tier pricing, and exports for the door team.
- **Face-value resale:** a winner passes the secret on, and the gate admits whoever holds it once.
- **Mainnet**, with a first real promoter. Nothing in the design depends on testnet.

---

<sub>Keys and node stores are gitignored. The 64-hex values in the committed node configs are public
script hashes. Truce is an entry to the Nervos "Show Me the Use Case" Fiber hackathon (December 2026).
MIT licensed, see [LICENSE](LICENSE).</sub>
