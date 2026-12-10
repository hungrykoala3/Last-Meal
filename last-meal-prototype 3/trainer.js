/* trainer.js — collect labelled hand poses, train an ml5.neuralNetwork classifier, test it, save it.
   Network (ml5 defaults for task "classification"):
     42 inputs (handFeatures.js) → dense 16, ReLU → dense 5, softmax → none / index / middle / ring / pinky
*/
const VW = 640, VH = 480;
const LABELS = HandFeatures.LABELS;
const REC_INTERVAL = 100;     // ms between samples while recording (10 per second)
const TARGET = 200;           // suggested samples per pose
const TEST_SHARE = 0.2;       // share of each pose kept aside for testing

let video, handPose, hands = [], ready = false;
let samples = [];             // { x: [42 numbers], y: 'index', t: timestamp }
let recording = null, lastRec = 0;
let nn = null, trained = false, training = false, live = null, liveBusy = false, lastLiveDraw = 0;
let lossLog = [];
const $ = (id) => document.getElementById(id);

function setup() {
  const c = createCanvas(VW, VH);
  c.parent('stage');
  textFont('DM Sans');
  video = createCapture(VIDEO, { flipped: true });
  video.size(VW, VH);
  video.hide();
  handPose = ml5.handPose({ maxHands: 1, flipped: true }, (model, err) => {
    if (err) { $('recStatus').textContent = 'Hand model failed to load (needs internet the first time): ' + err; return; }
    ready = true;
    handPose.detectStart(video, (r) => { hands = r || []; });
    $('recStatus').textContent = 'Ready. Hold a number key (0–4) while making the pose.';
  });
  buildRows();
  bindUI();
}

// ---------- recording ----------
function buildRows() {
  $('rows').innerHTML = LABELS.map((l, i) =>
    '<div class="row"><span class="key">' + i + '</span><b>' + l + '</b>' +
    '<span class="bar"><i id="bar-' + l + '"></i></span><span class="n" id="n-' + l + '">0</span>' +
    '<button class="rec" data-l="' + l + '">Hold to record</button></div>').join('');
  document.querySelectorAll('button.rec').forEach((b) => {
    const start = (e) => { e.preventDefault(); recording = b.dataset.l; b.classList.add('on'); };
    const stop = () => { if (recording === b.dataset.l) recording = null; b.classList.remove('on'); };
    b.addEventListener('mousedown', start); b.addEventListener('touchstart', start, { passive: false });
    b.addEventListener('mouseup', stop); b.addEventListener('mouseleave', stop); b.addEventListener('touchend', stop);
  });
}

function counts() {
  const c = Object.fromEntries(LABELS.map((l) => [l, 0]));
  for (const s of samples) c[s.y]++;
  return c;
}

function updateCounts() {
  const c = counts();
  for (const l of LABELS) {
    $('n-' + l).textContent = c[l];
    $('bar-' + l).style.width = Math.min(100, (c[l] / TARGET) * 100) + '%';
  }
}

const typingInField = () => document.activeElement && document.activeElement.tagName === 'INPUT';

function keyPressed() {
  if (typingInField()) return;
  const i = '01234'.indexOf(key);
  if (i >= 0) { recording = LABELS[i]; return false; }
}

function keyReleased() {
  const i = '01234'.indexOf(key);
  if (i >= 0 && recording === LABELS[i]) recording = null;
}

// ---------- drawing ----------
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

