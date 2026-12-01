/**
 * Keep Apart — one straight line must keep two sides apart.
 * Status comes from the geometry, not from a guess.
 */

export const FIELD = { width: 100, height: 62, margin: 8 };
export const TOKEN_RADIUS = 2.15;
export const ON_LINE = 0.16; // a token this close to the line is not apart

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function utcDateString(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addUtcDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return utcDateString(dt);
}

export function seedFromKey(key) {
  let h = 2166136261;
  const s = String(key);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

function len(x, y) {
  return Math.hypot(x, y);
}

function normalize(x, y) {
  const l = len(x, y) || 1;
  return [x / l, y / l];
}

export function lineFromPoints(a, b) {
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/** Signed distance from point p to the infinite line through a-b. */
export function signedDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = len(dx, dy);
  if (l < 1e-9) return Infinity;
  return ((p.x - a.x) * dy - (p.y - a.y) * dx) / l;
}

/**
 * Count how many tokens are on the wrong side or on the line.
 * The two orientations of the line are tried; the better one is kept.
 */
export function scoreLine(tokens, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (len(dx, dy) < 0.8) {
    return {
      mixed: tokens.length,
      onLine: 0,
      sides: [],
      ok: false,
      reason: "draw a longer line",
    };
  }

  const sides = tokens.map((t) => {
    const d = signedDistance(t, a, b);
    const onLine = Math.abs(d) <= ON_LINE + t.r * 0.15;
    return { id: t.id, group: t.group, d, onLine };
  });

  function mixedIf(aPositive) {
    let mixed = 0;
    let onLine = 0;
    for (const s of sides) {
      if (s.onLine) {
        mixed += 1;
        onLine += 1;
        continue;
      }
      const isASide = aPositive ? s.d > 0 : s.d < 0;
      const shouldBeA = s.group === "a";
      if (isASide !== shouldBeA) mixed += 1;
    }
    return { mixed, onLine };
  }

  const left = mixedIf(true);
  const right = mixedIf(false);
  // Tie goes to "positive side is gold" so the wash does not flicker.
  const aPositive = left.mixed <= right.mixed;
  const best = aPositive ? left : right;
  return {
    mixed: best.mixed,
    onLine: best.onLine,
    sides,
    ok: best.mixed === 0,
    aPositive,
    reason: best.mixed === 0 ? "all apart" : "",
  };
}

/** A solved line stays put. A mixed line can be drawn over. */
export function canDraw(score) {
  return !(score && score.ok);
}

/** Shorter than this is a tap, not a try. The line does not snap. */
export const TRY_LENGTH = 4;

export function countsAsTry(a, b) {
  if (!a || !b) return false;
  const dx = Number(b.x) - Number(a.x);
  const dy = Number(b.y) - Number(a.y);
  if (![dx, dy].every(Number.isFinite)) return false;
  return Math.hypot(dx, dy) >= TRY_LENGTH;
}

/**
 * Today's tries only. Practice never changes the count.
 * A short tap does not add one. The next UTC day starts again at 0.
 */
export function recordTry(tries, mode, a, b) {
  const current = Number.isInteger(tries) && tries >= 0 ? tries : 0;
  if (mode !== "today" || !countsAsTry(a, b)) return { tries: current, counted: false };
  return { tries: current + 1, counted: true };
}

export function solvedInTries(tries) {
  const n = Number.isInteger(tries) && tries > 0 ? tries : 0;
  if (n === 1) return "Solved in 1 try";
  return `Solved in ${n} tries`;
}

/** Plain text a player can paste. No link. */
export function resultText(date, tries) {
  return `Keep Apart ${date} — ${solvedInTries(tries)}`;
}

export const DAILY_LINE_KEY = "keep-apart-line";
export const DAILY_TRIES_KEY = "keep-apart-tries";

export function packDailyTries(date, tries) {
  const n = Number(tries);
  if (!date || !Number.isInteger(n) || n < 0) return null;
  return JSON.stringify({ date: String(date), tries: n });
}

export function unpackDailyTries(raw, date) {
  if (typeof raw !== "string" || !date) return 0;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!data || data.date !== String(date)) return 0;
  const n = Number(data.tries);
  if (!Number.isInteger(n) || n < 0) return 0;
  return n;
}

