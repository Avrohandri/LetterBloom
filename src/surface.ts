// One drawing interface, two backends: the live canvas and the SVG export.
// Closed shapes run through the midpoints of consecutive points with quadratic
// curves; open strokes use round caps and joins.
//
// shape() and line() take a shape in its own local coordinates plus a matrix.
// The local shape never changes for a given key, so the canvas builds its path
// once, keeps it as a Path2D and only moves it with a transform each frame.

import { fontString } from './layout'

export interface V {
  x: number
  y: number
}

/** 2D affine: x' = a x + c y + e, y' = b x + d y + f */
export type M = [number, number, number, number, number, number]

const applyM = (m: M, pts: V[]): V[] =>
  pts.map((p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }))

export interface Surface {
  /** Fill the closed local shape named key, placed by m. */
  shape(key: string, local: () => V[], m: M, color: string): void
  /** Stroke the open local polyline named key, placed by m. width is in output pixels. */
  line(key: string, local: () => V[], m: M, width: number, color: string): void
  clear(color: string, w: number, h: number): void
  fill(pts: V[], color: string): void
  stroke(pts: V[], width: number, color: string): void
  circle(x: number, y: number, r: number, color: string): void
  rect(x: number, y: number, w: number, h: number, color: string): void
  text(ch: string, x: number, y: number, size: number, color: string): void
  alpha(a: number): void
}

const mid = (a: V, b: V): V => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

function closedPath(pts: V[]): Path2D {
  const path = new Path2D()
  const n = pts.length
  if (n < 3) return path
  const m0 = mid(pts[n - 1], pts[0])
  path.moveTo(m0.x, m0.y)
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % n]
    path.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
  }
  path.closePath()
  return path
}

function openPath(pts: V[]): Path2D {
  const path = new Path2D()
  const n = pts.length
  if (n < 2) return path
  path.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < n - 1; i++) {
    const p = pts[i]
    const q = pts[i + 1]
    path.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
  }
  path.lineTo(pts[n - 1].x, pts[n - 1].y)
  return path
}

// Shared by every canvas (Type mode, poster preview, exports). Cleared when it grows
// past a few thousand shapes, which only happens after many words.
const fills = new Map<string, Path2D>()
const lines = new Map<string, Path2D>()
function cached(map: Map<string, Path2D>, key: string, build: () => Path2D): Path2D {
  let p = map.get(key)
  if (!p) {
    if (map.size > 4000) map.clear()
    p = build()
    map.set(key, p)
  }
  return p
}

