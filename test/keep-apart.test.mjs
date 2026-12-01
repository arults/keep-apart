import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  FIELD,
  TOKEN_RADIUS,
  addUtcDays,
  canDraw,
  clipLineToField,
  countsAsTry,
  packDailyTries,
  recordTry,
  resultText,
  solvedInTries,
  unpackDailyTries,
  generatePasture,
  generatePractice,
  generateToday,
  packDailyLine,
  scoreLine,
  seedFromKey,
  signedDistance,
  splitField,
  summarizeScore,
  todayKey,
  unpackDailyLine,
  utcDateString,
  washPolygons,
} from "../lib/keep-apart.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the site and shared copies match the library", () => {
  const a = readFileSync(join(root, "lib", "keep-apart.mjs"), "utf8");
  const b = readFileSync(join(root, "site", "keep-apart.mjs"), "utf8");
  const c = readFileSync(join(root, "src", "shared", "keep-apart.mjs"), "utf8");
  assert.equal(a, b);
  assert.equal(a, c);
});

test("today's key uses the UTC date", () => {
  const d = new Date("2026-11-29T16:00:00Z");
  assert.equal(utcDateString(d), "2026-11-29");
  assert.equal(todayKey(d), "keep-apart:2026-11-29");
  assert.equal(addUtcDays("2026-11-29", 1), "2026-11-30");
});

test("the same day always produces the same pasture", () => {
  const a = generatePasture("keep-apart:2026-11-29");
  const b = generatePasture("keep-apart:2026-11-29");
  assert.deepEqual(
    a.tokens.map((t) => [t.id, t.group, t.x, t.y]),
    b.tokens.map((t) => [t.id, t.group, t.x, t.y])
  );
  assert.equal(a.fallback, undefined);
});

test("adjacent UTC days are not the same pasture", () => {
  const a = generatePasture("keep-apart:2026-11-29");
  const b = generatePasture("keep-apart:2026-11-30");
  assert.notDeepEqual(
    a.tokens.map((t) => [t.x, t.y]),
    b.tokens.map((t) => [t.x, t.y])
  );
});

test("a year of official-style UTC days is solvable and in bounds", () => {
  let fallbacks = 0;
  let start = "2026-11-11";
  for (let i = 0; i < 365; i++) {
    const iso = addUtcDays(start, i);
    const pasture = generatePasture(`keep-apart:${iso}`);
    if (pasture.fallback) fallbacks += 1;
    assert.ok(pasture.tokens.length >= 12, iso);
    for (const t of pasture.tokens) {
      assert.ok(t.x >= FIELD.margin + t.r - 1e-6, `${iso} ${t.id} x`);
      assert.ok(t.y >= FIELD.margin + t.r - 1e-6, `${iso} ${t.id} y`);
      assert.ok(t.x <= FIELD.width - FIELD.margin - t.r + 1e-6, `${iso} ${t.id} x2`);
      assert.ok(t.y <= FIELD.height - FIELD.margin - t.r + 1e-6, `${iso} ${t.id} y2`);
    }
    const sep = pasture.separator;
    const score = scoreLine(
      pasture.tokens,
      { x: sep.x1, y: sep.y1 },
      { x: sep.x2, y: sep.y2 }
    );
    assert.equal(score.ok, true, `day ${iso} should be separable`);
    assert.equal(score.mixed, 0);
  }
  assert.ok(fallbacks <= 5, `too many fallback days: ${fallbacks}`);
});

test("a line through a token is not a solve", () => {
  const pasture = generatePasture("keep-apart:2026-12-01");
  const t = pasture.tokens[0];
  const nx = pasture.separator.nx;
  const ny = pasture.separator.ny;
  const a = { x: t.x - ny * 20, y: t.y + nx * 20 };
  const b = { x: t.x + ny * 20, y: t.y - nx * 20 };
  const score = scoreLine(pasture.tokens, a, b);
  assert.equal(score.ok, false);
  assert.ok(score.onLine >= 1);
});

test("a short scribble is not a solve", () => {
  const pasture = generateToday(new Date("2026-11-29T16:00:00Z"));
  const t = pasture.tokens[0];
  const score = scoreLine(pasture.tokens, { x: t.x, y: t.y }, { x: t.x + 0.2, y: t.y });
  assert.equal(score.ok, false);
  assert.equal(score.reason, "draw a longer line");
  assert.equal(summarizeScore(score).hero, "—");
  assert.equal(summarizeScore(score).line, "Draw a longer line.");
  assert.equal(summarizeScore(null).line, "Gold one side. Teal the other.");
  assert.equal(canDraw(null), true);
  assert.equal(canDraw(score), true);
  assert.equal(washPolygons(score, { x: t.x, y: t.y }, { x: t.x + 0.2, y: t.y }), null);
});

