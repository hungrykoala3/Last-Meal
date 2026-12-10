/* lifegrid.js — the bridge between the questionnaire and the countdown.
   A life of CFG.lifespan years (90) as dots: one dot = one year, one row = one decade.
   1. Grey dots appear one by one.
   2. The years already lived fill yellow, one by one.
   3. "NAME, YOU'VE GOT N YEARS LEFT IN YOUR LIFE" fades in, holds, fades out.
   4. The grid stays on screen while the phone call (call.js) comes in as a notification.
   The camera and AI models keep loading in the background the whole time.
   Click or press any key to skip ahead.
*/
const GRID = {
  bgIn: 0.6,          // background fades in
  dotEvery: 0.035,    // seconds between grey dots appearing (90 dots ≈ 3.2 s)
  dotPop: 0.25,       // each dot's pop-in
  pause1: 0.5,
  fillMax: 3.0,       // all yellow fills finish within this many seconds
  fillEvery: 0.08,    // ...or one every 0.08 s for younger players
  pause2: 0.6,
  textIn: 1.0, textHold: 3.5, textOut: 1.0,
  outro: 0.8          // fade to the game
};
const G_COL = { bg: [138, 154, 84], grey: [217, 217, 217], yellow: [240, 236, 22], red: [214, 58, 46], ink: [32, 32, 28] };
let grid = { t0: 0, lived: 0, left: 0, name: '', tex: null, texW: 0, texH: 0, times: null };

function startLifeGrid(age, name) {
  grid.lived = Math.max(0, Math.min(CFG.lifespan, Math.floor(age)));
  grid.left = CFG.lifespan - grid.lived;             // grey dots = years left (this year counts as left)
  grid.name = (name || '').trim();
  const fillEvery = grid.lived ? Math.min(GRID.fillEvery, GRID.fillMax / grid.lived) : 0;
  const dotsEnd = GRID.bgIn + CFG.lifespan * GRID.dotEvery + GRID.dotPop;
  const fillStart = dotsEnd + GRID.pause1;
  const fillEnd = fillStart + grid.lived * fillEvery + (grid.lived ? GRID.dotPop : 0);
  const textStart = fillEnd + GRID.pause2;
  const textEnd = textStart + GRID.textIn + GRID.textHold + GRID.textOut;
  grid.times = { dotsEnd, fillStart, fillEvery, fillEnd, textStart, textEnd, end: textEnd };
  grid.t0 = millis();
  state = 'grid';
}

// Skip ahead: dots → straight to the text; text → straight to the game.
function lifeGridClick() {
  const t = (millis() - grid.t0) / 1000, T = grid.times;
  const jump = t < T.textStart ? T.textStart : T.textEnd;
  grid.t0 = millis() - jump * 1000;
}

// Woven, speckled texture like the reference, drawn once per window size.
function makeGridTexture() {
  const g = createGraphics(width, height);
  g.background(...G_COL.bg);
  g.randomSeed(7);
  g.strokeWeight(1);
  // a woven grid of tiny diagonal threads, then random speckle on top
  for (let y = 0; y < height; y += 3) for (let x = (y / 3) % 2 ? 1.5 : 0; x < width; x += 3) {
    const light = g.random() < 0.5;
    g.stroke(light ? 228 : 92, light ? 224 : 104, light ? 190 : 52, g.random(35, 95));
    if (((x + y) / 3) % 2 < 1) g.line(x, y, x + 2, y + 2); else g.line(x, y + 2, x + 2, y);
  }
  const n = Math.round(width * height / 30);
  for (let i = 0; i < n; i++) {
    const x = g.random(width), y = g.random(height);
    g.stroke(240, 236, 210, g.random(40, 120)); g.point(x, y);
  }
  for (let i = 0; i < 40; i++) {                       // soft blotches
    g.noStroke(); g.fill(235, 230, 200, g.random(6, 14));
    g.ellipse(g.random(width), g.random(height), g.random(80, 260), g.random(40, 160));
  }
  grid.tex = g; grid.texW = width; grid.texH = height;
}

const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

function gridLayout() {
  const cols = 10, rows = Math.ceil(CFG.lifespan / cols);
  const textBand = Math.min(height * 0.24, 190);
  const availH = height - textBand - height * 0.08, availW = Math.min(width * 0.8, 760);
  const pitch = Math.min(availW / cols, availH / rows);
  const d = pitch * 0.72;
  const gw = pitch * (cols - 1), x0 = width / 2 - gw / 2, y0 = textBand + (availH - pitch * (rows - 1)) / 2;
  return { cols, rows, pitch, d, x0, y0, textBand };
}

// One line of words where some words are red (name, number), centred.
function drawMixedLine(parts, cx, cy, size, alpha) {
  textFont(SANS); textStyle(BOLD); textSize(size); textAlign(LEFT, CENTER);
  drawingContext.letterSpacing = (size * 0.22) + 'px';
  const widths = parts.map(([s]) => textWidth(s));
  let x = cx - widths.reduce((a, b) => a + b, 0) / 2;
  parts.forEach(([s, red], i) => {
    const c = red ? G_COL.red : G_COL.ink;
    stroke(G_COL.bg[0], G_COL.bg[1], G_COL.bg[2], alpha * 0.6); strokeWeight(Math.max(1, size * 0.05));
    fill(c[0], c[1], c[2], alpha);
    text(s, x, cy);
    x += widths[i];
  });
  noStroke(); drawingContext.letterSpacing = '0px'; textStyle(NORMAL);
}