export class CanvasSurface implements Surface {
  ctx: CanvasRenderingContext2D
  /** Device-pixel scale applied under every drawing call. */
  private k = 1
  private font = ''
  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx
  }
  /** Reset the transform to the device-pixel scale. */
  setScale(k: number): void {
    this.k = k
    this.ctx.setTransform(k, 0, 0, k, 0, 0)
  }
  private place(m: M): boolean {
    const k = this.k
    if (Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-6) return false
    this.ctx.setTransform(k * m[0], k * m[1], k * m[2], k * m[3], k * m[4], k * m[5])
    return true
  }
  shape(key: string, local: () => V[], m: M, color: string): void {
    const path = cached(fills, key, () => closedPath(local()))
    if (!this.place(m)) return
    const c = this.ctx
    c.fillStyle = color
    c.fill(path)
    c.setTransform(this.k, 0, 0, this.k, 0, 0)
  }
  line(key: string, local: () => V[], m: M, width: number, color: string): void {
    if (width <= 0) return
    const path = cached(lines, key, () => openPath(local()))
    if (!this.place(m)) return
    const c = this.ctx
    c.lineWidth = width / Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = color
    c.stroke(path)
    c.setTransform(this.k, 0, 0, this.k, 0, 0)
  }
  clear(color: string, w: number, h: number): void {
    const c = this.ctx
    c.globalAlpha = 1
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
  }
  fill(pts: V[], color: string): void {
    const n = pts.length
    if (n < 3) return
    const c = this.ctx
    c.beginPath()
    const m0 = mid(pts[n - 1], pts[0])
    c.moveTo(m0.x, m0.y)
    for (let i = 0; i < n; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % n]
      c.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
    }
    c.closePath()
    c.fillStyle = color
    c.fill()
  }
  stroke(pts: V[], width: number, color: string): void {
    const n = pts.length
    if (n < 2 || width <= 0) return
    const c = this.ctx
    c.beginPath()
    c.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i]
      const q = pts[i + 1]
      c.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
    }
    c.lineTo(pts[n - 1].x, pts[n - 1].y)
    c.lineWidth = width
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = color
    c.stroke()
  }
  circle(x: number, y: number, r: number, color: string): void {
    if (r <= 0) return
    const c = this.ctx
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color
    this.ctx.fillRect(x, y, w, h)
  }
  text(ch: string, x: number, y: number, size: number, color: string): void {
    const c = this.ctx
    // Setting ctx.font parses the string, so only do it when the size changes.
    const f = fontString(size)
    if (f !== this.font) {
      c.font = f
      this.font = f
    }
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    c.fillStyle = color
    c.fillText(ch, x, y)
  }
  alpha(a: number): void {
    this.ctx.globalAlpha = a
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export class SvgSurface implements Surface {
  parts: string[] = []
  private a = 1
  shape(_key: string, local: () => V[], m: M, color: string): void {
    this.fill(applyM(m, local()), color)
  }
  line(_key: string, local: () => V[], m: M, width: number, color: string): void {
    this.stroke(applyM(m, local()), width, color)
  }
  private op(): string {
    return this.a < 1 ? ` opacity="${r2(this.a)}"` : ''
  }
  clear(color: string, w: number, h: number): void {
    this.parts.push(`<rect width="${r2(w)}" height="${r2(h)}" fill="${color}"/>`)
  }
  fill(pts: V[], color: string): void {
    const n = pts.length
    if (n < 3) return
    const m0 = mid(pts[n - 1], pts[0])
    let d = `M${r2(m0.x)} ${r2(m0.y)}`
    for (let i = 0; i < n; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % n]
      d += `Q${r2(p.x)} ${r2(p.y)} ${r2((p.x + q.x) / 2)} ${r2((p.y + q.y) / 2)}`
    }
    this.parts.push(`<path d="${d}Z" fill="${color}"${this.op()}/>`)
  }
  stroke(pts: V[], width: number, color: string): void {
    const n = pts.length
    if (n < 2 || width <= 0) return
    let d = `M${r2(pts[0].x)} ${r2(pts[0].y)}`
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i]
      const q = pts[i + 1]
      d += `Q${r2(p.x)} ${r2(p.y)} ${r2((p.x + q.x) / 2)} ${r2((p.y + q.y) / 2)}`
    }
    d += `L${r2(pts[n - 1].x)} ${r2(pts[n - 1].y)}`
    this.parts.push(
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="${r2(width)}" stroke-linecap="round" stroke-linejoin="round"${this.op()}/>`,
    )
  }
  circle(x: number, y: number, r: number, color: string): void {
    if (r <= 0) return
    this.parts.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="${color}"${this.op()}/>`)
  }
  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.parts.push(`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" fill="${color}"${this.op()}/>`)
  }
  text(ch: string, x: number, y: number, size: number, color: string): void {
    this.parts.push(
      `<text x="${r2(x)}" y="${r2(y)}" font-family="'Playfair Display', Georgia, serif" font-weight="600" font-size="${r2(size)}" text-anchor="middle" fill="${color}"${this.op()}>${esc(ch)}</text>`,
    )
  }
  alpha(a: number): void {
    this.a = a
  }
  toString(w: number, h: number, font = true): string {
    const href = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600&amp;display=swap'
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="0 0 ${r2(w)} ${r2(h)}">` +
      (font ? `<style>@import url('${href}');</style>` : '') +
      this.parts.join('') +
      '</svg>'
    )
  }
}

/** Swallows every call. Used to measure poppy positions without drawing. */
export class NullSurface implements Surface {
  shape(): void {}
  line(): void {}
  clear(): void {}
  fill(): void {}
  stroke(): void {}
  circle(): void {}
  rect(): void {}
  text(): void {}
  alpha(): void {}
}
