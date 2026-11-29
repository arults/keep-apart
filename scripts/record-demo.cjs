const { chromium } = require("/home/box/.npm/_npx/e41f203b7505f1fb/node_modules/playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.KEEP_APART_URL || "http://127.0.0.1:8789";
const outDir = path.resolve(__dirname, "../tmp-record");
const shotDir =
  process.env.SHOT_DIR ||
  path.resolve(
    __dirname,
    "../../logs/contest-packs-2026-11-29-night/reddit-game-of-the-day/screenshots"
  );
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function svgToScreen(page, pt) {
  return page.$eval(
    "#field",
    (svg, pt) => {
      const ctm = svg.getScreenCTM();
      const sp = svg.createSVGPoint();
      sp.x = pt.x;
      sp.y = pt.y;
      const loc = sp.matrixTransform(ctm);
      return { x: loc.x, y: loc.y };
    },
    pt
  );
}

async function dragOnSvg(page, a, b) {
  const p1 = await svgToScreen(page, a);
  const p2 = await svgToScreen(page, b);
  await page.mouse.move(p1.x, p1.y);
  await page.mouse.down();
  const steps = 18;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t);
    await sleep(28);
  }
  await page.mouse.up();
}

async function main() {
  const { generateToday, clipLineToField, scoreLine } = await import(
    pathToFileURLSafe()
  );
  const pasture = generateToday();
  const clipped = clipLineToField(
    { x: pasture.separator.x1, y: pasture.separator.y1 },
    { x: pasture.separator.x2, y: pasture.separator.y2 }
  );
  if (!clipped) throw new Error("could not clip today's separator");
  // Inset so the drag starts and ends on the visible field.
  const dx = clipped.x2 - clipped.x1;
  const dy = clipped.y2 - clipped.y1;
  const L = Math.hypot(dx, dy) || 1;
  const inset = 4;
  const goodA = { x: clipped.x1 + (dx / L) * inset, y: clipped.y1 + (dy / L) * inset };
  const goodB = { x: clipped.x2 - (dx / L) * inset, y: clipped.y2 - (dy / L) * inset };
  const check = scoreLine(pasture.tokens, goodA, goodB);
  if (!check.ok) throw new Error("inset separator is not a solve: " + JSON.stringify(check));

  const herd = pasture.tokens.filter((t) => t.group === "a");
  const wrongA = herd[0];
  const wrongB = herd[Math.min(3, herd.length - 1)];

  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const desktop = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    recordVideo: { dir: outDir, size: { width: 1280, height: 800 } },
  });
  const page = await desktop.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await sleep(1800);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-keepapart-desktop-before.png"),
  });

  await dragOnSvg(page, wrongA, wrongB);
  await page.waitForFunction(() => {
    const t = document.getElementById("hero")?.textContent?.trim();
    return t && t !== "—" && t !== "All apart";
  });
  await sleep(2200);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-keepapart-desktop-mixed.png"),
  });

  await page.click("#clear");
  await sleep(700);
  await dragOnSvg(page, goodA, goodB);
  await page.waitForFunction(
    () => document.getElementById("hero")?.textContent?.trim() === "All apart"
  );
  await sleep(3200);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-keepapart-desktop-apart.png"),
  });

  const video = page.video();
  await page.close();
  const videoPath = await video.path();
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mpage = await mobile.newPage();
  await mpage.goto(BASE, { waitUntil: "networkidle" });
  await sleep(600);
  await mpage.screenshot({
    path: path.join(shotDir, "visual-demo-keepapart-mobile-before.png"),
  });
  await dragOnSvg(mpage, goodA, goodB);
  await mpage.waitForFunction(
    () => document.getElementById("hero")?.textContent?.trim() === "All apart"
  );
  await sleep(800);
  await mpage.screenshot({
    path: path.join(shotDir, "visual-demo-keepapart-mobile-apart.png"),
  });
  await mpage.close();
  await mobile.close();
  await browser.close();
  console.log("VIDEO", videoPath);
}

function pathToFileURLSafe() {
  const file = path.resolve(__dirname, "../lib/keep-apart.mjs");
  return "file://" + file;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
