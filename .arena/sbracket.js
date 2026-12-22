#!/usr/bin/env node
// Node.js adaptation of arena-skill bracket.py. State format and behavior mirror the original.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HERE = __dirname;
const SKILL_DIR = path.join(HERE, 'skills', 'arena');
const STRATEGIES_PATH = path.join(SKILL_DIR, 'strategies.json');
const RUBRIC_PATH = path.join(SKILL_DIR, 'rubric.md');
const SKILL_PATH = path.join(SKILL_DIR, 'SKILL.md');

const DEFAULT_AGENTS = 100;
const QUICK_AGENTS = 16;
const DEFAULT_WAVE = 10;
const ROOT = '.arena';
const LATEST = 'LATEST';
const STATE_FILE = 'arena.json';
const PHASES = ['spawn', 'attack', 'defend', 'judge', 'final'];
const CALLS_PER_MATCH = 5;
const WEIGHTS = [
  ['correctness', 30],
  ['completeness', 25],
  ['specificity', 15],
  ['robustness', 20],
  ['clarity', 10],
];

class ArenaError extends Error {}

function fail(message) {
  throw new ArenaError(message);
}

// ---------------------------------------------------------------- seeded RNG

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngFor(label) {
  const random = mulberry32(hashSeed(label));
  return {
    random,
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

// ---------------------------------------------------------------- the cards

function loadStrategies() {
  const data = JSON.parse(fs.readFileSync(STRATEGIES_PATH, 'utf8'));
  for (const key of ['reasoning', 'workflows', 'strategies']) {
    const items = data[key] || [];
    if (!items.length) fail(`strategies.json has no '${key}' entries`);
    const ids = items.map((it) => it.id);
    if (new Set(ids).size !== ids.length) fail(`strategies.json has a duplicate id in '${key}'`);
    for (const it of items) {
      if (!it.name || !it.how) fail(`strategies.json entry '${it.id}' needs a name and a how`);
    }
  }
  return data;
}

function comboCount(data) {
  return data.reasoning.length * data.workflows.length * data.strategies.length;
}

function edgeColour(edges, k) {
  const colour = Array(edges.length).fill(null);
  const at = [new Map(), new Map()];

  function slot(side, node) {
    if (!at[side].has(node)) at[side].set(node, new Map());
    return at[side].get(node);
  }
  function put(e, c) {
    const [u, v] = edges[e];
    colour[e] = c;
    slot(0, u).set(c, e);
    slot(1, v).set(c, e);
  }
  function take(e) {
    const [u, v] = edges[e];
    slot(0, u).delete(colour[e]);
    slot(1, v).delete(colour[e]);
  }
  function walk(side, node, first, other) {
    const seen = new Set();
    const path = [];
    let c = first;
    for (;;) {
      const e = slot(side, node).get(c);
      if (e === undefined || seen.has(e)) return path;
      seen.add(e);
      path.push(e);
      node = edges[e][1 - side];
      side = 1 - side;
      c = c === first ? other : first;
    }
  }
  function swap(path, a, b) {
    const next = new Map(path.map((e) => [e, colour[e] === a ? b : a]));
    for (const e of path) take(e);
    for (const e of path) put(e, next.get(e));
  }

  for (let e = 0; e < edges.length; e += 1) {
    const [u, v] = edges[e];
    const freeU = [];
    for (let c = 0; c < k; c += 1) if (!slot(0, u).has(c)) freeU.push(c);
    const freeV = new Set();
    for (let c = 0; c < k; c += 1) if (!slot(1, v).has(c)) freeV.add(c);
    let c = freeU.find((x) => freeV.has(x));
    if (c === undefined) {
      const a = freeU[0];
      const b = Math.min(...freeV);
      swap(walk(1, v, a, b), a, b);
      c = a;
    }
    put(e, c);
  }

  for (;;) {
    const count = Array(k).fill(0);
    for (const c of colour) count[c] += 1;
    let hi = 0;
    for (let c = 1; c < k; c += 1) {
      if (count[c] > count[hi] || (count[c] === count[hi] && c < hi)) hi = c;
    }
    let lo = 0;
    for (let c = 1; c < k; c += 1) {
      if (count[c] < count[lo] || (count[c] === count[lo] && c < lo)) lo = c;
    }
    if (count[hi] - count[lo] <= 1) return colour;
    let swapped = false;
    for (const side of [0, 1]) {
      for (const node of Array.from(at[side].keys()).sort()) {
        const s = at[side].get(node);
        if (s.has(hi) && !s.has(lo)) {
          const p = walk(side, node, hi, lo);
          const hiCount = p.filter((e) => colour[e] === hi).length;
          const loCount = p.filter((e) => colour[e] === lo).length;
          if (hiCount > loCount) {
            swap(p, hi, lo);
            swapped = true;
            break;
          }
        }
      }
      if (swapped) break;
    }
    if (!swapped) fail('could not balance the strategy cards');
  }
}

function deal(n, seed, data) {
  const R = data.reasoning.length;
  const W = data.workflows.length;
  const S = data.strategies.length;
  const total = R * W * S;
  if (n < 1 || n > total) fail(`can deal between 1 and ${total} cards, not ${n}`);
  const rng = rngFor(`arena-deal:${seed}`);
  const pr = rng.shuffle(Array.from({ length: R }, (_, i) => i));
  const pw = rng.shuffle(Array.from({ length: W }, (_, i) => i));
  const ps = rng.shuffle(Array.from({ length: S }, (_, i) => i));
  const lcm = (R * W) / gcd(R, W);
  const cells = [];
  for (let i = 0; i < n; i += 1) cells.push([i % R, (i + Math.floor(i / lcm)) % W]);

  const degR = Math.max(...Array.from({ length: R }, (_, x) => cells.filter(([r]) => r === x).length));
  const degW = Math.max(...Array.from({ length: W }, (_, x) => cells.filter(([, w]) => w === x).length));
  let triples;
  if (degR <= S && degW <= S) {
    const order = rng.shuffle(Array.from({ length: n }, (_, i) => i));
    const colours = edgeColour(order.map((i) => cells[i]), S);
    const strategyOf = {};
    order.forEach((i, j) => { strategyOf[i] = colours[j]; });
    triples = cells.map(([r, w], i) => [r, w, strategyOf[i]]);
  } else {
    const count = Array(S).fill(0);
    const pairsR = new Map();
    const pairsW = new Map();
    const used = new Set();
    triples = [];
    for (const [r, w] of cells) {
      const low = Math.min(...count);
      const candidates = [];
      for (let c = 0; c < S; c += 1) {
        if (!used.has(`${r},${w},${c}`)) candidates.push(c);
      }
      candidates.sort((a, b) => (
        (count[a] - low) - (count[b] - low)
        || (pairsR.get(`${r},${a}`) || 0) - (pairsR.get(`${r},${b}`) || 0)
        || (pairsW.get(`${w},${a}`) || 0) - (pairsW.get(`${w},${b}`) || 0)
        || a - b
      ));
      const s = candidates[0];
      used.add(`${r},${w},${s}`);
      count[s] += 1;
      pairsR.set(`${r},${s}`, (pairsR.get(`${r},${s}`) || 0) + 1);
      pairsW.set(`${w},${s}`, (pairsW.get(`${w},${s}`) || 0) + 1);
      triples.push([r, w, s]);
    }
  }
  return rng.shuffle(triples.map(([r, w, s]) => [pr[r], pw[w], ps[s]]));
}

function agentIds(n) {
  const width = Math.max(3, String(n).length);
  return Array.from({ length: n }, (_, i) => `a${String(i + 1).padStart(width, '0')}`);
}

function bracketSizes(n) {
  const sizes = [n];
  while (sizes[sizes.length - 1] > 1) {
    const last = sizes[sizes.length - 1];
    sizes.push(Math.ceil(last / 2));
  }
  return sizes;
}

// ---------------------------------------------------------------- paths

const spawnOut = (d, aid) => path.join(d, 'r0', `${aid}.md`);
const attackOut = (d, rnd, mid, attacker) => path.join(d, `r${rnd}`, `${mid}.${attacker}.attack.md`);
const defenseOut = (d, rnd, mid, aid) => path.join(d, `r${rnd}`, `${mid}.${aid}.defense.md`);
const revisedOut = (d, rnd, mid, aid) => path.join(d, `r${rnd}`, `${mid}.${aid}.solution.md`);
const verdictOut = (d, rnd, mid) => path.join(d, `r${rnd}`, `${mid}.verdict.json`);
const finalOut = (d) => path.join(d, 'final.verdict.json');
const promptPath = (d, rnd, jobId) => path.join(d, 'prompts', rnd === null ? 'final' : `r${rnd}`, `${jobId}.md`);
const hasOutput = (p) => fs.existsSync(p) && fs.statSync(p).size > 0;

// ---------------------------------------------------------------- the bracket

function newState(n, seed, data, runDir, wave = DEFAULT_WAVE, hasBaseline = false) {
  const dir = path.resolve(runDir);
  const ids = agentIds(n);
  const dealt = deal(n, seed, data);
  const agents = {};
  ids.forEach((aid, i) => {
    const [r, w, s] = dealt[i];
    agents[aid] = {
      card: {
        reasoning: { ...data.reasoning[r] },
        workflow: { ...data.workflows[w] },
        strategy: { ...data.strategies[s] },
      },
      solution: spawnOut(dir, aid),
      alive: true,
      eliminated_in: null,
      eliminated_by: null,
      byes: 0,
    };
  });
  const state = {
    version: 1,
    created: new Date().toISOString().replace('T', ' ').slice(0, 19),
    seed,
    agents_n: n,
    cards_available: comboCount(data),
    wave,
    dir,
    has_baseline: !!hasBaseline,
    agents,
    rounds: [],
    champion: null,
    final: null,
  };
  openRound(state, ids);
  return state;
}

function pairRound(state, rnd, alive) {
  const rng = rngFor(`arena-pair:${state.seed}:${rnd}`);
  const pool = rng.shuffle(alive.slice().sort());
  let bye = null;
  if (pool.length % 2) {
    const fewest = Math.min(...pool.map((a) => state.agents[a].byes));
    bye = pool.find((a) => state.agents[a].byes === fewest);
    pool.splice(pool.indexOf(bye), 1);
  }
  const width = Math.max(2, String(Math.floor(pool.length / 2)).length);
  const matches = [];
  while (pool.length) {
    let a = pool.shift();
    const mode = state.agents[a].card.reasoning.id;
    let j = pool.findIndex((b) => state.agents[b].card.reasoning.id !== mode);
    if (j < 0) j = 0;
    let [b] = pool.splice(j, 1);
    if (rng.random() < 0.5) [a, b] = [b, a];
    matches.push({
      id: `r${rnd}-m${String(matches.length + 1).padStart(width, '0')}`,
      a, b, winner: null, loser: null, reason: null,
      survived: [], scores: null, source: null,
    });
  }
  return { matches, bye };
}

function openRound(state, alive) {
  const sorted = alive.slice().sort();
  if (sorted.length === 1) {
    state.champion = sorted[0];
    if (state.has_baseline && !state.final) {
      const rng = rngFor(`arena-final:${state.seed}`);
      const x = rng.random() < 0.5 ? 'champion' : 'baseline';
      state.final = { X: x, Y: x === 'champion' ? 'baseline' : 'champion', result: null };
    }
    return null;
  }
  const rnd = state.rounds.length + 1;
  const { matches, bye } = pairRound(state, rnd, sorted);
  const rd = { n: rnd, alive: sorted, matches, bye, closed: false };
  state.rounds.push(rd);
  return rd;
}

function currentRound(state) {
  if (state.champion || !state.rounds.length) return null;
  const rd = state.rounds[state.rounds.length - 1];
  return rd.closed ? null : rd;
}

function normAgent(state, raw) {
  const value = String(raw).trim().toLowerCase();
  if (state.agents[value]) return value;
  const digits = value.replace(/^a+/, '');
  if (/^\d+$/.test(digits)) {
    const found = Object.keys(state.agents).find((aid) => Number(aid.slice(1)) === Number(digits));
    if (found) return found;
  }
  fail(`no agent called '${raw}'`);
}

function findMatch(state, mid) {
  const rd = currentRound(state);
  if (!rd) fail(`no round is open${state.champion ? ' (the arena has a champion)' : ''}`);
  const raw = String(mid).trim().toLowerCase();
  let m = rd.matches.find((x) => x.id === raw);
  if (m) return { rd, m };
  const tail = raw.split('-m').pop().replace(/^m+/, '');
  if (/^\d+$/.test(tail)) {
    m = rd.matches.find((x) => Number(x.id.split('-m').pop()) === Number(tail));
    if (m) return { rd, m };
  }
  fail(`no match '${mid}' in round ${rd.n} (run pairings)`);
}

function record(state, mid, winnerRaw, reason = null, survived = [], scores = null, source = 'manual') {
  const { m } = findMatch(state, mid);
  const winner = normAgent(state, winnerRaw);
  if (![m.a, m.b].includes(winner)) fail(`${winner} is not in ${m.id} (${m.a} vs ${m.b})`);
  const previous = m.winner;
  m.winner = winner;
  m.loser = winner === m.a ? m.b : m.a;
  m.reason = reason || null;
  m.survived = survived || [];
  m.scores = scores;
  m.source = source;
  return { m, previous };
}

function advance(state) {
  const rd = currentRound(state);
  if (!rd) fail(`no round is open${state.champion ? ' (the arena has a champion)' : ''}`);
  const unrecorded = rd.matches.filter((m) => !m.winner).map((m) => m.id);
  if (unrecorded.length) fail(`round ${rd.n} has ${unrecorded.length} unrecorded match(es): ${unrecorded.join(', ')}`);
  const survivors = [];
  for (const m of rd.matches) {
    const loser = state.agents[m.loser];
    loser.alive = false;
    loser.eliminated_in = rd.n;
    loser.eliminated_by = m.winner;
    for (const aid of [m.a, m.b]) {
      const rev = revisedOut(state.dir, rd.n, m.id, aid);
      if (hasOutput(rev)) state.agents[aid].solution = rev;
    }
    survivors.push(m.winner);
  }
  if (rd.bye) {
    state.agents[rd.bye].byes += 1;
    survivors.push(rd.bye);
  }
  rd.closed = true;
  openRound(state, survivors);
  return survivors;
}

function roundsPlayed(state) {
  return state.rounds.filter((rd) => rd.closed).length;
}

function aliveIds(state) {
  return Object.keys(state.agents).filter((a) => state.agents[a].alive).sort();
}

// ---------------------------------------------------------------- verdicts

function weightedTotal(scores) {
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)) return null;
  let total = 0;
  for (const [key, weight] of WEIGHTS) {
    const v = scores[key];
    if (typeof v === 'boolean' || v === undefined || v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    total += Math.max(0, Math.min(10, n)) * weight;
  }
  return Math.round((total / 10) * 100) / 100;
}

function truthy(v) {
  if (typeof v === 'string') return ['true', 'yes', '1'].includes(v.trim().toLowerCase());
  return !!v;
}

function extractJson(text) {
  const value = String(text).trim();
  try { return JSON.parse(value); } catch (_) { /* continue */ }
  const i = value.indexOf('{');
  const j = value.lastIndexOf('}');
  if (i !== -1 && j > i) {
    try { return JSON.parse(value.slice(i, j + 1)); } catch (_) { return null; }
  }
  return null;
}

function decide(verdict, a, b) {
  if (!verdict || typeof verdict !== 'object' || Array.isArray(verdict)) fail('verdict is not a JSON object');
  const rawScores = (verdict.scores && typeof verdict.scores === 'object' && !Array.isArray(verdict.scores)) ? verdict.scores : {};
  const scores = {};
  for (const [k, v] of Object.entries(rawScores)) scores[k.trim().toLowerCase()] = v;
  const sa = scores[a];
  const sb = scores[b];
  const pickRaw = String(verdict.winner || '').trim().toLowerCase();
  const inA = new RegExp(`\\b${a}\\b`).test(pickRaw);
  const inB = new RegExp(`\\b${b}\\b`).test(pickRaw);
  const pick = inA && !inB ? a : inB && !inA ? b : null;
  const ta = weightedTotal(sa);
  const tb = weightedTotal(sb);
  const totals = { [a]: ta, [b]: tb };
  if (ta === null || tb === null) {
    if (pick) return { winner: pick, totals, note: "scores incomplete, used the judge's pick" };
    fail('verdict has neither complete scores nor a clear winner');
  }
  const fa = truthy(sa && sa.fatal);
  const fb = truthy(sb && sb.fatal);
  let winner;
  if (fa !== fb) winner = fa ? b : a;
  else if (ta !== tb) winner = ta > tb ? a : b;
  else {
    const standing = (verdict.standing && typeof verdict.standing === 'object' && !Array.isArray(verdict.standing)) ? verdict.standing : {};
    const norm = {};
    for (const [k, v] of Object.entries(standing)) norm[k.trim().toLowerCase()] = v;
    const na = Array.isArray(norm[a]) ? norm[a].length : null;
    const nb = Array.isArray(norm[b]) ? norm[b].length : null;
    const ca = Number(sa.correctness || 0);
    const cb = Number(sb.correctness || 0);
    if (na !== null && nb !== null && na !== nb) winner = na < nb ? a : b;
    else if (ca !== cb) winner = ca > cb ? a : b;
    else if (pick) winner = pick;
    else fail('exact tie and the judge did not pick a winner');
  }
  let note = '';
  if (pick && pick !== winner) note = `judge picked ${pick} but its own scores favour ${winner}, so the scores win`;
  return { winner, totals, note };
}

function collect(state) {
  const d = state.dir;
  const results = [];
  if (state.champion) {
    const fin = state.final;
    if (!fin || fin.result) return results;
    const p = finalOut(d);
    if (!hasOutput(p)) return [['final', 'missing', '']];
    let v = extractJson(fs.readFileSync(p, 'utf8'));
    try {
      if (v && v.scores && typeof v.scores === 'object' && !Array.isArray(v.scores)) {
        const scores = {};
        for (const [k, s] of Object.entries(v.scores)) scores[k.trim().toLowerCase()] = s;
        v = { ...v, scores };
      }
      const { winner, totals, note } = decide(v, 'x', 'y');
      const better = fin[winner.toUpperCase()];
      fin.result = {
        better,
        champion_total: totals[fin.X === 'champion' ? 'x' : 'y'],
        baseline_total: totals[fin.X === 'baseline' ? 'x' : 'y'],
        reason: String(v.reason || '').slice(0, 400),
        fixed: Array.isArray(v.fixed) ? v.fixed.map(String).slice(0, 10) : [],
      };
      return [['final', 'recorded', `${better} is better. ${note}`.trim()]];
    } catch (e) {
      if (e instanceof ArenaError) {
        fs.renameSync(p, `${p}.unreadable`);
        return [['final', 'unreadable', e.message]];
      }
      throw e;
    }
  }
  const rd = currentRound(state);
  if (!rd) return results;
  for (const m of rd.matches) {
    if (m.winner) continue;
    const p = verdictOut(d, rd.n, m.id);
    if (!hasOutput(p)) {
      results.push([m.id, 'missing', '']);
      continue;
    }
    const v = extractJson(fs.readFileSync(p, 'utf8'));
    try {
      const { winner, totals, note } = decide(v, m.a, m.b);
      const survived = Array.isArray(v.survived) ? v.survived.map(String).slice(0, 10) : [];
      record(state, m.id, winner, String(v.reason || '').slice(0, 400), survived, totals, 'judge');
      const loser = m.loser;
      const line = `${winner} beat ${loser}, ${fmt(totals[winner])} to ${fmt(totals[loser])}`;
      results.push([m.id, 'recorded', line + (note ? `. ${note}` : '')]);
    } catch (e) {
      if (e instanceof ArenaError) {
        fs.renameSync(p, `${p}.unreadable`);
        results.push([m.id, 'unreadable', e.message]);
        continue;
      }
      throw e;
    }
  }
  return results;
}

function fmt(x) {
  return x === null || x === undefined ? '?' : String(Number(x));
}

// ---------------------------------------------------------------- jobs and prompts

function phaseJobs(state, phase) {
  if (!PHASES.includes(phase)) fail(`unknown phase '${phase}' (one of: ${PHASES.join(', ')})`);
  const d = state.dir;
  const jobs = [];
  if (phase === 'spawn') {
    for (const aid of Object.keys(state.agents).sort()) {
      jobs.push({ id: `${aid}.spawn`, kind: 'competitor', round: 0, agent: aid, outputs: [spawnOut(d, aid)] });
    }
  } else if (phase === 'final') {
    const fin = state.final;
    if (state.champion && fin && !fin.result) {
      jobs.push({ id: 'final.judge', kind: 'final', round: null, outputs: [finalOut(d)] });
    }
  } else {
    const rd = currentRound(state);
    if (!rd) return jobs;
    const n = rd.n;
    for (const m of rd.matches) {
      if (m.winner) continue;
      const { a, b } = m;
      if (phase === 'attack') {
        for (const [me, opp] of [[a, b], [b, a]]) {
          jobs.push({
            id: `${m.id}.${me}.attack`, kind: 'attacker', round: n, agent: me, opponent: opp,
            match: m.id, outputs: [attackOut(d, n, m.id, me)],
          });
        }
      } else if (phase === 'defend') {
        for (const [me, opp] of [[a, b], [b, a]]) {
          jobs.push({
            id: `${m.id}.${me}.defend`, kind: 'defender', round: n, agent: me, opponent: opp,
            match: m.id, outputs: [defenseOut(d, n, m.id, me), revisedOut(d, n, m.id, me)],
          });
        }
      } else {
        jobs.push({
          id: `${m.id}.judge`, kind: 'judge', round: n, match: m.id, a, b,
          outputs: [verdictOut(d, n, m.id)],
        });
      }
    }
  }
  for (const j of jobs) j.prompt = promptPath(d, j.round, j.id);
  return jobs;
}

function missingJobs(jobs) {
  return jobs.filter((j) => !j.outputs.every(hasOutput));
}

function loadTemplates() {
  const text = fs.readFileSync(SKILL_PATH, 'utf8');
  const re = /<!-- template:([a-z]+) -->\s*```text\r?\n([\s\S]*?)\r?\n```\s*<!-- \/template:\1 -->/g;
  const found = {};
  let m;
  while ((m = re.exec(text)) !== null) found[m[1]] = m[2];
  const missing = ['competitor', 'attacker', 'defender', 'judge', 'final'].filter((t) => !(t in found));
  if (missing.length) fail(`SKILL.md is missing prompt templates: ${missing.join(', ')}`);
  return found;
}

function fill(template, values) {
  const wanted = Array.from(template.matchAll(/\{\{(\w+)\}\}/g)).map((m) => m[1]);
  const missing = Array.from(new Set(wanted)).filter((k) => !(k in values)).sort();
  if (missing.length) fail(`no value for placeholder(s): ${missing.join(', ')}`);
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values[k]));
}

