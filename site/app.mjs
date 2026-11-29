import {
  clipLineToField,
  generatePractice,
  generateToday,
  scoreLine,
  summarizeScore,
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

let pasture = null;
let mode = "today";
let practiceCount = 0;
let drag = null;
let line = null;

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
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("class", "token");
    c.setAttribute("data-group", token.group);
    c.setAttribute("data-id", token.id);
    c.setAttribute("cx", String(token.x));
    c.setAttribute("cy", String(token.y));
    c.setAttribute("r", String(token.r));
    tokensLayer.append(c);
  }
}

function svgPoint(event) {
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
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

function paintWashes(score) {
  sidesLayer.replaceChildren();
  if (!score || !score.ok || !line) return;
  const clipped = clipLineToField({ x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 });
  if (!clipped) return;
  // Two large half-plane washes by a wide stroke offset is hard in SVG;
  // skip complex polygons and just leave the clear typography as the result.
}

function renderLine() {
  const score = currentScore();
  const summary = summarizeScore(score);
  stage.dataset.tone = line ? summary.tone : "idle";
  hero.textContent = line ? summary.hero : "—";
  lineEl.textContent = line ? summary.line : "Drag a line across the field.";

  const mixed = mixedIds(score);
  for (const c of tokensLayer.querySelectorAll(".token")) {
    c.setAttribute("data-mixed", mixed.has(c.getAttribute("data-id")) ? "true" : "false");
  }

  if (!line) {
    fence.setAttribute("hidden", "");
    paintWashes(null);
    return;
  }

  const clipped = clipLineToField({ x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 }) || line;
  fence.removeAttribute("hidden");
  fence.setAttribute("x1", String(clipped.x1));
  fence.setAttribute("y1", String(clipped.y1));
  fence.setAttribute("x2", String(clipped.x2));
  fence.setAttribute("y2", String(clipped.y2));
  paintWashes(score);
}

function startDrag(event) {
  if (event.button != null && event.button !== 0) return;
  event.preventDefault();
  const p = svgPoint(event);
  drag = { x: p.x, y: p.y };
  line = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  renderLine();
}

function moveDrag(event) {
  if (!drag) return;
  event.preventDefault();
  const p = svgPoint(event);
  line = { x1: drag.x, y1: drag.y, x2: p.x, y2: p.y };
  renderLine();
}

function endDrag(event) {
  if (!drag) return;
  if (event) {
    const p = svgPoint(event);
    line = { x1: drag.x, y1: drag.y, x2: p.x, y2: p.y };
  }
  drag = null;
  renderLine();
}

svg.addEventListener("pointerdown", (event) => {
  svg.setPointerCapture(event.pointerId);
  startDrag(event);
});
svg.addEventListener("pointermove", moveDrag);
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);

todayBtn.addEventListener("click", loadToday);
practiceBtn.addEventListener("click", loadPractice);
clearBtn.addEventListener("click", () => {
  line = null;
  drag = null;
  renderLine();
});

loadToday();
