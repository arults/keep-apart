/**
 * Record a short real-time Keep Apart demo.
 *
 * Desktop play, then a phone-width pass, joined into site/demo.mp4.
 * Needs ffmpeg, Chrome, and playwright-core:
 *   npm install --no-save playwright-core
 *   npm run site
 *   node scripts/record-demo.cjs
 *
 * The recording is a local preview of the page. It is not an official run.
 */
const { chromium } = require("playwright-core");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const BASE = process.env.KEEP_APART_URL || "http://127.0.0.1:8789";
const outDir = path.resolve(__dirname, "../tmp-record");
const shotDir = path.join(outDir, "screenshots");
const finalMp4 = path.resolve(__dirname, "../site/demo.mp4");
fs.mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Chrome not found. Set CHROME_PATH.");
  return found;
}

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

async function installCursor(page) {
  await page.evaluate(() => {
    const c = document.createElement("div");
    c.id = "demo-cursor";
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = [
      "position:fixed",
      "left:0",
      "top:0",
      "width:22px",
      "height:22px",
      "margin:-11px 0 0 -11px",
      "border-radius:50%",
      "border:2px solid #fff",
      "background:rgba(255,255,255,0.2)",
      "box-shadow:0 0 0 1px rgba(0,0,0,0.7), 0 2px 10px rgba(0,0,0,0.45)",
      "z-index:80",
      "pointer-events:none",
      "transform:translate(-80px,-80px)",
    ].join(";");
    document.body.append(c);
  });
}

async function moveCursor(page, p) {
  await page.evaluate((p) => {
    const c = document.getElementById("demo-cursor");
    if (c) c.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }, p);
}

async function dragOnSvg(page, a, b, { touch = false, steps = 22, stepMs = 42 } = {}) {
  const p1 = await svgToScreen(page, a);
  const p2 = await svgToScreen(page, b);
  await moveCursor(page, p1);
  await sleep(280);

  if (!touch) {
    await page.mouse.move(p1.x, p1.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = p1.x + (p2.x - p1.x) * t;
      const y = p1.y + (p2.y - p1.y) * t;
      await page.mouse.move(x, y);
      await moveCursor(page, { x, y });
      await sleep(stepMs);
    }
    await page.mouse.up();
    await moveCursor(page, p2);
    return;
  }

  const client = await page.context().newCDPSession(page);
  const send = (type, x, y) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: Math.round(x), y: Math.round(y), id: 0 }],
    });
  await send("touchStart", p1.x, p1.y);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = p1.x + (p2.x - p1.x) * t;
    const y = p1.y + (p2.y - p1.y) * t;
    await send("touchMove", x, y);
    await moveCursor(page, { x, y });
    await sleep(stepMs);
  }
  await send("touchEnd", p2.x, p2.y);
  await moveCursor(page, p2);
}

async function assertInView(page, selector) {
  const locator = page.locator(selector);
  const count = await locator.count();
  if (count < 1) throw new Error(`${selector} is missing`);
  const vp = page.viewportSize();
  for (let i = 0; i < count; i++) {
    const box = await locator.nth(i).boundingBox();
    if (!box) throw new Error(`${selector}[${i}] is missing`);
    if (box.y < -1 || box.x < -1 || box.y + box.height > vp.height + 1 || box.x + box.width > vp.width + 1) {
      throw new Error(
        `${selector}[${i}] is clipped: x=${box.x.toFixed(1)} y=${box.y.toFixed(1)} w=${box.width.toFixed(1)} h=${box.height.toFixed(1)} vp=${vp.width}x${vp.height}`
      );
    }
  }
}

async function readState(page) {
  return page.evaluate(() => {
    const wash = document.querySelector(".wash-a");
    const style = wash ? getComputedStyle(wash) : null;
      const buttons = [...document.querySelectorAll(".chip, .text")].filter((el) => !el.hidden).map((el) => ({
        id: el.id,
        h: el.getBoundingClientRect().height,
      }));
    return {
      hero: document.getElementById("hero")?.textContent?.trim() || "",
      line: document.getElementById("line")?.textContent?.trim() || "",
      tone: document.querySelector(".stage")?.dataset.tone || "",
      mixed: document.querySelectorAll('.token[data-mixed="true"]').length,
      washes: document.querySelectorAll(".wash-a, .wash-b").length,
      washOpacity: style ? Number(style.opacity) : 0,
      fence: document.getElementById("fence")?.getAttribute("data-state"),
      scrollY: window.scrollY,
      buttons,
      zoomLocked: document.querySelector('meta[name="viewport"]')?.content.includes("maximum-scale") || false,
      link: document.querySelector(".honest a")?.textContent?.trim() || "",
    };
  });
}

