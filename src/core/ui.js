import '../ui/ww.js'
import { audio } from './audio.js'
import { lineId } from './hash.js'
import { inlineIcons } from './icons.js'
import { setOpacity, setText, setClass, setChildWidth } from './dom.js'
import { isTyping } from './util.js'
const $ = (id) => document.getElementById(id)
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
// Base pitch per speaker for the procedural murmur (the recorded packs have no
// clips for the ambient cast lines, so this is what "their own voice" is).
// Different people get clearly different pitches, not one generic drone.
/** @type {Record<string, number>} */
const F0 = { Nishan: 118, Nishant: 132, Uncle: 98, Beti: 250, Mummy: 215, Chacha: 105, Papa: 100, Stranger: 112, Aadmi: 108, Chaiwala: 115, Awaaz: 135 }
// Named cast from cast.js, each with its own pitch. Women sit higher, elders
// lower and slower, the kids highest.
/** @type {Record<string, number>} */
const WHO_F0 = {
  Mummy: 214, 'Meena Aunty': 208, Aunty: 205, Priya: 252, Kid: 248, Bachcha: 248,
  Nishan: 118, Nishant: 132, Papa: 100, Chacha: 106, Uncle: 98, Ramesh: 96, Suresh: 102,
  Dukandar: 112, Chaiwala: 116, Havaldar: 107, Arunab: 101, Karan: 124, Aman: 120,
  Rohan: 150, Manish: 126, Nikhil: 122, Suraj: 130, Abhishek: 128, Adarsh: 113,
  Aditya: 111, Daksh: 152, Harsh: 136, Aakash: 121, Sagar: 118, Rahul: 152
}
/** @param {string} who @returns {number} */
const pitchOf = (who) => WHO_F0[who] || F0[who] || 112

// Mobile players have no keyboard. Any toast that names a physical key or the
// mouse is rewritten to the touch button that performs the same action, so the
// guidance is never a dead end. Desktop text is passed through untouched.
/** @type {[RegExp, string | ((m:string, k:string) => string)][]} */
const TOUCH_WORDS = [
  [/shift\s*\+\s*e/gi, 'PUT'], [/shift\s*\+\s*w/gi, 'RUN'], [/shift\s*\+\s*b/gi, 'RUN + RIDE'],
  [/ctrl\s*\+\s*v/gi, 'screenshot'], [/left[\s-]*click|mouse wheel|scroll|mouse|click/gi, 'tap'],
  [/WASD/gi, 'PAD'], [/\bEsc(ape)?\b/g, 'PAUSE'], [/\bTab\b/g, 'HELP'], [/\bSpace\b/g, 'SKIP'],
  [/\((B|G|R|E|T|C|F|P|M|I|H|X|V|N|S|K)\)/g, (m, k) => ({
    B: '(RIDE / OFF)', G: '(PUSH)', R: '(FIRE)', E: '(USE)', T: '(TALK)', C: '(CROUCH)',
    F: '(LIGHT)', P: '(PHONE)', M: '(MAP)', I: '(BAG)', H: '(HELP)', X: '(TPP)',
    V: '(TPP)', N: '(NEW)', S: '(SETTINGS)', K: '(TALK)'
  }[k] || m)]
]
/** @param {string} t @returns {string} */
const touchCopy = (t) => {
  const mobile = typeof document !== 'undefined' && (document.documentElement.classList.contains('touch') ||
    (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches))
  if (!mobile) return t
  let s = String(t)
  for (const [re, to] of TOUCH_WORDS) s = s.replace(/** @type {RegExp} */ (re), /** @type {any} */ (to))
  return s
}

