// Cached DOM lookups + write deduplication for per-frame HUD updates.
// Every setter compares against the element's *current* value, so it can never
// go stale when another module writes the same property directly.
const _els = new Map();
export function el(id) {
    if (!_els.has(id))
        _els.set(id, document.getElementById(id));
    return _els.get(id) || null;
}
export function setOpacity(id, v) {
    const e = el(id);
    if (!e)
        return;
    const s = String(v);
    if (e.style.opacity !== s)
        e.style.opacity = s;
}
export function setText(id, v) {
    const e = el(id);
    if (!e)
        return;
    const s = String(v);
    if (e.textContent !== s)
        e.textContent = s;
}
export function setClass(id, cls, on) {
    const e = el(id);
    if (!e)
        return;
    const want = !!on;
    if (e.classList.contains(cls) !== want)
        e.classList.toggle(cls, want);
}
export function setChildWidth(id, pct) {
    const e = el(id);
    if (!e || !e.firstElementChild)
        return;
    const s = pct + '%';
    if (e.firstElementChild.style.width !== s)
        e.firstElementChild.style.width = s;
}