function assertPlayable(state, label) {
  if (state.zoomLocked) throw new Error(`${label}: pinch zoom is locked`);
  if (state.link !== "Watch a short run") throw new Error(`${label}: demo link is ${state.link}`);
  for (const button of state.buttons) {
    if (button.h < 44) throw new Error(`${label}: #${button.id} is ${button.h}px tall`);
  }
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}`));
    });
  });
}

function probe(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "ffprobe",
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
      { stdio: ["ignore", "pipe", "inherit"] }
    );
    let raw = "";
    child.stdout.on("data", (chunk) => {
      raw += chunk;
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) reject(new Error(`ffprobe exited ${code}`));
      else resolve(JSON.parse(raw));
    });
  });
}

async function main() {
  const { generateToday, clipLineToField, scoreLine } = await import(
    "file://" + path.resolve(__dirname, "../lib/keep-apart.mjs")
  );
  const pasture = generateToday();
  const clipped = clipLineToField(
    { x: pasture.separator.x1, y: pasture.separator.y1 },
    { x: pasture.separator.x2, y: pasture.separator.y2 }
  );
  if (!clipped) throw new Error("could not clip today's separator");
  const dx = clipped.x2 - clipped.x1;
  const dy = clipped.y2 - clipped.y1;
  const length = Math.hypot(dx, dy) || 1;
  const inset = 6;
  const goodA = { x: clipped.x1 + (dx / length) * inset, y: clipped.y1 + (dy / length) * inset };
  const goodB = { x: clipped.x2 - (dx / length) * inset, y: clipped.y2 - (dy / length) * inset };
  const good = scoreLine(pasture.tokens, goodA, goodB);
  if (!good.ok) throw new Error("inset separator is not a solve");

  const herd = pasture.tokens.filter((t) => t.group === "a");
  const candidates = [
    [{ x: 50, y: 6 }, { x: 50, y: 56 }],
    [{ x: 8, y: 31 }, { x: 92, y: 31 }],
    [herd[0], herd[Math.min(3, herd.length - 1)]],
  ];
  let wrong = null;
  for (const pair of candidates) {
    const score = scoreLine(pasture.tokens, pair[0], pair[1]);
    if (!score.ok && score.reason !== "draw a longer line" && score.mixed >= 1) {
      wrong = pair;
      break;
    }
  }
  if (!wrong) throw new Error("could not find a mixed line for the demo");

  const browser = await chromium.launch({
    executablePath: chromePath(),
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
  await installCursor(page);
  await assertInView(page, "#hero");
  await assertInView(page, "#field");
  await assertInView(page, "p.honest");
  const idle = await readState(page);
  assertPlayable(idle, "desktop idle");
  if (idle.hero !== "—") throw new Error(`desktop idle hero is ${idle.hero}`);
  await page.screenshot({ path: path.join(shotDir, "desktop-idle.png") });
  await sleep(1700);

  const scrollBefore = await page.evaluate(() => window.scrollY);
  await dragOnSvg(page, wrong[0], wrong[1]);
  await page.waitForFunction(() => {
    const tone = document.querySelector(".stage")?.dataset.tone;
    const hero = document.getElementById("hero")?.textContent?.trim();
    return tone === "mixed" && hero && hero !== "—" && hero !== "All apart";
  });
  const mixed = await readState(page);
  if (mixed.mixed < 1) throw new Error("mixed drag did not mark tokens");
  if (mixed.washOpacity < 0.1 || mixed.washOpacity > 0.3) {
    throw new Error(`mixed wash should be a faint split (${mixed.washOpacity})`);
  }
  if (mixed.line !== "still mixed") throw new Error(`mixed line is ${mixed.line}`);
  if ((await page.evaluate(() => window.scrollY)) !== scrollBefore) {
    throw new Error("dragging the field scrolled the page");
  }
  await sleep(2300);
  await page.screenshot({ path: path.join(shotDir, "desktop-mixed.png") });

  await page.click("#clear");
  await page.waitForFunction(() => document.querySelector(".stage")?.dataset.tone === "idle");
  await sleep(550);

  await dragOnSvg(page, goodA, goodB);
  await page.waitForFunction(() => document.getElementById("hero")?.textContent?.trim() === "All apart");
  const apart = await readState(page);
  if (apart.tone !== "clear") throw new Error(`solve tone is ${apart.tone}`);
  if (apart.washes !== 2) throw new Error(`expected two washes, saw ${apart.washes}`);
  if (apart.washOpacity < 0.3) throw new Error(`solve wash is too faint (${apart.washOpacity})`);
  if (apart.mixed !== 0) throw new Error("solve still marks mixed tokens");
  if (!/^Solved in \d+ tries?$/.test(apart.line)) throw new Error(apart.line);
  const copyH = await page.locator("#copy").evaluate((el) => el.getBoundingClientRect().height);
  if (copyH < 44) throw new Error(`copy control is ${copyH}px`);
  await sleep(5200);
  await page.screenshot({ path: path.join(shotDir, "desktop-apart.png") });

  const desktopVideo = page.video();
  await page.close();
  const desktopPath = await desktopVideo.path();
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir: outDir, size: { width: 390, height: 844 } },
  });
  const mpage = await mobile.newPage();
  await mpage.goto(BASE, { waitUntil: "networkidle" });
  await installCursor(mpage);
  await assertInView(mpage, "#hero");
  await assertInView(mpage, "#field");
  const mobileIdle = await readState(mpage);
  assertPlayable(mobileIdle, "mobile idle");
  await mpage.screenshot({ path: path.join(shotDir, "mobile-idle.png") });
  await sleep(900);

  const mobileScroll = await mpage.evaluate(() => window.scrollY);
  await dragOnSvg(mpage, goodA, goodB, { touch: true, steps: 20, stepMs: 46 });
  await mpage.waitForFunction(() => document.getElementById("hero")?.textContent?.trim() === "All apart");
  if ((await mpage.evaluate(() => window.scrollY)) !== mobileScroll) {
    throw new Error("a finger drag scrolled the phone page");
  }
  const mobileApart = await readState(mpage);
  if (mobileApart.washOpacity < 0.3) throw new Error("mobile solve wash is too faint");
  await sleep(2800);
  await mpage.screenshot({ path: path.join(shotDir, "mobile-apart.png") });

  const mobileVideo = mpage.video();
  await mpage.close();
  const mobilePath = await mobileVideo.path();
  await mobile.close();
  await browser.close();

  const desktopWebm = path.join(outDir, "desktop.webm");
  const mobileWebm = path.join(outDir, "mobile.webm");
  fs.copyFileSync(desktopPath, desktopWebm);
  fs.copyFileSync(mobilePath, mobileWebm);

  const bg = "0x070908";
  await run("ffmpeg", [
    "-y",
    "-i",
    desktopWebm,
    "-i",
    mobileWebm,
    "-filter_complex",
    [
      `[0:v]fps=25,scale=1280:800:force_original_aspect_ratio=decrease,pad=1280:800:(ow-iw)/2:(oh-ih)/2:color=${bg},setsar=1[d]`,
      // The phone column ends well above the bottom of an 844-tall screen.
      // Crop that empty band so the phone pass stays large in the 1280x800 frame.
      `[1:v]fps=25,crop=390:640:0:0,scale=1280:800:force_original_aspect_ratio=decrease,pad=1280:800:(ow-iw)/2:(oh-ih)/2:color=${bg},setsar=1[m]`,
      `[d][m]concat=n=2:v=1:a=0[v]`,
    ].join(";"),
    "-map",
    "[v]",
    "-an",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "25",
    "-crf",
    "20",
    "-preset",
    "medium",
    "-movflags",
    "+faststart",
    finalMp4,
  ]);

  const info = await probe(finalMp4);
  const video = info.streams.find((s) => s.codec_type === "video");
  const audio = info.streams.find((s) => s.codec_type === "audio");
  const duration = Number(info.format.duration);
  console.log(
    JSON.stringify(
      {
        file: finalMp4,
        duration,
        codec: video && video.codec_name,
        width: video && video.width,
        height: video && video.height,
        fps: video && video.avg_frame_rate,
        audio: Boolean(audio),
        bytes: Number(info.format.size),
      },
      null,
      2
    )
  );
  if (!video || video.codec_name !== "h264") throw new Error("demo is not h264");
  if (video.width !== 1280 || video.height !== 800) throw new Error("demo is not 1280x800");
  if (audio) throw new Error("demo should have no audio");
  if (duration < 15 || duration > 25) {
    throw new Error(`demo duration ${duration}s is outside 15–25s`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
