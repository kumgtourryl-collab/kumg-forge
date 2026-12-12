// KUMG Run — runs Java, Swift and Visual Basic for KUMG Forge.
// Mounted from server.js with:  require('./run')(app, db);
//
// Flow: editor -> POST /api/run (with the user's login token)
//       -> check login -> find plan -> check limits -> send to the code runner -> return output
//
// Everything about limits is in the TIERS table right below. Edit the numbers, push to GitHub, done.

const TIERS = {
  free:  { label: 'Free',  perDay: 15,  perMinute: 4,  cpuSeconds: 5,  memoryMB: 128, maxSourceKB: 20,  maxStdinKB: 4  },
  pro:   { label: 'Pro',   perDay: 150, perMinute: 12, cpuSeconds: 10, memoryMB: 256, maxSourceKB: 64,  maxStdinKB: 16 },
  ultra: { label: 'Ultra', perDay: 600, perMinute: 30, cpuSeconds: 15, memoryMB: 512, maxSourceKB: 128, maxStdinKB: 64 }
};

// Whole-platform safety brake: no matter who is running, stop after this many runs a day.
const GLOBAL_DAILY_CAP = parseInt(process.env.RUN_GLOBAL_DAILY_CAP || '1500', 10);

// The code runner (a Judge0-compatible service). Defaults to the public Judge0 CE server.
const RUNNER_URL = (process.env.RUNNER_URL || 'https://ce.judge0.com').replace(/\/+$/, '');
const RUNNER_KEY = process.env.RUNNER_KEY || '';
const RUNNER_KEY_HEADER = process.env.RUNNER_KEY_HEADER || 'X-Auth-Token';
const RUNNER_HOST = process.env.RUNNER_HOST || ''; // only for RapidAPI

