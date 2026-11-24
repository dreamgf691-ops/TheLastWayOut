// Interface skin ("ww"): turns on body.ww and builds the few DOM bits CSS
// cannot make. Everything is additive. Opt out with ?ww=off or
// localStorage.tlwo_ww = 'off'; the original interface is then untouched.
import './ww.css'

const $ = (id) => document.getElementById(id)
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e }

function enabled() {
  try {
    const q = new URLSearchParams(location.search).get('ww')
    if (q === 'off') return false
    if (q === 'on') return true
    return localStorage.getItem('tlwo_ww') !== 'off'
  } catch (e) { return true }
}

// Key chips under the clock (desktop only; touch has real buttons).
function systemRow() {
  const hud = $('hud'); if (!hud || $('ww-sys')) return
  const row = el('div'); row.id = 'ww-sys'; row.setAttribute('aria-hidden', 'true')
  row.innerHTML = '<span><kbd>M</kbd>MAP</span><span><kbd>I</kbd>BAG</span><span><kbd>H</kbd>HELP</span><span><kbd>Esc</kbd>MENU</span>'
  hud.appendChild(row)
}

// Settings: split one long list into tabs. Elements are moved, never cloned,
// so every id and event listener in main.js keeps working.
const TABS = [
  ['audio', 'AUDIO', 'आवाज़', ['s-master', 's-voice', 's-amb', 's-sfx', 's-vpack', 's-subs', 's-caps', 's-subsz']],
  ['controls', 'CONTROLS', 'नियंत्रण', ['s-sens', 's-mouselook', 's-fov', 's-nav', 's-keyaid']],
  ['graphics', 'GRAPHICS', 'चित्र', []],
  ['access', 'ACCESS', 'सुविधा', ['s-shake', 's-flash']]
]
function settingsTabs() {
  const panel = document.querySelector('#settings .panel')
  if (!panel || panel.dataset.ww) return
  panel.dataset.ww = '1'
  const back = panel.querySelector('button.back')
  const nav = el('div', 'ww-tabs'), body = el('div', 'ww-tabbody')
  nav.setAttribute('role', 'tablist')
  const secs = {}
  for (const [key, label, hi, ids] of TABS) {
    const sec = el('section', 'ww-sec'); sec.dataset.tab = key; secs[key] = sec
    for (const id of ids) { const n = $(id); const l = n && n.closest('label'); if (l) sec.appendChild(l) }
    if (key === 'graphics') { const g = panel.querySelector('.gfx-block'); if (g) sec.appendChild(g) }
    const b = el('button', '', `${label}<small>${hi}</small>`)
    b.type = 'button'; b.dataset.tab = key; b.setAttribute('role', 'tab')
    nav.appendChild(b); body.appendChild(sec)
  }
  // anything not claimed above goes to Controls so no setting disappears
  panel.querySelectorAll(':scope > label').forEach(l => secs.controls.appendChild(l))
  const pick = (key) => {
    nav.querySelectorAll('button').forEach(b => { const on = b.dataset.tab === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', on) })
    Object.entries(secs).forEach(([k, s]) => s.classList.toggle('on', k === key))
  }
  nav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.tab) })
  panel.insertBefore(nav, back); panel.insertBefore(body, back)
  pick('graphics' === TABS[0][0] ? 'graphics' : TABS[0][0])
}

// Touch buttons keep a readable name even though the label is visual-only.
function labelTouchButtons() {
  document.querySelectorAll('#touch button').forEach(b => {
    const t = b.querySelector('span'); if (t && !b.title) { b.title = t.textContent.trim(); b.setAttribute('aria-label', b.title) }
  })
}

function init() {
  if (!enabled()) return
  document.body.classList.add('ww')
  systemRow(); settingsTabs(); labelTouchButtons()
}
if (document.body) init(); else document.addEventListener('DOMContentLoaded', init)