/** Remember one line for this UTC day. A later day does not read it. */
export function packDailyLine(date, line) {
  if (!date || !line) return null;
  const x1 = Number(line.x1);
  const y1 = Number(line.y1);
  const x2 = Number(line.x2);
  const y2 = Number(line.y2);
  if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
  return JSON.stringify({ date: String(date), x1, y1, x2, y2 });
}

export function unpackDailyLine(raw, date) {
  if (typeof raw !== "string" || !date) return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || data.date !== String(date)) return null;
  const line = {
    x1: Number(data.x1),
    y1: Number(data.y1),
    x2: Number(data.x2),
    y2: Number(data.y2),
  };
  if (![line.x1, line.y1, line.x2, line.y2].every(Number.isFinite)) return null;
  return line;
}

export function summarizeScore(score) {
  if (!score) {
    return { hero: "—", line: "Gold one side. Teal the other.", tone: "idle" };
  }
  if (score.reason === "draw a longer line") {
    return { hero: "—", line: "Draw a longer line.", tone: "idle" };
  }
  if (score.ok) {
    return { hero: "All apart", line: "The two sides are apart.", tone: "clear" };
  }
  return {
    hero: String(score.mixed),
    line: "still mixed",
    tone: "mixed",
  };
}

function inBounds(x, y, r) {
  return (
    x >= FIELD.margin + r &&
    y >= FIELD.margin + r &&
    x <= FIELD.width - FIELD.margin - r &&
    y <= FIELD.height - FIELD.margin - r
  );
}

function farEnough(x, y, placed, minDist) {
  for (const p of placed) {
    if (Math.hypot(x - p.x, y - p.y) < minDist) return false;
  }
  return true;
}

/**
 * Build a daily (or practice) pasture that is linearly separable,
 * with a tight corridor so the line has to go through the gap.
 */
export function generatePasture(key, options = {}) {
  const seed = typeof key === "number" ? key >>> 0 : seedFromKey(String(key));
  const rand = mulberry32(seed);
  const attempts = options.attempts ?? 80;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const local = mulberry32((seed + attempt * 9973) >>> 0);
    const pasture = tryGenerate(local, seed, attempt);
    if (pasture) return pasture;
  }

  // Last-resort easy but still solvable pasture (should be rare).
  return fallbackPasture(seed);
}

function tryGenerate(rand, seed, attempt) {
  const angle = rand() * Math.PI;
  const nx = Math.cos(angle);
  const ny = Math.sin(angle);
  const tx = -ny;
  const ty = nx;

  const cx = FIELD.width / 2 + (rand() - 0.5) * 10;
  const cy = FIELD.height / 2 + (rand() - 0.5) * 6;
  // Tight gap, in field units. Slightly tighter on later days' attempts? keep steady.
  const gap = 5.6 + rand() * 2.2;
  const half = gap / 2;
  const alongSpan = 28 + rand() * 10;
  const countA = 6 + Math.floor(rand() * 3); // 6-8
  const countB = 6 + Math.floor(rand() * 3);

  const tokens = [];
  const r = TOKEN_RADIUS;
  const minDist = r * 2.6;

  function placeGroup(group, sign, count) {
    let guards = 0;
    while (tokens.filter((t) => t.group === group).length < count) {
      guards += 1;
      if (guards > 400) return false;
      const along = (rand() - 0.5) * 2 * alongSpan;
      // Most tokens sit close to the corridor; a few sit farther back.
      const extra = rand() < 0.7 ? rand() * 6.5 : 6.5 + rand() * 10;
      const dist = half + r + 0.35 + extra;
      const x = cx + tx * along + nx * sign * dist;
      const y = cy + ty * along + ny * sign * dist;
      if (!inBounds(x, y, r)) continue;
      if (!farEnough(x, y, tokens, minDist)) continue;
      tokens.push({
        id: `${group}${tokens.filter((t) => t.group === group).length}`,
        group,
        x,
        y,
        r,
      });
    }
    return true;
  }

  if (!placeGroup("a", 1, countA)) return null;
  if (!placeGroup("b", -1, countB)) return null;

  const separator = {
    x1: cx - tx * 80,
    y1: cy - ty * 80,
    x2: cx + tx * 80,
    y2: cy + ty * 80,
    nx,
    ny,
    cx,
    cy,
    gap,
  };

  const score = scoreLine(
    tokens,
    { x: separator.x1, y: separator.y1 },
    { x: separator.x2, y: separator.y2 }
  );
  if (!score.ok) return null;

  // Reject trivial pastures: the true corridor should be tight.
  if (gap > 9.2) return null;

  // Reject if a horizontal or vertical mid line already solves and the
  // true line is very tilted — actually allow these; they are fair days.

  return {
    keySeed: seed,
    attempt,
    tokens,
    separator,
    field: { ...FIELD },
  };
}