test("a wrong line through one herd leaves tokens mixed", () => {
  const pasture = generatePasture("keep-apart:2026-11-29");
  const herd = pasture.tokens.filter((t) => t.group === "a");
  const a = herd[0];
  const b = herd[Math.min(2, herd.length - 1)];
  const score = scoreLine(pasture.tokens, a, b);
  assert.equal(score.ok, false);
  assert.ok(score.mixed >= 1);
  const summary = summarizeScore(score);
  assert.equal(summary.tone, "mixed");
  assert.equal(summary.hero, String(score.mixed));
});

test("summarizeScore names a clean solve", () => {
  const pasture = generatePractice("alpha");
  const sep = pasture.separator;
  const score = scoreLine(
    pasture.tokens,
    { x: sep.x1, y: sep.y1 },
    { x: sep.x2, y: sep.y2 }
  );
  const summary = summarizeScore(score);
  assert.equal(summary.hero, "All apart");
  assert.equal(summary.tone, "clear");
});

test("clipLineToField crosses the field", () => {
  const clipped = clipLineToField({ x: -10, y: 31 }, { x: 110, y: 31 });
  assert.ok(clipped);
  assert.ok(Math.abs(clipped.y1 - 31) < 0.01);
  assert.ok(Math.abs(clipped.y2 - 31) < 0.01);
});

test("seedFromKey is stable", () => {
  assert.equal(seedFromKey("keep-apart:2026-11-29"), seedFromKey("keep-apart:2026-11-29"));
  assert.notEqual(seedFromKey("keep-apart:2026-11-29"), seedFromKey("keep-apart:2026-11-30"));
});

test("tokens have a consistent radius", () => {
  const pasture = generateToday(new Date("2026-11-29T16:00:00Z"));
  assert.ok(pasture.tokens.every((t) => t.r === TOKEN_RADIUS));
});

function polygonArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const crosses = (yi > p.y) !== (yj > p.y);
    if (!crosses) continue;
    const xAt = ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (p.x < xAt) inside = !inside;
  }
  return inside;
}

function assertPartition(split, label) {
  assert.ok(split, label);
  assert.ok(split.positive.length >= 3, label);
  assert.ok(split.negative.length >= 3, label);
  const area = polygonArea(split.positive) + polygonArea(split.negative);
  assert.ok(Math.abs(area - FIELD.width * FIELD.height) < 1.5, `${label} area ${area}`);
}

test("a horizontal line splits the field into two halves", () => {
  const split = splitField({ x: -10, y: 31 }, { x: 110, y: 31 });
  assertPartition(split, "horizontal");
  const sample = { x: 50, y: 10 };
  assert.ok(signedDistance(sample, { x: -10, y: 31 }, { x: 110, y: 31 }) > 0);
  assert.equal(pointInPoly(sample, split.positive), true);
  assert.equal(pointInPoly({ x: 50, y: 50 }, split.negative), true);
  assert.equal(pointInPoly(sample, split.negative), false);
});

test("a vertical line keeps left and right apart", () => {
  const split = splitField({ x: 40, y: -5 }, { x: 40, y: 80 });
  assertPartition(split, "vertical");
  assert.equal(pointInPoly({ x: 10, y: 30 }, split.negative), true);
  assert.equal(pointInPoly({ x: 80, y: 30 }, split.positive), true);
});

test("a real solve paints gold and teal on the matching sides", () => {
  const pasture = generatePasture("keep-apart:2026-11-29");
  const sep = pasture.separator;
  const a = { x: sep.x1, y: sep.y1 };
  const b = { x: sep.x2, y: sep.y2 };
  const score = scoreLine(pasture.tokens, a, b);
  assert.equal(score.ok, true);
  assert.equal(score.aPositive, true);
  const wash = washPolygons(score, a, b);
  assert.equal(wash.solved, true);
  assertPartition({ positive: wash.gold, negative: wash.teal }, "solve wash");
  for (const token of pasture.tokens) {
    const onGold = pointInPoly(token, wash.gold);
    const onTeal = pointInPoly(token, wash.teal);
    assert.equal(onGold, token.group === "a", token.id);
    assert.equal(onTeal, token.group === "b", token.id);
  }

  const flipped = scoreLine(pasture.tokens, b, a);
  assert.equal(flipped.ok, true);
  assert.equal(flipped.aPositive, false);
  const washFlip = washPolygons(flipped, b, a);
  assert.equal(washFlip.solved, true);
  for (const token of pasture.tokens) {
    assert.equal(pointInPoly(token, washFlip.gold), token.group === "a", `flip ${token.id}`);
    assert.equal(pointInPoly(token, washFlip.teal), token.group === "b", `flip ${token.id}`);
  }
});

test("a year of solves puts each group on its own wash", () => {
  let start = "2026-11-11";
  for (let i = 0; i < 365; i++) {
    const iso = addUtcDays(start, i);
    const pasture = generatePasture(`keep-apart:${iso}`);
    const sep = pasture.separator;
    const a = { x: sep.x1, y: sep.y1 };
    const b = { x: sep.x2, y: sep.y2 };
    const score = scoreLine(pasture.tokens, a, b);
    const wash = washPolygons(score, a, b);
    assert.equal(wash && wash.solved, true, iso);
    assertPartition({ positive: wash.gold, negative: wash.teal }, iso);
    for (const token of pasture.tokens) {
      assert.equal(pointInPoly(token, wash.gold), token.group === "a", `${iso} ${token.id}`);
      assert.equal(pointInPoly(token, wash.teal), token.group === "b", `${iso} ${token.id}`);
    }
  }
});

