// @ts-check
// Shared math, seeded randomness, value noise and small geometry helpers.
// True while a text field owns the keyboard (agent chat, dev chat, menus).
// Every global key handler checks this so typing never fires a game shortcut.
/** @returns {boolean} */
export function isTyping() {
  const el = /** @type {HTMLElement | null} */ (document.activeElement);
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || el.isContentEditable;
}
/** @param {number} v @param {number} a @param {number} b @returns {number} */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** @param {number} a @param {number} b @param {number} t @returns {number} */
export const lerp = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent ease toward b. @param {number} a @param {number} b @param {number} l rate @param {number} dt seconds @returns {number} */
export const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
export const TAU = Math.PI * 2;
/** Shortest signed angle from a to b, radians. @param {number} a @param {number} b @returns {number} */
export const angDiff = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI)
        d -= TAU;
    if (d < -Math.PI)
        d += TAU;
    return d;
};
// Smoothstep easing — shared by camera moves and the header swing.
/** @param {number} k 0..1 @returns {number} */
export const smoothstep = (k) => k * k * (3 - 2 * k);
/** Seeded PRNG returning floats in [0,1). @param {number} a seed @returns {() => number} */
export function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export class RNG {
    /** @param {number} [s] */
    constructor(s = 1) { this.f = mulberry32(s); }
    next() { return this.f(); }
    /** @param {number} a @param {number} b */
    range(a, b) { return a + (b - a) * this.f(); }
    /** @param {number} a @param {number} b */
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    /** @template T @param {ArrayLike<T>} arr @returns {T} */
    pick(arr) { return arr[Math.floor(this.f() * arr.length)]; }
    sign() { return this.f() < 0.5 ? -1 : 1; }
}
export const R = new RNG(Date.now() & 0xffff);
/** @param {number} ix @param {number} iy @returns {number} */
function hash(ix, iy) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** @param {number} x @param {number} y @returns {number} */
export function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** @param {number} x @param {number} y @param {number} [o] octaves @returns {number} */
export function fbm(x, y, o = 4) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < o; i++) {
        s += a * noise2(x * f, y * f);
        f *= 2;
        a *= 0.5;
    }
    return s;
}
// distance from point to polyline; returns {d, t(index+frac), x, z}
/** @param {{x:number,z:number}[]} pts @param {number} x @param {number} z @returns {{d:number,t:number,x:number,z:number}} */
export function nearestOnPoly(pts, x, z) {
    let best = { d: 1e9, t: 0, x: 0, z: 0 };
    for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i].x, az = pts[i].z, bx = pts[i + 1].x, bz = pts[i + 1].z;
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1e-6;
        let t = ((x - ax) * dx + (z - az) * dz) / l2;
        t = clamp(t, 0, 1);
        const px = ax + dx * t, pz = az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < best.d)
            best = { d, t: i + t, x: px, z: pz };
    }
    return best;
}
/** @param {number} h hours, 0..24+ @returns {string} */
export const fmtClock = (h) => {
    let hh = Math.floor(h) % 24;
    const mm = Math.floor((h - Math.floor(h)) * 60);
    const ap = hh >= 12 ? 'PM' : 'AM';
    let h12 = hh % 12;
    if (h12 === 0)
        h12 = 12;
    return `${h12}:${String(mm).padStart(2, '0')} ${ap}`;
};
// tileable value noise (period p)
/** @param {number} ix @param {number} iy @param {number} p period @returns {number} */
function phash(ix, iy, p) {
    ix = ((ix % p) + p) % p;
    iy = ((iy % p) + p) % p;
    return hash(ix, iy);
}
/** @param {number} x @param {number} y @param {number} p period @returns {number} */
export function pnoise(x, y, p) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const a = phash(ix, iy, p), b = phash(ix + 1, iy, p), c = phash(ix, iy + 1, p), d = phash(ix + 1, iy + 1, p);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** @param {number} x @param {number} y @param {number} p period @param {number} [o] @returns {number} */
export function pfbm(x, y, p, o = 4) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < o; i++) {
        s += a * pnoise(x * f, y * f, p * f);
        n += a;
        f *= 2;
        a *= 0.5;
    }
    return s / n;
}
// Polyline length — the single shared implementation (was duplicated 3x).
/** @param {{x:number,z:number}[]} pts @returns {number} */
export const polyLen = (pts) => {
    let len = 0;
    for (let i = 1; i < pts.length; i++)
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return len;
};
