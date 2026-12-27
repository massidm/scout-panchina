"""Costruisce il modulo montaggi da montaggi/src (il lettore .dvw è quello del foglio gara).

  python3 montaggi/build.py          -> montaggi/index.html        (dentro l'app: font e libreria locali)
  python3 montaggi/build.py --prova  -> montaggi/dist/prova-montaggi.html  (un file solo, da aprire in Chrome)
"""
import os, sys, base64
d = os.path.dirname(os.path.abspath(__file__))
rd = lambda *p: open(os.path.join(d, *p), encoding='utf-8').read()
page = rd('src', 'page.html')
dvw = rd('..', 'foglio', 'src', 'dvw.js').replace('<script>', '', 1)
assert '</script>' not in dvw
LIB = '<script src="lib/mediabunny.min.js"></script>'
for x in ['<!--FONTS-->', LIB, '/*DVW*/', '/*CORE*/', '/*CUT*/']: assert page.count(x) == 1, x
prova = '--prova' in sys.argv
def src(f):
    if not prova: return f'../fonts/{f}'
    return 'data:font/woff2;base64,' + base64.b64encode(open(os.path.join(d, '..', 'fonts', f), 'rb').read()).decode()
fonts = '<style>' + ''.join(f'@font-face{{font-family:"Barlow Semi Condensed";font-weight:{w};font-display:swap;src:url({src(f"BarlowSemiCondensed-{w}.woff2")}) format("woff2")}}' for w in (400, 500, 600, 700)) + '</style>'
page = page.replace('<!--FONTS-->', fonts).replace('/*DVW*/', dvw).replace('/*CORE*/', rd('src', 'core.js')).replace('/*CUT*/', rd('src', 'cut.js'))
if prova:
    lib = rd('lib', 'mediabunny.min.js').replace('</script', '<\\/script')
    page = page.replace(LIB, '<script>' + lib + '</script>')
out = os.path.join(d, 'dist', 'prova-montaggi.html') if prova else os.path.join(d, 'index.html')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(page)
print(out, len(page))
