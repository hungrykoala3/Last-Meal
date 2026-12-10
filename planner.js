/* planner.js — Last Meal action-plan generator
   Runs entirely in the player's browser: no server, no API key, goals never leave the laptop.

   1. A small instruction-tuned language model (Qwen2.5 via Transformers.js, WebGPU)
      rewrites each goal from broad to concrete and gives 3 steps + 1 action for this week.
   2. A sentence-embedding model (all-MiniLM-L6-v2, ~23 MB) spots two of the player's goals
      that mean nearly the same thing, so the player can merge them. This replaces Word2Vec,
      which ml5.js 1.x no longer ships, and it compares whole phrases rather than single words.
   3. If the model is missing, slow, or returns broken JSON, a keyword template answers
      instead, so the game never stalls.

   Usage (classic script, after this file loads):
     Planner.templatePlan('own a house')                 // instant, no download
     await Planner.load({ size: 'medium', onProgress })  // downloads once, then browser-cached
     await Planner.plan('own a house', 'goal', { age: 23 })
     await Planner.plan('scrolling in bed', 'habit', { age: 23 })
     await Planner.duplicates(['become a nurse', 'work in a hospital', 'live by the sea'])
     Planner.clearCache()                                // between players
*/
(function () {
  'use strict';

  const TJS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  const MODELS = {
    // q4f16 download sizes from the Hugging Face repos
    medium: { id: 'onnx-community/Qwen2.5-1.5B-Instruct', mb: 1220 },
    small:  { id: 'onnx-community/Qwen2.5-0.5B-Instruct', mb: 483 },
  };
  const EMBED_ID = 'Xenova/all-MiniLM-L6-v2';

  // Your fine-tuned model, served by Ollama on this laptop (see finetune/README in the main README).
  // Must match SYSTEM in finetune/collect.html: the model was trained with this exact text.
  const TUNED_SYSTEM = 'You are the planner in the game Last Meal. Turn the person\'s goal, or the habit they want to break, into JSON with the keys "concrete", "steps" and "this_week". "concrete": the goal made specific and measurable, at most 10 words. "steps": exactly 3 actions, each at most 12 words, each starting with a verb, smallest first. "this_week": one action they can finish within 7 days, written as "On <day and time>, I will <action>."';
  const PLAN_SCHEMA = {
    type: 'object',
    properties: {
      concrete: { type: 'string' },
      steps: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
      this_week: { type: 'string' }
    },
    required: ['concrete', 'steps', 'this_week']
  };
  let ollama = null;   // { url, model } once connected

  let tjsPromise = null, generator = null, embedder = null;
  let info = { ready: false, model: null, device: null, dtype: null, error: null };
  const cache = new Map();
  let queue = Promise.resolve();               // one generation at a time on the GPU

  const lib = () => tjsPromise || (tjsPromise = import(TJS_URL));

  async function hasWebGPU() {
    try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); }
    catch (e) { return false; }
  }

  // Combine per-file download events into one 0..1 fraction.
  function progressTracker(onProgress) {
    const files = {};
    return (p) => {
      if (!onProgress || !p) return;
      if (p.status === 'progress' && p.total) files[p.file] = { loaded: p.loaded, total: p.total };
      if (p.status === 'done' && files[p.file]) files[p.file].loaded = files[p.file].total;
      let loaded = 0, total = 0;
      for (const k in files) { loaded += files[k].loaded; total += files[k].total; }
      onProgress({ status: p.status, file: p.file, loaded, total, fraction: total ? loaded / total : 0 });
    };
  }

  async function load(opts = {}) {
    if (generator) return info;
    const { size = 'medium', onProgress } = opts;
    const { pipeline } = await lib();
    const gpu = await hasWebGPU();
    const want = MODELS[size] || MODELS.medium;
    // Try the best option first, then step down. Without WebGPU the 1.5B model is too slow on CPU.
    const attempts = gpu
      ? [[want, 'webgpu', 'q4f16'], [want, 'webgpu', 'q4'], [MODELS.small, 'wasm', 'q8']]
      : [[MODELS.small, 'wasm', 'q8']];
    let lastErr = null;
    for (const [m, device, dtype] of attempts) {
      try {
        generator = await pipeline('text-generation', m.id, { device, dtype, progress_callback: progressTracker(onProgress) });
        info = { ready: true, model: m.id, device, dtype, error: null };
        return info;
      } catch (e) { lastErr = e; console.warn('[Planner] load failed', m.id, device, dtype, e); }
    }
    info = { ready: false, model: null, device: null, dtype: null, error: String(lastErr) };
    throw lastErr;
  }

  // ---------- fine-tuned model through Ollama ----------
  async function useOllama(opts = {}) {
    const url = (opts.url || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const model = opts.model || 'lastmeal';
    let res;
    try { res = await fetch(url + '/api/tags'); }
    catch (e) { throw new Error('Ollama is not running on this laptop (open the Ollama app).'); }
    if (!res.ok) throw new Error('Ollama answered ' + res.status + '. If it is a CORS error, see the README.');
    const tags = await res.json();
    const names = (tags.models || []).map((m) => m.name);
    if (!names.some((n) => n === model || n.startsWith(model + ':'))) throw new Error('Ollama is running but has no model named "' + model + '". Run: ollama create ' + model + ' -f Modelfile');
    ollama = { url, model };
    info = { ready: true, model: model + ' (fine-tuned, Ollama)', device: 'ollama', dtype: 'gguf', error: null };
    return info;
  }

  const userLine = (text, kind, ctx) => (kind === 'habit' ? 'Habit to break: ' : 'Goal: ') + text + '\nPerson: ' + (ctx && ctx.age ? 'age ' + Math.round(ctx.age) : 'adult');

  async function runOllama(text, kind, ctx) {
    const res = await fetch(ollama.url + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollama.model, stream: false, format: PLAN_SCHEMA,
        options: { temperature: 0 },
        messages: [{ role: 'system', content: TUNED_SYSTEM }, { role: 'user', content: userLine(text, kind, ctx) }]
      })
    });
    if (!res.ok) throw new Error('Ollama ' + res.status);
    const data = await res.json();
    return data.message && data.message.content || '';
  }

  // ---------- prompt ----------
  const SYSTEM = [
    'You are a blunt, practical life coach. You turn a person\'s goal into small, concrete actions.',
    'Reply with JSON only, no other text, in exactly this shape:',
    '{"concrete": string, "steps": [string, string, string], "this_week": string}',
    '- "concrete": the goal rewritten as something specific and measurable, at most 10 words.',
    '- "steps": exactly 3 actions, each at most 12 words, each starting with a verb, smallest first.',
    '- "this_week": one action they can finish within 7 days, written as "On <day and time>, I will <action>."',
    '- Never use vague advice such as "explore", "consider", "research options", "stay motivated", "believe in yourself".'
  ].join('\n');

  const SHOTS = {
    goal: [
      ['Goal: own a house\nPerson: age 23',
        { concrete: 'Save a $25,000 down payment by age 30', steps: ['Open a separate savings account named House', 'Set an automatic $150 transfer every payday', 'Write down the prices of 3 homes you would buy'], this_week: 'On Sunday at 7pm, I will open the account and set the first transfer.' }],
      ['Goal: become a UX designer\nPerson: age 21',
        { concrete: 'Get hired as a junior UX designer within 18 months', steps: ['Redesign one app screen you use daily', 'Post the redesign as a case study on a portfolio site', 'Message 5 working designers for a 15-minute portfolio review'], this_week: 'On Wednesday at 8pm, I will sketch a redesign of one screen in my banking app.' }]
    ],
    habit: [
      ['Habit to break: scrolling my phone in bed\nPerson: age 23',
        { concrete: 'Phone out of the bedroom by 11pm every night', steps: ['Buy a cheap alarm clock so the phone is not needed', 'Charge the phone in the kitchen tonight', 'Put a book on your pillow as the replacement'], this_week: 'On Monday at 10:45pm, I will plug my phone in in the kitchen and leave it there.' }]
    ]
  };

  function buildMessages(text, kind, ctx) {
    const label = kind === 'habit' ? 'Habit to break' : 'Goal';
    const person = ctx && ctx.age ? 'Person: age ' + Math.round(ctx.age) : 'Person: adult';
    const msgs = [{ role: 'system', content: SYSTEM }];
    for (const [u, a] of (SHOTS[kind] || SHOTS.goal)) {
      msgs.push({ role: 'user', content: u }, { role: 'assistant', content: JSON.stringify(a) });
    }
    msgs.push({ role: 'user', content: label + ': ' + text + '\n' + person });
    return msgs;
  }

  // ---------- parsing ----------
  function parseJSON(text) {
    const s = text.indexOf('{'), e = text.lastIndexOf('}');
    if (s < 0 || e <= s) return null;
    const raw = text.slice(s, e + 1);
    try { return JSON.parse(raw); } catch (err) { /* repair below */ }
    try { return JSON.parse(raw.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1')); }
    catch (err) { return null; }
  }

  const VAGUE = /\b(explore|consider|research options|stay motivated|believe in yourself)\b/i;
  function tidy(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim()
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').slice(0, 120);
  }
  function clean(o) {
    if (!o || typeof o !== 'object') return null;
    const steps = (Array.isArray(o.steps) ? o.steps : []).map(tidy).filter(Boolean).slice(0, 3);
    const out = { concrete: tidy(o.concrete), steps, this_week: tidy(o.this_week) };
    if (!out.concrete || steps.length < 2 || !out.this_week) return null;
    if (VAGUE.test(out.this_week)) return null;
    return out;
  }

  async function runModel(text, kind, ctx, sample) {
    const out = await generator(buildMessages(text, kind, ctx), sample
      ? { max_new_tokens: 200, do_sample: true, temperature: 0.7, top_p: 0.9 }
      : { max_new_tokens: 200, do_sample: false, repetition_penalty: 1.05 });
    const gen = out[0].generated_text;
    return Array.isArray(gen) ? gen[gen.length - 1].content : String(gen);
  }

  // Returns { concrete, steps[3], this_week, source: 'llm' | 'template', ms, raw? }
  function plan(text, kind = 'goal', ctx = {}) {
    const key = kind + '|' + String(text).toLowerCase().trim();
    if (cache.has(key)) return cache.get(key);
    if (!generator && !ollama) return Promise.resolve(templatePlan(text, kind));
    const job = queue.then(async () => {
      const t0 = performance.now();
      let raw = '';
      if (ollama) {
        try {
          raw = await runOllama(text, kind, ctx);
          const p = clean(parseJSON(raw));
          if (p) return Object.assign(p, { source: 'llm', tuned: true, ms: Math.round(performance.now() - t0) });
        } catch (e) { console.warn('[Planner] Ollama error', e); }
        if (!generator) return Object.assign(templatePlan(text, kind), { ms: Math.round(performance.now() - t0), raw });
      }
      for (const sample of [false, true]) {          // greedy first, one sampled retry
        try {
          raw = await runModel(text, kind, ctx, sample);
          const p = clean(parseJSON(raw));
          if (p) return Object.assign(p, { source: 'llm', ms: Math.round(performance.now() - t0) });
        } catch (e) { console.warn('[Planner] generation error', e); }
      }
      return Object.assign(templatePlan(text, kind), { ms: Math.round(performance.now() - t0), raw });
    });
    queue = job.catch(() => {});
    cache.set(key, job);
    return job;
  }

  // ---------- template fallback (no ML) ----------
  const T = [
    [/job|career|work|engineer|designer|doctor|nurse|lawyer|teacher|founder|startup|company|promot|intern|hired|role|ceo/i, (g) => ({
      concrete: 'Land a first role toward: ' + g,
      steps: ['Find 3 people who already do this and list their first jobs', 'Make one small work sample this week', 'Ask one of them for a 15-minute call'],
      this_week: 'On Thursday at 6pm, I will message one person who does this job.' })],
    [/money|rich|house|home|apartment|save|saving|invest|debt|financ|car\b|afford/i, (g) => ({
      concrete: 'Put a number and a date on: ' + g,
      steps: ['Write down the exact amount this costs', 'Open a separate savings account for it', 'Automate a transfer on every payday'],
      this_week: 'On Sunday at 7pm, I will open a savings account and move the first $20.' })],
    [/love|partner|marr|wife|husband|boyfriend|girlfriend|family|kids?\b|child|friend|parent|mom|dad/i, (g) => ({
      concrete: 'Spend real time each week on: ' + g,
      steps: ['Name the one person this goal is about', 'Put a recurring hour with them in your calendar', 'Tell them plainly that it matters to you'],
      this_week: 'On Saturday morning, I will call the person this goal is about.' })],
    [/learn|language|skill|degree|school|study|read|piano|guitar|code|coding|speak|fluent/i, (g) => ({
      concrete: 'Practice daily toward: ' + g,
      steps: ['Pick one beginner course or book and nothing else', 'Do 20 minutes at the same time every day', 'Show your progress to someone after 30 days'],
      this_week: 'On Monday at 8pm, I will do the first 20-minute lesson.' })],
    [/health|fit|gym|weight|run|marathon|sleep|eat|diet|body|muscle|strong/i, (g) => ({
      concrete: 'Train 3 times a week toward: ' + g,
      steps: ['Choose 3 fixed time slots this week', 'Write down a starting measurement today', 'Repeat the same routine for 4 weeks'],
      this_week: 'On Tuesday at 7am, I will do a 20-minute session and log it.' })],
    [/travel|visit|trip|countr|world|abroad|move to|live in|live by/i, (g) => ({
      concrete: 'Pick a place and a date for: ' + g,
      steps: ['Choose one destination and one month', 'Price the flight and stay, then write the total', 'Save toward that total every payday'],
      this_week: 'On Friday evening, I will choose the destination and price the trip.' })],
    [/write|book|novel|art|paint|music|album|song|film|draw|create|photo|game|make/i, (g) => ({
      concrete: 'Finish one small piece toward: ' + g,
      steps: ['Define the smallest finished version of it', 'Work on it 30 minutes a day', 'Share the first finished piece with one person'],
      this_week: 'On Wednesday at 9pm, I will spend 30 minutes making the first piece.' })]
  ];
  function templatePlan(text, kind = 'goal') {
    const g = tidy(text);
    if (kind === 'habit') return {
      concrete: 'Replace this habit: ' + g,
      steps: ['Write down when and where it usually happens', 'Remove the trigger from that place', 'Pick one replacement action for that moment'],
      this_week: 'On Monday, I will note each time it happens and what came right before.',
      source: 'template'
    };
    for (const [re, fn] of T) if (re.test(g)) return Object.assign(fn(g), { source: 'template' });
    return {
      concrete: 'Set a date and a first step for: ' + g,
      steps: ['Write what "done" looks like in one sentence', 'Choose the smallest step you can take this week', 'Tell one person your deadline'],
      this_week: 'On Sunday evening, I will write what "done" looks like and pick a deadline.',
      source: 'template'
    };
  }

  // ---------- overlapping goals (sentence embeddings; replaces Word2Vec) ----------
  async function loadEmbedder() {
    if (embedder) return embedder;
    const { pipeline } = await lib();
    embedder = await pipeline('feature-extraction', EMBED_ID, { device: 'wasm', dtype: 'q8' });
    return embedder;
  }
  async function embed(texts) {
    const t = await (await loadEmbedder())(texts, { pooling: 'mean', normalize: true });
    return t.tolist();
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // Pairs of the player's own goals that mean nearly the same thing (merge them, or point it out).
  async function duplicates(goals, threshold = 0.65) {
    const v = await embed(goals), out = [];
    for (let i = 0; i < goals.length; i++) for (let j = i + 1; j < goals.length; j++) {
      const s = dot(v[i], v[j]);
      if (s >= threshold) out.push({ a: goals[i], b: goals[j], score: s });
    }
    return out.sort((x, y) => y.score - x.score);
  }

  window.Planner = {
    load, useOllama, plan, templatePlan, duplicates, embed, loadEmbedder, hasWebGPU, TUNED_SYSTEM,
    clearCache: () => cache.clear(),
    get info() { return info; }, MODELS,
    _test: { parseJSON, clean, buildMessages, userLine }
  };
})();
