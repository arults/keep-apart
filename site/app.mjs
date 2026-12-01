import {
  DAILY_LINE_KEY,
  DAILY_TRIES_KEY,
  canDraw,
  clipLineToField,
  countsAsTry,
  generatePractice,
  generateToday,
  packDailyLine,
  packDailyTries,
  recordTry,
  resultText,
  scoreLine,
  solvedInTries,
  summarizeScore,
  unpackDailyLine,
  unpackDailyTries,
  washPolygons,
} from "./keep-apart.mjs";

const svg = document.getElementById("field");
const tokensLayer = document.getElementById("tokens");
const sidesLayer = document.getElementById("sides");
const fence = document.getElementById("fence");
const hero = document.getElementById("hero");
const lineEl = document.getElementById("line");
const whenEl = document.getElementById("when");
const stage = document.querySelector(".stage");
const todayBtn = document.getElementById("today");
const practiceBtn = document.getElementById("practice");
const clearBtn = document.getElementById("clear");
const copyBtn = document.getElementById("copy");

let pasture = null;
let mode = "today";
let practiceCount = 0;
let drag = null;
let line = null;
let lineBefore = null;
let tries = 0;

function formatDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function loadToday() {
  mode = "today";
  pasture = generateToday();
  line = null;
  todayBtn.setAttribute("aria-pressed", "true");
  practiceBtn.setAttribute("aria-pressed", "false");
  whenEl.textContent = `${formatDate(pasture.date)} (UTC)`;
  drawTokens();
  recallTries();
  recallLine();
  renderLine();
}

function loadPractice() {
  mode = "practice";
  practiceCount += 1;
  pasture = generatePractice(String(practiceCount));
  line = null;
  todayBtn.setAttribute("aria-pressed", "false");
  practiceBtn.setAttribute("aria-pressed", "true");
  whenEl.textContent = "Practice";
  drawTokens();
  renderLine();
}

function drawTokens() {
  tokensLayer.replaceChildren();
  for (const token of pasture.tokens) {
    const halo = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    halo.setAttribute("class", "halo");
    halo.setAttribute("data-id", token.id);
    halo.setAttribute("cx", String(token.x));
    halo.setAttribute("cy", String(token.y));
    halo.setAttribute("r", String(token.r + 1.35));
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("class", "token");
    c.setAttribute("data-group", token.group);
    c.setAttribute("data-id", token.id);
    c.setAttribute("cx", String(token.x));
    c.setAttribute("cy", String(token.y));
    c.setAttribute("r", String(token.r));
    tokensLayer.append(halo, c);
  }
}

function svgPoint(event) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const loc = pt.matrixTransform(ctm.inverse());
  return { x: loc.x, y: loc.y };
}

function currentScore() {
  if (!line) return null;
  return scoreLine(pasture.tokens, { x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 });
}

function mixedIds(score) {
  if (!score || score.ok || !score.sides) return new Set();
  // A token is mixed if it is on the line, or if flipping assignment
  // still leaves it on the wrong side for the better orientation.
  const ids = new Set();
  const sides = score.sides;
  function mixedIf(aPositive) {
    const bad = [];
    for (const s of sides) {
      if (s.onLine) {
        bad.push(s.id);
        continue;
      }
      const isASide = aPositive ? s.d > 0 : s.d < 0;
      if ((s.group === "a") !== isASide) bad.push(s.id);
    }
    return bad;
  }
  const left = mixedIf(true);
  const right = mixedIf(false);
  const best = left.length <= right.length ? left : right;
  for (const id of best) ids.add(id);
  return ids;
}

function polygon(points, className) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  el.setAttribute("class", className);
  el.setAttribute("points", points.map((p) => `${p.x},${p.y}`).join(" "));
  return el;
}

function paintWashes(score) {
  sidesLayer.replaceChildren();
  if (!score || !line) return;
  const wash = washPolygons(score, { x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 });
  if (!wash) return;
  sidesLayer.append(polygon(wash.gold, "wash-a"), polygon(wash.teal, "wash-b"));
}

function renderLine() {
  const score = currentScore();
  const summary = summarizeScore(score);
  stage.dataset.tone = line ? summary.tone : "idle";
  hero.textContent = line ? summary.hero : "—";
  const solvedToday = mode === "today" && score && score.ok && tries > 0;
  lineEl.textContent = solvedToday ? solvedInTries(tries) : summary.line;
  if (solvedToday) {
    copyBtn.hidden = false;
    copyBtn.dataset.result = resultText(pasture.date, tries);
  } else {
    copyBtn.hidden = true;
    delete copyBtn.dataset.result;
  }

  const mixed = mixedIds(score);
  for (const c of tokensLayer.querySelectorAll(".token, .halo")) {
    c.setAttribute("data-mixed", mixed.has(c.getAttribute("data-id")) ? "true" : "false");
  }

  if (!line) {
    fence.setAttribute("hidden", "");
    fence.removeAttribute("data-state");
    paintWashes(null);
    return;
  }

  const clipped = clipLineToField({ x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 }) || line;
  fence.removeAttribute("hidden");
  fence.setAttribute("data-state", summary.tone === "clear" ? "clear" : "mixed");
  fence.setAttribute("x1", String(clipped.x1));
  fence.setAttribute("y1", String(clipped.y1));
  fence.setAttribute("x2", String(clipped.x2));
  fence.setAttribute("y2", String(clipped.y2));
  paintWashes(score);
}

