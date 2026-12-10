/* handFeatures.js — turns one hand from ml5 handPose into the 42 numbers the
   finger-touch classifier learns from. The trainer and the game both use this file,
   so the model always sees data prepared the same way.

   Steps (each removes something the classifier should NOT have to learn):
   1. Move:   wrist becomes (0, 0)              → where the hand is on screen doesn't matter
   2. Scale:  divide by wrist→middle-knuckle   → near or far from the camera doesn't matter
   3. Rotate: wrist→middle-knuckle points up   → a tilted hand looks like an upright one
   4. Mirror: index side always on the right   → left and right hands share one model
   Then: x, y of the 19 points that still vary (wrist and middle knuckle are now fixed,
   so they are dropped) = 38 numbers, plus the thumb-tip distance to each of the
   4 fingertips = 4 numbers. Total 42.
*/
(function () {
  'use strict';
  const LABELS = ['none', 'index', 'middle', 'ring', 'pinky'];
  const KEEP = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]; // all but 0 and 9

  function handFeatures(kps) {
    if (!kps || kps.length < 21) return null;
    const w = kps[0], m = kps[9];
    const sx = m.x - w.x, sy = m.y - w.y;
    const scale = Math.hypot(sx, sy);
    if (!(scale > 1e-6)) return null;
    const rot = -Math.PI / 2 - Math.atan2(sy, sx);
    const c = Math.cos(rot), s = Math.sin(rot);
    let pts = kps.map((p) => {
      const dx = (p.x - w.x) / scale, dy = (p.y - w.y) / scale;
      return [dx * c - dy * s, dx * s + dy * c];
    });
    if (pts[5][0] < pts[17][0]) pts = pts.map(([x, y]) => [-x, y]);
    const out = [];
    for (const i of KEEP) out.push(pts[i][0], pts[i][1]);
    for (const t of [8, 12, 16, 20]) out.push(Math.hypot(pts[4][0] - pts[t][0], pts[4][1] - pts[t][1]));
    return out;
  }

  window.HandFeatures = { handFeatures, LABELS, SIZE: 42 };
})();