function draw() {
  background(31, 42, 77);
  image(video, 0, 0, VW, VH);
  const hand = hands[0];
  if (hand && hand.keypoints) {
    const k = hand.keypoints;
    stroke(244, 236, 220); strokeWeight(2);
    for (const [a, b] of BONES) line(k[a].x, k[a].y, k[b].x, k[b].y);
    noStroke();
    for (let i = 0; i < 21; i++) { fill([4, 8, 12, 16, 20].includes(i) ? color(227, 165, 42) : color(244, 236, 220)); circle(k[i].x, k[i].y, 8); }
  }

  if (recording) {
    noFill(); stroke(200, 64, 47); strokeWeight(8); rect(4, 4, VW - 8, VH - 8);
    noStroke(); fill(200, 64, 47); rect(0, 0, VW, 44);
    fill(244, 236, 220); textSize(22); textAlign(LEFT, CENTER);
    text(hand ? 'Recording: ' + recording : 'Recording: ' + recording + ' (no hand visible, nothing saved)', 14, 22);
    if (hand && millis() - lastRec >= REC_INTERVAL) {
      const x = HandFeatures.handFeatures(hand.keypoints);
      if (x) { samples.push({ x, y: recording, t: Date.now() }); lastRec = millis(); updateCounts(); }
    }
  }

  if (trained && hand && !liveBusy && !training) {
    const x = HandFeatures.handFeatures(hand.keypoints);
    if (x) {
      liveBusy = true;
      nn.classify(x).then((r) => { live = r; }).catch(() => {}).finally(() => { liveBusy = false; });
    }
  }
  if (trained && !hand) live = null;
  if (live && live[0]) {
    noStroke(); fill(31, 42, 77, 220); rect(VW - 230, VH - 58, 220, 48, 8);
    fill(227, 165, 42); textSize(24); textAlign(LEFT, CENTER);
    text(live[0].label + '  ' + Math.round(live[0].confidence * 100) + '%', VW - 216, VH - 34);
  }
  if (millis() - lastLiveDraw > 120) { lastLiveDraw = millis(); renderLive(); }
  if (!ready) { noStroke(); fill(244, 236, 220); textAlign(CENTER, CENTER); textSize(20); text('Loading camera and hand model…', VW / 2, VH / 2); }
}

function renderLive() {
  if (!trained) return;
  const by = Object.fromEntries((live || []).map((r) => [r.label, r.confidence]));
  $('pred').innerHTML = LABELS.map((l) => {
    const v = by[l] || 0;
    return '<div class="row"><b>' + l + '</b><span class="bar"><i style="width:' + (v * 100).toFixed(0) + '%"></i></span><span class="n">' + (v * 100).toFixed(0) + '%</span></div>';
  }).join('') + (live ? '' : '<small>Show your hand to the camera.</small>');
}

// ---------- training ----------
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Keep TEST_SHARE of EACH pose aside, so every finger is tested.
function splitData() {
  const train = [], test = [];
  for (const l of LABELS) {
    const group = shuffle(samples.filter((s) => s.y === l));
    const nTest = Math.max(1, Math.round(group.length * TEST_SHARE));
    test.push(...group.slice(0, nTest)); train.push(...group.slice(nTest));
  }
  return { train: shuffle(train), test };
}