function fallbackPasture(seed) {
  const tokens = [];
  const r = TOKEN_RADIUS;
  const cy = FIELD.height / 2;
  for (let i = 0; i < 7; i++) {
    const x = 18 + i * 10;
    tokens.push({ id: `a${i}`, group: "a", x, y: cy - 8, r });
    tokens.push({ id: `b${i}`, group: "b", x, y: cy + 8, r });
  }
  return {
    keySeed: seed,
    attempt: -1,
    tokens,
    separator: {
      x1: 0,
      y1: cy,
      x2: FIELD.width,
      y2: cy,
      nx: 0,
      ny: 1,
      cx: FIELD.width / 2,
      cy,
      gap: 16,
    },
    field: { ...FIELD },
    fallback: true,
  };
}

export function todayKey(date = new Date()) {
  return `keep-apart:${utcDateString(date)}`;
}

export function generateToday(date = new Date()) {
  const iso = utcDateString(date);
  const pasture = generatePasture(todayKey(date));
  return { ...pasture, date: iso, practice: false };
}

export function generatePractice(seedText) {
  const key = `keep-apart:practice:${seedText}`;
  const pasture = generatePasture(key);
  return { ...pasture, date: "", practice: true, practiceKey: String(seedText) };
}

/** Clip an infinite line to the field rectangle for drawing. */
export function clipLineToField(a, b, field = FIELD) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return null;

  const edges = [
    { x1: 0, y1: 0, x2: field.width, y2: 0 },
    { x1: field.width, y1: 0, x2: field.width, y2: field.height },
    { x1: field.width, y1: field.height, x2: 0, y2: field.height },
    { x1: 0, y1: field.height, x2: 0, y2: 0 },
  ];

  const hits = [];
  for (const e of edges) {
    const hit = segmentIntersection(a, b, { x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }, true);
    if (hit) hits.push(hit);
  }

  // Dedup corners
  const uniq = [];
  for (const h of hits) {
    if (!uniq.some((u) => Math.hypot(u.x - h.x, u.y - h.y) < 0.01)) uniq.push(h);
  }
  if (uniq.length < 2) return null;
  // Furthest pair
  let best = [uniq[0], uniq[1]];
  let bestD = -1;
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      const d = Math.hypot(uniq[i].x - uniq[j].x, uniq[i].y - uniq[j].y);
      if (d > bestD) {
        bestD = d;
        best = [uniq[i], uniq[j]];
      }
    }
  }
  return { x1: best[0].x, y1: best[0].y, x2: best[1].x, y2: best[1].y };
}

