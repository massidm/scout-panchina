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

  // Un file .dvw -> partita con tutti i tocchi; t = secondo del video
  function match(text, fileName) {
    const p = DVW.parse(text);
    // lato dell'alzata per ogni combinazione (F, B, C, P, S): serve per correggere l'alzata insieme all'attacco
    const sides = {}, sec = text.replace(/\r/g, '').split('[3ATTACKCOMBINATION]\n')[1];
    for (const l of (sec ? sec.split('\n[3')[0] : '').split('\n')) { const f = l.split(';'); if (f[0] && f[8]) sides[f[0].trim()] = f[8].trim(); }
    const touches = [], seen = {};
    let noTime = 0;
    // punti: ogni riga "*p12:10" chiude uno scambio
    const rallies = [{ score: '', win: '' }];
    p.rows.forEach((r, row) => {
      const pt = r[0].match(/^([*a])p(\d+):(\d+)/);
      if (pt) { Object.assign(rallies[rallies.length - 1], { score: `${+pt[2]}-${+pt[3]}`, win: pt[1] }); rallies.push({ score: '', win: '' }); return; }
      const c = DVW.code(r[0]);
      if (!c || c.num === null) return;
      const v = (r[12] || '').trim();
      if (!/^\d+$/.test(v)) { noTime++; return; }
      // id legato al codice originale e al secondo, non alla riga: resta valido se nel .dvw si aggiungono altre righe
      const base = `${fileName}|${v}|${r[0]}`; seen[base] = (seen[base] || 0) + 1;
      touches.push({ rally: rallies.length - 1, id: seen[base] > 1 ? `${base}|${seen[base]}` : base, row, raw: r[0], team: c.team, num: c.num, skill: c.skill, type: c.type, ev: c.ev,
        combo: c.combo.length === 2 ? c.combo : '', set: parseInt(r[8], 10) || 0, sp: { '*': (r[9] || '').trim(), a: (r[10] || '').trim() }, t: +v });
    });
    return { fileName, teams: p.teams, players: p.players, combos: Object.fromEntries(Object.entries(p.combos).map(([k, v]) => [k, { ...v, side: sides[k] || '' }])), calls: p.calls, date: p.date, video: videoName(text), touches, rallies, noTime };
  }

  /* Corregge un tocco nel .dvw. bin = il file come stringa binaria (un carattere per byte): cambiano solo i codici toccati e
     la data di modifica, tutto il resto resta uguale byte per byte.
     change = { num, combo } oppure { undo: [{ d, from, to }] } (torna ai codici di prima).
     Come la «modifica automatica dei codici composti» di DataVolley: se cambia la combinazione cambiano tipo e zona di partenza
     dell'attacco e, solo dove erano coerenti con il codice vecchio, l'alzata prima e il muro o la difesa dopo.
     Torna { bin, changes: [{ d, from, to }] } con d = distanza in righe dal tocco. */
  function rewrite(bin, game, id, change, now) {
    const x = game.touches.find(t => t.id === id); if (!x) throw new Error('il tocco non c’è più nello scout: riapri la cartella');
    const lines = bin.split('\n'), at = []; let inScout = false;
    lines.forEach((l, i) => { const c = l.replace(/\r/g, ''); if (/^\[3[A-Z\-]+\]\s*$/.test(c)) inScout = /^\[3SCOUT\]/.test(c); else if (inScout && c.trim() !== '') at.push(i); });
    const get = r => (at[r] === undefined ? null : lines[at[r]].split(';')[0]);
    if (get(x.row) !== x.raw) throw new Error('lo scout è cambiato: riapri la cartella');
    const changes = [];
    const set = (r, to) => { const from = get(r); if (from === to) return; const l = lines[at[r]]; lines[at[r]] = to + l.slice(from.length); changes.push({ d: r - x.row, from, to }); };
    const put = (c, i, v) => { c = c.padEnd(i, '~'); return c.slice(0, i) + v + c.slice(i + v.length); };
    if (change.undo) {
      for (const u of change.undo) if (get(x.row + u.d) !== u.to) throw new Error('le righe vicine sono cambiate: non posso tornare all’originale');
      for (const u of change.undo) set(x.row + u.d, u.from);
    } else {
      let c = x.raw;
      if (change.num !== undefined && change.num !== x.num) c = put(c, 1, pad(change.num));
      if (change.combo !== undefined && change.combo !== x.combo) {
        const co = change.combo;
        if (x.skill === 'E') { if (!game.calls[co]) throw new Error(`${co} non è fra le chiamate di questo scout`); c = put(c, 6, co); }
        else if (x.skill === 'A') {
          const nw = game.combos[co], old = game.combos[x.combo] || {};
          if (!nw) throw new Error(`${co} non è fra le combinazioni di questo scout`);
          c = put(c, 6, co); if (nw.tempo) c = put(c, 4, nw.tempo); if (/^\d$/.test(nw.zone || '')) c = put(c, 9, nw.zone);
          const was = { tempo: x.raw[4], zone: x.raw[9] };
          const type = (r, k) => (nw.tempo && k[4] === was.tempo ? put(k, 4, nw.tempo) : k);
          const p = get(x.row - 1);
          if (p && p[0] === x.team && /^.(\d\d|\$\$)E/.test(p)) { let k = type(x.row - 1, p); if (old.side && nw.side && k[8] === old.side) k = put(k, 8, nw.side); set(x.row - 1, k); }
          for (let r = x.row + 1; r <= x.row + 3; r++) {
            const q = get(r); if (!q || q[0] === x.team || !/^[*a](\d\d|\$\$)[BD]/.test(q)) break;
            let k = type(r, q); if (q[3] === 'D' && was.zone && k[9] === was.zone && nw.zone) k = put(k, 9, nw.zone);
            set(r, k); if (q[3] === 'D') break;
          }
        } else throw new Error('questo tocco non ha un codice di combinazione');
      }
      set(x.row, c);
    }
    if (changes.length && now) {
      const z = n => String(n).padStart(2, '0'), i = lines.findIndex(l => l.startsWith('LASTCHANGE-DAY:'));
      if (i >= 0) lines[i] = `LASTCHANGE-DAY: ${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}.${z(now.getMinutes())}.${z(now.getSeconds())}` + (lines[i].endsWith('\r') ? '\r' : '');
    }
    return { bin: lines.join('\n'), changes };
  }
  // Una seconda correzione sullo stesso tocco: per ogni riga resta il codice originale di partenza
  function mergeChanges(old, add) {
    const m = new Map((old || []).map(c => [c.d, { ...c }]));
    for (const c of add) m.has(c.d) ? m.get(c.d).to = c.to : m.set(c.d, { ...c });
    return [...m.values()].filter(c => c.from !== c.to);
  }

  // Gli scoutman scrivono la stessa squadra in modi diversi: stessa squadra = stesso nome, o una parola distintiva in comune
  const GENERIC = new Set('volley pallavolo pallavolistica polisportiva societa associazione sportiva dilettantistica team club sport sporting volleyball academy group serie'.split(' '));
  const words = n => norm(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !/^\d+$/.test(w) && !GENERIC.has(w));
  const sameTeam = (a, b) => norm(a) === norm(b) || words(a).some(w => words(b).includes(w));
  // Squadre presenti, prima quelle che compaiono in più partite (di solito l'avversario da studiare)
  function teams(matches) {
    const out = [];
    for (const g of matches) for (const t of g.teams) { const h = out.find(o => o.name === t.name) || out.find(o => sameTeam(o.name, t.name) && !g.teams.some(u => u !== t && u.name === o.name)); h ? h.n++ : out.push({ name: t.name, n: 1 }); }
    return out.sort((a, b) => b.n - a.n);
  }
  function sideOf(g, name) {
    let i = g.teams.findIndex(t => t.name === name);
    if (i < 0) { const c = g.teams.map((t, k) => (sameTeam(t.name, name) ? k : -1)).filter(k => k >= 0); i = c.length === 1 ? c[0] : -1; } // due candidate = non si sa
    return i < 0 ? null : i ? 'a' : '*';
  }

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
    return { id: x.id, game: gi, t: x.t, start, end, num: x.num, skill: x.skill, combo: x.combo, ev: x.ev, set: x.set, side: x.team, opp, edited: !!(opt.orig && opt.orig[x.id]), linked: at !== x };
  }

  // Il punto intero: dalla battuta all'ultimo tocco dello scambio, più 2 secondi (se manca la battuta, da 3 secondi prima del primo tocco)
  function rally(g, clip, opt) {
    const me = g.touches.find(t => t.id === clip.id); if (!me) return clip;
    const T = g.touches.filter(t => t.rally === me.rally), a = 0, b = T.length - 1;
    const sh = (opt.shift && opt.shift[g.fileName]) || 0, tr = (opt.trims && opt.trims[clip.id]) || [0, 0];
    const start = Math.max(0, T[a].t + sh - (T[a].skill === 'S' ? opt.timing.S[0] : 3) - tr[0]);
    return { ...clip, start, end: Math.max(start + 0.5, clip.end, T[b].t + sh + 2 + tr[1]), whole: true };
  }
  // Reader: tutti i codici di una partita, nell'ordine dello scout; lead = secondi prima del codice
  function reader(g, gi, opt, lead) {
    const sh = (opt.shift && opt.shift[g.fileName]) || 0;
    return g.touches.map(x => ({ id: x.id, game: gi, rally: x.rally, raw: x.raw, sp: x.sp, t: x.t, at: x.t + sh, start: Math.max(0, x.t + sh - lead), end: x.t + sh + 3, num: x.num, skill: x.skill, combo: x.combo, ev: x.ev, set: x.set, side: x.team, edited: !!(opt.orig && opt.orig[x.id]) }));
  }
  // Azioni segnate: marks = { id: { note, whole } }, da tutte le partite della cartella
  function marked(matches, team, opt) {
    const out = [];
    matches.forEach((g, gi) => g.touches.forEach((x, i) => {
      const m = opt.marks && opt.marks[x.id]; if (!m) return;
      const c = clipOf(g, gi, i, sideOf(g, team) || x.team, opt);
      // lo stesso punto segnato da due tocchi entra una volta sola, con la nota se c'è
      const twin = m.whole && out.find(o => o.whole && o.game === gi && o.rally === x.rally);
      if (twin) { if (!twin.note) twin.note = m.note || ''; return; }
      out.push({ ...(m.whole ? rally(g, c, opt) : c), rally: x.rally, note: m.note || '' });
    }));
    return out;
  }

  /* Ricerca libera: "*05A X5 V5", "*10 K1 K7", "aR#", "*S=", "*05A#+". Parti facoltative, nell'ordine:
     squadra, numero, fondamentale, tipo, valutazioni, poi una o più combinazioni o chiamate. Una cifra da sola prende tutte le
     combinazioni che finiscono così, come il solo 6 in DataVolley: "*08A 6" = X6 e V6. */
  function parseQuery(q, known) {
    const tok = (q || '').trim().split(/[\s,;]+/).filter(Boolean);
    if (!tok.length) return null;
    let head = tok[0]; const combos = [], digits = [];
    for (const w of tok.slice(1)) {
      const u = w.toUpperCase();
      if (/^\d$/.test(u) && /[\dA-Z]/i.test(head.replace(/^a/, ''))) digits.push(u);
      else if (/^[A-Z][A-Z0-9]$/.test(u) && (/^\w*\d$/.test(u) || !known || known.has(u) || /[SREABDF]/.test(head.slice(1)))) combos.push(u); else head += w;
    }
    const m = head.match(/^([*a])?(\d{1,2})?(.*)$/);
    const rest = m[3].toUpperCase().match(/^([SREABDF](?![A-Z0-9]?$)|[SREABDF](?=[HMQTUNO]?[#+!\-/=]*\d?$))?([HMQTUNO](?=[#+!\-/=]|$|[A-Z][A-Z0-9]$|\d$))?([#+!\-/=]*)([A-Z][A-Z0-9]|\d)?$/);
    if (!rest) return { error: `Non capisco «${m[3]}»` };
    if (rest[4]) (rest[4].length === 1 ? digits : combos).push(rest[4]);
    return { opp: m[1] === 'a', num: m[2] ? String(parseInt(m[2], 10)) : '', skill: rest[1] || '', type: rest[2] || '', evs: rest[3] || '', combos, digits };
  }
  /* Ricerca per campi, come la riga di caselle di DataVolley: una casella per ogni posizione del codice.
     f = { box: [20 caratteri (gli ultimi 5 sono i codici personalizzati), '' = qualsiasi], sets: "13", rot: rotazione della squadra scelta, orot: degli avversari } <-> testo "=…" (si salva) */
  const packFields = f => '=' + Array.from({ length: 20 }, (_, i) => f.box[i] || '.').join('') + `|${f.sets || ''}|${f.rot || ''}|${f.orot || ''}`;
  function readFields(q) { const p = q.slice(1).split('|'); return { box: [...p[0]].map(c => (c === '.' ? '' : c)), sets: p[1] || '', rot: p[2] || '', orot: p[3] || '' }; }
  function fieldTest(f) {
    const n1 = f.box[1], n2 = f.box[2], num = n1 && n2 ? n1 + n2 : n1 || n2 ? '0' + (n1 || n2) : '';
    return (x, side) => {
      const raw = x.raw.padEnd(20, '~');
      if (f.box[0] && (f.box[0] === '*') !== (x.team === side)) return false;
      if (num && raw.slice(1, 3) !== num) return false;
      for (let i = 3; i < 20; i++) if (f.box[i] && (i < 15 ? raw[i] : raw[i].toUpperCase()) !== f.box[i]) return false;
      if (f.sets && !f.sets.includes(String(x.set))) return false;
      return !(f.rot && x.sp[side] !== f.rot) && !(f.orot && x.sp[side === '*' ? 'a' : '*'] !== f.orot);
    };
  }
  function search(matches, team, q, opt) {
    if (typeof q === 'string' && q[0] === '=') {
      const f = readFields(q), clips = []; if (![...f.box, f.sets, f.rot, f.orot].some(Boolean)) return { error: '', clips };
      const test = fieldTest(f);
      matches.forEach((g, gi) => { const side = sideOf(g, team); if (side && !(opt.skip && opt.skip.has(gi))) g.touches.forEach((x, i) => { if (test(x, side)) clips.push(clipOf(g, gi, i, side, opt)); }); });
      return { clips };
    }
    const known = new Set(matches.flatMap(g => [...Object.keys(g.combos), ...Object.keys(g.calls || {})]));
    const f = typeof q === 'string' ? parseQuery(q, known) : q;
    if (!f || f.error) return { error: f ? f.error : '', clips: [] };
    const clips = [];
    matches.forEach((g, gi) => {
      const side = sideOf(g, team); if (!side || (opt.skip && opt.skip.has(gi))) return;
      g.touches.forEach((x, i) => {
        if ((x.team !== side) !== f.opp) return;
        if (f.num && x.num !== f.num || f.skill && x.skill !== f.skill || f.type && x.type !== f.type) return;
        if (f.evs && !f.evs.includes(x.ev) || (f.combos.length || f.digits.length) && !(f.combos.includes(x.combo) || (x.combo && f.digits.includes(x.combo[1])))) return;
        clips.push(clipOf(g, gi, i, side, opt));
      });
    });
    return { clips };
  }

  /* Preset "studio avversario": un montaggio per attaccante e combinazione, uno per battitore, uno per il loro muro
     (quando gli avversari ricevono con una valutazione di opt.recEv), più le ricerche salvate opt.saved = [{ name, q }].
     opt.shift = { nomeFileDvw: secondi }, opt.trims = { id: [secondi in più prima, dopo] },
     opt.removed = { "nome montaggio": { id: true } }: clip tolte, restano in elenco con off = true.
     opt.skip = indici delle partite da non usare.
     Per ogni zona con più combinazioni c'è anche il montaggio unito ("A08 - 6" = X6 e V6, joined = nomi delle parti): il file
     si chiama "A08 - X6", il nome che il foglio gara sa collegare. */
  const MARKED = 'Azioni segnate';
  const NOCODE = 'Attacchi senza combinazione';
  function studio(matches, team, opt) {
    const by = new Map();
    const put = (key, folder, order, clip) => { if (!by.has(key)) by.set(key, { name: key, folder, order, clips: [] }); by.get(key).clips.push(clip); };
    for (const c of search(matches, team, '*A', opt).clips) c.combo ? put(`A${pad(c.num)} - ${c.combo}`, 'Attaccanti', 0, c) : put(NOCODE, '', 4, c);
    for (const c of search(matches, team, '*S', opt).clips) put(`B${pad(c.num)}`, 'Battute', 1, c);
    if (opt.recEv.length) for (const c of search(matches, team, 'aR' + opt.recEv.join(''), opt).clips) if (c.linked) put('Muro', '', 2, c);
    for (const j of [...by.values()]) j.num = j.order < 2 ? j.clips[0].num : '';
    const zones = new Map();
    for (const j of [...by.values()]) { const m = j.order === 0 && j.name.match(/^(A\d\d - )[A-Z](\d)$/); if (m) { const k = m[1] + m[2]; zones.has(k) ? zones.get(k).push(j) : zones.set(k, [j]); } }
    for (const [k, parts] of zones) if (parts.length > 1) by.set(k, { name: k, file: k.replace(/(\d)$/, 'X$1'), folder: 'Attaccanti', order: 0, num: parts[0].num, joined: parts.map(x => x.name), clips: parts.flatMap(x => x.clips.map(c => ({ ...c }))) });
    for (const s of opt.saved || []) { const r = search(matches, team, s.q, opt); if (r.clips.length) by.set(s.name, { name: s.name, folder: '', order: 3, num: '', q: s.q, clips: r.clips }); }
    const mk = marked(matches, team, opt); if (mk.length) by.set(MARKED, { name: MARKED, folder: '', order: 5, num: '', clips: mk });
    const jobs = [...by.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    for (const j of jobs) {
      j.clips.sort((a, b) => a.game - b.game || a.t - b.t);
      const rm = (opt.removed && opt.removed[j.name]) || {};
      for (const c of j.clips) c.off = !!rm[c.id];
    }
    return jobs;
  }
  return { match, rewrite, mergeChanges, teams, sameTeam, sideOf, packFields, readFields, parseQuery, search, rally, reader, studio, norm, NOCODE, MARKED };
})();
if (typeof module !== 'undefined') module.exports = MONT;
