// Cached DOM lookups + write deduplication for per-frame HUD updates.
// Every setter compares against the element's *current* value, so it can never
// go stale when another module writes the same property directly.

const _els = new Map<string, HTMLElement | null>()

export function el(id: string): HTMLElement | null {
  if (!_els.has(id)) _els.set(id, document.getElementById(id))
  return _els.get(id) || null
}

export function setOpacity(id: string, v: number | string): void {
  const e = el(id); if (!e) return
  const s = String(v)
  if (e.style.opacity !== s) e.style.opacity = s
}

export function setText(id: string, v: number | string): void {
  const e = el(id); if (!e) return
  const s = String(v)
  if (e.textContent !== s) e.textContent = s
}

export function setClass(id: string, cls: string, on: boolean): void {
  const e = el(id); if (!e) return
  const want = !!on
  if (e.classList.contains(cls) !== want) e.classList.toggle(cls, want)
}

export function setChildWidth(id: string, pct: number | string): void {
  const e = el(id); if (!e || !e.firstElementChild) return
  const s = pct + '%'
  if ((e.firstElementChild as HTMLElement).style.width !== s) (e.firstElementChild as HTMLElement).style.width = s
}
