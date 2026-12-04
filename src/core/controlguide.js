// Icon-wise controls guide — Wuthering-Waves-style layout reference for both
// laptop (keycaps) and mobile (touch buttons). Populates the #controls screen;
// every row pairs the project's own SVG icon with its key / touch button.
import { icons } from './icons.js'

const $ = (id) => document.getElementById(id)

// action key → [icon, label, laptop key(s), mobile button(s), note]
const ACTIONS = [
  ['move',    icons.use,    'Walk',            ['W','A','S','D'],            ['STICK','◀▲▼▶'],  'On the bike: up throttle · down brake · left/right steer'],
  ['look',    icons.camera, 'Look around',     ['MOUSE'],                   ['DRAG'],          'Just move the mouse to look — no button. Clicks are for actions'],
  ['run',     icons.run,    'Run / sprint',    ['⇧','W'],                   ['RUN'],           'Uses stamina; exhausted → recover 30% before sprinting again'],
  ['interact',icons.use,    'Interact / pick', ['E'],                       ['USE'],           'Tables: leave / pick up phone & key · twigs · fire pit'],
  ['talk',    icons.talk,   'Talk',            ['E','T'],                   ['TALK'],          'Face a person, then talk'],
  ['putback', icons.bag,    'Put item back',   ['⇧','E'],                   ['RUN','USE'],     'Hold RUN + tap USE to return a key / phone / helmet'],
  ['crouch',  icons.crouch, 'Crouch / hide',   ['C'],                       ['CROUCH'],        'Hold to stay low'],
  ['camera',  icons.camera, 'Camera view',     ['X'],                       ['—'],             'First-person ↔ third-person'],
  ['torch',   icons.torch,  'Flashlight',      ['F'],                       ['LIGHT'],         'While pushing the bike: switches the bike headlight'],
  ['fire',    icons.fire,   'Build a fire',    ['R'],                       ['FIRE'],          '3 twigs · warmth eases tiredness and fear'],
  ['bike',    icons.bike,   'Bike on / off',   ['B'],                       ['BIKE'],          'Needs the key · engine is E while riding'],
  ['helmet',  icons.helmet, 'Hang / take helmet',['⇧','B'],                 ['RUN','BIKE'],    'Near the bike'],
  ['push',    icons.push,   'Push the bike',   ['G'],                       ['PUSH'],          'Rough ground · RUN helps your friend join in'],
  ['horn',    icons.bike,   'Horn',            ['CLICK'],                   ['BIKE'],          'Left click while riding'],
  ['engine',  icons.key,    'Engine on / off', ['E'],                       ['USE'],           'While riding'],
  ['phone',   icons.phone,  'Phone',           ['P'],                       ['PHONE'],         'Time · network · flashlight · settings · menu'],
  ['bag',     icons.bag,    'Inventory',       ['I'],                       ['BAG'],           'Phone · key · helmets · twigs · matches · plug · petrol'],
  ['map',     icons.map,    'Map',             ['M'],                       ['MAP'],           'Your position, heading and goal'],
  ['help',    icons.help,   'Stuck? hop',      ['H'],                       ['HELP'],          'Twice jumps a few metres along the route'],
  ['pause',   icons.pause,  'Pause',           ['ESC'],                     ['II'],            'Menus: highlighted letter · B back']
]

const cap = (k) => `<kbd>${k}</kbd>`
const touchBtn = (k) => k === '—' ? '<span class="ctl-none">—</span>' : `<span class="ctl-tbtn">${k}</span>`

function laptopView() {
  const groups = {}
  for (const [key, icon, label, kb, , note] of ACTIONS) {
    const g = key === 'move' || key === 'look' || key === 'run' || key === 'crouch' || key === 'camera'
      ? 'Chalna · Move' : key === 'bike' || key === 'helmet' || key === 'push' || key === 'horn' || key === 'engine'
        ? 'Bike' : key === 'phone' || key === 'bag' || key === 'map' || key === 'help' || key === 'pause'
          ? 'Bachav · Survive' : 'Duniya · World'
    ;(groups[g] || (groups[g] = [])).push({ icon, label, keys: kb.map(cap).join(''), note })
  }
  return Object.entries(groups).map(([title, rows]) => `
    <section class="ctl-group">
      <h5>${title}</h5>
      <div class="ctl-grid">
        ${rows.map(r => `<div class="ctl-row"><img class="ctl-ic" src="${r.icon}" alt=""><div class="ctl-txt"><b>${r.label}</b><small>${r.note}</small></div><div class="ctl-keys">${r.keys}</div></div>`).join('')}
      </div>
    </section>`).join('')
}

function mobileView() {
  return `
  <div class="ctl-mobile-wrap">
    <section class="ctl-group">
      <h5>LEFT · movement (landscape)</h5>
      <div class="ctl-pad-demo">
        <div class="ctl-stick"><i></i></div>
        <div class="ctl-dpad"><span>▲</span><span>◀</span><span>▶</span><span>▼</span></div>
        <p>Analog stick or the always-on 4-way pad. On the bike: <b>up</b> throttle, <b>down</b> brake, <b>left/right</b> steer. Tap <span class="ctl-tbtn">PAD</span> to switch stick ↔ pad.</p>
      </div>
    </section>
    <section class="ctl-group">
      <h5>RIGHT · actions</h5>
      <div class="ctl-grid">
        ${ACTIONS.filter(([k]) => ['interact','talk','run','crouch','torch','fire','bike','push','phone','bag','map','help','pause'].includes(k))
          .map(([key, icon, label, kb, tb, note]) => `<div class="ctl-row"><img class="ctl-ic" src="${icon}" alt=""><div class="ctl-txt"><b>${label}</b><small>${note}</small></div><div class="ctl-keys">${touchBtn(tb[0])}${tb.length > 1 ? touchBtn(tb[1]) : ''}</div></div>`).join('')}
      </div>
    </section>
    <section class="ctl-group">
      <h5>LEGEND</h5>
      <p class="ctl-note">Every touch button keeps its text label with a small icon above it. <span class="ctl-tbtn">RUN</span> sets a full sprint hold and respects the stamina threshold. <span class="ctl-tbtn">PHONE</span> opens the handset; <span class="ctl-tbtn">BAG</span> opens the inventory.</p>
    </section>
  </div>`
}

export const controlGuide = {
  init() {
    const laptop = $('ctl-laptop'), mobile = $('ctl-mobile')
    if (!laptop || !mobile) return
    laptop.innerHTML = laptopView()
    mobile.innerHTML = mobileView()
    document.querySelectorAll('.ctl-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.ctl-tab').forEach(t => t.classList.toggle('active', t === tab))
        const mob = tab.dataset.layout === 'mobile'
        mobile.classList.toggle('hidden', !mob)
        laptop.classList.toggle('hidden', mob)
      })
    })
    // On a phone the laptop sheet is dead weight; open the touch sheet directly.
    if (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches) {
      document.querySelectorAll('.ctl-tab').forEach((/** @type {any} */ t) => t.classList.toggle('active', t.dataset.layout === 'mobile'))
      mobile.classList.remove('hidden')
      laptop.classList.add('hidden')
    }
  }
}