const LANGS = {
  java:  { match: /^java\b/i,         name: 'Java' },
  swift: { match: /^swift\b/i,        name: 'Swift' },
  vb:    { match: /^visual basic/i,   name: 'Visual Basic' },
  c:     { match: /^c \(/i,           name: 'C' },
  cpp:   { match: /^c\+\+ \(/i,       name: 'C++' },
  csharp:{ match: /^c# \(/i,          name: 'C#' },
  go:    { match: /^go \(/i,          name: 'Go' },
  rust:  { match: /^rust \(/i,        name: 'Rust' },
  php:   { match: /^php \(/i,         name: 'PHP' },
  ruby:  { match: /^ruby \(/i,        name: 'Ruby' },
  kotlin:{ match: /^kotlin \(/i,      name: 'Kotlin' },
  typescript:{ match: /^typescript \(/i, name: 'TypeScript' }
};

const OUT_CAP = 20000; // characters of output sent back
const inFlight = new Set();

function dayStartISO(){
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function tierFor(profile){
  if (profile && profile.is_admin) return 'ultra';
  const p = profile && profile.plan;
  if (p === 'ultra' || p === 'studio') return 'ultra'; // "studio" is the old name for the top plan
  if (p === 'pro') return 'pro';
  return 'free';
}

function b64(s){ return Buffer.from(String(s == null ? '' : s), 'utf8').toString('base64'); }
function unb64(s){
  if (s == null) return '';
  try { return Buffer.from(String(s), 'base64').toString('utf8'); } catch (e){ return ''; }
}
function cap(s){
  s = String(s || '');
  return s.length > OUT_CAP ? s.slice(0, OUT_CAP) + '\n… output cut (too long)' : s;
}

function runnerHeaders(){
  const h = { 'Content-Type': 'application/json' };
  if (RUNNER_KEY) h[RUNNER_KEY_HEADER] = RUNNER_KEY;
  if (RUNNER_HOST) h['X-RapidAPI-Host'] = RUNNER_HOST;
  return h;
}

async function runnerFetch(path, opts, timeoutMs){
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 30000);
  try {
    return await fetch(RUNNER_URL + path, Object.assign({ signal: ctl.signal }, opts || {}));
  } finally { clearTimeout(t); }
}

// Language ids differ between runner versions, so we look them up by name once and remember them.
let langCache = { at: 0, ids: null };
async function languageId(lang){
  if (process.env.RUN_LANG_IDS){
    try { const o = JSON.parse(process.env.RUN_LANG_IDS); if (o[lang]) return o[lang]; } catch (e){}
  }
  if (!langCache.ids || Date.now() - langCache.at > 6 * 3600 * 1000){
    const r = await runnerFetch('/languages', { headers: runnerHeaders() }, 15000);
    if (!r.ok) throw new Error('languages ' + r.status);
    const list = await r.json();
    const ids = {};
    Object.keys(LANGS).forEach(k => {
      const found = list.filter(l => LANGS[k].match.test(String(l.name || '')));
      if (found.length) ids[k] = found.reduce((a, b) => (b.id > a.id ? b : a)).id; // newest = highest id
    });
    langCache = { at: Date.now(), ids };
  }
  return langCache.ids[lang] || null;
}

function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }

// Returns { kind, stdout, stderr, compile, timeMs } or throws for runner/network trouble.
async function execute(lang, source, stdin, tier){
  const id = await languageId(lang);
  if (!id) { const e = new Error('no_language'); e.code = 'no_language'; throw e; }

  const body = {
    language_id: id,
    source_code: b64(source),
    stdin: b64(stdin),
    cpu_time_limit: tier.cpuSeconds,
    wall_time_limit: Math.min(tier.cpuSeconds * 2, 30),
    memory_limit: tier.memoryMB * 1000,
    enable_network: false
  };
  const qs = '?base64_encoded=true&fields=*';
  let r = await runnerFetch('/submissions' + qs + '&wait=true', { method: 'POST', headers: runnerHeaders(), body: JSON.stringify(body) }, 40000);
  if (r.status === 400){
    // some runners switch "wait" off; then we create it and poll
    r = await runnerFetch('/submissions' + qs, { method: 'POST', headers: runnerHeaders(), body: JSON.stringify(body) }, 15000);
  }
  if (r.status === 429){ const e = new Error('runner_busy'); e.code = 'runner_busy'; throw e; }
  if (!r.ok){ const e = new Error('runner_http_' + r.status); e.code = 'runner_down'; throw e; }
  let j = await r.json();

  // still queued or running? poll for up to ~25 seconds
  let tries = 0;
  const token = j && j.token;
  while (token && j && (!j.status || j.status.id <= 2) && tries < 36){
    await sleep(700); tries++;
    const p = await runnerFetch('/submissions/' + encodeURIComponent(token) + qs, { headers: runnerHeaders() }, 15000);
    if (!p.ok){ const e = new Error('runner_http_' + p.status); e.code = 'runner_down'; throw e; }
    j = await p.json();
  }
  if (!j || !j.status || j.status.id <= 2){ const e = new Error('runner_timeout'); e.code = 'runner_down'; throw e; }

  const sid = j.status.id;
  if (sid === 13 || sid === 14){ const e = new Error('runner_internal'); e.code = 'runner_down'; throw e; }

  const out = {
    stdout: cap(unb64(j.stdout)),
    stderr: cap(unb64(j.stderr)),
    compile: cap(unb64(j.compile_output)),
    message: cap(unb64(j.message)),
    timeMs: j.time != null ? Math.round(parseFloat(j.time) * 1000) : null
  };
  if (sid === 6) out.kind = 'compile_error';
  else if (sid === 5) out.kind = 'timeout';
  else if (sid >= 7 && sid <= 12) out.kind = (j.message && /memory/i.test(unb64(j.message))) ? 'memory' : 'runtime_error';
  else out.kind = 'ok';
  return out;
}

module.exports = function mountRun(app, db){

  async function authUser(req){
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
    if (!m) return null;
    try {
      const { data, error } = await db.auth.getUser(m[1]);
      if (error || !data || !data.user) return null;
      return data.user;
    } catch (e){ return null; }
  }

  async function userTier(userId){
    const { data } = await db.from('profiles').select('plan, is_admin').eq('id', userId).maybeSingle();
    const key = tierFor(data);
    return { key, tier: TIERS[key] };
  }

  async function usageOf(userId, tier){
    const { data } = await db.from('code_runs').select('created_at')
      .eq('user_id', userId).gte('created_at', dayStartISO())
      .order('created_at', { ascending: false }).limit(tier.perDay + 1);
    const rows = data || [];
    const minuteAgo = Date.now() - 60 * 1000;
    return {
      today: rows.length,
      lastMinute: rows.filter(r => new Date(r.created_at).getTime() > minuteAgo).length
    };
  }

  let globalCache = { at: 0, n: 0 };
  async function globalToday(){
    if (Date.now() - globalCache.at < 15000) return globalCache.n;
    const { count } = await db.from('code_runs').select('id', { count: 'exact', head: true }).gte('created_at', dayStartISO());
    globalCache = { at: Date.now(), n: count || 0 };
    return globalCache.n;
  }

  // ---------- how many runs have I used? ----------
  app.get('/api/run/usage', async (req, res) => {
    try {
      const user = await authUser(req);
      if (!user) return res.status(401).json({ error: 'Please sign in again.' });
      const { key, tier } = await userTier(user.id);
      const u = await usageOf(user.id, tier);
      res.json({ ok: true, plan: key, label: tier.label, used: u.today, limit: tier.perDay, perMinute: tier.perMinute });
    } catch (e){
      console.error('run usage:', e);
      res.status(500).json({ error: 'Server error' });
    }
  });

  // ---------- run code ----------
  app.post('/api/run', async (req, res) => {
    let userId = null, reserved = null, countedOk = false, held = false;
    try {
      const user = await authUser(req);
      if (!user) return res.status(401).json({ error: 'Please sign in again.' });
      userId = user.id;

      const { language, code, stdin } = req.body || {};
      if (!LANGS[language]) return res.status(400).json({ error: 'That language cannot run on the server.' });
      if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'There is no code to run.' });

      // claim the user's single run slot right now (no await in between, so two quick taps cannot both pass)
      if (inFlight.has(userId)) return res.status(429).json({ error: 'Your last run is still going. Wait for it to finish.', reason: 'busy' });
      inFlight.add(userId); held = true;

      const { key, tier } = await userTier(userId);
      const codeKB = Buffer.byteLength(code, 'utf8') / 1024;
      const stdinStr = typeof stdin === 'string' ? stdin : '';
      if (codeKB > tier.maxSourceKB){
        return res.status(413).json({ error: `Your ${tier.label} plan runs code up to ${tier.maxSourceKB} KB. This is ${Math.ceil(codeKB)} KB.`, upgrade: key !== 'ultra', reason: 'size' });
      }
      if (Buffer.byteLength(stdinStr, 'utf8') / 1024 > tier.maxStdinKB){
        return res.status(413).json({ error: `Input is too long for the ${tier.label} plan.`, reason: 'size' });
      }

      const u = await usageOf(userId, tier);
      if (u.today >= tier.perDay){
        return res.status(402).json({
          error: `${tier.label} plan includes ${tier.perDay} server runs a day. They reset at midnight UTC (2:00 AM in Zimbabwe).`,
          upgrade: key !== 'ultra', reason: 'daily', used: u.today, limit: tier.perDay, plan: key, label: tier.label
        });
      }
      if (u.lastMinute >= tier.perMinute){
        return res.status(429).json({ error: `Slow down a little. ${tier.label} allows ${tier.perMinute} runs a minute.`, reason: 'minute', used: u.today, limit: tier.perDay, plan: key, label: tier.label });
      }
      if (await globalToday() >= GLOBAL_DAILY_CAP){
        return res.status(503).json({ error: 'The code runner is very busy today. Try again tomorrow.', reason: 'global' });
      }

      const t0 = Date.now();

      // reserve a slot first so quick double-taps cannot sneak past the limit
      const ins = await db.from('code_runs').insert({ user_id: userId, language, status: 'started' }).select('id').single();
      if (ins.error){ console.error('code_runs insert:', ins.error); return res.status(500).json({ error: 'Server error' }); }
      reserved = ins.data.id;
      globalCache.n++;

      let out;
      try {
        out = await execute(language, code, stdinStr, tier);
        countedOk = true;
      } catch (e){
        // runner trouble is not the user's fault: give the run back
        await db.from('code_runs').delete().eq('id', reserved);
        reserved = null; globalCache.n = Math.max(0, globalCache.n - 1);
        console.error('runner error:', e && e.message);
        if (e && e.code === 'no_language') return res.status(503).json({ error: LANGS[language].name + ' is not available on the code runner right now.' });
        if (e && e.code === 'runner_busy') return res.status(503).json({ error: 'The code runner is busy. Try again in a minute.' });
        return res.status(503).json({ error: 'The code runner did not answer. Try again in a moment.' });
      }

      await db.from('code_runs').update({ status: out.kind, ms: Date.now() - t0 }).eq('id', reserved);

      res.json({
        ok: true,
        kind: out.kind,
        stdout: out.stdout, stderr: out.stderr, compile: out.compile, message: out.message,
        timeMs: out.timeMs,
        plan: key, label: tier.label, used: u.today + 1, limit: tier.perDay
      });
    } catch (e){
      console.error('run error:', e);
      if (reserved && !countedOk){ try { await db.from('code_runs').delete().eq('id', reserved); } catch (x){} }
      if (!res.headersSent) res.status(500).json({ error: 'Server error' });
    } finally {
      if (held) inFlight.delete(userId);
    }
  });
};

module.exports.TIERS = TIERS;
module.exports.tierFor = tierFor;
