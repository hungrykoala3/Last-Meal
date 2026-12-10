/* sketch.js — Last Meal, screens 8–9: your goals live on your fingertips.
   p5.js 1.11 + ml5.js 1.2 handPose. Thumb touches a fingertip → the thumb shows that goal's
   next step. Hold the touch to KEEP the goal. Each round you may keep about half; the rest burn.
   The last goal ends on one finger; the thumb shows the one thing to do within 7 days.

   Tuning lives in CFG. Your sketch asked for a 10-second hold; 3 s is the default here because
   hand tracking drops frames and a 10 s pinch is tiring. Try both with classmates.
*/
const CFG = {
  holdSeconds: 3,     // how long a thumb touch must last to keep / commit a goal
  pinchEnter: 0.30,   // thumb-to-fingertip distance ÷ palm length that starts a touch
  pinchExit: 0.45,    // must open wider than this to end it (stops flicker)
  graceMs: 350,       // tracking dropouts shorter than this do not break a hold
  smooth: 0.5,        // keypoint smoothing: 1 = raw, lower = steadier but laggier
  roundSeconds: 45,   // clock per round; 0 = no clock
  overlap: 0.65,      // embedding similarity at which two goals count as "the same dream"
  lifespan: 90,       // years in a life on the dot grid; days of freedom = lifespan − age
  // Script of the one shared voice message the phone call plays (sounds/message.mp3 or .m4a).
  // Captions on the call show this text, so keep it matching the recording. No number: it's the same file for everyone.
  voiceLine: '',      // exact words of sounds/message.mp3 for captions; '' = no captions (paste the transcript here to turn them on)
  // Spoken by the browser's built-in voice only if no message file exists yet; {N} = years left = days.
  callFallbackLine: "Hey, don't be relieved. {N} years is NOT a long time. Think that you've got {N} days to really get your life together, and prioritize the things in life that YOU find the most meaningful. You, not others. I believe in you, okay?",
  touchModel: 'auto', // 'auto': use model/ from train.html if it exists, else distance rules · 'rules' · 'classifier'
  minConfidence: 0.75,// classifier must be at least this sure before a touch counts
  labelSize: 19,      // fingertip label text size (px); the touched one grows to labelSize + 5
  labelWidth: 230,    // max length of a fingertip label in px; longer goals end in "…" until touched
  bigD: [0.5, 1.6, 1.1], // camera starts: D-number zooms in (s), stays huge (s), flies to the top-left (s)
  washAlpha: 70,      // dark tint over the camera picture (0 = raw camera, 255 = no camera)
  hintColor: [178, 182, 240], // instructions panel: lavender blue (text on it is navy)
  hintY: 0.64,        // instructions: vertical position as a share of screen height (below the face)
};

const VW = 640, VH = 480;
const TIPS = [8, 12, 16, 20], THUMB = 4;          // index, middle, ring, pinky; thumb tip
const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'];
// With more than 4 goals: [hand (0 = screen-left, 1 = screen-right), finger] in fill order.
const SLOT_ORDER = [[1, 0], [0, 0], [1, 1], [0, 1], [1, 2], [0, 2], [1, 3], [0, 3]];
const SANS = 'DM Sans', SERIF = 'DM Serif Display';   // fonts/fonts.css
const C = { navy: [31, 42, 77], mustard: [227, 165, 42], cream: [244, 236, 220], red: [200, 64, 47], ink: [27, 27, 27] };

let video = null, handPose = null, rawHands = [], trackerReady = false;
let hands = [null, null];
let goals = [], habitItem = null, finalGoal = null;
let state = 'intro';                 // intro | setup | grid | call | play | between | final | habit | end
let round = 0, totalRounds = 1, keepLimit = 1, roundStart = 0, roundDays = [0, 0];
let touch = { slot: -1, start: 0, last: 0, done: false };
let daysTotal = 56, daysLeft = 56, ctx = { age: 23 };
let notice = '', noticeUntil = 0, betweenUntil = 0, burning = [];
let touchNet = null, touchStatus = 'touch: distance rules';
let menuImg = null, menuReady = false, endT0 = 0;   // images/menu.png: your menu card for the last screen
let aiStatus = '', camError = '', debug = false, view = { s: 1, ox: 0, oy: 0 };
let bigD = { pending: false, t0: -1 };
let hintNow = null;   // instruction lines; drawn before the goals so labels stay on top   // the huge D-number when the camera first comes on