function boundaryPosition(p, field) {
  const W = field.width;
  const H = field.height;
  const eps = 0.12;
  const x = Math.min(W, Math.max(0, p.x));
  const y = Math.min(H, Math.max(0, p.y));
  const onTop = Math.abs(p.y) <= eps;
  const onRight = Math.abs(p.x - W) <= eps;
  const onBottom = Math.abs(p.y - H) <= eps;
  const onLeft = Math.abs(p.x) <= eps;
  if (onTop) return x;
  if (onRight) return W + y;
  if (onBottom) return W + H + (W - x);
  if (onLeft) return 2 * W + H + (H - y);
  const dTop = Math.abs(p.y);
  const dRight = Math.abs(p.x - W);
  const dBottom = Math.abs(p.y - H);
  const dLeft = Math.abs(p.x);
  const nearest = Math.min(dTop, dRight, dBottom, dLeft);
  if (nearest > 0.6) return null;
  if (nearest === dTop) return x;
  if (nearest === dRight) return W + y;
  if (nearest === dBottom) return W + H + (W - x);
  return 2 * W + H + (H - y);
}

/**
 * Split the field rectangle into the two half-planes of the infinite line a-b.
 * `positive` is the side where signed distance is greater than zero.
 */
export function splitField(a, b, field = FIELD) {
  const clipped = clipLineToField(a, b, field);
  if (!clipped) return null;
  const W = field.width;
  const H = field.height;
  const corners = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: H },
    { x: 0, y: H },
  ];
  const pts = corners.map((c) => ({
    x: c.x,
    y: c.y,
    s: boundaryPosition(c, field),
    kind: "corner",
  }));
  for (const hit of [
    { x: clipped.x1, y: clipped.y1 },
    { x: clipped.x2, y: clipped.y2 },
  ]) {
    const s = boundaryPosition(hit, field);
    if (s == null) return null;
    const existing = pts.find(
      (p) => Math.hypot(p.x - hit.x, p.y - hit.y) < 0.2 || Math.abs(p.s - s) < 0.2
    );
    if (existing) existing.kind = "cut";
    else pts.push({ x: hit.x, y: hit.y, s, kind: "cut" });
  }
  pts.sort((p, q) => p.s - q.s);
  const cuts = pts.filter((p) => p.kind === "cut");
  if (cuts.length !== 2) return null;

  function chain(from, to) {
    const start = pts.indexOf(from);
    const out = [];
    for (let k = 0; k <= pts.length; k++) {
      const p = pts[(start + k) % pts.length];
      out.push({ x: p.x, y: p.y });
      if (k > 0 && p === to) break;
    }
    return out;
  }

  function sideOf(poly) {
    let twice = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const cross = p.x * q.y - q.x * p.y;
      twice += cross;
      cx += (p.x + q.x) * cross;
      cy += (p.y + q.y) * cross;
    }
    if (Math.abs(twice) < 1e-6) return 0;
    return signedDistance({ x: cx / (3 * twice), y: cy / (3 * twice) }, a, b);
  }

  const chainA = chain(cuts[0], cuts[1]);
  const chainB = chain(cuts[1], cuts[0]);
  let dA = sideOf(chainA);
  let dB = sideOf(chainB);
  if (dA === 0 && dB === 0) return null;
  if (dA === 0) dA = -Math.sign(dB) || -1;
  if (dB === 0) dB = -Math.sign(dA) || -1;
  const positive = dA > 0 ? chainA : chainB;
  const negative = dA > 0 ? chainB : chainA;
  return { positive, negative, clipped };
}

/**
 * Gold and teal halves for the better reading of this line.
 * A short scribble has no wash. `solved` is true only when the sides are apart.
 */
export function washPolygons(score, a, b, field = FIELD) {
  if (!score || score.reason === "draw a longer line" || !Array.isArray(score.sides)) return null;
  const split = splitField(a, b, field);
  if (!split) return null;
  const gold = score.aPositive ? split.positive : split.negative;
  const teal = score.aPositive ? split.negative : split.positive;
  return { gold, teal, clipped: split.clipped, solved: score.ok === true };
}

function segmentIntersection(a, b, c, d, infiniteAB) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const qp = { x: c.x - a.x, y: c.y - a.y };
  const t = (qp.x * s.y - qp.y * s.x) / den;
  const u = (qp.x * r.y - qp.y * r.x) / den;
  if (!infiniteAB && (t < -1e-9 || t > 1 + 1e-9)) return null;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}
