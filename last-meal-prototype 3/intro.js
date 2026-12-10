/* intro.js — Last Meal opening (before screen 2)
   1. A building at night, every window lit, someone in each one.   "Every window has someone in it."
   2. The view drifts in and zooms into one window: a person alone at a table.
   3. Cut to that person's eyes: an empty chair across, a covered plate, LAST MEAL.
   4. The cover lifts. The plate is empty. "Click to sit down." → the questionnaire.
   Click or press any key to move ahead. All drawing is original and code-made.
*/
const INTRO = { facade: 3.5, zoom: 6, fade: 1, titleAt: 1.5, liftAt: 3.5, liftDur: 1.6, promptAt: 5.6 };
let intro = { t0: 0, tableT0: -1, windows: [], target: null, layoutW: 0, layoutH: 0 };
let titleImg = null, titleReady = false;   // images/title.png: the handwritten LAST MEAL
let forkImg = null, forkReady = false, knifeImg = null, knifeReady = false;   // images/fork.png, images/knife.png
let glassImg = null, glassReady = false;                                     // images/wineglass.png

function startIntro() {
  if (!titleImg) titleImg = loadImage('images/title.png', () => { titleReady = true; }, () => console.warn('[intro] images/title.png missing, using typed title'));
  if (!forkImg) forkImg = loadImage('images/fork.png', () => { forkReady = true; }, () => console.warn('[intro] images/fork.png missing'));
  if (!knifeImg) knifeImg = loadImage('images/knife.png', () => { knifeReady = true; }, () => console.warn('[intro] images/knife.png missing'));
  loadCaptions();
  if (!glassImg) glassImg = loadImage('images/wineglass.png', () => { glassReady = true; }, () => console.warn('[intro] images/wineglass.png missing'));
  state = 'intro';
  intro.t0 = millis(); intro.tableT0 = -1;
  intro.layoutW = 0;                                  // force a fresh layout
  $id('setup').style.display = 'none';
  stopShaderBackground();
}

function introDone() {
  state = 'setup';
  $id('setup').style.display = 'grid';
  startShaderBackground();                         // background.js: the moving gradient
  showPage(1);                                     // sketch.js: always start on the name & birthday page
}

function introClick() {
  const t = (millis() - intro.t0) / 1000;
  if (intro.tableT0 < 0) { intro.tableT0 = millis(); return; }         // skip to the table
  const tt = (millis() - intro.tableT0) / 1000;
  if (tt < INTRO.promptAt) intro.tableT0 = millis() - INTRO.promptAt * 1000;  // jump to the empty plate
  else introDone();
  return t;
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// ---------- the building ----------
function layoutFacade() {
  intro.layoutW = width; intro.layoutH = height;
  randomSeed(11); noiseSeed(11);
  const cw = width / 4.4, ch = height / 3.6;
  const x0 = -cw * 0.35, y0 = -ch * 0.4;
  const kinds = ['stand', 'sit', 'lie', 'plant', 'cat', 'stand', 'sit', 'empty'];
  intro.windows = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
    const w = cw * random(0.72, 0.82), h = ch * random(0.7, 0.8);
    const x = x0 + c * cw + (cw - w) / 2, y = y0 + r * ch + (ch - h) / 2;
    intro.windows.push({
      x, y, w, h, panes: random([2, 3, 3, 4]),
      glow: random() < 0.6 ? C.mustard : random() < 0.6 ? C.cream : [200, 196, 186],
      kind: random(kinds), shirt: random() < 0.5 ? C.red : C.ink,
      curtain: random() < 0.35 ? (random() < 0.5 ? C.red : C.cream) : null,
      flicker: random() < 0.25, phase: random(100), dx: random(0.3, 0.7)
    });
  }
  // the window we zoom into: near the centre, always lit, someone alone at a table
  let best = null;
  for (const w of intro.windows) {
    const d = dist(w.x + w.w / 2, w.y + w.h / 2, width * 0.55, height * 0.55);
    if (!best || d < best.d) best = { w, d };
  }
  intro.target = best.w;
  Object.assign(best.w, { kind: 'table', glow: C.mustard, flicker: false, curtain: null, shirt: C.ink, dx: 0.5 });
}

