// Offusca il codice di una pagina HTML dell'app (scout o foglio gara) per le copie che girano fuori dalla squadra.
//   node tools/obf.mjs <entrata.html> <uscita.html>
// Offusca solo gli <script> scritti dentro la pagina (non quelli con src, cioè le librerie) e salta i dati dei font.
// Impostazioni moderate: il codice diventa illeggibile ma resta veloce (niente appiattimento del flusso, niente
// codice finto, niente blocchi anti-debug che rallentano l'iPad). Non rende la copia impossibile: vedi foglio-gara-stato.md.
import fs from 'node:fs';
import JavaScriptObfuscator from 'javascript-obfuscator';

const [, , inp, out] = process.argv;
if (!inp || !out) { console.error('uso: node tools/obf.mjs <entrata.html> <uscita.html>'); process.exit(1); }
const html = fs.readFileSync(inp, 'utf8');
const OPT = {
  compact: true,
  simplify: true,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,          // le funzioni chiamate da onclick e i nomi su window restano
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayEncoding: [],       // niente base64/rc4 sulle stringhe: costa tempo a ogni avvio
  splitStrings: false,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  selfDefending: false,
  transformObjectKeys: false,    // le chiavi dei dati salvati (fogli, partite, piani) non devono cambiare
  unicodeEscapeSequence: false,
  sourceMap: false,
  target: 'browser',
};
let n = 0;
const res = html.replace(/<script>([\s\S]*?)<\/script>/g, (m, code) => {
  if (code.length < 2000 || /^\s*window\.FG_FONTS\s*=/.test(code)) return m;
  n++;
  const o = JavaScriptObfuscator.obfuscate(code, OPT).getObfuscatedCode();
  return '<script>' + o.replace(/<\/script/gi, '<\\/script') + '</script>';
});
fs.writeFileSync(out, res);
console.log(`${out}: ${n} script offuscati, ${html.length} → ${res.length} caratteri`);
