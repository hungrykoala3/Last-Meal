/* categories.js — sorts each goal into one of 9 kinds and gives it a colour.

   How a goal is sorted:
   1. Keyword rules (fast, predictable). The kind with the most keyword hits wins.
   2. If no keyword matches and the embedding model (all-MiniLM-L6-v2, the same one that merges
      overlapping goals) is loaded, the goal is compared with example goals of each kind and
      the closest kind wins ("zero-shot" classification: no extra training).
   3. Otherwise it counts as "vague / meaning".
   The habit you want to drop is always "habits to break".
*/
(function () {
  'use strict';

  const CATS = [
    { key: 'career',   name: 'Career & work',        color: [86, 120, 255],
      re: /\b(job|jobs|career|work|working|engineer\w*|designer|doctor|nurse|lawyer|teacher|founder|found|startup|company|business|promot\w*|intern\w*|hired|role|ceo|manager|boss|office|client|product|ux|developer|architect|professor|scientist|research\w*|entrepreneur|brand|freelanc\w*|portfolio|salary|raise|bakery|shop|store|restaurant|cafe|café|own\s+business)\b/gi,
      examples: ['become a UX designer', 'get promoted at work', 'start my own company', 'work as a nurse'] },
    { key: 'money',    name: 'Money & home',         color: [255, 196, 0],
      re: /\b(money|rich|wealthy|millionaire|house|home|apartment|condo|rent|mortgage|save|saving|savings|invest\w*|debt|loan|financ\w*|car|afford|income|retire\w*|budget|own\s+a)\b/gi,
      examples: ['buy a house', 'pay off my student loans', 'save $10,000', 'own an apartment'] },
    { key: 'people',   name: 'Family, friends, love', color: [255, 62, 165],
      re: /\b(love|loves|loved|loving|someone|partner|marr\w*|wedding|wife|husband|boyfriend|girlfriend|relationship|family|kids?|children|child|baby|friends?|friendship|parents?|mom|mum|dad|mother|father|sister|brother|daughter|son|aunt|uncle|cousin|grand\w*|proud|date|dating|together|community)\b/gi,
      examples: ['make my parents proud', 'find a partner', 'spend more time with friends', 'start a family'] },
    { key: 'health',   name: 'Health & body',        color: [140, 255, 58],
      re: /\b(health\w*|fit|fitness|gym|weight|run|running|marathon|sleep|eat|eating|diet|body|muscle|strong|stronger|yoga|swim\w*|exercise|workout|therapy|mental|sober|lose|abs|hike|hiking|cook\w*)\b/gi,
      examples: ['run a marathon', 'get fit', 'sleep eight hours', 'eat healthier'] },
    { key: 'learning', name: 'Learning & skills',    color: [46, 230, 214],
      re: /\b(learn\w*|language|korean|english|spanish|french|japanese|chinese|italian|german|skill\w*|degree|school|college|grad|masters?|phd|study|studying|read|reading|piano|guitar|violin|code|coding|program\w*|speak|fluent|course|class|certif\w*|graduate)\b/gi,
      examples: ['learn Korean', 'get a master’s degree', 'learn to play piano', 'read 30 books'] },
    { key: 'creative', name: 'Creative work',        color: [178, 92, 255],
      re: /\b(write|writing|book|novel|poem\w*|art|artist|paint\w*|music|album|song\w*|sing|film|movie|direct|draw\w*|illustrat\w*|create|creative|photo\w*|game|exhibit\w*|gallery|show|dance|danc\w*|publish\w*|zine|comic|animation|sculpt\w*|craft|clothing|fashion|design\s+my|ceramic\w*|pottery|studio|knit\w*|sew\w*)\b/gi,
      examples: ['write a novel', 'release an album', 'have my own art show', 'make a short film'] },
    { key: 'travel',   name: 'Travel & place',       color: [255, 138, 31],
      re: /\b(travel\w*|visit|trip|countr\w*|world|abroad|move|moving|live\s+in|live\s+by|city|paris|tokyo|seoul|london|europe|asia|japan|korea|italy|beach|sea|ocean|island|mountains?|road\s*trip|backpack\w*|aurora|northern\s+lights|see\s+the)\b/gi,
      examples: ['travel to Japan', 'live by the sea', 'move to a new city', 'see every continent'] },
    { key: 'vague',    name: 'Vague / meaning',      color: [236, 236, 236],
      re: /\b(happy|happiness|meaning\w*|purpose|peace|peaceful|content|fulfil\w*|free|freedom|myself|matter|good\s+life|enjoy|grateful|calm|balance|joy)\b/gi,
      examples: ['be happy', 'find my purpose', 'live a meaningful life', 'find peace'] },
    { key: 'habit',    name: 'Habits to break',      color: [255, 59, 48],
      re: null, examples: [] },
  ];
  const BY_KEY = Object.fromEntries(CATS.map((c) => [c.key, c]));

  // 1. keywords: count hits per kind. A tie goes to the kind listed first above.
  function byKeywords(text) {
    let best = null, bestN = 0;
    for (const c of CATS) {
      if (!c.re) continue;
      const n = (String(text).match(c.re) || []).length;
      if (n > bestN) { best = c.key; bestN = n; }
    }
    return best;
  }

  // 2. embeddings: closest kind by its best-matching example goal.
  let protoVecs = null;
  async function byEmbedding(texts) {
    if (!window.Planner || !Planner.embed) return texts.map(() => null);
    const kinds = CATS.filter((c) => c.examples.length);
    if (!protoVecs) {
      const all = kinds.flatMap((c) => c.examples);
      const v = await Planner.embed(all);
      let k = 0;
      protoVecs = kinds.map((c) => ({ key: c.key, v: c.examples.map(() => v[k++]) }));
    }
    const tv = await Planner.embed(texts);
    const dotp = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
    return tv.map((t) => {
      let best = null, bestS = -1;
      for (const p of protoVecs) for (const e of p.v) { const s = dotp(t, e); if (s > bestS) { bestS = s; best = p.key; } }
      return { key: best, score: bestS };
    });
  }

  function categorize(text, kind) {
    if (kind === 'habit') return 'habit';
    return byKeywords(text) || 'vague';
  }

  // Sort a list of items in place: keywords now, then embeddings (if available) for the leftovers.
  async function categorizeAll(items, opts = {}) {
    for (const g of items) { g.cat = categorize(g.text, g.kind); g.catBy = g.kind === 'habit' ? 'habit' : byKeywords(g.text) ? 'keywords' : 'default'; }
    const left = items.filter((g) => g.catBy === 'default');
    if (!left.length || opts.keywordsOnly) return items;
    try {
      const r = await byEmbedding(left.map((g) => g.text));
      left.forEach((g, i) => { if (r[i] && r[i].key && r[i].score >= 0.3) { g.cat = r[i].key; g.catBy = 'embedding ' + r[i].score.toFixed(2); } });
    } catch (e) { console.warn('[categories] embedding unavailable, keywords only', e); }
    return items;
  }

  window.Categories = { CATS, BY_KEY, categorize, categorizeAll, byKeywords, color: (key) => (BY_KEY[key] || BY_KEY.vague).color };
})();