function setup() {
  createCanvas(windowWidth, windowHeight);
  textFont(SANS);
  // Canvas text only uses a web font once it has loaded; ask for all faces up front.
  if (document.fonts) ['400 16px "DM Sans"', '700 16px "DM Sans"', '400 16px "DM Serif Display"'].forEach((f) => document.fonts.load(f));
  document.getElementById('start').addEventListener('click', startGame);
  document.getElementById('next').addEventListener('click', nextPage);
  document.getElementById('back').addEventListener('click', () => showPage(1));
  for (const id of ['name', 'bday']) document.getElementById(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') nextPage(); });
  menuImg = loadImage('images/menu.png', () => { menuReady = true; }, () => console.warn('images/menu.png missing: plain end screen'));
  startIntro();                        // intro.js: windows → zoom → the table
  probeSoundFiles();                   // call.js: looks for sounds/message.* and sounds/ringtone.*
  loadTouchNet();
}

// The finger-touch classifier you trained in train.html (files in ./model/).
async function loadTouchNet() {
  if (CFG.touchModel === 'rules') return;
  try {
    await ml5.tf.ready();             // wait for TensorFlow.js to pick its backend (WebGPU/WebGL)
    const net = ml5.neuralNetwork({ task: 'classification' });
    await net.load({ model: 'model/model.json', metadata: 'model/model_meta.json', weights: 'model/model.weights.bin' });
    touchNet = net;
    touchStatus = 'touch: your trained classifier';
  } catch (e) {
    touchStatus = CFG.touchModel === 'classifier' ? 'touch: classifier failed to load, using distance rules' : 'touch: distance rules (no model/ folder yet)';
    console.warn('[touch classifier]', e);
  }
}

// Ask the classifier which finger each visible hand's thumb is touching. One request per hand at a time.
function classifyHands() {
  if (!touchNet) return;
  for (const i of [0, 1]) {
    const h = hands[i];
    if (!present(i) || h.busy) continue;
    const x = HandFeatures.handFeatures(h.pts);
    if (!x) continue;
    h.busy = true;
    touchNet.classify(x)
      .then((r) => { h.pred = r && r[0] ? { label: r[0].label, confidence: r[0].confidence } : null; })
      .catch(() => { h.pred = null; })
      .finally(() => { h.busy = false; });
  }
}

function mousePressed() { if (state === 'intro') introClick(); else if (state === 'grid') lifeGridClick(); else if (state === 'call') callClick(mouseX, mouseY); }

function windowResized() { resizeCanvas(windowWidth, windowHeight); }

// ---------------- game flow ----------------
const $id = (id) => document.getElementById(id);
const escHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let starting = false, playerId = 0;

// ---------- the two onboarding pages ----------
function showPage(n) {
  const show = $id('page' + n), hide = $id('page' + (n === 1 ? 2 : 1));
  hide.classList.add('hidden');
  show.classList.remove('hidden'); show.classList.add('enter');
  requestAnimationFrame(() => requestAnimationFrame(() => show.classList.remove('enter')));   // fade + rise in
  setTimeout(() => $id(n === 1 ? 'name' : 'goals').focus(), 60);
  $id('msg1').textContent = ''; $id('status').textContent = '';
}

// Page 1 → page 2, once there is a name and a real birthday.
function nextPage() {
  const name = $id('name').value.trim(), age = LifeTable.ageFromBirthday($id('bday').value);
  if (!name) { $id('msg1').textContent = 'May I have your name?'; $id('name').focus(); return; }
  if (age == null || age < 5 || age > 110) { $id('msg1').textContent = 'Please enter your birthday.'; $id('bday').focus(); return; }
  showPage(2);
}

// Ask the player which wording to keep when two goals mean nearly the same thing.
function askMerge(a, b) {
  return new Promise((resolve) => {
    const box = $id('merge');
    box.innerHTML = '<p>These two look like the same dream. Which words are yours?</p>' +
      '<button data-k="a">' + escHTML(a) + '</button><button data-k="b">' + escHTML(b) + '</button>' +
      '<button data-k="both" class="ghost">They are different. Keep both.</button>';
    box.style.display = 'block';
    box.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => {
      box.style.display = 'none';
      resolve(btn.dataset.k);
    }));
  });
}

async function mergeOverlaps(lines) {
  if (lines.length < 2) return lines;
  $id('status').textContent = 'Checking whether any of your goals overlap…';
  let pairs = [];
  try {
    pairs = await Promise.race([
      Planner.duplicates(lines, CFG.overlap),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000)),
    ]);
  } catch (e) { console.warn('[overlap check skipped]', e); }
  $id('status').textContent = '';
  const removed = new Set();
  for (const p of pairs) {
    if (removed.has(p.a) || removed.has(p.b)) continue;
    const pick = await askMerge(p.a, p.b);
    if (pick === 'a') removed.add(p.b);
    if (pick === 'b') removed.add(p.a);
  }
  return lines.filter((l) => !removed.has(l));
}

async function startGame() {
  if (starting) return;
  ensureAudio();                       // unlock sound while we still have the click
  const val = (id) => $id(id).value;
  let lines = [...new Set(val('goals').split('\n').map((s) => s.trim()).filter(Boolean))].slice(0, 8);
  if (!lines.length) { $id('status').textContent = 'Write at least one thing you want.'; $id('goals').focus(); return; }
  starting = true; $id('start').disabled = true;
  lines = await mergeOverlaps(lines);
  starting = false; $id('start').disabled = false;

  const age = LifeTable.ageFromBirthday(val('bday'));
  ctx.age = age != null && age >= 0 ? age : 23;
  // One year left = one day of freedom. Same number the dot grid shows: lifespan − whole years lived.
  daysTotal = daysLeft = Math.max(1, CFG.lifespan - Math.min(CFG.lifespan, Math.floor(ctx.age)));
  const playerName = val('name').trim();

  goals = lines.map((t, i) => makeItem(t, 'goal', i));
  const habit = val('habit').trim();
  habitItem = habit ? makeItem(habit, 'habit', 0) : null;
  // categories.js: colour each goal by its kind (keywords now, embeddings for the leftovers)
  Categories.categorizeAll(habitItem ? goals.concat([habitItem]) : goals)
    .then((all) => console.log('[categories]', all.map((g) => g.text + ' → ' + g.cat + ' (' + g.catBy + ')').join(' | ')));
  let n = goals.length; totalRounds = 0;
  while (n > 1) { n = Math.ceil(n / 2); totalRounds++; }

  $id('setup').style.display = 'none';
  stopShaderBackground();             // free the GPU for the camera and hand tracking
  if (!video) {                       // camera and hand model start once and stay on between players
    video = createCapture(VIDEO, { flipped: true });
    video.size(VW, VH);
    video.hide();
    if (!window.isSecureContext) camError = 'The camera needs https or localhost. See README: run a local server.';
    setTimeout(() => { if (!camError && video.elt.readyState < 2) camError = 'No camera picture yet. Allow camera access in the address bar, then reload the page.'; }, 8000);
    handPose = ml5.handPose({ maxHands: 2, flipped: true }, (model, err) => {
      if (err) { camError = 'Hand tracking could not load (needs internet the first time): ' + err; return; }
      trackerReady = true;
      handPose.detectStart(video, (r) => { rawHands = r || []; });
    });
  }

  if ($id('useAI').checked) startAI(val('size'));
  else aiStatus = 'Steps: keyword templates (AI off)';
  startLifeGrid(ctx.age, playerName);   // lifegrid.js; the camera and models load meanwhile
}