function readTask(state) {
  return fs.readFileSync(path.join(state.dir, 'task.md'), 'utf8').replace(/\n+$/, '');
}

function cardValues(card) {
  return {
    reasoning_name: card.reasoning.name,
    reasoning_how: card.reasoning.how,
    workflow_name: card.workflow.name,
    workflow_how: card.workflow.how,
    strategy_name: card.strategy.name,
    strategy_how: card.strategy.how,
  };
}

function renderJob(state, job, templates, task) {
  const d = state.dir;
  const agents = state.agents;
  const v = {
    task,
    arena_dir: d,
    rubric: path.join(d, 'rubric.md'),
    n: state.agents_n,
  };
  const kind = job.kind;
  if (kind === 'competitor') {
    const aid = job.agent;
    Object.assign(v, cardValues(agents[aid].card));
    v.baseline_note = state.has_baseline
      ? `The user already got an answer to this task and was NOT satisfied with it. It is at ${path.join(d, 'baseline.md')}. Read it first and work out exactly why it fell short. Then beat it. Do not just polish it: the winner of this arena is compared with that answer at the end.`
      : 'There is no earlier answer to beat. Start from the task.';
    Object.assign(v, { agent: aid, out: job.outputs[0] });
  } else if (kind === 'attacker') {
    const me = job.agent;
    const opp = job.opponent;
    Object.assign(v, cardValues(agents[me].card));
    Object.assign(v, {
      agent: me, target: opp, match: job.match, round: job.round,
      own_solution: agents[me].solution, target_solution: agents[opp].solution,
      out: job.outputs[0],
    });
  } else if (kind === 'defender') {
    const me = job.agent;
    const opp = job.opponent;
    Object.assign(v, cardValues(agents[me].card));
    Object.assign(v, {
      agent: me, attacker: opp, match: job.match, round: job.round,
      own_solution: agents[me].solution,
      attacks: attackOut(d, job.round, job.match, opp),
      defense_out: job.outputs[0], solution_out: job.outputs[1],
    });
  } else if (kind === 'judge') {
    const { round: n, match: mid, a, b } = job;
    Object.assign(v, {
      match: mid, round: n, first: a, second: b,
      first_solution: revisedOut(d, n, mid, a), second_solution: revisedOut(d, n, mid, b),
      first_attacks: attackOut(d, n, mid, b), second_attacks: attackOut(d, n, mid, a),
      first_defense: defenseOut(d, n, mid, a), second_defense: defenseOut(d, n, mid, b),
      out: job.outputs[0],
    });
  } else if (kind === 'final') {
    Object.assign(v, {
      rounds: roundsPlayed(state),
      x_solution: path.join(d, 'final', 'X.md'),
      y_solution: path.join(d, 'final', 'Y.md'),
      out: job.outputs[0],
    });
  }
  return fill(templates[kind], v);
}