function drawFigure(win, t) {
  const { x, y, w, h, kind, shirt } = win;
  const fx = x + w * win.dx, base = y + h * 0.97, u = h / 10;
  noStroke();
  if (kind === 'plant') {
    fill(C.red); rect(fx - u * 0.6, base - u * 1.4, u * 1.2, u * 1.4, 2);
    fill(46, 92, 70); for (let i = -2; i <= 2; i++) ellipse(fx + i * u * 0.45, base - u * 2.1 - abs(i) * -u * 0.2, u * 0.5, u * 1.6);
    return;
  }
  if (kind === 'cat') {
    fill(C.ink); ellipse(fx, base - u * 0.7, u * 1.6, u * 1.3); circle(fx + u * 0.5, base - u * 1.5, u * 0.9);
    triangle(fx + u * 0.2, base - u * 1.8, fx + u * 0.35, base - u * 2.3, fx + u * 0.55, base - u * 1.9);
    triangle(fx + u * 0.6, base - u * 1.9, fx + u * 0.8, base - u * 2.3, fx + u * 0.9, base - u * 1.75);
    return;
  }
  if (kind === 'empty') return;
  const sway = sin(t * 0.8 + win.phase) * u * 0.15;
  if (kind === 'lie') {
    fill(110, 70, 50); rect(x + w * 0.12, base - u * 1.6, w * 0.76, u * 1.6, 4);             // sofa
    fill(shirt); rect(x + w * 0.22, base - u * 2.4, w * 0.45, u * 1.0, u * 0.5);
    fill(C.ink); circle(x + w * 0.2, base - u * 2.0, u * 1.1);
    return;
  }
  if (kind === 'stand') {
    fill(shirt); rect(fx - u * 0.9 + sway, base - u * 5.2, u * 1.8, u * 3.4, u * 0.8);
    fill(C.ink); rect(fx - u * 0.7 + sway, base - u * 1.9, u * 1.4, u * 1.9, 2);
    circle(fx + sway, base - u * 6.0, u * 1.5);
    return;
  }
  // sit / table: someone seated, seen from the side, at a small table
  fill(shirt); rect(fx - u * 0.8, base - u * 4.4, u * 1.6, u * 2.8, u * 0.7);
  fill(C.ink); circle(fx + sway * 0.4, base - u * 5.2, u * 1.4);
  fill(80, 52, 38); rect(fx + u * 0.6, base - u * 2.4, u * 3.2, u * 0.35); rect(fx + u * 3.3, base - u * 2.1, u * 0.3, u * 2.1);
  if (kind === 'table') { fill(C.cream); ellipse(fx + u * 2.2, base - u * 2.5, u * 1.8, u * 0.45); }
  else { fill(C.cream); rect(fx + u * 1.4, base - u * 3.4, u * 1.4, u * 1.0); }               // a laptop glow
}

function drawWindow(win, t) {
  const { x, y, w, h } = win;
  const on = !win.flicker || noise(win.phase + t * 0.35) > 0.32;
  noStroke(); fill(C.cream); rect(x - 5, y - 5, w + 10, h + 10, 2);                         // frame
  fill(on ? win.glow : [42, 52, 88]); rect(x, y, w, h);
  if (on) {
    if (win.curtain) { fill(win.curtain); rect(x, y, w * 0.22, h); }
    drawFigure(win, t);
  }
  stroke(C.cream); strokeWeight(3);                                                          // mullions
  for (let i = 1; i < win.panes; i++) line(x + (w * i) / win.panes, y + h * 0.28, x + (w * i) / win.panes, y + h);
  line(x, y + h * 0.28, x + w, y + h * 0.28);
  noStroke(); fill(C.cream); rect(x - 10, y + h + 4, w + 20, 7, 2);                          // sill
}

