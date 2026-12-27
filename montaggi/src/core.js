/* Montaggi: dal .dvw all'elenco delle clip (puro, senza DOM né video). Usa DVW.parse / DVW.code del foglio gara. */
const MONT = (() => {
  // Nome del file video collegato in DataVolley ("Camera0=\\Mac\...\partita.MP4")
  function videoName(text) {
    const m = text.match(/^Camera\d+=(.+)$/m);
    return m ? m[1].trim().split(/[\\/]/).pop() : '';
  }
  const norm = s => (s || '').normalize('NFC').toLowerCase();
  const pad = n => String(n).padStart(2, '0');

  // Un file .dvw -> partita con tutti i tocchi; t = secondo del video
  function match(text, fileName) {
    const p = DVW.parse(text);
    const touches = [];
    let noTime = 0;
    for (const r of p.rows) {
      const c = DVW.code(r[0]);
      if (!c || c.num === null) continue;
      const v = (r[12] || '').trim();
      if (!/^\d+$/.test(v)) { noTime++; continue; }
      touches.push({ team: c.team, num: c.num, skill: c.skill, type: c.type, ev: c.ev, combo: c.combo.length === 2 ? c.combo : '', set: parseInt(r[8], 10) || 0, t: +v });
    }
    return { fileName, teams: p.teams, players: p.players, combos: p.combos, date: p.date, video: videoName(text), touches, noTime };
  }

  // Squadre presenti, prima quelle che compaiono in più partite (di solito l'avversario da studiare)
  function teams(matches) {
    const m = new Map();
    for (const g of matches) for (const t of g.teams) m.set(t.name, (m.get(t.name) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  }
  function sideOf(g, name) { const i = g.teams.findIndex(t => t.name === name); return i < 0 ? null : i ? 'a' : '*'; }

  /* Preset "studio avversario": un montaggio per attaccante e combinazione, uno per battitore, uno per il loro muro.
     opt.timing  = { A:[prima,dopo], S:[..], muro:[..] } in secondi
     opt.shift   = { nomeFileDvw: secondi } correzione per partita
     opt.joinHigh= sotto questo numero di palle alte V5 finisce nel montaggio di X5 (0 = mai)
     opt.recEv   = «Muro»: come si muove il loro muro quando gli avversari ricevono così (di norma solo #);
                   la clip è sul primo attacco dopo quella ricezione. Non sono i tocchi di muro dello scout.
     Torna { jobs, skipped }: skipped = attacchi senza combinazione, che non entrano in nessun montaggio. */
  function studio(matches, team, opt) {
    const by = new Map(); let skipped = 0;
    const put = (key, folder, order, clip) => { if (!by.has(key)) by.set(key, { name: key, folder, order, clips: [] }); by.get(key).clips.push(clip); };
    matches.forEach((g, gi) => {
      const side = sideOf(g, team); if (!side) return;
      const shift = (opt.shift && opt.shift[g.fileName]) || 0;
      for (const x of g.touches) {
        if (x.team !== side || !opt.timing[x.skill]) continue;
        const [b, a] = opt.timing[x.skill], t = x.t + shift;
        const clip = { game: gi, t: x.t, start: Math.max(0, t - b), end: Math.max(0, t - b) + b + a, num: x.num, combo: x.combo, ev: x.ev, set: x.set };
        if (x.skill === 'A') { if (x.combo) put(`A${pad(x.num)} - ${x.combo}`, 'Attaccanti', 0, clip); else skipped++; }
        else if (x.skill === 'S') put(`B${pad(x.num)}`, 'Battute', 1, clip);
      }
      if (opt.timing.muro) g.touches.forEach((r, i) => {
        if (r.team === side || r.skill !== 'R' || !opt.recEv.includes(r.ev)) return;
        // primo attacco della squadra che riceve, prima di un tocco della squadra studiata o di una nuova battuta
        for (const x of g.touches.slice(i + 1)) {
          if (x.team === side || x.skill === 'S') return;
          if (x.skill !== 'A') continue;
          const [b, a] = opt.timing.muro, st = Math.max(0, x.t + shift - b);
          put('Muro', '', 2, { game: gi, t: x.t, start: st, end: st + b + a, num: x.num, combo: x.combo, ev: x.ev, set: x.set }); return;
        }
      });
    });
    if (opt.joinHigh > 0) for (const [k, j] of [...by]) {
      const m = k.match(/^(A\d\d - )V(.)$/); if (!m || j.clips.length >= opt.joinHigh) continue;
      const fast = by.get(m[1] + 'X' + m[2]); if (!fast) continue;
      fast.clips.push(...j.clips); by.delete(k);
    }
    const jobs = [...by.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    for (const j of jobs) j.clips.sort((a, b) => a.game - b.game || a.t - b.t);
    return { jobs, skipped };
  }
  return { match, teams, sideOf, studio, videoName, norm };
})();
if (typeof module !== 'undefined') module.exports = MONT;