function writePrompts(state, phase) {
  const jobs = phaseJobs(state, phase);
  if (!jobs.length) return jobs;
  const templates = loadTemplates();
  const task = readTask(state);
  for (const j of jobs) {
    for (const p of [...j.outputs, j.prompt]) fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(j.prompt, `${renderJob(state, j, templates, task)}\n`, 'utf8');
  }
  if (phase === 'spawn') {
    for (const aid of Object.keys(state.agents)) fs.mkdirSync(path.join(state.dir, 'scratch', aid), { recursive: true });
  }
  if (phase === 'final') {
    const fin = state.final;
    const sources = {
      champion: state.agents[state.champion].solution,
      baseline: path.join(state.dir, 'baseline.md'),
    };
    fs.mkdirSync(path.join(state.dir, 'final'), { recursive: true });
    for (const label of ['X', 'Y']) {
      fs.writeFileSync(path.join(state.dir, 'final', `${label}.md`), fs.readFileSync(sources[fin[label]], 'utf8'), 'utf8');
    }
  }
  return jobs;
}

function nextAction(state) {
  const spawn = phaseJobs(state, 'spawn');
  const spawnLeft = missingJobs(spawn);
  if (spawnLeft.length) return { phase: 'spawn', left: spawnLeft, jobs: spawn };
  if (state.champion) {
    const fin = state.final;
    if (fin && !fin.result) {
      const jobs = phaseJobs(state, 'final');
      const left = missingJobs(jobs);
      return left.length ? { phase: 'final', left, jobs } : { phase: 'collect', left: [], jobs };
    }
    return { phase: 'done', left: [], jobs: [] };
  }
  for (const phase of ['attack', 'defend', 'judge']) {
    const jobs = phaseJobs(state, phase);
    const left = missingJobs(jobs);
    if (left.length) return { phase, left, jobs };
  }
  const rd = currentRound(state);
  if (rd && rd.matches.some((m) => !m.winner)) return { phase: 'collect', left: [], jobs: [] };
  return { phase: 'advance', left: [], jobs: [] };
}