function drawFacade(t, zoomT) {
  background(C.navy);
  const tw = intro.target, tx = tw.x + tw.w / 2, ty = tw.y + tw.h / 2;
  const e = easeInOut(constrain(zoomT, 0, 1));
  const sEnd = Math.max(width / tw.w, height / tw.h) * 1.15;
  const s = lerp(1 + t * 0.006, sEnd, e);                                                    // slow drift, then the dive
  const cx = lerp(width / 2, tx, e), cy = lerp(height / 2, ty, e);
  push();
  translate(width / 2, height / 2); scale(s); translate(-cx, -cy);
  for (const w of intro.windows) drawWindow(w, t);
  pop();
}

// ---------- the table, first person ----------
// A cutlery photo lying on the table: bottom of the handle at (x, y), pointing away, with a soft shadow.
function drawCutleryPhoto(img, x, y, len, ang) {
  const w = len * img.width / img.height;
  push(); translate(x, y); rotate(ang);
  drawingContext.shadowColor = 'rgba(40,26,14,0.35)'; drawingContext.shadowBlur = len * 0.03;
  drawingContext.shadowOffsetX = len * 0.02; drawingContext.shadowOffsetY = len * 0.015;
  image(img, -w / 2, -len, w, len);
  pop();
  drawingContext.shadowColor = 'rgba(0,0,0,0)'; drawingContext.shadowBlur = 0; drawingContext.shadowOffsetX = 0; drawingContext.shadowOffsetY = 0;
}

