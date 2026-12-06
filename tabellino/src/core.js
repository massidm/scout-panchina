/* Tabellino da .dvw — calcolo puro (node + browser) */
const TAB = (() => {
  const SECTION = /^\[3([A-Z\-]+)\]\s*$/;
  function sections(text) {
    const sec = {}; let cur = null;
    for (const l of text.replace(/\r/g, '').split('\n')) {
      const m = l.match(SECTION);
      if (m) { cur = m[1]; sec[cur] = []; continue; }
      if (cur && l.trim() !== '') sec[cur].push(l);
    }
    return sec;
  }
  const players = arr => (arr || []).map(l => {
    const f = l.split(';');
    return { num: parseInt(f[1], 10), surname: (f[9] || '').trim(), name: (f[10] || '').trim(),
      libero: (f[12] || '').trim().toUpperCase() === 'L', role: parseInt(f[13], 10) || 0,
      start: [f[3], f[4], f[5], f[6], f[7]].map(x => (x || '').trim()) };
  }).filter(p => !isNaN(p.num));

  function blank() {
    return { pts: 0, bp: 0, err: 0,
      sv: { tot: 0, err: 0, pt: 0 }, rc: { tot: 0, err: 0, pos: 0, prf: 0 },
      at: { tot: 0, err: 0, mur: 0, pt: 0 }, bk: 0, errs: {} };
  }

  function compute(text) {
    const sec = sections(text);
    const teams = (sec.TEAMS || []).slice(0, 2).map(l => { const f = l.split(';'); return { code: f[0].trim(), name: (f[1] || '').trim(), sets: parseInt(f[2], 10) || 0, coach: (f[3] || '').trim(), assistant: (f[4] || '').trim() }; });
    const m0 = ((sec.MATCH || [])[0] || '').split(';');
    const more = ((sec.MORE || [])[0] || '').split(';');
    const match = { date: m0[0] || '', time: m0[1] || '', season: m0[2] || '', league: m0[3] || '', phase: m0[4] || '', day: m0[6] || '', number: m0[7] || '', city: more[3] || '', hall: more[4] || '', scout: more[5] || '' };
    const setRows = (sec.SET || []).map(l => l.split(';')).filter(f => /true/i.test(f[0]) && (f[4] || '').trim());
    const sets = setRows.map(f => ({ partials: [f[1], f[2], f[3]].map(s => (s || '').replace(/\s/g, '')), final: f[4].replace(/\s/g, ''), dur: parseInt(f[5], 10) || 0 }));
    const T = { '*': 0, a: 1 };
    const pl = [players(sec['PLAYERS-H']), players(sec['PLAYERS-V'])];
    const st = [{}, {}];               // stats per player number
    pl.forEach((arr, t) => arr.forEach(p => { st[t][p.num] = blank(); }));
    const nset = sets.length;
    const mk = () => ({ ace: 0, att: 0, mu: 0, oe: 0, sv: { tot: 0, err: 0, pt: 0 }, rc: { tot: 0, err: 0, pos: 0, prf: 0 }, at: { tot: 0, err: 0, mur: 0, pt: 0 }, bk: 0, won: 0 });
    const bySet = [[], []]; for (let s = 0; s < 5; s++) { bySet[0].push(mk()); bySet[1].push(mk()); }
    const ph = () => ({ tot: 0, err: 0, mur: 0, pt: 0 });
    const phase = [{ pos: ph(), neg: ph(), ctr: ph(), other: ph() }, { pos: ph(), neg: ph(), ctr: ph(), other: ph() }];
    const phaseBySet = [[], []]; for (let s = 0; s < 5; s++) for (let t = 0; t < 2; t++) phaseBySet[t].push({ pos: ph(), neg: ph(), ctr: ph(), other: ph() });
    const rot = [{}, {}]; for (let t = 0; t < 2; t++) for (let r = 1; r <= 6; r++) rot[t][r] = { won: 0, lost: 0, srv: 0, srvWon: 0, rec: 0, recWon: 0 };
    const team = [{ serves: 0, bpPts: 0, recRallies: 0, cpPts: 0, cpPtsAll: 0, rallies: 0 }, { serves: 0, bpPts: 0, recRallies: 0, cpPts: 0, cpPtsAll: 0, rallies: 0 }];
    const ins = [{}, {}];               // who entered from bench, per set
    let rally = null; const warn = []; const setters = [[], []];
    const newRally = () => ({ server: null, recQ: null, pending: null, acts: [] });
    rally = newRally();
    const get = (t, n) => (st[t][n] || (st[t][n] = blank()));
    const addErr = (s, k) => { s.errs[k] = (s.errs[k] || 0) + 1; };
    for (const line of (sec.SCOUT || [])) {
      const f = line.split(';');
      const c = (f[0] || '').trim();
      const set = parseInt(f[8], 10) || 1;
      const si = set - 1;
      { const ms = c.match(/^([*a])P(\d\d)>LUp/); if (ms) { setters[T[ms[1]]][set - 1] = parseInt(ms[2], 10); continue; } }
      if (/^[*a]c\d+:\d+/.test(c)) { const t = T[c[0]]; const m = c.match(/c(\d+):(\d+)/); (ins[t][set] = ins[t][set] || new Set()).add(parseInt(m[2], 10)); continue; }
      if (/^[*a]p\d+:\d+/.test(c)) {
        const w = T[c[0]], l = 1 - w;
        const sv = rally.server;
        const rotOf = t => parseInt(f[9 + t], 10);
        for (let t = 0; t < 2; t++) {
          const r = rotOf(t); if (!rot[t][r]) continue;
          if (t === w) rot[t][r].won++; else rot[t][r].lost++;
          if (sv !== null) { if (sv === t) { rot[t][r].srv++; if (w === t) rot[t][r].srvWon++; } else { rot[t][r].rec++; if (w === t) rot[t][r].recWon++; } }
        }
        bySet[w][si].won++;
        if (sv !== null) {
          if (sv === w) team[w].bpPts++;
          else {
            team[w].cpPtsAll++;
            // sideout won with a reception made (not on serve error)
            if (rally.recQ && rally.recQ !== '=') team[w].cpPts++;
          }
        }
        // DataVolley credits every scoring action (S#, A#, B#) to the player, whoever the point line names
        for (const a of rally.acts.filter(a => a.point)) {
          const s = get(a.t, a.n); s.pts++; if (sv === a.t) s.bp++;
          const b = bySet[a.t][si];
          if (a.k === 'S') b.ace++; else if (a.k === 'A') b.att++; else if (a.k === 'B') b.mu++;
          if (a.t !== w) warn.push({ set, score: c.slice(2), t: a.t, n: a.n, k: a.k, text: `${a.t === 0 ? 'casa' : 'ospiti'} n.${a.n} ${({ S: 'ace', A: 'attacco punto', B: 'muro punto' })[a.k]}, ma il punto è assegnato all'altra squadra` });
        }
        rally = newRally();
        continue;
      }
      const m = c.match(/^([*a])(\d\d)([SREABDF])([A-Z]?)([#+!\-\/=])(.*)$/);
      if (!m) continue;
      const t = T[m[1]], n = parseInt(m[2], 10), k = m[3], q = m[5];
      const s = get(t, n), b = bySet[t][si];
      const act = { t, n, k, q, point: false };
      if (rally.pending !== null && rally.pending !== t && k !== 'B') rally.pending = null; // opponent touched (block excluded)
      switch (k) {
        case 'S':
          rally.server = t; team[t].serves++; s.sv.tot++; b.sv.tot++;
          if (q === '#') { s.sv.pt++; b.sv.pt++; act.point = true; }
          if (q === '=') { s.sv.err++; b.sv.err++; addErr(s, 'S='); }
          break;
        case 'R':
          rally.recQ = q; rally.pending = t; team[t].recRallies++;
          s.rc.tot++; b.rc.tot++;
          if (q === '#' || q === '+') { s.rc.pos++; b.rc.pos++; }
          if (q === '#') { s.rc.prf++; b.rc.prf++; }
          if (q === '=') { s.rc.err++; b.rc.err++; addErr(s, 'R='); }
          break;
        case 'A': {
          let p = 'ctr';
          if (rally.pending === t) { p = (rally.recQ === '#' || rally.recQ === '+') ? 'pos' : (rally.recQ === '-' || rally.recQ === '!') ? 'neg' : 'other'; rally.pending = null; }
          act.phase = p; act.flag = (f[2] || '').trim();
          for (const o of [s.at, b.at, phase[t][p], phaseBySet[t][si][p]]) {
            o.tot++; if (q === '#') o.pt++; if (q === '=') o.err++; if (q === '/') o.mur++;
          }
          if (q === '#') act.point = true;
          if (q === '=') addErr(s, 'A='); if (q === '/') addErr(s, 'A/');
          break;
        }
        case 'B':
          if (q === '#') { s.bk++; b.bk++; act.point = true; }
          if (q === '=') addErr(s, 'B=');
          if (q === '/') addErr(s, 'B/');
          break;
        default:
          if (q === '=') addErr(s, k + '=');
      }
      rally.acts.push(act);
    }
    // opponent errors = points won not by an own scoring action
    bySet.forEach(arr => arr.forEach(b => { b.oe = b.won - b.ace - b.att - b.mu; }));
    return { warn, setters, match, teams, sets, players: pl, stats: st, bySet: bySet.map(a => a.slice(0, nset)), phase, phaseBySet: phaseBySet.map(a => a.slice(0, nset)), rot, team, ins };
  }
  const eff = o => o.tot ? (o.pt - o.err - o.mur) / o.tot : null;
  return { compute, eff, sections };
})();
if (typeof module !== 'undefined') module.exports = TAB;