function rememberLine() {
  if (mode !== "today" || !pasture || !line) return;
  const score = currentScore();
  if (!score || score.reason === "draw a longer line") return;
  const packed = packDailyLine(pasture.date, line);
  if (!packed) return;
  try {
    localStorage.setItem(DAILY_LINE_KEY, packed);
  } catch {
    /* this browser can refuse storage */
  }
}

function forgetLine() {
  try {
    localStorage.removeItem(DAILY_LINE_KEY);
  } catch {
    /* this browser can refuse storage */
  }
}

function recallLine() {
  if (mode !== "today" || !pasture) return;
  try {
    const saved = unpackDailyLine(localStorage.getItem(DAILY_LINE_KEY), pasture.date);
    if (saved) line = saved;
  } catch {
    /* this browser can refuse storage */
  }
}

function recallTries() {
  tries = 0;
  if (mode !== "today" || !pasture) return;
  try {
    tries = unpackDailyTries(localStorage.getItem(DAILY_TRIES_KEY), pasture.date);
  } catch {
    tries = 0;
  }
}

function rememberTries() {
  if (mode !== "today" || !pasture) return;
  const packed = packDailyTries(pasture.date, tries);
  if (!packed) return;
  try {
    localStorage.setItem(DAILY_TRIES_KEY, packed);
  } catch {
    /* this browser can refuse storage */
  }
}

function startDrag(event) {
  if (!canDraw(currentScore())) return;
  const isTouch = event.pointerType === "touch";
  if (!isTouch && event.button != null && event.button !== 0) return;
  event.preventDefault();
  const p = svgPoint(event);
  if (!p) return;
  document.documentElement.classList.add("is-drawing");
  lineBefore = line ? { x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2 } : null;
  drag = { x: p.x, y: p.y, pointerId: event.pointerId };
  line = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  renderLine();
}

function moveDrag(event) {
  if (!drag) return;
  if (event.pointerId != null && drag.pointerId != null && event.pointerId !== drag.pointerId) return;
  event.preventDefault();
  const p = svgPoint(event);
  if (!p) return;
  line = { x1: drag.x, y1: drag.y, x2: p.x, y2: p.y };
  renderLine();
}

function endDrag(event) {
  if (!drag) return;
  if (event && event.pointerId != null && drag.pointerId != null && event.pointerId !== drag.pointerId) {
    return;
  }
  if (
    event &&
    event.type !== "pointercancel" &&
    Number.isFinite(event.clientX) &&
    Number.isFinite(event.clientY)
  ) {
    const p = svgPoint(event);
    if (p) line = { x1: drag.x, y1: drag.y, x2: p.x, y2: p.y };
  }
  const started = { x: drag.x, y: drag.y };
  const finished = line ? { x: line.x2, y: line.y2 } : started;
  drag = null;
  document.documentElement.classList.remove("is-drawing");
  if (!countsAsTry(started, finished)) {
    line = lineBefore;
    lineBefore = null;
    renderLine();
    return;
  }
  const outcome = recordTry(tries, mode, started, finished);
  if (outcome.counted) {
    tries = outcome.tries;
    rememberTries();
  }
  lineBefore = null;
  renderLine();
  rememberLine();
}

svg.addEventListener(
  "pointerdown",
  (event) => {
    if (!canDraw(currentScore())) return;
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      /* capture can fail if the pointer already ended */
    }
    startDrag(event);
  },
  { passive: false }
);
svg.addEventListener("pointermove", moveDrag, { passive: false });
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
window.addEventListener("pointermove", moveDrag, { passive: false });
window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);

todayBtn.addEventListener("click", loadToday);
practiceBtn.addEventListener("click", loadPractice);
clearBtn.addEventListener("click", () => {
  line = null;
  drag = null;
  lineBefore = null;
  if (mode === "today") forgetLine();
  renderLine();
});

copyBtn.addEventListener("click", async () => {
  const text = copyBtn.dataset.result;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = "Copied";
  } catch {
    copyBtn.textContent = "Copy";
  }
  window.setTimeout(() => {
    copyBtn.textContent = "Copy";
  }, 1200);
});

loadToday();