// ---------------------------------------------------------------- plan

function planRows(n, wave = DEFAULT_WAVE) {
  return bracketSizes(n).slice(0, -1).map((alive, idx) => {
    const matches = Math.floor(alive / 2);
    const waves = 2 * Math.ceil((2 * matches) / wave) + Math.ceil(matches / wave);
    return { round: idx + 1, alive, matches, bye: alive % 2, calls: CALLS_PER_MATCH * matches, waves };
  });
}

function planTotals(n, wave = DEFAULT_WAVE) {
  const rows = planRows(n, wave);
  return {
    agents: n,
    rounds: rows.length,
    calls: n + rows.reduce((sum, r) => sum + r.calls, 0),
    waves: Math.ceil(n / wave) + rows.reduce((sum, r) => sum + r.waves, 0),
    rows,
  };
}

// ---------------------------------------------------------------- state io

function runDirFrom(args) {
  if (args.dir) return path.resolve(args.dir);
  const latest = path.join(ROOT, LATEST);
  if (fs.existsSync(latest)) return fs.readFileSync(latest, 'utf8').trim();
  fail('no arena here. Run init first, or pass --dir');
}

function loadState(args) {
  const d = runDirFrom(args);
  const p = path.join(d, STATE_FILE);
  if (!fs.existsSync(p)) fail(`no ${STATE_FILE} in ${d}`);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveState(state) {
  const p = path.join(state.dir, STATE_FILE);
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 1)}\n`, 'utf8');
  fs.renameSync(tmp, p);
}

const cmdFor = (...parts) => `node "${path.join(HERE, 'sbracket.js')}" ${parts.join(' ')}`;
const cardLine = (card) => `${card.reasoning.name} + ${card.workflow.name} + ${card.strategy.name}`;

// ---------------------------------------------------------------- commands

function agentsArg(args) {
  if (args.quick && args.agents !== undefined) fail('pass --quick or --agents, not both');
  if (args.quick) return QUICK_AGENTS;
  return args.agents === undefined ? DEFAULT_AGENTS : args.agents;
}

function cmdPlan(args) {
  const n = agentsArg(args);
  if (n < 1) fail('--agents must be at least 1');
  const t = planTotals(n, args.wave);
  if (args.json) {
    console.log(JSON.stringify(t, null, 2));
    return 0;
  }
  console.log(`${n} agents, ${t.rounds} rounds, waves of ${args.wave}`);
  console.log('');
  console.log('  round  alive  matches  bye  sub-agent calls  waves');
  console.log(`  spawn  ${String(n).padStart(5)}  ${'-'.padStart(7)}  ${'-'.padStart(3)}  ${String(n).padStart(15)}  ${String(Math.ceil(n / args.wave)).padStart(5)}`);
  for (const r of t.rows) {
    console.log(`  ${String(r.round).padStart(5)}  ${String(r.alive).padStart(5)}  ${String(r.matches).padStart(7)}  ${(r.bye ? 'yes' : '-').padStart(3)}  ${String(r.calls).padStart(15)}  ${String(r.waves).padStart(5)}`);
  }
  console.log(`  total                     ${String(t.calls).padStart(15)}  ${String(t.waves).padStart(5)}`);
  console.log('');
  console.log(`  alive per round: ${bracketSizes(n).join(' -> ')}`);
  console.log('  plus 1 call for the final check when there is a rejected answer to beat');
  return 0;
}

function cmdInit(args) {
  const n = agentsArg(args);
  if (args.wave < 1) fail('--wave must be at least 1');
  const data = loadStrategies();
  if (n < 1 || n > comboCount(data)) fail(`--agents must be between 1 and ${comboCount(data)} (the number of distinct cards)`);
  let task = '';
  if (args.taskFile) task = fs.readFileSync(args.taskFile, 'utf8');
  else if (args.task !== undefined) task = args.task;
  task = task.trim();
  if (!task) fail('the task is empty. Pass --task-file or --task');
  let baseline = null;
  if (args.baselineFile) {
    baseline = fs.readFileSync(args.baselineFile, 'utf8').trim();
    if (!baseline) fail('the baseline file is empty');
  }
  const seed = args.seed !== undefined ? args.seed : crypto.randomInt(1, 1000000);
  const defaultDir = !args.dir;
  const d = path.resolve(args.dir || path.join(ROOT, `run-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-s${seed}`));
  if (fs.existsSync(path.join(d, STATE_FILE))) fail(`${d} already has an arena in it. Pick another --dir`);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'task.md'), `${task}\n`, 'utf8');
  if (baseline) fs.writeFileSync(path.join(d, 'baseline.md'), `${baseline}\n`, 'utf8');
  fs.copyFileSync(RUBRIC_PATH, path.join(d, 'rubric.md'));
  const state = newState(n, seed, data, d, args.wave, !!baseline);
  saveState(state);
  if (defaultDir) {
    fs.mkdirSync(ROOT, { recursive: true });
    fs.writeFileSync(path.join(ROOT, LATEST), `${d}\n`, 'utf8');
  }
  const t = planTotals(n, args.wave);
  console.log(`arena ready: ${d}`);
  console.log(`seed ${seed}. ${n} agents, ${n} distinct cards dealt from ${comboCount(data)}, no repeats.`);
  console.log(`${t.rounds} rounds (${bracketSizes(n).join(' -> ')}). ${t.calls + (baseline ? 1 : 0)} sub-agent calls in ${t.waves + (baseline ? 1 : 0)} waves of ${args.wave}${baseline ? ', including the final check' : ''}.`);
  console.log(`next: ${cmdFor('next')}`);
  return 0;
}

function cmdNext(args) {
  const state = loadState(args);
  const { phase, left, jobs } = nextAction(state);
  const rd = currentRound(state);
  const totalRounds = bracketSizes(state.agents_n).length - 1;
  if (phase === 'spawn') console.log(`spawn: ${state.agents_n} competitors, then ${totalRounds} round(s)`);
  else if (rd) console.log(`round ${rd.n} of ${totalRounds}, ${rd.alive.length} alive`);
  else if (state.champion) console.log(`champion: ${state.champion} after ${roundsPlayed(state)} round(s)`);
  if (PHASES.includes(phase)) {
    console.log(`NEXT: ${phase}. ${left.length} of ${jobs.length} job(s) to run.`);
    console.log(`  1. ${cmdFor('prompts', phase)}`);
    console.log(`  2. launch the jobs it lists, one wave of ${state.wave} at a time`);
    console.log(`  3. ${cmdFor('next')}`);
  } else if (phase === 'collect') {
    console.log('NEXT: collect. Every verdict for this step is on disk.');
    console.log(`  ${cmdFor('collect')}`);
  } else if (phase === 'advance') {
    console.log(`NEXT: advance. Every match in round ${rd.n} has a winner.`);
    console.log(`  ${cmdFor('advance')}`);
  } else {
    console.log(`DONE. ${cmdFor('winner')}`);
  }
  return 0;
}

function cmdPrompts(args) {
  const state = loadState(args);
  const jobs = writePrompts(state, args.phase);
  if (!jobs.length) {
    console.log(`nothing to run for ${args.phase} right now. ${cmdFor('next')}`);
    return 0;
  }
  const left = missingJobs(jobs);
  const w = state.wave;
  const rd = currentRound(state);
  const where = args.phase === 'spawn' ? 'round 0' : args.phase === 'final' ? 'final' : `round ${rd.n}`;
  const waves = [];
  for (let i = 0; i < left.length; i += w) waves.push(left.slice(i, i + w));
  console.log(`${where}, ${args.phase}: ${jobs.length} job(s), ${left.length} still to run, ${waves.length} wave(s) of up to ${w}`);
  waves.forEach((wave, idx) => {
    console.log(`wave ${idx + 1}`);
    for (const j of wave) console.log(`  ${j.id.padEnd(26)} ${j.prompt}`);
  });
  if (left.length) {
    console.log('');
    console.log('Each job is one Agent call: subagent_type general-purpose, description "arena <job id>",');
    console.log('prompt "Read <prompt path> and follow it exactly. It is your whole brief."');
    console.log('A wave is one message with all of its Agent calls. Let it finish before the next wave.');
  }
  console.log(`then: ${cmdFor('next')}`);
  return 0;
}

function cmdCheck(args) {
  const state = loadState(args);
  const jobs = phaseJobs(state, args.phase);
  const left = missingJobs(jobs);
  console.log(`${args.phase}: ${jobs.length - left.length} of ${jobs.length} job(s) done`);
  for (const j of left) {
    const gone = j.outputs.filter((p) => !hasOutput(p));
    console.log(`  missing ${j.id.padEnd(26)} ${gone.join(', ')}`);
  }
  return left.length ? 1 : 0;
}

function cmdPairings(args) {
  const state = loadState(args);
  const rd = currentRound(state);
  if (!rd) {
    if (state.champion) {
      console.log(`No matches left. ${state.champion} is the last one standing.`);
      return 0;
    }
    fail('no round is open');
  }
  if (args.json) {
    console.log(JSON.stringify(rd, null, 2));
    return 0;
  }
  console.log(`round ${rd.n}: ${rd.alive.length} alive, ${rd.matches.length} match(es), bye: ${rd.bye || 'none'}`);
  for (const m of rd.matches) {
    const ra = state.agents[m.a].card.reasoning.name;
    const rb = state.agents[m.b].card.reasoning.name;
    const res = m.winner ? `winner ${m.winner}` : 'open';
    console.log(`  ${m.id}  ${m.a} vs ${m.b}  (${ra} vs ${rb})  ${res}`);
  }
  if (rd.bye) console.log(`  bye     ${rd.bye} goes through without a match`);
  return 0;
}

function cmdRecord(args) {
  const state = loadState(args);
  const { m, previous } = record(state, args.matchId, args.winnerId, args.reason, args.survived || []);
  saveState(state);
  const extra = previous && previous !== m.winner ? ` (was ${previous})` : '';
  console.log(`${m.id}: ${m.winner} beat ${m.loser}${extra}`);
  return 0;
}

function cmdCollect(args) {
  const state = loadState(args);
  const results = collect(state);
  saveState(state);
  if (!results.length) {
    console.log(`nothing to collect. ${cmdFor('next')}`);
    return 0;
  }
  let bad = 0;
  for (const [mid, what, note] of results) {
    if (what !== 'recorded') bad += 1;
    console.log(`  ${mid.padEnd(10)} ${what.padEnd(10)} ${note}`);
  }
  const rd = currentRound(state);
  if (rd) {
    const done = rd.matches.filter((m) => m.winner).length;
    console.log(`round ${rd.n}: ${done} of ${rd.matches.length} match(es) recorded`);
  }
  if (bad) {
    console.log(`${bad} verdict(s) missing or unreadable. Re-run those judges: ${cmdFor('next')}`);
    return 1;
  }
  console.log(`then: ${cmdFor('next')}`);
  return 0;
}

function cmdAdvance(args) {
  const state = loadState(args);
  const rd = currentRound(state);
  const closing = rd ? rd.n : null;
  const survivors = advance(state);
  saveState(state);
  console.log(`round ${closing} closed: ${survivors.length} through, ${rd.matches.length} eliminated`);
  if (state.champion) console.log(`CHAMPION: ${state.champion}. ${cmdFor('next')}`);
  else {
    const nr = state.rounds[state.rounds.length - 1];
    console.log(`round ${nr.n} open: ${nr.matches.length} match(es)${nr.bye ? `, bye ${nr.bye}` : ''}. ${cmdFor('next')}`);
  }
  return 0;
}

function statusRows(state) {
  return state.rounds.map((rd) => {
    const recorded = rd.matches.filter((m) => m.winner).length;
    return {
      round: rd.n, alive: rd.alive.length, matches: rd.matches.length, bye: rd.bye,
      eliminated: recorded,
      state: rd.closed ? 'closed' : `open, ${recorded} of ${rd.matches.length} recorded`,
    };
  });
}

function cmdStatus(args) {
  const state = loadState(args);
  const rows = statusRows(state);
  const alive = aliveIds(state);
  if (args.json) {
    console.log(JSON.stringify({
      dir: state.dir, seed: state.seed, agents: state.agents_n,
      alive: alive.length, eliminated: state.agents_n - alive.length,
      champion: state.champion, rounds: rows,
    }, null, 2));
    return 0;
  }
  console.log(`arena ${state.dir}`);
  console.log(`seed ${state.seed}, ${state.agents_n} agents, waves of ${state.wave}, ${state.cards_available} distinct cards available`);
  console.log('  round  alive  matches  bye     eliminated  state');
  for (const r of rows) {
    console.log(`  ${String(r.round).padStart(5)}  ${String(r.alive).padStart(5)}  ${String(r.matches).padStart(7)}  ${String(r.bye || '-').padEnd(6)}  ${String(r.eliminated).padStart(10)}  ${r.state}`);
  }
  console.log(`now: ${alive.length} alive, ${state.agents_n - alive.length} eliminated${state.champion ? `, champion ${state.champion}` : ''}`);
  return 0;
}

function winnerReport(state) {
  const champ = state.champion;
  if (!champ) return null;
  const agent = state.agents[champ];
  const matchPath = [];
  const survived = [];
  for (const rd of state.rounds) {
    if (rd.bye === champ) matchPath.push({ round: rd.n, bye: true });
    for (const m of rd.matches) {
      if (![m.a, m.b].includes(champ)) continue;
      const opp = m.a === champ ? m.b : m.a;
      const sc = m.scores || {};
      matchPath.push({
        round: rd.n, bye: false, beat: opp, match: m.id,
        score: sc[champ], opponent_score: sc[opp],
        reason: m.reason, survived: m.survived || [],
      });
      survived.push(...(m.survived || []));
    }
  }
  return {
    champion: champ,
    card: agent.card,
    card_line: cardLine(agent.card),
    solution: agent.solution,
    rounds: roundsPlayed(state),
    agents: state.agents_n,
    matches_won: matchPath.filter((p) => !p.bye).length,
    path: matchPath,
    attacks_survived: survived,
    final: (state.final || {}).result,
  };
}

function cmdWinner(args) {
  const state = loadState(args);
  const rep = winnerReport(state);
  if (!rep) {
    const rd = currentRound(state);
    console.log(`no winner yet: round ${rd ? rd.n : '?'}, ${aliveIds(state).length} alive. ${cmdFor('next')}`);
    return 1;
  }
  if (args.json) {
    console.log(JSON.stringify(rep, null, 2));
    return 0;
  }
  console.log(`CHAMPION  ${rep.champion}`);
  console.log(`card      ${rep.card_line}`);
  console.log(`solution  ${rep.solution}`);
  console.log(`rounds    ${rep.rounds} played, ${rep.agents} agents in, 1 left, ${rep.matches_won} match(es) won`);
  for (const p of rep.path) {
    if (p.bye) {
      console.log(`  round ${p.round}  bye`);
      continue;
    }
    console.log(`  round ${p.round}  beat ${p.beat}, ${fmt(p.score)} to ${fmt(p.opponent_score)}. ${p.reason || ''}`);
    for (const s of p.survived) console.log(`           survived: ${s}`);
  }
  if (rep.final) {
    const verdict = rep.final.better === 'champion' ? 'the winner beats it' : 'the answer you rejected scored higher. Say so';
    console.log(`vs the answer you rejected: winner ${fmt(rep.final.champion_total)}, rejected ${fmt(rep.final.baseline_total)}, ${verdict}. ${rep.final.reason}`);
  }
  return 0;
}

function cmdCard(args) {
  const state = loadState(args);
  const aid = normAgent(state, args.agentId);
  const a = state.agents[aid];
  const c = a.card;
  console.log(`${aid}  ${a.alive ? 'alive' : `eliminated in round ${a.eliminated_in} by ${a.eliminated_by}`}`);
  for (const part of ['reasoning', 'workflow', 'strategy']) console.log(`  ${part.padEnd(9)} ${c[part].name}. ${c[part].how}`);
  console.log(`  solution  ${a.solution}`);
  return 0;
}

// ---------------------------------------------------------------- parser

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const key = token.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else {
      if (key === 'survived') (args.survived ||= []).push(next);
      else args[key] = next;
      i += 1;
    }
  }
  args.phase = args._[1];
  args.matchId = args._[1];
  args.winnerId = args._[2];
  args.agentId = args._[1];
  if (args.quick === true) args.quick = true;
  if (args.json === true) args.json = true;
  if (args.agents !== undefined && args.agents !== true) args.agents = Number(args.agents);
  if (args.seed !== undefined && args.seed !== true) args.seed = Number(args.seed);
  if (args.wave !== undefined && args.wave !== true) args.wave = Number(args.wave);
  if (args.wave === undefined || args.wave === true) args.wave = DEFAULT_WAVE;
  return args;
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const args = parseArgs(argv);
  const handlers = {
    plan: cmdPlan,
    init: cmdInit,
    next: cmdNext,
    prompts: cmdPrompts,
    check: cmdCheck,
    pairings: cmdPairings,
    record: cmdRecord,
    collect: cmdCollect,
    advance: cmdAdvance,
    status: cmdStatus,
    winner: cmdWinner,
    card: cmdCard,
  };
  if (!handlers[cmd]) {
    console.error(`unknown command '${cmd || ''}'. Use: ${Object.keys(handlers).join(', ')}`);
    process.exitCode = 2;
    return;
  }
  try {
    process.exitCode = handlers[cmd](args) || 0;
  } catch (e) {
    if (e instanceof ArenaError) {
      console.error(`error: ${e.message}`);
      process.exitCode = 2;
    } else {
      throw e;
    }
  }
}

main();