function lifeGridDone() { startCall(); }          // call.js: Unknown Number

function afterCall() {
  if (goals.length === 1) enterFinal(); else startRound(0);
}

function makeItem(text, kind, order) {
  return { text, label: text, kind, cat: Categories.categorize(text, kind), plan: Planner.templatePlan(text, kind), kept: false, keptAt: 0,
           alive: true, attention: 0, order, pos: null, thumb: null, vis: false };
}

const labelFor = (g) => (g.plan.source === 'llm' ? g.plan.concrete : g.text);
const aliveGoals = () => goals.filter((g) => g.alive).sort((a, b) => a.order - b.order);

function activeItems() {
  if (state === 'final') return [finalGoal];
  if (state === 'habit') return [habitItem];
  if (state === 'play' || state === 'between') return aliveGoals();
  return [];
}

async function startAI(size) {
  const me = playerId;
  aiStatus = 'AI: preparing model…';
  try {
    let info = null;
    if (size === 'tuned') {
      try { info = await Planner.useOllama(); }
      catch (e) { console.warn(e); aiStatus = 'Fine-tuned model not found (' + e.message + '). Using the browser model.'; size = 'medium'; }
    }
    if (!info) info = await Planner.load({ size, onProgress: (p) => {
      if (p.total) aiStatus = 'AI: downloading model ' + Math.round(p.fraction * 100) + '% (first time only)';
    }});
    const name = info.device === 'ollama' ? info.model : info.model.split('/')[1] + ' on ' + info.device;
    const all = habitItem ? goals.concat([habitItem]) : goals;
    let done = 0;
    aiStatus = 'AI: ' + name + ', writing plans…';
    for (const g of all) {
      const p = await Planner.plan(g.text, g.kind, ctx);
      if (me !== playerId) return;      // a new player started; drop the old player's plans
      g.plan = p;
      done++;
      aiStatus = 'AI: ' + name + ', ' + done + '/' + all.length + ' plans';
      if (round > 0 || state === 'final') g.label = labelFor(g);
    }
  } catch (e) {
    console.warn(e);
    aiStatus = 'AI unavailable here, using keyword templates';
  }
}

function startRound(r) {
  round = r; state = 'play';
  const alive = aliveGoals();
  keepLimit = Math.max(1, Math.ceil(alive.length / 2));
  alive.forEach((g) => { g.kept = false; if (r > 0) g.label = labelFor(g); });
  const step = daysTotal / (totalRounds + 1);
  roundDays = [Math.round(daysTotal - step * r), Math.round(daysTotal - step * (r + 1))];
  daysLeft = roundDays[0];
  roundStart = millis();
  touch = { slot: -1, start: 0, last: 0, done: false };
  if (r === 0) bigD = { pending: true, t0: -1 };   // notice comes after the big D-number
  else showNotice(daysLeft + ' days left. Keep ' + keepLimit + '.');
}

// ---------- the big D-number: fills the screen when the camera comes on, then flies to the top-left ----------
const bigDTotal = () => (CFG.bigD[0] + CFG.bigD[1] + CFG.bigD[2]) * 1000;
const bigDActive = () => bigD.t0 >= 0 && millis() - bigD.t0 < bigDTotal();
function updateBigD() {
  if (bigD.pending && trackerReady && video && video.elt.readyState >= 2) {
    bigD.pending = false; bigD.t0 = millis();
    roundStart = bigD.t0 + bigDTotal();            // the round clock starts once it has landed
  }
  if (bigD.t0 >= 0 && !bigD.noticed && !bigDActive()) {
    bigD.noticed = true;
    showNotice('Time remaining: ' + daysTotal + ' days');
  }
}
const easeIO3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function drawDNumber() {
  const str = 'D-' + daysLeft, small = 60, home = { x: 24, y: 16 };
  textFont(SERIF); textStyle(NORMAL); textAlign(LEFT, TOP); noStroke(); fill(C.mustard);
  if (!bigDActive()) { if (bigD.pending) return; textSize(small); text(str, home.x, home.y); return; }
  const t = (millis() - bigD.t0) / 1000, [a, h, m] = CFG.bigD;
  textSize(100);
  const k = textWidth(str) / 100;                  // width per px of text size
  const big = Math.min((width * 0.9) / k, height * 0.85);
  let size, x, y, alpha = 255;
  const cx = (sz) => (width - k * sz) / 2, cy = (sz) => (height - sz * 0.95) / 2;
  if (t < a) { const u = easeIO3(t / a); size = big * (0.85 + 0.15 * u); alpha = 255 * u; x = cx(size); y = cy(size); }
  else if (t < a + h) { size = big; x = cx(size); y = cy(size); }
  else { const u = easeIO3(Math.min(1, (t - a - h) / m)); size = lerp(big, small, u); x = lerp(cx(big), home.x, u); y = lerp(cy(big), home.y, u); }
  fill(C.mustard[0], C.mustard[1], C.mustard[2], alpha); textSize(size);
  textShadowOn(18); text(str, x, y); textShadowOff();
}

