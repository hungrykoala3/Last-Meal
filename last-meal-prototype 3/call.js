/* call.js — after the life grid: an incoming call from "Unknown Number".
   It slides in as a notification in the top-right corner, over the player's life grid.
   Decline → the banner slides away, then it rings again. You can't go on until you pick up.
   Pick up → one shared voice message plays, with captions. Then the call ends and the countdown begins.

   Voice: sounds/message.mp3 (or .m4a / .wav), the same recording for every player.
   Until that file exists, the browser's built-in speech voice reads CFG.callFallbackLine.
   Ringtone: an original ring made in code. To use your own sound file instead, add
   sounds/ringtone.mp3 (only one you have the rights to — Apple's ringtones are copyrighted).
*/
const CALL = { cycle: 3.0, declinedFor: 1.8, endedFor: 1.8, fadeOut: 0.8 };
let call = { phase: 'off', t0: 0, phaseT0: 0, missed: 0, src: null, analyser: null, level: 0,
             text: '', estDur: 0, ringTimer: null, ringFile: null, msgFile: null, btn: {}, ttsDone: false };
let audioCtx = null;

// ---------- audio plumbing ----------
function ensureAudio() {                                  // call from a click (browsers require a gesture)
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

// Look for optional sound files once; a 404 just means "use the built-in one".
function probeSoundFiles() {
  const look = async (key, base) => {
    for (const ext of ['mp3', 'm4a', 'wav']) {
      try { const r = await fetch('sounds/' + base + '.' + ext, { method: 'HEAD' }); if (r.ok) { call[key] = 'sounds/' + base + '.' + ext; return; } } catch (e) { /* not there */ }
    }
  };
  look('ringFile', 'ringtone'); look('msgFile', 'message');
}

// An original phone ring: two short warm bursts, then a pause. Standard telephone tones, not a melody.
function ringOnce() {
  if (call.ringFile) { const a = new Audio(call.ringFile); a.volume = 0.8; a.play().catch(() => {}); return; }
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  for (const start of [0, 0.55]) {
    const out = audioCtx.createGain(); out.gain.value = 0; out.connect(audioCtx.destination);
    const trem = audioCtx.createGain(); trem.gain.value = 0.5; trem.connect(out);
    for (const f of [440, 480]) { const o = audioCtx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(trem); o.start(now + start); o.stop(now + start + 0.45); }
    const lfo = audioCtx.createOscillator(), depth = audioCtx.createGain();          // the "trill" of a bell ring
    lfo.frequency.value = 20; depth.gain.value = 0.35; lfo.connect(depth); depth.connect(trem.gain);
    lfo.start(now + start); lfo.stop(now + start + 0.45);
    out.gain.setValueAtTime(0, now + start);
    out.gain.linearRampToValueAtTime(0.16, now + start + 0.03);
    out.gain.setValueAtTime(0.16, now + start + 0.38);
    out.gain.linearRampToValueAtTime(0, now + start + 0.45);
  }
}
function startRinging() { stopRinging(); ringOnce(); call.ringTimer = setInterval(ringOnce, CALL.cycle * 1000); }
function stopRinging() { if (call.ringTimer) clearInterval(call.ringTimer); call.ringTimer = null; }

// ---------- the call ----------
function startCall() {
  ensureAudio();
  Object.assign(call, { phase: 'ring', t0: millis(), phaseT0: millis(), missed: 0, src: null, analyser: null, level: 0, ttsDone: false });
  state = 'call';
  startRinging();
}

function setPhase(p) { call.phase = p; call.phaseT0 = millis(); }

function decline() {
  stopRinging(); call.missed++; setPhase('declined');
  setTimeout(() => { if (state === 'call' && call.phase === 'declined') { setPhase('ring'); startRinging(); } }, CALL.declinedFor * 1000);
}

function accept() {
  stopRinging(); ensureAudio(); setPhase('talk');
  const years = daysTotal;
  const playFile = (url, text) => {
    const a = new Audio(url);
    call.src = a; call.text = text;
    call.estDur = text.split(/\s+/).length / 2.3;      // caption pace until the real length is known
    if (audioCtx) {
      try { const node = audioCtx.createMediaElementSource(a), an = audioCtx.createAnalyser(); an.fftSize = 512; node.connect(an); an.connect(audioCtx.destination); call.analyser = an; } catch (e) { call.analyser = null; }
    }
    a.onended = endCall;
    a.play().catch(() => speakFallback(years));
  };
  if (call.msgFile) playFile(call.msgFile, CFG.voiceLine);
  else speakFallback(years);
}

function speakFallback(years) {
  const text = CFG.callFallbackLine.replace(/\{N\}/g, years);
  call.src = null; call.text = text; call.analyser = null;
  call.estDur = text.split(/\s+/).length / 2.6;          // seconds, for captions
  if (!('speechSynthesis' in window)) { setTimeout(endCall, call.estDur * 1000); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95; u.onend = endCall; u.onerror = endCall;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
  setTimeout(endCall, (call.estDur + 4) * 1000);     // some browsers never fire onend
}

function endCall() {
  if (call.phase !== 'talk') return;
  setPhase('ended');
}

function callClick(mx, my) {
  if (call.phase !== 'ring') return;
  const hit = (b) => b && dist(mx, my, b.x, b.y) <= b.r;
  if (hit(call.btn.accept)) accept(); else if (hit(call.btn.decline)) decline();
}
function callKey(k) {
  if (call.phase !== 'ring') return;
  if (k === 'Enter') accept(); else if (k === 'Escape' || k === 'Backspace') decline();
}

// ---------- drawing: a call notification in the top-right corner ----------
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const easeOut = (x) => 1 - Math.pow(1 - constrain(x, 0, 1), 3);

function drawHandset(x, y, s, rot, col) {
  push(); translate(x, y); rotate(rot); noStroke(); fill(col);
  rect(-s * 0.5, -s * 0.16, s, s * 0.32, s * 0.16);                    // grip
  rect(-s * 0.56, -s * 0.12, s * 0.3, s * 0.42, s * 0.12);              // earpiece
  rect(s * 0.26, -s * 0.12, s * 0.3, s * 0.42, s * 0.12);               // mouthpiece
  pop();
}

// Default contact picture: a grey circle with a head-and-shoulders silhouette.
function drawPersonIcon(x, y, r) {
  noStroke(); fill(152, 152, 158); circle(x, y, r * 2);
  drawingContext.save();
  drawingContext.beginPath(); drawingContext.arc(x, y, r, 0, Math.PI * 2); drawingContext.clip();
  fill(232, 232, 236);
  circle(x, y - r * 0.22, r * 0.78);                                    // head
  ellipse(x, y + r * 0.92, r * 1.55, r * 1.25);                         // shoulders
  drawingContext.restore();
}

// How far the banner has slid in (0 = hidden off the right edge, 1 = in place).
function bannerSlide(pt) {
  if (call.phase === 'ring' || call.phase === 'talk') return easeOut(pt / 0.35);
  if (call.phase === 'declined') return 1 - easeOut(pt / 0.3);
  if (call.phase === 'ended') return pt < 1.2 ? 1 : 1 - easeOut((pt - 1.2) / 0.35);
  return 0;
}

function drawCall() {
  const pt = (millis() - call.phaseT0) / 1000;
  background(C.navy);
  drawGridBackdrop();                                                    // lifegrid.js: the player's life stays on screen

  const w = constrain(width * 0.34, 330, 470), h = w * 0.19, m = Math.max(16, width * 0.015);
  const slide = bannerSlide(pt);
  const x = width - m - w + (1 - slide) * (w + m * 2), y = m;
  const r = h * 0.3, cyB = y + h / 2;

  if (slide > 0.001) {
    // banner
    noStroke(); fill(0, 0, 0, 60); rect(x + 2, y + 5, w, h, h * 0.28);              // shadow
    fill(78, 78, 82, 238); rect(x, y, w, h, h * 0.28);
    stroke(255, 255, 255, 28); strokeWeight(1); noFill(); rect(x + 0.5, y + 0.5, w - 1, h - 1, h * 0.28); noStroke();

    // picture (with a voice-level ring while talking)
    const ax = x + h * 0.52;
    if (call.phase === 'talk') {
      let lvl = 0;
      if (call.analyser) { const buf = new Uint8Array(call.analyser.fftSize); call.analyser.getByteTimeDomainData(buf); for (const v of buf) lvl += Math.abs(v - 128); lvl /= buf.length * 40; }
      else lvl = 0.35 + 0.25 * Math.sin(pt * 9) * Math.sin(pt * 3.7);
      call.level = lerp(call.level, Math.min(1, lvl), 0.3);
      noFill(); stroke(52, 199, 89, 210); strokeWeight(2.5); circle(ax, cyB, r * 2 * (1.12 + call.level * 0.3)); noStroke();
    }
    drawPersonIcon(ax, cyB, r);

    // name and subtitle
    const tx = ax + r + h * 0.22;
    textFont(SANS); textAlign(LEFT, CENTER);
    fill(255); textStyle(NORMAL); textSize(h * 0.25); text('Unknown Number', tx, cyB - h * 0.14);
    textStyle(NORMAL); textSize(h * 0.19); fill(255, 255, 255, 165);
    let sub = 'Audio call';
    if (call.phase === 'ring' && call.missed) sub += '  ·  ' + call.missed + ' missed';
    if (call.phase === 'talk') sub = fmtTime(pt);
    if (call.phase === 'ended') sub = 'Call ended';
    text(sub, tx, cyB + h * 0.17);

    // buttons
    const br = h * 0.29, bx2 = x + w - h * 0.5, bx1 = bx2 - br * 2 - h * 0.18;
    const hover = (b) => b && dist(mouseX, mouseY, b.x, b.y) <= b.r;
    if (call.phase === 'ring') {
      call.btn.decline = { x: bx1, y: cyB, r: br }; call.btn.accept = { x: bx2, y: cyB, r: br };
      fill(hover(call.btn.decline) ? color(246, 92, 78) : color(235, 77, 61)); circle(bx1, cyB, br * 2);
      fill(hover(call.btn.accept) ? color(70, 214, 106) : color(52, 199, 89)); circle(bx2, cyB, br * 2);
      drawHandset(bx1, cyB, br * 1.05, Math.PI, color(255));
      drawHandset(bx2, cyB, br * 1.05, Math.PI * 0.75, color(255));
      cursor(hover(call.btn.decline) || hover(call.btn.accept) ? HAND : ARROW);
    } else {
      call.btn = {}; cursor(ARROW);
      if (call.phase === 'talk') {                                       // end-call button, shown but inactive: you listen to the end
        fill(235, 77, 61, 150); circle(bx2, cyB, br * 2);
        drawHandset(bx2, cyB, br * 1.05, Math.PI, color(255, 255, 255, 170));
      }
    }

    // captions under the banner, only if CFG.voiceLine holds the transcript
    if ((call.phase === 'talk' || call.phase === 'ended') && call.text && call.text.trim()) {
      let prog = 1;
      if (call.phase === 'talk') {
        if (call.src && call.src.duration && isFinite(call.src.duration)) prog = call.src.currentTime / call.src.duration;
        else prog = Math.min(1, pt / Math.max(1, call.estDur));
      }
      const words = call.text.split(/\s+/), shown = words.slice(0, Math.ceil(words.length * prog)).join(' ');
      textSize(h * 0.2); textAlign(LEFT, TOP);
      const lines = wrapLines(shown, w - h * 0.5).slice(-3), lh = h * 0.27;
      if (lines.length && lines[0]) {
        fill(30, 30, 34, 215); rect(x, y + h + 8, w, lines.length * lh + h * 0.3, h * 0.2);
        fill(255, 255, 255, 230); lines.forEach((l, i) => text(l, x + h * 0.25, y + h + 8 + h * 0.15 + i * lh));
      }
    }
  }

  // after the banner has gone: fade into the countdown
  if (call.phase === 'ended' && pt > 1.6) setPhase('fade');
  if (call.phase === 'fade') {
    noStroke(); fill(C.navy[0], C.navy[1], C.navy[2], 255 * constrain(pt / CALL.fadeOut, 0, 1)); rect(0, 0, width, height);
    if (pt >= CALL.fadeOut) { state = 'grid-done'; cursor(ARROW); afterCall(); }
  }
}

// Next player / restart: silence everything from the call.
function stopCallAudio() {
  stopRinging();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (call.src) { try { call.src.pause(); } catch (e) { /* ignore */ } }
}
