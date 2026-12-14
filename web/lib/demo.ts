// Demo ballot shown on the public site until a live ballot is open. Numbers are consistent with each other:
// 48,210 entries for 12,000 seats is a 1-in-4 chance; 4,500 CKB face value.
export const DEMO = {
  id: "012",
  artist: "Ńlá & The Tide",
  venue: "Harbour Arena",
  city: "Lagos",
  dateLabel: "Sat 19 Dec",
  entries: 48210,
  seats: 12000,
  price: 4500,
  drawBlock: 18402117,
};

/** the demo draw is always at the next 22:00 UTC, so the countdown on the site is always live */
export function nextDraw(now = Date.now()) {
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 22, 0, 0);
  return t > now ? t : t + 86400000;
}

export function fmtCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? [h, m, x] : [m, x]).map((n) => String(n).padStart(2, "0")).join(":");
}

export const fmt = (n: number) => n.toLocaleString("en-US");