function endRound(reason) {
  const alive = aliveGoals();
  const kept = alive.filter((g) => g.kept);
  if (kept.length < keepLimit) {           // clock ran out: keep what they touched longest
    const rest = alive.filter((g) => !g.kept).sort((a, b) => b.attention - a.attention);
    for (const g of rest.slice(0, keepLimit - kept.length)) { g.kept = true; g.keptAt = millis() + 1; kept.push(g); }
  }
  burning = [];
  touch = { slot: -1, start: 0, last: 0, done: true };
  for (const g of alive) if (!g.kept) {
    g.alive = false;
    burning.push({ label: g.label, cat: g.cat, pos: g.pos ? { x: g.pos.x, y: g.pos.y } : { x: width / 2, y: height / 2 }, t0: millis() });
  }
  kept.sort((a, b) => a.keptAt - b.keptAt).forEach((g, i) => { g.order = i; });  // first kept → index finger
  daysLeft = roundDays[1];
  state = 'between';
  betweenUntil = millis() + 3200;
  playRoundBell();   // bell.js: ding ding ding at the end of every round (time up or enough goals kept)
  showNotice(reason === 'time' ? 'Time ran out. It kept what you touched most.' : burning.length + ' let go. ' + daysLeft + ' days left.');
}

function nextRound() {
  if (aliveGoals().length <= 1) enterFinal(); else startRound(round + 1);
}

function enterFinal() {
  finalGoal = aliveGoals()[0];
  finalGoal.kept = false;
  finalGoal.label = labelFor(finalGoal);
  state = 'final';
  daysLeft = Math.max(1, Math.round(daysTotal / (totalRounds + 1)));
  showNotice('One left. This is your last meal.');
}

// Next player: wipe everything the last player typed, keep camera and models loaded.
function newPlayer() {
  playerId++;
  stopCallAudio();
  Planner.clearCache();
  goals = []; habitItem = null; finalGoal = null; burning = [];
  touch = { slot: -1, start: 0, last: 0, done: false };
  state = 'setup'; round = 0; aiStatus = ''; notice = '';
  for (const id of ['name', 'goals', 'habit', 'bday']) $id(id).value = '';
  startIntro();
}

function onHold(g) {
  if (state === 'play') {
    g.kept = !g.kept;
    if (g.kept) g.keptAt = millis();
    if (aliveGoals().filter((x) => x.kept).length >= keepLimit) endRound('chosen');
  } else if (state === 'final') {
    finalGoal.kept = true;
    if (habitItem) { state = 'habit'; showNotice('One more thing on the plate: the habit.'); }
    else { state = 'end'; daysLeft = 0; endT0 = millis(); }
  } else if (state === 'habit') {
    state = 'end'; daysLeft = 0; endT0 = millis();
  }
}

function showNotice(msg) { notice = msg; noticeUntil = millis() + 4000; }

function thumbText(g) {
  const p = g.plan;
  if (state === 'final' || state === 'habit') return 'This week: ' + p.this_week;
  if (round === 0) return p.concrete;
  return 'Next: ' + p.steps[(round - 1) % p.steps.length];
}

// ---------------- hand tracking ----------------
const present = (i) => hands[i] && millis() - hands[i].seen < CFG.graceMs;
const toScreen = (p) => ({ x: p.x * view.s + view.ox, y: p.y * view.s + view.oy });

function updateHands() {
  const det = rawHands.filter((h) => h.keypoints && h.keypoints.length === 21 && (h.confidence == null || h.confidence > 0.5));
  const assigned = [null, null];
  if (det.length >= 2) {
    const s = det.slice(0, 2).sort((a, b) => a.keypoints[0].x - b.keypoints[0].x);
    assigned[0] = s[0]; assigned[1] = s[1];
  } else if (det.length === 1) {
    const w = det[0].keypoints[0];
    let idx = w.x < VW / 2 ? 0 : 1;
    for (const i of [0, 1]) if (present(i) && dist(hands[i].pts[0].x, hands[i].pts[0].y, w.x, w.y) < 120) idx = i;
    assigned[idx] = det[0];
  }
  for (const i of [0, 1]) {
    const h = assigned[i];
    if (!h) continue;
    const pts = h.keypoints.map((k) => ({ x: k.x, y: k.y }));
    if (present(i)) hands[i].pts = hands[i].pts.map((p, j) => ({ x: lerp(p.x, pts[j].x, CFG.smooth), y: lerp(p.y, pts[j].y, CFG.smooth) }));
    else hands[i] = { pts };
    const P = hands[i].pts;
    hands[i].scale = Math.max(20, dist(P[0].x, P[0].y, P[9].x, P[9].y));  // wrist → middle knuckle
    hands[i].seen = millis();
  }
}

function slotTarget(slot, n) {
  if (n <= 4) {                                   // all goals fit on one hand
    const i = present(1) ? 1 : present(0) ? 0 : -1;
    return i < 0 ? null : { h: hands[i], f: slot };
  }
  const [hi, f] = SLOT_ORDER[slot];
  return present(hi) ? { h: hands[hi], f } : null;
}

// Position every item: on its fingertip if that hand is visible, otherwise in a list at the left.
function layout(active) {
  let listY = 200;
  active.forEach((g, slot) => {
    const t = slotTarget(slot, active.length);
    g.vis = !!t;
    if (t) {
      const P = t.h.pts, tip = P[TIPS[t.f]], dip = P[TIPS[t.f] - 1], th = P[THUMB];
      g.pos = toScreen(tip); g.thumb = toScreen(th);
      g.d = dist(tip.x, tip.y, th.x, th.y) / t.h.scale;
      const len = Math.max(1e-6, dist(dip.x, dip.y, tip.x, tip.y));
      g.dir = { x: (tip.x - dip.x) / len, y: (tip.y - dip.y) / len };   // the way the finger points
      g.hand = t.h; g.f = t.f;
    } else {
      g.pos = { x: 24, y: listY }; g.thumb = { x: 140, y: listY + 18 }; g.d = 9; g.dir = null; g.hand = null;
      listY += 64;
    }
    g.finger = active.length <= 4 ? FINGER_NAMES[slot] : (SLOT_ORDER[slot][0] ? 'right ' : 'left ') + FINGER_NAMES[SLOT_ORDER[slot][1]];
  });
}