function drawLifeGrid() {
  if (!grid.tex || grid.texW !== width || grid.texH !== height) makeGridTexture();
  const t = (millis() - grid.t0) / 1000, T = grid.times;
  background(C.navy);
  drawingContext.globalAlpha = constrain(t / GRID.bgIn, 0, 1);
  image(grid.tex, 0, 0);
  drawingContext.globalAlpha = 1;

  // ---- dots
  const L = gridLayout();
  noStroke();
  for (let i = 0; i < CFG.lifespan; i++) {
    const r = Math.floor(i / L.cols), c = i % L.cols;
    const x = L.x0 + c * L.pitch, y = L.y0 + r * L.pitch;
    const appear = constrain((t - GRID.bgIn - i * GRID.dotEvery) / GRID.dotPop, 0, 1);
    if (appear <= 0) continue;
    const s = easeOutBack(appear);
    fill(...G_COL.grey); circle(x, y, L.d * s);
    if (i < grid.lived) {                                // a year already lived
      const f = constrain((t - T.fillStart - i * T.fillEvery) / GRID.dotPop, 0, 1);
      if (f > 0) { fill(...G_COL.yellow); circle(x, y, L.d * easeOutBack(f)); }
    }
  }
  // the year they're living now: a slow yellow ring once the filling is done
  if (grid.lived < CFG.lifespan && t > T.fillEnd) {
    const i = grid.lived, x = L.x0 + (i % L.cols) * L.pitch, y = L.y0 + Math.floor(i / L.cols) * L.pitch;
    noFill(); stroke(G_COL.yellow[0], G_COL.yellow[1], G_COL.yellow[2], 140 + 100 * Math.sin(t * 3));
    strokeWeight(Math.max(2, L.d * 0.08)); circle(x, y, L.d * 1.18); noStroke();
  }

  // ---- legend under the grid while the dots arrive
  const legendA = 200 * constrain((t - GRID.bgIn) / 0.8, 0, 1) * (1 - constrain((t - T.textStart) / 0.6, 0, 1));
  if (legendA > 0) {
    textFont(SANS); textSize(Math.max(13, L.pitch * 0.22)); textAlign(CENTER, TOP);
    fill(G_COL.ink[0], G_COL.ink[1], G_COL.ink[2], legendA);
    text('1 dot = 1 year   ·   1 row = 10 years', width / 2, L.y0 + L.pitch * (L.rows - 1) + L.d * 0.5 + 14);
  }

  // ---- the sentence: fade in, hold, fade out
  const tt = t - T.textStart;
  if (tt > 0 && t < T.textEnd) {
    const a = 255 * (tt < GRID.textIn ? tt / GRID.textIn : tt > GRID.textIn + GRID.textHold ? 1 - (tt - GRID.textIn - GRID.textHold) / GRID.textOut : 1);
    const size = constrain(width * 0.03, 20, 40);
    const nm = grid.name ? grid.name.toUpperCase() + ', ' : '';
    if (grid.left > 0) {
      drawMixedLine([[nm, true], ["YOU'VE GOT ", false], [String(grid.left), true], [grid.left === 1 ? ' YEAR' : ' YEARS', false]], width / 2, L.textBand * 0.4, size, a);
      drawMixedLine([['LEFT IN YOUR LIFE', false]], width / 2, L.textBand * 0.4 + size * 1.5, size, a);
    } else {
      drawMixedLine([[nm, true], ['EVERY YEAR FROM HERE', false]], width / 2, L.textBand * 0.4, size, a);
      drawMixedLine([['IS ONE YOU WERE NOT PROMISED', false]], width / 2, L.textBand * 0.4 + size * 1.5, size, a);
    }
  }

  if (t >= T.end) lifeGridDone();

  fill(G_COL.ink[0], G_COL.ink[1], G_COL.ink[2], 110); textFont(SANS); textSize(12); textAlign(RIGHT, BOTTOM); noStroke();
  if (t < T.textEnd) text('click to continue', width - 20, height - 14);
}

// The finished grid with no text: the backdrop for the phone call.
function drawGridBackdrop() {
  if (!grid.tex || grid.texW !== width || grid.texH !== height) makeGridTexture();
  image(grid.tex, 0, 0);
  const L = gridLayout(), t = millis() / 1000;
  noStroke();
  for (let i = 0; i < CFG.lifespan; i++) {
    const x = L.x0 + (i % L.cols) * L.pitch, y = L.y0 + Math.floor(i / L.cols) * L.pitch;
    fill(...(i < grid.lived ? G_COL.yellow : G_COL.grey)); circle(x, y, L.d);
  }
  if (grid.lived < CFG.lifespan) {
    const i = grid.lived, x = L.x0 + (i % L.cols) * L.pitch, y = L.y0 + Math.floor(i / L.cols) * L.pitch;
    noFill(); stroke(G_COL.yellow[0], G_COL.yellow[1], G_COL.yellow[2], 140 + 100 * Math.sin(t * 3));
    strokeWeight(Math.max(2, L.d * 0.08)); circle(x, y, L.d * 1.18); noStroke();
  }
}
