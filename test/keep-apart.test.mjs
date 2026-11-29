import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  FIELD,
  TOKEN_RADIUS,
  addUtcDays,
  clipLineToField,
  generatePasture,
  generatePractice,
  generateToday,
  scoreLine,
  seedFromKey,
  signedDistance,
  summarizeScore,
  todayKey,
  utcDateString,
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