test("a wrong line still splits the field but is not a solve", () => {
  const pasture = generatePasture("keep-apart:2026-11-29");
  const herd = pasture.tokens.filter((t) => t.group === "a");
  const a = herd[0];
  const b = herd[Math.min(2, herd.length - 1)];
  const score = scoreLine(pasture.tokens, a, b);
  const wash = washPolygons(score, a, b);
  assert.equal(score.ok, false);
  assert.equal(wash.solved, false);
  assertPartition({ positive: wash.gold, negative: wash.teal }, "mixed wash");
  const misplaced = pasture.tokens.filter((token) => {
    const onGold = pointInPoly(token, wash.gold);
    return token.group === "a" ? !onGold : onGold;
  });
  assert.ok(misplaced.length >= 1);
});

test("the page keeps pinch zoom and does not call the run official", () => {
  const html = readFileSync(join(root, "site", "index.html"), "utf8");
  const app = readFileSync(join(root, "site", "app.mjs"), "utf8");
  const css = readFileSync(join(root, "site", "styles.css"), "utf8");
  assert.equal(html.includes("maximum-scale"), false);
  assert.equal(html.includes("official run"), false);
  assert.match(html, /Watch a short run/);
  assert.match(html, /This is a local preview, not a published Reddit app\./);
  assert.match(app, /washPolygons/);
  assert.doesNotMatch(app, /skip complex polygons/);
  assert.match(css, /touch-action:\s*none/);
  assert.match(css, /\.stage\[data-tone="clear"\] \.wash-a \{ opacity: 0\.[3-9]/);
  assert.match(css, /\.stage\[data-tone="mixed"\] \.wash-a \{ opacity: 0\.18/);
  assert.match(html, /Gold one side\. Teal the other\./);
  assert.match(app, /canDraw/);
});

test("today's line is kept for that UTC day only", () => {
  const line = { x1: 10, y1: 4, x2: 90, y2: 58 };
  const packed = packDailyLine("2026-11-30", line);
  assert.deepEqual(unpackDailyLine(packed, "2026-11-30"), line);
  assert.equal(unpackDailyLine(packed, "2026-12-01"), null);
  assert.equal(unpackDailyLine("{", "2026-11-30"), null);
  assert.equal(unpackDailyLine(null, "2026-11-30"), null);
  assert.equal(packDailyLine("2026-11-30", { x1: 1, y1: 2, x2: "no", y2: 4 }), null);
});

test("a short tap is not a try and a real drag is", () => {
  const start = { x: 10, y: 10 };
  assert.equal(countsAsTry(start, { x: 10.2, y: 10 }), false);
  assert.equal(countsAsTry(start, { x: 13.9, y: 10 }), false);
  assert.equal(countsAsTry(start, { x: 14, y: 10 }), true);
  assert.equal(countsAsTry(start, { x: 40, y: 30 }), true);
  assert.equal(countsAsTry(null, start), false);

  const tap = recordTry(2, "today", start, { x: 12, y: 11 });
  assert.equal(tap.counted, false);
  assert.equal(tap.tries, 2);
  const drag = recordTry(2, "today", start, { x: 30, y: 20 });
  assert.equal(drag.counted, true);
  assert.equal(drag.tries, 3);
  const practice = recordTry(2, "practice", start, { x: 30, y: 20 });
  assert.equal(practice.counted, false);
  assert.equal(practice.tries, 2);
});

test("today's try count resets on the next UTC day", () => {
  const packed = packDailyTries("2026-12-01", 3);
  assert.equal(unpackDailyTries(packed, "2026-12-01"), 3);
  assert.equal(unpackDailyTries(packed, "2026-12-02"), 0);
  assert.equal(unpackDailyTries("nope", "2026-12-01"), 0);
  assert.equal(unpackDailyTries(null, "2026-12-01"), 0);
  assert.equal(solvedInTries(1), "Solved in 1 try");
  assert.equal(solvedInTries(3), "Solved in 3 tries");
  const text = resultText("2026-12-01", 3);
  assert.equal(text, "Keep Apart 2026-12-01 — Solved in 3 tries");
  assert.equal(text.includes("http"), false);
});

test("a solved line stays, and a mixed line can be drawn again", () => {
  const pasture = generatePasture("keep-apart:2026-11-30");
  const sep = pasture.separator;
  const solved = scoreLine(
    pasture.tokens,
    { x: sep.x1, y: sep.y1 },
    { x: sep.x2, y: sep.y2 }
  );
  assert.equal(canDraw(solved), false);
  const herd = pasture.tokens.filter((t) => t.group === "a");
  const mixed = scoreLine(pasture.tokens, herd[0], herd[Math.min(2, herd.length - 1)]);
  assert.equal(mixed.ok, false);
  assert.equal(canDraw(mixed), true);
});