class UI {
  constructor() { this.subMode = 'both'; this.caps = true; this._capT = null; this._toastT = null; this.reduceFlash = false; this.voiceLang = 'hi'; this.lines = null; this.objText = null; this.playerChar = 'Nishan' }
  init() {
    audio.onCaption = (t, d) => this.caption(t, d)
    this.setVoicePack('', this.voiceLang)
  }
  // Settings-driven voice pack. Each pack has its own manifest and clip folder;
  // missing lines fall back to HeyGen, then the original Sarvam clips.
  setVoicePack(source, lang = 'hi') {
    const changed = this.voiceSource !== (source || '') || this.voiceLang !== lang
    this.voiceSource = source || ''
    this.voiceLang = lang
    if (!changed && this._packLoaded === this.voiceSource) return
    this._packLoaded = this.voiceSource
    const base = this.voiceSource ? `./voice/${this.voiceSource}` : './voice'
    fetch(`${base}/lines.json`).then(r => r.json()).then(j => { this.lines = j }).catch(() => { this.lines = {} })
    if (this.voiceSource) {
      fetch('./voice/lines.json').then(r => r.json()).then(j => { this._fallbackLines = j }).catch(() => {})
      if (this.voiceSource !== 'heygen') fetch('./voice/heygen/lines.json').then(r => r.json()).then(j => { this._heygenLines = j }).catch(() => {})
    }
  }
  // resolves a recorded clip for a line (null if the language is off / clip missing)
  async clipFor(who, hi, id) {
    if (this.voiceLang === 'off' || !audio.ctx) return null
    id = id || lineId(who, hi)
    if (this.voiceSource) {
      if (this.lines && this.lines[id]) return audio.loadClip(`./voice/${this.voiceSource}/${this.voiceLang}/${id}.ogg`)
      if (this.voiceSource !== 'heygen' && this._heygenLines && this._heygenLines[id]) return audio.loadClip(`./voice/heygen/${this.voiceLang}/${id}.ogg`)
      if (this._fallbackLines && this._fallbackLines[id]) return audio.loadClip(`./voice/${this.voiceLang}/${id}.ogg`)
      return null
    }
    if (this.lines && !this.lines[id]) return null
    return audio.loadClip(`./voice/${this.voiceLang}/${id}.ogg`)
  }
  show(id, on = true) { $(id).classList.toggle('hidden', !on) }
  async say(who, hi, en, opts = {}) {
    // A speaker left far behind (e.g. Chacha after the player has ridden down
    // the road) must not keep showing subtitles or playing a dubbed line.
    if (opts.pos && this.G && this.G.player && this.G.player.pos) {
      const dx = opts.pos.x - this.G.player.pos.x, dz = opts.pos.z - this.G.player.pos.z
      if (dx * dx + dz * dz > 30 * 30) return
    }
    const mode = this.subMode, len = (hi || '').length
    let dur = opts.dur || Math.max(1.6, 0.9 + len * 0.05)
    // Character selection swaps the two friends' on-screen names only;
    // clip lookup and lip-sync keep the original speaker id.
    const shown = this.playerChar === 'Nishant' && who === 'Nishan' ? 'Nishant'
      : this.playerChar === 'Nishant' && who === 'Nishant' ? 'Nishan' : who
    $('subs-who').textContent = shown || ''
    // Keep the true speaker id so CSS can give each voice its own colour —
    // Nishan, Nishant, the uncle and the disembodied "Awaaz" should not read alike.
    $('subs').dataset.who = who || ''
    if (mode === 'en') { $('subs-hi').textContent = en || hi; $('subs-en').textContent = '' }
    else { $('subs-hi').textContent = mode === 'off' ? '' : hi; $('subs-en').textContent = mode === 'hi' || mode === 'off' ? '' : (en || '') }
    $('subs').classList.toggle('show', mode !== 'off')
    // Mark the line as active for EVERY configuration (voice off, missing clip,
    // subtitles off). Otherwise the scene guards fail open and a stray E/B can
    // start another event while this line is still being shown.
    const line = { who, h: null, pos: opts.pos }
    this.G.speaking = line
    let clip = null
    if (opts.voice !== false) {
      clip = await this.clipFor(who, hi, opts.id)
      if (clip) {
        audio.stopVoice(); audio.duck(true); this._cur = audio.playClip(clip, opts.pos || null, opts.vol ?? 1); dur = Math.max(clip.duration + 0.25, 0.9); line.h = this._cur; this.G.speaking = line
      } else if (/** @type {any} */ (opts).mutter && this.voiceLang !== 'off' && audio.ctx) {
        // No recorded clip for this ambient/cast line (opts.mutter is set by
        // chat.js / townlife.js). Rather than stand mute, murmur a short
        // speech-shaped sound in the speaker's own pitch. Scripted story beats
        // leave opts.mutter unset and fall back to plain subtitles.
        try { audio.voiceTick(opts.pos || null, pitchOf(who), hi, opts.vol ?? 1) } catch (e) {}
      }
    }
    try { await this.G.waitSkippable(dur) } finally {
      if (!opts.keep) $('subs').classList.remove('show')
      if (this._cur) { this._cur.stop(); this._cur = null }
      audio.duck(false)
      if (this.G.speaking === line) this.G.speaking = null
    }
    if (opts.gap !== 0) await this.G.wait(opts.gap === undefined ? 0.12 : opts.gap)
  }
  hideSubs() { $('subs').classList.remove('show') }
  caption(t, d = 2) { if (!this.caps) return; const e = $('caption'); e.textContent = t; e.classList.add('show'); clearTimeout(this._capT); this._capT = setTimeout(() => e.classList.remove('show'), d * 1000) }
  toast(t, d = 3.5) {
    const e = $('toast'); e.innerHTML = inlineIcons(touchCopy(t)); e.classList.remove('reason'); e.classList.add('show')
    clearTimeout(this._toastT); this._toastT = setTimeout(() => e.classList.remove('show'), d * 1000)
  }
  // A blocked action explained in red: what happened AND why.
  reason(t, d = 2.8) {
    const e = $('toast'); e.innerHTML = '✗  ' + inlineIcons(touchCopy(t)); e.classList.add('show', 'reason')
    clearTimeout(this._toastT); this._toastT = setTimeout(() => { e.classList.remove('show', 'reason') }, d * 1000)
  }
  prompt(text, key = 'E') {
    const p = $('prompt'); if (!text) { p.classList.remove('show'); return }
    // Observing is free but powerless — give it a calm, cool register so it
    // never reads like an ordinary "use" action.
    const touch = typeof document !== 'undefined' && (document.documentElement.classList.contains('touch') || (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches))
    p.classList.toggle('observe', /dekho|observe|suno|listen|pehle|notice/i.test(text))
    // A phone has no E/B/T keys: the on-screen prompt names the button that
    // performs the action instead of showing a dead keycap.
    const btn = { E: 'USE', B: 'RIDE', T: 'TALK', F: 'LIGHT', G: 'PUSH', C: 'CROUCH', R: 'FIRE', X: 'VIEW', V: 'VISOR', P: 'PHONE', M: 'MAP', H: 'HELP' }[String(key).toUpperCase()] || ''
    const label = touch ? (btn || 'TAP') : key
    if (p.dataset.t !== text + label) { $('prompt-t').textContent = touch ? touchCopy(text) : text; p.querySelector('kbd').textContent = label; p.dataset.t = text + label }
    p.classList.add('show')
  }
  objective(t) { this.objText = t || null }
  hold(v) { setOpacity('holdbar', v > 0 ? 1 : 0); setChildWidth('holdbar', (v * 100).toFixed(0)) }
  clock(txt, frozen = false, show = true) { setText('clock-t', txt); setClass('clock', 'show', show); setClass('clock', 'frozen', frozen) }
  // No black screens. Scene changes are plain hard cuts; a crane move is used only where asked for (cine = true).
  fade(to = 1, sec = 1.2, cine = false) { if (cine) { sec = Math.min(sec, 2.4); this.G.cineTo(to >= 0.5 ? 1 : 0, sec); return sleep(sec * 1000 + 30) } return sleep(Math.min(sec, 0.35) * 1000) }
  fadeInstant() {}
  flash(a = 0.8) { if (this.reduceFlash) a *= 0.2; const f = $('flash'); f.style.transition = 'none'; f.style.opacity = a; void f.offsetWidth; f.style.transition = 'opacity .5s ease-out'; f.style.opacity = 0 }
  fear(v) { setOpacity('fear', Math.min(1, v)) }
  async titleCard(ch, title, time, sec = 3.2) {
    // A streamed chapter has no cut to announce — the world just continued.
    if (this.G && this.G._streamedChapter) { this.G._streamedChapter = false; return }
    $('tc-chapter').textContent = ch; $('tc-title').textContent = title; $('tc-time').textContent = time || ''
    const t = $('titlecard'); t.style.transition = 'none'; t.style.opacity = 1; this.show('titlecard', true)
    await sleep(Math.min(sec, 2.6) * 1000)
    t.style.transition = 'opacity .5s'; t.style.opacity = 0; await sleep(500); this.show('titlecard', false)
  }
  choose(q, opts) {
    return new Promise((res, rej) => {
      const G = this.G, input = G.input
      $('choice-q').textContent = q; const box = $('choice-opts'); box.innerHTML = ''
      let done = false
      // Unlocking the pointer to click an option also fires pointerlockchange,
      // which normally opens the pause screen over the choice and leaves the
      // game frozen after the pick. Disable input while the overlay is up so
      // that handler stays quiet, and restore the exact prior state on exit.
      const wasEnabled = input.enabled, wasPaused = !!G.paused
      const cleanup = (aborted = false) => {
        removeEventListener('keydown', kd); this.show('choice', false)
        if (!aborted) {
          input.enabled = wasEnabled; G.paused = wasPaused
          if (!wasPaused && input.lock) input.lock()
        } else {
          // Abort means the menu is taking over; never re-lock the pointer or
          // overwrite the menu's paused state from this stale overlay.
          input.enabled = false
        }
      }
      const pick = (i) => { if (done) return; done = true; cleanup(); G._choiceRej = null; res(i) }
      G._choiceRej = (e) => { if (done) return; done = true; cleanup(true); G._choiceRej = null; rej(e) }
      opts.forEach((o, i) => { const b = document.createElement('button'); b.textContent = `${i + 1}.  ${o}`; b.onclick = () => pick(i); box.appendChild(b) })
      const kd = (e) => { if (isTyping()) return; const n = parseInt(e.key); if (n >= 1 && n <= opts.length) pick(n - 1) }
      addEventListener('keydown', kd)
      input.enabled = false
      this.show('choice', true); input.unlock()
    })
  }
}
export const ui = new UI()