function drawLoss() {
  const cv = $('loss'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  if (!lossLog.length) return;
  const max = Math.max(...lossLog), n = Math.max(2, lossLog.length);
  g.strokeStyle = '#c8402f'; g.lineWidth = 2; g.beginPath();
  lossLog.forEach((v, i) => { const x = 8 + (i / (n - 1)) * (W - 16), y = H - 8 - (v / max) * (H - 24); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.stroke();
  g.fillStyle = '#1b1b1b'; g.font = "12px 'DM Sans', Helvetica, sans-serif";
  g.fillText('loss ' + lossLog[lossLog.length - 1].toFixed(3) + ' (epoch ' + lossLog.length + ')', 10, 14);
}

async function train() {
  const c = counts();
  const missing = LABELS.filter((l) => c[l] < 20);
  if (missing.length) { $('trainStatus').textContent = 'Record at least 20 samples of each pose first. Too few: ' + missing.join(', ') + '.'; return; }
  training = true; trained = false; live = null;
  $('train').disabled = true; $('saveModel').disabled = true; $('matrix').innerHTML = '';
  const { train: tr, test } = splitData();
  try { if (nn) nn.dispose(); } catch (e) { /* nothing trained yet */ }
  await ml5.tf.ready();
  nn = ml5.neuralNetwork({ task: 'classification', debug: false });
  for (const s of tr) nn.addData(s.x, [s.y]);
  nn.normalizeData();
  lossLog = []; drawLoss();
  const epochs = Math.max(5, Math.min(500, parseInt($('epochs').value, 10) || 80));
  $('trainStatus').textContent = 'Training on ' + tr.length + ' samples, testing on ' + test.length + '…';
  try {
    await nn.train({ epochs, batchSize: 32, validationSplit: 0 }, (epoch, logs) => {
      lossLog.push(logs.loss); drawLoss();
    }, () => {});
    await evaluate(test);
    trained = true;
    $('saveModel').disabled = false;
  } catch (e) {
    console.error(e);
    $('trainStatus').textContent = 'Training failed: ' + e;
  }
  training = false; $('train').disabled = false;
}

async function evaluate(test, title) {
  const m = Object.fromEntries(LABELS.map((a) => [a, Object.fromEntries(LABELS.map((b) => [b, 0]))]));
  let right = 0;
  for (const s of test) {
    const r = await nn.classify(s.x);
    const p = r[0].label;
    m[s.y][p]++;
    if (p === s.y) right++;
  }
  const acc = right / test.length;
  $('trainStatus').textContent = title
    ? title + ': ' + (acc * 100).toFixed(1) + '% correct (' + right + ' of ' + test.length + ' samples the model never saw).'
    : 'Test accuracy: ' + (acc * 100).toFixed(1) + '% (' + right + ' of ' + test.length + ' held-out samples). Final loss ' + lossLog[lossLog.length - 1].toFixed(3) + '.';
  let html = '<table><tr><th>true ↓ / predicted →</th>' + LABELS.map((l) => '<th>' + l + '</th>').join('') + '<th>correct</th></tr>';
  for (const a of LABELS) {
    const total = LABELS.reduce((s, b) => s + m[a][b], 0);
    html += '<tr><th>' + a + '</th>' + LABELS.map((b) => '<td' + (a === b ? ' class="hit"' : '') + '>' + m[a][b] + '</td>').join('') +
      '<td>' + (total ? Math.round((m[a][a] / total) * 100) : 0) + '%</td></tr>';
  }
  $('matrix').innerHTML = html + '</table><small>Each row is the pose you actually made; each column is what the model guessed. Numbers off the shaded diagonal are mistakes. Screenshot this for your write-up.</small>';
  window.lastEvaluation = { accuracy: acc, matrix: m, title: title || 'held-out 20%' };
}

// ---------- buttons ----------
function bindUI() {
  $('train').addEventListener('click', train);
  $('saveData').addEventListener('click', () => {
    if (!samples.length) { $('recStatus').textContent = 'Nothing recorded yet.'; return; }
    saveJSON({ format: 'last-meal-finger-touch', features: 'handFeatures.js, 42 numbers', labels: LABELS, samples }, 'finger-touch-data.json');
  });
  $('loadData').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(reader.result);
        const ok = (d.samples || []).filter((s) => Array.isArray(s.x) && s.x.length === HandFeatures.SIZE && LABELS.includes(s.y));
        samples.push(...ok);
        updateCounts();
        $('recStatus').textContent = 'Added ' + ok.length + ' samples from ' + f.name + '.';
      } catch (err) { $('recStatus').textContent = 'Could not read that file: ' + err; }
    };
    reader.readAsText(f);
    e.target.value = '';
  });
  // Test on a separate recording: evaluated only, never added to the training samples.
  $('testFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!nn || !trained) { $('trainStatus').textContent = 'Train or load a model first, then test it.'; e.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const d = JSON.parse(reader.result);
        const ok = (d.samples || []).filter((s) => Array.isArray(s.x) && s.x.length === HandFeatures.SIZE && LABELS.includes(s.y));
        if (!ok.length) { $('trainStatus').textContent = 'No usable samples in ' + f.name + '.'; return; }
        $('trainStatus').textContent = 'Testing on ' + ok.length + ' samples from ' + f.name + '…';
        await evaluate(ok, 'Separate recording (' + f.name + ')');
      } catch (err) { $('trainStatus').textContent = 'Could not read that file: ' + err; }
    };
    reader.readAsText(f);
    e.target.value = '';
  });
  let armed = false;
  $('clearData').addEventListener('click', () => {
    if (!armed) { armed = true; $('clearData').textContent = 'Click again to delete all samples'; setTimeout(() => { armed = false; $('clearData').textContent = 'Clear all'; }, 3000); return; }
    samples = []; updateCounts(); armed = false; $('clearData').textContent = 'Clear all';
    $('recStatus').textContent = 'All samples deleted.';
  });
  $('saveModel').addEventListener('click', () => { if (nn && trained) nn.save('model'); });
  $('loadModel').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files || files.length < 3) { $('trainStatus').textContent = 'Choose all 3 files: model.json, model_meta.json and model.weights.bin.'; return; }
    try {
      await ml5.tf.ready();
      nn = ml5.neuralNetwork({ task: 'classification' });
      await nn.load(files);
      trained = true; $('saveModel').disabled = false;
      $('trainStatus').textContent = 'Loaded a saved model. Try it live.';
    } catch (err) { $('trainStatus').textContent = 'Could not load the model: ' + err; }
  });
}
