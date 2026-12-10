/* bell.js — the "ding ding ding" fight bell when a round's time runs out.
   Synthesized with the Web Audio API (no file needed). A real bell is not one pitch:
   it rings several partials at non-whole-number ratios, each fading at its own speed.
   If you add a recording at sounds/bell.mp3, that plays instead.
*/
const BELL = {
  strikes: 3,        // dings
  gap: 0.28,         // seconds between dings
  pitch: 830,        // Hz of the main tone; lower = bigger bell
  volume: 0.32,
  // [ratio to pitch, loudness, seconds to fade] — bell-like inharmonic partials
  partials: [[1, 1, 1.7], [2.02, 0.32, 1.0], [2.76, 0.5, 0.8], [4.07, 0.22, 0.5], [5.4, 0.18, 0.35]],
};

let bellFile = null, bellFileOk = null;   // null = not checked yet
(function checkBellFile() {
  const a = new Audio();
  a.preload = 'auto';
  a.addEventListener('canplaythrough', () => { bellFileOk = true; }, { once: true });
  a.addEventListener('error', () => { bellFileOk = false; }, { once: true });
  a.src = 'sounds/bell.mp3';
  bellFile = a;
})();

function bellStrike(ctx, out, t) {
  for (const [ratio, amp, decay] of BELL.partials) {
    for (const detune of [1, 1.0035]) {               // two close copies beat slowly: the shimmer of metal
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = BELL.pitch * ratio * detune;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * 0.5, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + decay + 0.05);
    }
  }
  // the hammer hitting metal: a 20 ms burst of bright noise
  const n = ctx.createBufferSource(), buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.02), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const bp = ctx.createBiquadFilter(), ng = ctx.createGain();
  bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 1.2; ng.gain.value = 0.35;
  n.buffer = buf; n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t);
}

// Schedules the whole ding-ding-ding on any audio context (also used to render a preview offline).
function scheduleBell(ctx, t0 = ctx.currentTime + 0.02) {
  const out = ctx.createGain(); out.gain.value = BELL.volume; out.connect(ctx.destination);
  for (let i = 0; i < BELL.strikes; i++) bellStrike(ctx, out, t0 + i * BELL.gap);
}

function playRoundBell() {
  if (bellFileOk && bellFile) { try { bellFile.currentTime = 0; bellFile.play(); return; } catch (e) { /* fall back to synth */ } }
  if (typeof ensureAudio === 'function') ensureAudio();
  if (typeof audioCtx === 'undefined' || !audioCtx) return;
  scheduleBell(audioCtx);
}