function drawTable(tt) {
  const W = width, H = height, cx = W / 2;
  background(18, 24, 46);
  const g = drawingContext.createRadialGradient(cx, -H * 0.05, 10, cx, -H * 0.05, W * 0.75);
  g.addColorStop(0, 'rgba(227,165,42,0.30)'); g.addColorStop(1, 'rgba(227,165,42,0)');
  drawingContext.fillStyle = g; noStroke(); rect(0, 0, W, H);

  // the empty chair across the table
  fill(46, 36, 34); rect(cx - W * 0.09, H * 0.245, W * 0.18, H * 0.24, 6);
  fill(18, 24, 46); rect(cx - W * 0.065, H * 0.275, W * 0.13, H * 0.17, 4);

  // table top
  fill(196, 178, 150);
  quad(-W * 0.05, H, W * 1.05, H, W * 0.8, H * 0.43, W * 0.2, H * 0.43);
  fill(150, 132, 108); quad(W * 0.2, H * 0.43, W * 0.8, H * 0.43, W * 0.81, H * 0.45, W * 0.19, H * 0.45);

  const py = H * 0.73, pw = W * 0.34, ph = H * 0.13;
  // fork, knife, glass
  // fork (left) and knife (right): your photos, handle toward you, same spots and tilt as before
  const fx = cx - pw * 0.72, kx = cx + pw * 0.72, len = ph * 1.7, tilt = Math.atan2(W * 0.012, ph * 1.65);
  if (forkReady && knifeReady) {
    drawCutleryPhoto(forkImg, fx, py + ph * 0.6, len, tilt);
    drawCutleryPhoto(knifeImg, kx, py + ph * 0.6, len, -tilt);
    stroke(C.cream);
  } else {                                                   // fallback: the simple drawn ones
    stroke(C.cream); strokeWeight(Math.max(3, W * 0.005)); strokeCap(ROUND);
    line(fx, py + ph * 0.6, fx + W * 0.012, py - ph * 0.6);
    for (let i = -1; i <= 1; i++) line(fx + W * 0.012 + i * W * 0.006, py - ph * 0.6, fx + W * 0.015 + i * W * 0.007, py - ph * 1.05);
    line(kx, py + ph * 0.6, kx - W * 0.012, py - ph * 0.9);
  }
  noFill(); strokeWeight(2.5);
  const kxG = cx + pw * 0.72, gx = kxG - W * 0.04, gy = py - ph * 0.75 - H * 0.12;   // just left of the knife's far end
  if (glassReady) {                                          // your wine glass photo, standing where the drawn one was
    const gh = H * 0.21, gw = gh * glassImg.width / glassImg.height, footY = gy + H * 0.12;
    noStroke(); fill(40, 26, 14, 45); ellipse(gx + gw * 0.08, footY, gw * 0.95, H * 0.018);   // soft shadow under the foot
    image(glassImg, gx - gw / 2, footY - gh, gw, gh);
    image(glassImg, gx - gw / 2, footY - gh, gw, gh);       // drawn twice: clear glass is faint on a light table
  } else {                                                   // fallback: the simple drawn glass
    arc(gx, gy, W * 0.06, H * 0.12, 0, PI); line(gx - W * 0.03, gy, gx + W * 0.03, gy);
    line(gx, gy + H * 0.06, gx, gy + H * 0.11); ellipse(gx, gy + H * 0.115, W * 0.04, H * 0.015);
  }
  noStroke();

  // the plate
  fill(0, 0, 0, 50); ellipse(cx, py + ph * 0.12, pw * 1.02, ph * 1.05);
  fill(C.cream); ellipse(cx, py, pw, ph);
  fill(226, 216, 196); ellipse(cx, py, pw * 0.66, ph * 0.62);

  // the cover, lifting away
  const lift = constrain((tt - INTRO.liftAt) / INTRO.liftDur, 0, 1), le = easeInOut(lift);
  if (lift < 1) {
    const a = 255 * (1 - le), dy = -le * H * 0.45;
    fill(186, 188, 196, a); arc(cx, py + dy, pw * 0.86, ph * 3.4, PI, TWO_PI, CHORD);
    fill(230, 232, 238, a * 0.6); arc(cx - pw * 0.12, py + dy - ph * 0.5, pw * 0.25, ph * 1.6, PI * 1.15, PI * 1.45, CHORD);
    fill(150, 152, 160, a); ellipse(cx, py + dy, pw * 0.88, ph * 0.22);
    circle(cx, py + dy - ph * 1.72, W * 0.02);
  }

  // your hands at the edge of the table
  fill(31, 42, 77); rect(-W * 0.02, H * 0.9, W * 0.2, H * 0.14, 14); rect(W * 0.82, H * 0.9, W * 0.2, H * 0.14, 14);
  fill(201, 158, 128); ellipse(W * 0.19, H * 0.93, W * 0.08, H * 0.09); ellipse(W * 0.81, H * 0.93, W * 0.08, H * 0.09);

  // title (your handwriting) and prompt — same fade as before: starts at titleAt, 1.2 s to full
  const ta = 255 * constrain((tt - INTRO.titleAt) / 1.2, 0, 1);
  if (titleReady) {
    const aspect = titleImg.width / titleImg.height;
    const tw = Math.min(constrain(W * 0.56, 340, 860), H * 0.21 * aspect), th = tw / aspect;
    drawingContext.globalAlpha = ta / 255;          // fade without p5's slow per-frame tint()
    imageMode(CENTER); image(titleImg, cx, H * 0.12, tw, th); imageMode(CORNER);
    drawingContext.globalAlpha = 1;
  } else {                                           // fallback: the typed title
    textAlign(CENTER, CENTER); textFont(SERIF); textStyle(NORMAL); noStroke();
    const ts = constrain(W * 0.08, 44, 120);
    textSize(ts); fill(C.cream[0], C.cream[1], C.cream[2], ta);
    drawingContext.letterSpacing = (ts * 0.06) + 'px';
    text('LAST MEAL', cx, H * 0.11);
    drawingContext.letterSpacing = '0px';
  }
  textFont(SANS); textAlign(CENTER, CENTER); noStroke();
  if (tt > INTRO.promptAt) {
    const pa = 255 * constrain((tt - INTRO.promptAt) / 0.8, 0, 1) * (0.75 + 0.25 * sin(tt * 3));
    // written on the empty plate itself, two lines sized to fit inside the rim
    const lines = ['The plate is empty.', 'Click to sit down.'];
    const py = H * 0.73, pw = W * 0.34, ph = H * 0.13;
    textSize(100); const widest = Math.max(...lines.map((l) => textWidth(l)));
    const ts = Math.min(pw * 0.58 / widest * 100, ph * 0.26);
    textSize(ts); fill(C.navy[0], C.navy[1], C.navy[2], pa);
    text(lines[0], cx, py - ts * 0.6);
    text(lines[1], cx, py + ts * 0.6);
  }
}

