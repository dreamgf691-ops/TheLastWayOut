"""One-off patcher for the chapter-save wiring (src/story/story.js, src/main.js,
index.html). Idempotent: running it twice changes nothing. It works on any
version of those files that still contains the anchor lines, which is what lets
the same edits be applied to a clean HEAD copy (to commit) and to a working
copy that has someone else's uncommitted changes in it.
    python3 -P tools/apply-save-edits.py <file> [<file> ...]
"""
import sys

def sub(s, old, new, name):
    if new in s:
        return s, 'already'
    if s.count(old) != 1:
        raise SystemExit('anchor for %s found %d times (need exactly 1)' % (name, s.count(old)))
    return s.replace(old, new, 1), 'ok'

def story(s):
    s, a = sub(s, "import { G, ui, audio } from './helpers.js'\n",
               "import { G, ui, audio } from './helpers.js'\nimport * as saves from '../core/savegame.js'\n", 'story import')
    s, b = sub(s, "export async function play(idx, { onEnd }) {",
               "export async function play(idx, { onEnd, resume = null }) {", 'play signature')
    s, c = sub(s, "G.abort(); G.beginRun(); G.flags = G.flags || {}; const s = { onEnd, branch: (CHAPTERS[idx] && CHAPTERS[idx].branch) || null, idx }\n",
               "G.abort(); G.beginRun(); G.flags = G.flags || {}\n"
               "  // A finished story ends the save: Continue must not offer a chapter after the credits.\n"
               "  const endStory = (...a) => { try { saves.clear(localStorage) } catch (e) {} return onEnd(...a) }\n"
               "  const s = { onEnd: endStory, branch: (CHAPTERS[idx] && CHAPTERS[idx].branch) || null, idx }\n"
               "  if (resume) { s.branch = resume.branch; s.pref = resume.pref; if (resume.fire) s.fire = { ...resume.fire } }\n", 'play state')
    s, d = sub(s, "      G._streamArmed = LEVEL_OF[j] || null\n",
               "      G._streamArmed = LEVEL_OF[j] || null\n"
               "      // Chapter boundary save: records the NEXT chapter to run (never mid-scene).\n"
               "      if (j < CHAPTERS.length) { try { saves.write(localStorage, saves.snapshot(G, s, j)) } catch (e) {} }\n", 'boundary save')
    return s, [a, b, c, d]

def main_js(s):
    s, a = sub(s, "import { CHAPTERS, play, stopStory } from './story/story.js'\n",
               "import { CHAPTERS, play, stopStory } from './story/story.js'\nimport * as saves from './core/savegame.js'\n", 'main import')
    s, b = sub(s, "  SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id))\n",
               "  SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id))\n  if (id === 'menu') refreshContinue()\n", 'refresh on menu')
    s, c = sub(s, "async function startGame(chIdx = 0) {\n",
               "// Continue button: shown only when a valid chapter-boundary save exists.\n"
               "function refreshContinue() {\n"
               "  const b = $('m-continue'); if (!b) return\n"
               "  const sv = saves.read(localStorage, CHAPTERS.length)\n"
               "  b.classList.toggle('hidden', !sv)\n"
               "  if (sv) b.firstElementChild.textContent = 'Continue · ' + String((CHAPTERS[sv.idx] || {}).title || '').split(' — ')[0]\n"
               "}\n"
               "async function startGame(chIdx = 0, save = null) {\n", 'startGame sig')
    s, d = sub(s, "  G.helmetOnBike = false\n  G.torchOn = false\n  hideScreens(); inGame = true;",
               "  if (save) saves.restore(G, save) // Continue: the saved state replaces the chapter-select defaults\n"
               "  G.helmetOnBike = !!(save && save.g.helmetOnBike)\n  G.torchOn = false\n  hideScreens(); inGame = true;", 'restore')
    s, e = sub(s, "const res = await play(chIdx, { onEnd: showEnd })", "const res = await play(chIdx, { onEnd: showEnd, resume: save })", 'play call')
    s, f = sub(s, "  $('m-start').onclick = () => startGame(0)\n",
               "  $('m-start').onclick = () => startGame(0)\n"
               "  $('m-continue').onclick = () => { const sv = saves.read(localStorage, CHAPTERS.length); if (sv) startGame(sv.idx, sv) }\n", 'continue click')
    s, g = sub(s, "const m = { N: 'm-start', C: 'm-chapters',", "const m = { U: 'm-continue', N: 'm-start', C: 'm-chapters',", 'hotkey')
    return s, [a, b, c, d, e, f, g]

def index_html(s):
    s, a = sub(s, '    <div class="menu-btns">\n      <button id="m-start" class="primary">',
               '    <div class="menu-btns">\n      <button id="m-continue" class="primary hidden"><span>Continue</span><kbd>U</kbd></button>\n      <button id="m-start" class="primary">', 'continue button')
    return s, [a]

HANDLERS = {'story.js': story, 'main.js': main_js, 'index.html': index_html}
for path in sys.argv[1:]:
    name = path.replace('\\', '/').split('/')[-1]
    text = open(path, encoding='utf-8').read()
    out, status = HANDLERS[name](text)
    if out != text:
        open(path, 'w', encoding='utf-8').write(out)
    print(name, status)