function detectTouch(active) {
  let best = null;
  if (touchNet) {
    // Classifier: the hand's predicted finger must match this goal's finger, confidently enough.
    // While a touch is already running, a little less confidence keeps it going (like pinchExit).
    active.forEach((g, slot) => {
      const p = g.vis && g.hand && g.hand.pred;
      if (!p || p.label !== FINGER_NAMES[g.f]) return;
      const need = touch.slot === slot ? CFG.minConfidence - 0.15 : CFG.minConfidence;
      if (p.confidence >= need && (!best || p.confidence > -best.d)) best = { slot, d: -p.confidence };
    });
  } else {
    active.forEach((g, slot) => {
      const thr = touch.slot === slot ? CFG.pinchExit : CFG.pinchEnter;
      if (g.vis && g.d < thr && (!best || g.d < best.d)) best = { slot, d: g.d };
    });
  }
  for (let k = 0; k < active.length && k < 8; k++) if (keyIsDown(49 + k)) best = { slot: k, d: 0 };  // keys 1–8

  const now = millis();
  if (best) {
    if (touch.slot !== best.slot) touch = { slot: best.slot, start: now, last: now, done: false };
    else touch.last = now;
  } else if (touch.slot >= 0 && now - touch.last > CFG.graceMs) {
    touch = { slot: -1, start: 0, last: 0, done: false };
  }
  if (touch.slot >= 0 && active[touch.slot]) {
    const g = active[touch.slot];
    g.attention += deltaTime;
    if (!touch.done && now - touch.start >= CFG.holdSeconds * 1000) { touch.done = true; onHold(g); }
  }
}

// ---------------- drawing ----------------
function draw() {
  background(C.navy);
  if (state === 'intro') { drawIntro(); return; }
  if (state === 'grid') { drawLifeGrid(); return; }
  if (state === 'call') { drawCall(); return; }
  if (state === 'setup') return;
  view.s = Math.max(width / VW, height / VH);
  view.ox = (width - VW * view.s) / 2; view.oy = (height - VH * view.s) / 2;
  if (video) image(video, view.ox, view.oy, VW * view.s, VH * view.s);
  noStroke(); fill(C.navy[0], C.navy[1], C.navy[2], CFG.washAlpha); rect(0, 0, width, height);   // light dusk wash

  if (!trackerReady || bigD.pending) roundStart = millis();     // the clock waits for the model and the big D-number
  updateBigD();
  updateHands();
  classifyHands();
  if (debug) drawDebug();

  const active = activeItems();
  layout(active);
  if ((state === 'play' && !bigDActive() && !bigD.pending) || state === 'final' || state === 'habit') detectTouch(active);
  if (state === 'play' && CFG.roundSeconds > 0) {
    const t = Math.max(0, (millis() - roundStart) / (CFG.roundSeconds * 1000));
    daysLeft = Math.round(lerp(roundDays[0], roundDays[1], Math.min(t, 1)));
    if (t >= 1) endRound('time');
  }
  if (state === 'between' && millis() > betweenUntil) nextRound();

  if (state !== 'end') {
    const now = activeItems();        // the state may have just changed (e.g. final → habit)
    if (now !== active) layout(now);
    if (hintNow) drawHint(hintNow);
    drawItems(now); drawBurning();
  }
  drawHUD();
  if (state === 'end') drawEnd();
}