// The two opening captions are the player's own handwriting (images/caption_*.png, cream on transparent).
// Same navy box, place and fade as before; the typed line is only a fallback if an image is missing.
const CAPTIONS = [
  { file: 'images/caption_windows.png',   text: 'Every window has someone in it.',            lines: 1 },   // shown first
  { file: 'images/caption_wondering.png', text: 'Each of them is wondering what comes next.', lines: 2 },   // then this
];
function loadCaptions() {
  for (const c of CAPTIONS) if (!c.img) c.img = loadImage(c.file, () => { c.ready = true; }, () => console.warn('[intro] ' + c.file + ' missing'));
}

function drawCaption(cap, a) {
  if (a <= 0) return;
  const ts = Math.max(22, width * 0.022), pad = 16;
  if (cap.ready) {
    const ih = ts * (cap.lines === 1 ? 1.9 : 3.3), iw = ih * cap.img.width / cap.img.height;
    const bw = iw + pad * 2, bh = ih + pad * 1.4, by = height - 26 - bh;
    noStroke(); fill(C.navy[0], C.navy[1], C.navy[2], a * 0.85);
    rect(24, by, bw, bh, 6);
    tint(255, a); image(cap.img, 24 + pad, by + pad * 0.7, iw, ih); noTint();
    return;
  }
  textFont(SERIF); textSize(ts); textStyle(NORMAL); textAlign(LEFT, BOTTOM);
  const tw = textWidth(cap.text);
  noStroke(); fill(C.navy[0], C.navy[1], C.navy[2], a * 0.85);
  rect(24, height - 80, tw + pad * 2, 54, 6);
  fill(C.cream[0], C.cream[1], C.cream[2], a);
  text(cap.text, 24 + pad, height - 38);
  textFont(SANS);
}

function drawIntro() {
  if (intro.layoutW !== width || intro.layoutH !== height) layoutFacade();
  const t = (millis() - intro.t0) / 1000;
  if (intro.tableT0 < 0 && t > INTRO.facade + INTRO.zoom + INTRO.fade) intro.tableT0 = millis();

  if (intro.tableT0 < 0) {
    const zoomT = (t - INTRO.facade) / INTRO.zoom;
    drawFacade(t, zoomT);
    const capA = 255 * constrain(t / 0.8, 0, 1) * (1 - constrain((zoomT - 0.55) / 0.3, 0, 1));
    drawCaption(t < INTRO.facade + 1.2 ? CAPTIONS[0] : CAPTIONS[1], capA);
    const fadeT = (t - INTRO.facade - INTRO.zoom) / INTRO.fade;                 // dip to dark
    if (fadeT > 0) { noStroke(); fill(18, 24, 46, 255 * constrain(fadeT, 0, 1)); rect(0, 0, width, height); }
  } else {
    const tt = (millis() - intro.tableT0) / 1000;
    drawTable(tt);
    if (tt < 0.9) { noStroke(); fill(18, 24, 46, 255 * (1 - tt / 0.9)); rect(0, 0, width, height); }
  }
  fill(C.cream[0], C.cream[1], C.cream[2], 120); textAlign(RIGHT, BOTTOM); textSize(12); noStroke();
  text('click to continue', width - 20, height - 14);
}
