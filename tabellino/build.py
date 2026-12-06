"""Costruisce il tabellino post gara da tabellino/src.

  python3 tabellino/build.py                      -> tabellino/index.html  (dentro l'app di squadra: font e librerie locali, senza rete)
  python3 tabellino/build.py --claude [file.dvw]  -> tabellino/dist/tabellino-claude.html  (la pagina per claude.ai, librerie da CDN;
                                                     con un .dvw si apre già su quella partita)
Gli scout non stanno nel repo (è pubblico): l'esempio per claude.ai si passa da fuori.
"""
import os, sys, json
d = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(d, 'src', f), encoding='utf-8').read()
page, core = r('page.html'), r('core.js')
FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">\n'
         '<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@500;600&family=Barlow+Semi+Condensed:wght@400;500;600;700&display=swap" rel="stylesheet">')
CDN = ['<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>',
       '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>']
for x in [FONTS, *CDN, '/*CORE*/', '/*SAMPLE*/', '<h1>Tabellino</h1>', '</head>', '</body>']: assert page.count(x) == 1, x
page = page.replace('/*CORE*/', core)
if '--claude' in sys.argv:
    args = [a for a in sys.argv[1:] if a != '--claude']
    sample = 'null'
    if args: sample = json.dumps(open(args[0], encoding='latin-1').read()).replace('<', '\\u003c')
    out = os.path.join(d, 'dist', 'tabellino-claude.html'); os.makedirs(os.path.dirname(out), exist_ok=True)
    html = page.replace('/*SAMPLE*/', sample)
else:
    out = os.path.join(d, 'index.html')
    face = lambda fam, f, w: f'@font-face{{font-family:"{fam}";font-weight:{w};font-display:swap;src:url(../fonts/{f}-{w}.woff2) format("woff2")}}'
    fonts = '<style>' + ''.join(face('Barlow', 'Barlow', w) for w in (500, 600)) + ''.join(face('Barlow Semi Condensed', 'BarlowSemiCondensed', w) for w in (400, 500, 600, 700)) + '</style>'
    html = page.replace(FONTS, fonts).replace(CDN[0], '<script src="lib/html2canvas.min.js"></script>').replace(CDN[1], '<script src="../foglio/lib/jspdf.umd.min.js"></script>')
    html = html.replace('/*SAMPLE*/', 'null')
    head = ('<link rel="manifest" href="../manifest.webmanifest"><link rel="icon" href="../icons/favicon-32.png">'
            '<link rel="apple-touch-icon" href="../icons/icon-180.png"><meta name="apple-mobile-web-app-capable" content="yes">'
            '<meta name="theme-color" content="#3E7D14">'
            '<style>.toScout{display:inline-flex;align-items:center;gap:6px;background:#3E7D14;color:#fff!important;text-decoration:none;font-weight:800;'
            'font-size:16px;letter-spacing:.04em;padding:10px 16px;border-radius:10px;box-shadow:0 1px 3px rgba(0,0,0,.25)}.toScout:active{transform:translateY(1px)}</style>')
    html = html.replace('</head>', head + '</head>', 1)
    html = html.replace('<h1>Tabellino</h1>', '<a class="toScout" href="../" title="Torna allo scout da panchina"><span aria-hidden="true">◀</span> SCOUT</a>\n  <h1>Tabellino post gara</h1>', 1)
    html = html.replace('</body>', "<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});</script>\n</body>", 1)
open(out, 'w', encoding='utf-8').write(html)
print(out, len(html))