function wrapLines(str, maxW) {
  const words = String(str).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (textWidth(test) > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Size of a label before drawing it. maxLines cuts long goals with "…".
function measurePill(str, o) {
  const size = o.size || 18, pad = o.pad || 10, lh = size * 1.25;
  textFont(SANS); textSize(size); textStyle(o.bold ? BOLD : NORMAL);
  let lines = wrapLines(str, (o.maxW || 240) - pad * 2);
  if (o.maxLines && lines.length > o.maxLines) {
    lines = lines.slice(0, o.maxLines);
    let last = lines[lines.length - 1];
    while (last.length > 1 && textWidth(last + '…') > (o.maxW || 240) - pad * 2) last = last.slice(0, -1);
    lines[lines.length - 1] = last.replace(/\s+$/, '') + '…';
  }
  const w = Math.max(...lines.map((l) => textWidth(l))) + pad * 2;
  return { lines, w, h: lines.length * lh + pad * 1.4, size, pad, lh };
}

function drawPill(str, x, y, o) {
  const a = o.alpha == null ? 255 : o.alpha;
  const { lines, w, h, pad, lh } = measurePill(str, o);
  let bx = x - w / 2, by = o.anchor === 'top' ? y : y - h;
  if (o.anchor === 'left') { bx = x; by = y - h / 2; }
  if (o.anchor === 'center') { bx = x - w / 2; by = y - h / 2; }
  bx = constrain(bx, 8, width - w - 8); by = constrain(by, 8, height - h - 8);
  paintPill({ lines, w, h, pad, lh }, bx, by, o, a);
  return { x: bx, y: by, w, h };
}

function paintPill(m, bx, by, o, a = 255) {
  if (o.stroke) { stroke(o.stroke[0], o.stroke[1], o.stroke[2], a); strokeWeight(3); } else noStroke();
  fill(o.bg[0], o.bg[1], o.bg[2], a);
  rect(bx, by, m.w, m.h, m.lines.length === 1 ? m.h / 2 : 10);
  noStroke(); fill(o.fg[0], o.fg[1], o.fg[2], a);
  textFont(SANS); textSize(o.size || 18); textStyle(o.bold ? BOLD : NORMAL);
  if (m.lines.length > 1) {   // text that wraps is centred inside its pill
    textAlign(CENTER, TOP);
    m.lines.forEach((l, i) => text(l, bx + m.w / 2, by + m.pad * 0.7 + i * m.lh));
  } else {
    textAlign(LEFT, TOP);
    text(m.lines[0], bx + m.pad, by + m.pad * 0.7);
  }
  textStyle(NORMAL);
}

// ---------- goal labels: one coloured dot on the fingertip, the words floating above it ----------
// Colour = the goal's kind (categories.js). Text is horizontal, centred over the dot.
const catColor = (g) => Categories.color(g.cat || (g.kind === 'habit' ? 'habit' : 'vague'));
function textShadowOn(blur = 6) { drawingContext.shadowColor = 'rgba(0,0,0,0.8)'; drawingContext.shadowBlur = blur; drawingContext.shadowOffsetY = 1; }
function textShadowOff() { drawingContext.shadowColor = 'rgba(0,0,0,0)'; drawingContext.shadowBlur = 0; drawingContext.shadowOffsetY = 0; }
function fitOneLine(str, maxW) {
  if (textWidth(str) <= maxW) return str;
  let s = str;
  while (s.length > 1 && textWidth(s + '…') > maxW) s = s.slice(0, -1);
  return s.replace(/\s+$/, '') + '…';
}
const LABEL_FONT = 'DM Sans';   // plain sans like the reference recording; bundled in fonts/, so it looks the same on every computer

// Measure a fingertip label: its lines and a box centred above the dot.
function labelBox(g, isTouched) {
  const size = isTouched ? CFG.labelSize + 5 : CFG.labelSize;
  textFont(LABEL_FONT); textSize(size); textStyle(g.kept || state === 'final' ? BOLD : NORMAL);
  let lines = isTouched ? wrapLines(g.label, 300) : [fitOneLine(g.label, CFG.labelWidth)];
  if (lines.length > 2) { lines = lines.slice(0, 2); lines[1] = fitOneLine(lines[1] + ' …', 300); }
  const lh = size * 1.18, w = Math.max(...lines.map((l) => textWidth(l))), h = lines.length * lh;
  const x = constrain(g.pos.x - w / 2, 6, width - w - 6);
  return { g, lines, size, lh, w, h, x, y: g.pos.y - 14 - h, bold: g.kept || state === 'final' };
}
const overlaps = (a, b) => a.x < b.x + b.w + 6 && b.x < a.x + a.w + 6 && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;

function drawItems(active) {
  const touched = touch.slot >= 0 ? active[touch.slot] : null;
  // 1. place labels: the touched one keeps its spot; others move up until they don't overlap
  const vis = active.filter((g) => g.vis);
  const order = vis.slice().sort((a, b) => (b === touched) - (a === touched) || a.pos.x - b.pos.x);
  const placed = [];
  for (const g of order) {
    const b = labelBox(g, g === touched);
    for (let tries = 0; tries < 10; tries++) {
      const hit = placed.find((p) => overlaps(b, p));
      if (!hit) break;
      b.y = hit.y - b.h - 3;
    }
    b.y = Math.max(6, b.y);
    placed.push(b);
  }
  // 2. dots, leader lines for moved labels, then the words
  for (const b of placed) {
    const g = b.g, c = catColor(g), isTouched = g === touched;
    const gap = g.pos.y - (b.y + b.h);
    if (gap > 26) { stroke(c[0], c[1], c[2], 170); strokeWeight(1.5); line(g.pos.x, g.pos.y - 9, constrain(g.pos.x, b.x, b.x + b.w), b.y + b.h + 2); }
    noStroke(); textShadowOn(8);
    if (g.kept) { stroke(255); strokeWeight(3); }
    fill(c); circle(g.pos.x, g.pos.y, g.kept || isTouched ? 19 : 14);
    noStroke();
  }
  for (const b of placed) {
    const c = catColor(b.g);
    textFont(LABEL_FONT); textSize(b.size); textStyle(b.bold ? BOLD : NORMAL); textAlign(CENTER, TOP); fill(c);
    b.lines.forEach((l, i) => text(l, b.x + b.w / 2, b.y + i * b.lh));
  }
  textShadowOff(); textStyle(NORMAL);
  // 3. goals whose hand isn't visible: a short list at the left, same dot + words
  for (const g of active.filter((x) => !x.vis)) {
    const c = catColor(g);
    textShadowOn(6); noStroke(); fill(c); circle(g.pos.x + 7, g.pos.y, 12);
    textFont(LABEL_FONT); textSize(16); textStyle(g.kept ? BOLD : NORMAL); textAlign(LEFT, CENTER);
    text(fitOneLine(g.finger + ': ' + g.label, 300), g.pos.x + 22, g.pos.y);
    textShadowOff(); textStyle(NORMAL);
  }
  // 4. the touched goal: hold ring between thumb and finger, its next step under the thumb
  if (touched) {
    const g = touched, frac = touch.done ? 1 : Math.min(1, (millis() - touch.start) / (CFG.holdSeconds * 1000));
    const mx = g.vis ? (g.pos.x + g.thumb.x) / 2 : g.pos.x + 270, my = g.vis ? (g.pos.y + g.thumb.y) / 2 : g.pos.y;
    const c = catColor(g);
    noFill(); stroke(255, 255, 255, 90); strokeWeight(6); circle(mx, my, 60);
    stroke(c); arc(mx, my, 60, 60, -HALF_PI, -HALF_PI + TWO_PI * frac);
    noStroke();
    textFont(LABEL_FONT); textSize(18); textStyle(NORMAL); textAlign(CENTER, TOP);
    const lines = wrapLines(thumbText(g), 300).slice(0, 3);
    const tw = Math.max(...lines.map((l) => textWidth(l)));
    const tx = constrain(g.thumb.x, tw / 2 + 8, width - tw / 2 - 8);
    const ty = Math.min(g.thumb.y + 22, height - lines.length * 22 - 40);
    textShadowOn(8); fill(C.cream);
    lines.forEach((l, i) => text(l, tx, ty + i * 22));
    textShadowOff();
  }
}

function drawBurning() {
  for (const b of burning) {
    const t = (millis() - b.t0) / 2500;
    if (t >= 1) continue;
    const c = Categories.color(b.cat), a = 255 * (1 - t);
    const x = b.pos.x + sin(t * 20) * 4, y = b.pos.y - 14 - t * 90;
    textShadowOn(8); noStroke(); fill(c[0], c[1], c[2], a); circle(x, y + 16, 12 * (1 - t) + 2);
    textFont(LABEL_FONT); textSize(CFG.labelSize); textAlign(CENTER, BOTTOM); textStyle(NORMAL);
    text(fitOneLine(b.label, CFG.labelWidth), constrain(x, 120, width - 120), y);
    textShadowOff();
  }
}

// Which kinds of goal are on screen, with their colours (bottom right).
function drawLegend(active) {
  const keys = [...new Set(active.filter(Boolean).map((g) => g.cat || 'vague'))];
  if (!keys.length) return;
  textFont(LABEL_FONT); textSize(13); textStyle(NORMAL); textAlign(RIGHT, CENTER);
  let y = height - 44 - (keys.length - 1) * 20;
  textShadowOn(5);
  for (const k of keys) {
    const cat = Categories.BY_KEY[k] || Categories.BY_KEY.vague, c = cat.color;
    noStroke(); fill(c); circle(width - 26, y, 10);
    fill(255, 255, 255, 220); text(cat.name, width - 38, y);
    y += 20;
  }
  textShadowOff();
}

// Instructions: centred, a little below where the player's face usually is.
function drawHint(lines) {
  lines = lines.filter(Boolean);
  if (!lines.length) return;
  textFont(SANS); textStyle(NORMAL); textSize(20); textAlign(CENTER, TOP);
  const wrapped = lines.flatMap((l) => l.split('\n')).flatMap((l) => wrapLines(l, Math.min(width - 80, 560)));
  const lh = 27, w = Math.max(...wrapped.map((l) => textWidth(l))) + 40, h = wrapped.length * lh + 22;
  const x = width / 2 - w / 2, y = height * CFG.hintY;
  const bg = CFG.hintColor;
  noStroke(); fill(bg[0], bg[1], bg[2], 235); rect(x, y, w, h, 14);
  fill(C.navy); wrapped.forEach((l, i) => text(l, width / 2, y + 11 + i * lh));   // dark text: light panel needs it to stay readable
}

function drawHUD() {
  noStroke();
  drawDNumber();
  const active = activeItems();
  const n = aliveGoals().length, k = aliveGoals().filter((g) => g.kept).length;
  const msg = {
    play: 'Touch a fingertip with your thumb. Hold ' + CFG.holdSeconds + ' s to keep it.\nKept ' + k + ' of ' + keepLimit + ' (from ' + n + ').',
    between: 'Round ' + (round + 1) + ' of ' + totalRounds + ' done.',
    final: 'One goal left. Touch it to see what to do this week. Hold to commit.',
    habit: 'The habit you want gone. Touch it for the replacement. Hold to commit.',
  }[state];
  let extra = '';
  if (trackerReady && !camError && state !== 'end') {
    if (!present(0) && !present(1)) extra = 'Raise your hand to the camera.';
    else if (active.some((g) => g && !g.vis)) extra = active.length > 4 ? 'Raise both hands to hold all your goals.' : 'Raise a hand.';
  }
  hintNow = msg && !bigDActive() && !bigD.pending ? [msg, extra] : null;   // drawn next frame, under the goal labels
  if (state !== 'end' && !bigDActive()) drawLegend(active);
  if (state === 'play' && CFG.roundSeconds > 0 && !bigD.pending) {
    const t = Math.max(0, Math.min(1, (millis() - roundStart) / (CFG.roundSeconds * 1000)));
    fill(C.red); rect(0, 0, width * (1 - t), 6);
  }
  if (millis() < noticeUntil && notice) drawPill(notice, width / 2, 24, { bg: C.red, fg: C.cream, size: 18, maxW: 520, anchor: 'top', bold: true });
  if (camError) { drawPill(camError, width / 2, height / 2 - 30, { bg: C.red, fg: C.cream, size: 18, maxW: 560, anchor: 'top' }); }
  else if (!trackerReady) { fill(C.cream); textFont(SANS); textAlign(CENTER, CENTER); textSize(22); text('Loading hand tracking…', width / 2, height / 2); }
  textFont(SANS); fill(C.cream[0], C.cream[1], C.cream[2], 170); textAlign(LEFT, BOTTOM); textSize(13);
  text(aiStatus + '    ' + touchStatus + '    D debug · R next player · S save', 24, height - 16);
}

// ---------- the last screen: your menu drops in, then each course is filled in ----------
const MENU = {
  drop: 1.4,          // seconds for the card to fall into place
  firstItem: 0.35,    // pause after it lands
  itemGap: 0.55,      // between courses appearing
  itemFade: 0.7,
  W: 777, H: 1684,    // menu.png's own size; slots below are in its pixels
  // [course, top of text, bottom of space] — just under each heading printed on the card
  slots: [['appetizer', 438, 612], ['entree', 678, 882], ['main', 948, 1142], ['dessert', 1206, 1388], ['house', 1512, 1650]]
};

function menuCourses() {
  const p = finalGoal.plan, due = new Date(); due.setDate(due.getDate() + 7);
  const by = due.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return {
    appetizer: p.this_week + ' Do it by ' + by + '.',          // the first small bite: this week
    entree: p.steps[0] || '',                                  // the next step
    main: finalGoal.label,                                     // the goal itself: your last meal
    dessert: habitItem ? habitItem.plan.this_week : (p.steps[1] || ''),
    house: 'Now you know what to do.'
  };
}

// Biggest size (up to maxSize) at which the text fits the slot.
function fitText(str, maxSize, boxW, boxH, font) {
  textFont(font);
  for (let sz = maxSize; sz > 8; sz -= 0.5) {
    textSize(sz);
    const lines = wrapLines(str, boxW);
    if (lines.length * sz * 1.3 <= boxH) return { sz, lines };
  }
  textSize(8); return { sz: 8, lines: wrapLines(str, boxW) };
}

function drawEnd() {
  if (!menuReady) { drawEndPlain(); return; }
  const t = (millis() - endT0) / 1000;
  noStroke(); fill(14, 18, 34); rect(0, 0, width, height);     // solid: nothing from the game shows behind the menu

  // card size and the drop: falls from above, overshoots a touch, swings and settles
  const ch = Math.min(height * 0.94, (width - 40) * MENU.H / MENU.W), cw = ch * MENU.W / MENU.H, sc = ch / MENU.H;
  const restY = (height - ch) / 2, d = constrain(t / MENU.drop, 0, 1);
  const c1 = 1.2, ease = 1 + (c1 + 1) * Math.pow(d - 1, 3) + c1 * Math.pow(d - 1, 2);      // ease-out with a small overshoot
  const y = lerp(-ch - 30, restY, ease);
  const swing = Math.sin(t * 5.5) * 0.035 * Math.exp(-t * 1.6) * (t < MENU.drop + 2 ? 1 : 0);
  push();
  translate(width / 2, y); rotate(swing);
  drawingContext.shadowColor = 'rgba(0,0,0,0.55)'; drawingContext.shadowBlur = 30; drawingContext.shadowOffsetY = 14;
  image(menuImg, -cw / 2, 0, cw, ch);
  drawingContext.shadowColor = 'rgba(0,0,0,0)'; drawingContext.shadowBlur = 0; drawingContext.shadowOffsetY = 0;

  // the courses, one after another once the card has landed
  const courses = menuCourses(), boxW = cw * 0.78;
  MENU.slots.forEach(([key, top, bottom], i) => {
    const start = MENU.drop + MENU.firstItem + i * MENU.itemGap;
    const a = constrain((t - start) / MENU.itemFade, 0, 1);
    if (a <= 0 || !courses[key]) return;
    const isMain = key === 'main', isHouse = key === 'house';
    const font = isMain || isHouse ? SERIF : SANS;
    const { sz, lines } = fitText(courses[key], (isMain ? 46 : isHouse ? 40 : 31) * sc, boxW, (bottom - top) * sc, font);
    textFont(font); textSize(sz); textStyle(NORMAL); textAlign(CENTER, TOP); noStroke();
    const col = isMain ? C.mustard : [238, 232, 220];
    fill(col[0], col[1], col[2], 255 * a);
    const lift = (1 - a) * 8;
    lines.forEach((l, k) => text(l, 0, top * sc + lift + k * sz * 1.3));
  });
  pop();
  textFont(SANS);

  if (t > MENU.drop + MENU.firstItem + 5 * MENU.itemGap + 1) {
    textSize(13); textAlign(RIGHT, BOTTOM); fill(C.cream[0], C.cream[1], C.cream[2], 130);
    text('S saves this screen · R clears everything for the next player', width - 20, height - 14);
  }
}

// Fallback if images/menu.png is missing.
function drawEndPlain() {
  noStroke(); fill(C.navy[0], C.navy[1], C.navy[2], 235); rect(0, 0, width, height);
  const due = new Date(); due.setDate(due.getDate() + 7);
  const cx = width / 2, w = Math.min(width - 48, 760);
  textAlign(CENTER, TOP); fill(C.cream); textFont(SERIF); textStyle(NORMAL); textSize(50);
  text('Now you know what to do.', cx - w / 2, height * 0.16, w);
  textFont(SANS); textSize(18); fill(C.cream[0], C.cream[1], C.cream[2], 200);
  text('Your last meal', cx - w / 2, height * 0.16 + 80, w);
  fill(C.mustard); textFont(SERIF); textSize(32);
  text(finalGoal.label, cx - w / 2, height * 0.16 + 106, w);
  textFont(SANS); fill(C.cream); textSize(20);
  text(finalGoal.plan.this_week + '\nDo it by ' + due.toDateString() + '.', cx - w / 2, height * 0.16 + 170, w);
  if (habitItem) {
    fill(C.cream[0], C.cream[1], C.cream[2], 200); textSize(17);
    text('And for the habit: ' + habitItem.plan.this_week, cx - w / 2, height * 0.16 + 260, w);
  }
  textSize(14); fill(C.cream[0], C.cream[1], C.cream[2], 150);
  text('S saves this screen · R clears everything for the next player', cx - w / 2, height - 50, w);
}

function drawDebug() {
  for (const i of [0, 1]) {
    if (!present(i)) continue;
    const P = hands[i].pts.map(toScreen);
    noStroke(); fill(i ? C.mustard : C.red);
    P.forEach((p) => circle(p.x, p.y, 7));
    fill(C.cream); textSize(12); textAlign(CENTER, BOTTOM);
    TIPS.forEach((t) => {
      const raw = hands[i].pts, d = dist(raw[t].x, raw[t].y, raw[THUMB].x, raw[THUMB].y) / hands[i].scale;
      text(d.toFixed(2), P[t].x, P[t].y - 22);
    });
    const pr = hands[i].pred;
    text((i ? 'hand R' : 'hand L') + (pr ? '  ' + pr.label + ' ' + Math.round(pr.confidence * 100) + '%' : ''), P[0].x, P[0].y + 24);
  }
}

function keyPressed() {
  if (state === 'intro') { introClick(); return false; }
  if (state === 'grid') { lifeGridClick(); return false; }
  if (state === 'call') { callKey(key); return false; }
  if (state === 'setup') return;              // the player is typing in the form
  if (key === 'd' || key === 'D') debug = !debug;
  if (key === 's' || key === 'S') saveCanvas('last-meal', 'png');
  if (key === 'r' || key === 'R') { newPlayer(); return false; }   // false: don't type the "r"
}
