/* Montaggi: dal .dvw all'elenco delle clip (puro, senza DOM né video). Usa DVW.parse / DVW.code del foglio gara.
   Nelle ricerche «*» è sempre la squadra scelta e «a» sono i suoi avversari, qualunque sia il lato nel .dvw. */
const MONT = (() => {
  // Nome del file video collegato in DataVolley ("Camera0=\\Mac\...\partita.MP4")
  function videoName(text) {
    const m = text.match(/^Camera\d+=(.+)$/m);
    return m ? m[1].trim().split(/[\\/]/).pop() : '';
  }
  const norm = s => (s || '').normalize('NFC').toLowerCase();
  const pad = n => String(n).padStart(2, '0');
  const EVS = '#+!-/=';

  // Un file .dvw -> partita con tutti i tocchi; t = secondo del video
  function match(text, fileName) {
    const p = DVW.parse(text);
    const touches = [], seen = {};
    let noTime = 0;
    for (const r of p.rows) {
      const c = DVW.code(r[0]);
      if (!c || c.num === null) continue;
      const v = (r[12] || '').trim();
      if (!/^\d+$/.test(v)) { noTime++; continue; }
      // id legato al codice originale e al secondo, non alla riga: resta valido se nel .dvw si aggiungono altre righe
      const base = `${fileName}|${v}|${r[0]}`; seen[base] = (seen[base] || 0) + 1;
      touches.push({ id: seen[base] > 1 ? `${base}|${seen[base]}` : base, raw: r[0], team: c.team, num: c.num, skill: c.skill, type: c.type, ev: c.ev,
        combo: c.combo.length === 2 ? c.combo : '', set: parseInt(r[8], 10) || 0, t: +v });
    }
    return { fileName, teams: p.teams, players: p.players, combos: p.combos, calls: p.calls, date: p.date, video: videoName(text), touches, noTime };
  }

  // Correzioni fatte nella revisione: { id: { num, combo, ev } }. Gli originali non cambiano.
  const applyEdits = (matches, edits) => matches.map(g => ({ ...g, touches: g.touches.map(t => (edits[t.id] ? { ...t, ...edits[t.id], edited: true } : t)) }));

  // Squadre presenti, prima quelle che compaiono in più partite (di solito l'avversario da studiare)
  function teams(matches) {
    const m = new Map();
    for (const g of matches) for (const t of g.teams) m.set(t.name, (m.get(t.name) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  }
  function sideOf(g, name) { const i = g.teams.findIndex(t => t.name === name); return i < 0 ? null : i ? 'a' : '*'; }

  // Primo attacco della squadra che ha il pallone dopo il tocco i (prima di un tocco avversario o di una nuova battuta)
  function nextAttack(touches, i) {
    const team = touches[i].team;
    for (let k = i + 1; k < touches.length; k++) {
      const x = touches[k];
      if (x.team !== team || x.skill === 'S') return null;
      if (x.skill === 'A') return x;
    }
    return null;
  }

  /* La clip di un tocco. Il secondo di alzata e ricezione dipende da come è stato sincronizzato lo scout (in alcuni file è
     quello della battuta), quindi l'alzata e la ricezione avversaria si agganciano all'attacco che segue.
     timing = { A:[prima,dopo], S:[..], muro:[..] }: A anche per alzata, difesa e free ball; S anche per la nostra ricezione;
     muro per la ricezione avversaria (come si muove il muro della squadra scelta) e per i tocchi di muro. */
  function clipOf(g, gi, i, side, opt) {
    const x = g.touches[i], opp = x.team !== side;
    let at = x, tm = opt.timing.A;
    if (x.skill === 'S') tm = opt.timing.S;
    else if (x.skill === 'B') tm = opt.timing.muro;
    else if (x.skill === 'R' && !opp) tm = opt.timing.S;
    else if (x.skill === 'R' || x.skill === 'E') { at = nextAttack(g.touches, i) || x; if (x.skill === 'R') tm = opt.timing.muro; }
    const tr = (opt.trims && opt.trims[x.id]) || [0, 0], t = at.t + ((opt.shift && opt.shift[g.fileName]) || 0);
    const start = Math.max(0, t - tm[0] - tr[0]), end = Math.max(start + 0.5, t + tm[1] + tr[1]);
    return { id: x.id, game: gi, t: x.t, start, end, num: x.num, skill: x.skill, combo: x.combo, ev: x.ev, set: x.set, opp, edited: !!x.edited, linked: at !== x };
  }

  /* Ricerca libera: "*05A X5 V5", "*10 K1 K7", "aR#", "*S=", "*05A#+". Parti facoltative, nell'ordine:
     squadra, numero, fondamentale, tipo, valutazioni, poi una o più combinazioni o chiamate. */
  function parseQuery(q, known) {
    const tok = (q || '').trim().split(/[\s,;]+/).filter(Boolean);
    if (!tok.length) return null;
    let head = tok[0]; const combos = [];
    for (const w of tok.slice(1)) {
      const u = w.toUpperCase();
      if (/^[A-Z][A-Z0-9]$/.test(u) && (/^\w*\d$/.test(u) || !known || known.has(u) || /[SREABDF]/.test(head.slice(1)))) combos.push(u); else head += w;
    }
    const m = head.match(/^([*a])?(\d{1,2})?(.*)$/);
    const rest = m[3].toUpperCase().match(/^([SREABDF](?![A-Z0-9]?$)|[SREABDF](?=[HMQTUNO]?[#+!\-/=]*$))?([HMQTUNO](?=[#+!\-/=]|$|[A-Z][A-Z0-9]$))?([#+!\-/=]*)([A-Z][A-Z0-9])?$/);
    if (!rest) return { error: `Non capisco «${m[3]}»` };
    if (rest[4]) combos.push(rest[4]);
    return { opp: m[1] === 'a', num: m[2] ? String(parseInt(m[2], 10)) : '', skill: rest[1] || '', type: rest[2] || '', evs: rest[3] || '', combos };
  }
  function search(matches, team, q, opt) {
    const known = new Set(matches.flatMap(g => [...Object.keys(g.combos), ...Object.keys(g.calls || {})]));
    const f = typeof q === 'string' ? parseQuery(q, known) : q;
    if (!f || f.error) return { error: f ? f.error : '', clips: [] };
    const clips = [];
    matches.forEach((g, gi) => {
      const side = sideOf(g, team); if (!side) return;
      g.touches.forEach((x, i) => {
        if ((x.team !== side) !== f.opp) return;
        if (f.num && x.num !== f.num || f.skill && x.skill !== f.skill || f.type && x.type !== f.type) return;
        if (f.evs && !f.evs.includes(x.ev) || f.combos.length && !f.combos.includes(x.combo)) return;
        clips.push(clipOf(g, gi, i, side, opt));
      });
    });
    return { clips };
  }

  /* Preset "studio avversario": un montaggio per attaccante e combinazione, uno per battitore, uno per il loro muro
     (quando gli avversari ricevono con una valutazione di opt.recEv), più le ricerche salvate opt.saved = [{ name, q }].
     opt.shift = { nomeFileDvw: secondi }, opt.trims = { id: [secondi in più prima, dopo] },
     opt.removed = { "nome montaggio": { id: true } }: clip tolte, restano in elenco con off = true.
     opt.joinHigh = sotto questo numero di palle alte V5 finisce nel montaggio di X5 (0 = mai). */
  const NOCODE = 'Attacchi senza combinazione';
  function studio(matches, team, opt) {
    const by = new Map();
    const put = (key, folder, order, clip) => { if (!by.has(key)) by.set(key, { name: key, folder, order, clips: [] }); by.get(key).clips.push(clip); };
    for (const c of search(matches, team, '*A', opt).clips) c.combo ? put(`A${pad(c.num)} - ${c.combo}`, 'Attaccanti', 0, c) : put(NOCODE, '', 4, c);
    for (const c of search(matches, team, '*S', opt).clips) put(`B${pad(c.num)}`, 'Battute', 1, c);
    if (opt.recEv.length) for (const c of search(matches, team, 'aR' + opt.recEv.join(''), opt).clips) if (c.linked) put('Muro', '', 2, c);
    if (opt.joinHigh > 0) for (const [k, j] of [...by]) {
      const m = k.match(/^(A\d\d - )V(.)$/); if (!m || j.clips.length >= opt.joinHigh) continue;
      const fast = by.get(m[1] + 'X' + m[2]); if (!fast) continue;
      fast.clips.push(...j.clips); by.delete(k);
    }
    for (const s of opt.saved || []) { const r = search(matches, team, s.q, opt); if (r.clips.length) by.set(s.name, { name: s.name, folder: '', order: 3, q: s.q, clips: r.clips }); }
    const jobs = [...by.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    for (const j of jobs) {
      j.clips.sort((a, b) => a.game - b.game || a.t - b.t);
      const rm = (opt.removed && opt.removed[j.name]) || {};
      for (const c of j.clips) c.off = !!rm[c.id];
    }
    return jobs;
  }
  return { match, applyEdits, teams, sideOf, parseQuery, search, studio, norm, EVS, NOCODE };
})();
if (typeof module !== 'undefined') module.exports = MONT;
