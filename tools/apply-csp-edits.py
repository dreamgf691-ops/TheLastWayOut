"""One-off patcher: remove every inline `style="…"` attribute so the CSP can drop
'unsafe-inline' from style-src. Idempotent, and written to run on any copy of
index.html / src/main.js / vite.config.js that still has the anchor text, so the
same edits can go onto a clean HEAD copy (to commit) and a working copy that has
someone else's uncommitted changes in it.
    python3 -P tools/apply-csp-edits.py <file> [<file> ...]
Styles that were inline now live in src/style.css as id/class rules. Styles set
from JavaScript (el.style.x = …, el.style.cssText = …) are CSSOM calls, which
style-src does not restrict, so they are left alone.
"""
import sys

def sub(s, old, new, name):
    if new in s and old not in s:
        return s, 'already'
    if s.count(old) != 1:
        raise SystemExit('anchor %r found %d times (need exactly 1)' % (name, s.count(old)))
    return s.replace(old, new, 1), 'ok'

def index_html(s):
    r = []
    for old, new, name in [
        ('<div id="model-skin-bar" class="model-anim hidden" style="flex-wrap:wrap;gap:6px;">', '<div id="model-skin-bar" class="model-anim hidden">', 'skin bar'),
        ('<input id="skin-str" type="range" min="0" max="1" step="0.05" value="0.45" style="width:70px"/>', '<input id="skin-str" type="range" min="0" max="1" step="0.05" value="0.45"/>', 'skin-str'),
        ('<label style="cursor:pointer">UV Skin <input id="skin-uv-file" type="file" accept="image/*" style="display:none"/>', '<label class="pointer">UV Skin <input id="skin-uv-file" type="file" accept="image/*" class="hidden"/>', 'uv skin'),
        ('<label style="cursor:pointer">UV Cloth <input id="cloth-uv-file" type="file" accept="image/*" style="display:none"/>', '<label class="pointer">UV Cloth <input id="cloth-uv-file" type="file" accept="image/*" class="hidden"/>', 'uv cloth'),
        ('<div id="gfx-status" class="gfx-hint" style="margin-top:.5em"></div>', '<div id="gfx-status" class="gfx-hint"></div>', 'gfx-status'),
        ('<details style="margin-top:.6em">', '<details class="gfx-adv">', 'details'),
    ]:
        s, st = sub(s, old, new, name); r.append(st)
    # the source index.html also carries a CSP meta (used by the dev server / opened directly)
    if "style-src 'self' 'unsafe-inline'" in s:
        s = s.replace("style-src 'self' 'unsafe-inline'", "style-src 'self'"); r.append('csp-meta')
    return s, r

def main_js(s):
    s, a = sub(s, '<div class="ld-s" style="margin-top:1em;max-width:34em;line-height:1.6">', '<div class="ld-s ld-err">', 'webgl message')
    return s, [a]

def vite_config(s):
    s, a = sub(s, '''"style-src 'self' 'unsafe-inline'", // the UI sets style attributes''',
               '''"style-src 'self'", // no inline style="" attributes anywhere: styling is classes or CSSOM calls''', 'vite style-src')
    return s, [a]

HANDLERS = {'index.html': index_html, 'main.js': main_js, 'vite.config.js': vite_config}
for path in sys.argv[1:]:
    name = path.replace('\\', '/').split('/')[-1]
    text = open(path, encoding='utf-8').read()
    out, status = HANDLERS[name](text)
    if out != text:
        open(path, 'w', encoding='utf-8').write(out)
    print(name, status)
