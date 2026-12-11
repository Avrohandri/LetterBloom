// Type mode: the live garden. Keyboard and phone input, layout easing,
// cursor lean, butterflies, planted flowers, PNG and SVG export.

import { Butterfly } from './butterfly'
import { canvasBlob, downloadBlob, slug } from './download'
import type { FlowerChoice } from './flowers'
import { bloomPerch, drawBloom, kindFor, spotColor } from './flowers'
import { glyphW, layout } from './layout'
import type { Palette } from './palettes'
import type { LetterState, PoppyInfo } from './render'
import { makeLetter, rebloomAge, renderScene } from './render'
import { hashUnit, randomSeed } from './rng'
import type { PoppyDraw } from './shapes'
import { clamp01, easeOut } from './shapes'
import { CanvasSurface, SvgSurface } from './surface'
import type { Surface, V } from './surface'

const ZWSP = '​'
const MAX_LETTERS = 80
const smooth = (t: number) => {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}

interface Planted {
  id: number
  x: number
  y: number
  R: number
  rot: number
  ph1: number
  ph2: number
  born: number
}

export interface TypeDeps {
  canvas: HTMLCanvasElement
  input: HTMLInputElement
  palette: () => Palette
  flower: () => FlowerChoice
  reduced: () => boolean
  coarse: boolean
  active: () => boolean
  /** Called with the live text whenever it changes. */
  onText?: (text: string) => void
}

export class TypeMode {
  private d: TypeDeps
  private surf: CanvasSurface
  letters: LetterState[] = []
  private S = 0
  private targetS = 0
  private W = 1
  private H = 1
  private dpr = 1
  private caret = { x: 0, y: 0, tx: 0, ty: 0 }
  private wasWrapped = false
  private pointer: V | null = null
  private flies: Butterfly[] = []
  private planted: Planted[] = []
  private reg = new Map<number, PoppyInfo>()
  private faces = new Map<number, { v: V; f: number }>()
  private frameNo = 0
  private lastKey = -1e9
  private loadT = performance.now()
  private now = performance.now()
  private lastT = 0
  private dt = 16
  private raf = 0
  private handled = false
  private composing = false
  private down: { x: number; y: number; t: number } | null = null
  private lastTap = { t: -1e9, x: 0, y: 0 }
  private lastPlant = -1e9
  private rebloomAt: number | undefined
  private nextVisit = 0

  constructor(d: TypeDeps) {
    this.d = d
    const ctx = d.canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    this.surf = new CanvasSurface(ctx)
    this.resetField()
    this.bind()
    this.resize()
  }

  get text(): string {
    return this.live()
      .map((L) => L.ch)
      .join('')
  }

  start(): void {
    if (this.raf) return
    this.lastT = 0
    this.raf = requestAnimationFrame(this.tick)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  focus(): void {
    this.d.input.focus({ preventScroll: true })
  }

  resize(): void {
    const c = this.d.canvas
    this.W = Math.max(1, c.clientWidth)
    this.H = Math.max(1, c.clientHeight)
    // Above 2x the extra pixels are invisible on a phone but still cost fill time.
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.round(this.W * this.dpr)
    c.height = Math.round(this.H * this.dpr)
    this.relayout(true)
    if (!this.raf) this.paint(true, false)
  }

  /** The flower kind changed: every open bloom folds away and grows again as the new kind. */
  rebloom(): void {
    this.rebloomAt = performance.now()
    if (!this.raf) this.paint(true, false)
  }

  /** Called when the web font finishes loading. */
  refreshGlyphs(): void {
    for (const L of this.letters) L.w = glyphW(L.ch)
    this.relayout(false)
  }

  // ---------- text model ----------
  private live(): LetterState[] {
    return this.letters.filter((L) => L.deadAt === null)
  }

  private relayout(snap: boolean): void {
    const live = this.live()
    this.d.onText?.(live.map((L) => L.ch).join(''))
    const res = layout(
      live.map((L) => L.ch),
      this.W,
      this.H,
      this.wasWrapped,
    )
    this.wasWrapped = res.wrapped
    this.targetS = res.S
    live.forEach((L, i) => {
      L.tx = res.pos[i].x
      L.ty = res.pos[i].y
    })
    const last = live[live.length - 1]
    if (last) {
      this.caret.tx = last.tx + (last.w / 2) * res.S + 0.07 * res.S
      this.caret.ty = last.ty - 0.33 * res.S
    } else {
      this.caret.tx = this.W / 2
      this.caret.ty = this.H / 2
    }
    if (snap || this.d.reduced()) {
      this.S = this.targetS
      for (const L of live) {
        L.x = L.tx
        L.y = L.ty
      }
      this.caret.x = this.caret.tx
      this.caret.y = this.caret.ty
    }
  }

  private addChar(ch: string): void {
    const now = performance.now()
    const live = this.live()
    if (live.length >= MAX_LETTERS) return
    const last = live[live.length - 1]
    this.lastKey = now
    if (ch === ' ') {
      if (!last || last.space) return
      last.cutAt = now
      last.uncutAt = null
      const sp = makeLetter(' ', last.wordSeed, 0, null, now, false)
      this.letters.push(sp)
      this.relayout(false)
      sp.x = sp.tx
      sp.y = sp.ty
      return
    }
    const prev = last && !last.space ? last : null
    const wordSeed = prev ? prev.wordSeed : randomSeed()
    const idx = prev ? prev.idx + 1 : 0
    if (prev) prev.lastUntil = now
    const L = makeLetter(ch, wordSeed, idx, prev ? prev.w : null, now, live.length % 2 === 1)
    this.letters.push(L)
    this.relayout(false)
    L.x = L.tx
    L.y = L.ty
  }

  private wither(): void {
    const now = performance.now()
    const live = this.live()
    const L = live[live.length - 1]
    this.lastKey = now
    if (!L) return
    L.deadAt = now
    const prev = live[live.length - 2]
    if (prev && !prev.space) {
      if (L.space) prev.uncutAt = now
      else {
        prev.lastSince = now
        prev.lastUntil = null
      }
    }
    this.relayout(false)
  }

  private clearAll(): void {
    const now = performance.now()
    this.lastKey = now
    for (const L of this.live()) L.deadAt = now
    this.relayout(false)
  }

  // ---------- input ----------
  private resetField(): void {
    const i = this.d.input
    i.value = ZWSP
    try {
      i.setSelectionRange(1, 1)
    } catch {
      /* not focusable yet */
    }
  }

  private flag(): void {
    this.handled = true
    setTimeout(() => (this.handled = false), 0)
  }

  private diffField(): void {
    const v = this.d.input.value
    const prev = ZWSP
    let i = 0
    while (i < v.length && i < prev.length && v[i] === prev[i]) i++
    const removed = prev.length - i
    for (let k = 0; k < removed; k++) this.wither()
    for (const ch of v.slice(i)) {
      if (ch === ZWSP) continue
      if (ch === '\n' || ch === '\r') this.clearAll()
      else if (/\s/.test(ch)) this.addChar(' ')
      else this.addChar(ch)
    }
    this.resetField()
  }

  onKeyDown = (e: KeyboardEvent): void => {
    if (!this.d.active()) return
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (e.shiftKey) this.exportSVG()
        else void this.exportPNG()
      }
      return
    }
    if (e.altKey || e.isComposing || e.keyCode === 229) return
    const onButton = document.activeElement instanceof HTMLButtonElement
    const k = e.key
    if (k === 'Enter') {
      if (onButton) return
      e.preventDefault()
      this.clearAll()
      this.flag()
    } else if (k === ' ' || k === 'Spacebar') {
      if (onButton) return
      e.preventDefault()
      this.addChar(' ')
      this.flag()
    } else if (k === 'Backspace') {
      e.preventDefault()
      this.wither()
      this.flag()
    } else if ([...k].length === 1) {
      e.preventDefault()
      this.addChar(k)
      this.flag()
    }
  }

  private bind(): void {
    const { input, canvas } = this.d
    input.addEventListener('input', () => {
      if (this.composing) return
      if (this.handled) {
        this.resetField()
        return
      }
      this.diffField()
    })
    input.addEventListener('compositionstart', () => (this.composing = true))
    input.addEventListener('compositionend', () => {
      this.composing = false
      this.diffField()
    })

    const local = (e: PointerEvent): V => {
      const r = canvas.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    canvas.addEventListener('pointerdown', (e) => {
      const p = local(e)
      this.down = { ...p, t: performance.now() }
      if (e.pointerType !== 'mouse') this.pointer = p
    })
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || this.down) this.pointer = local(e)
    })
    canvas.addEventListener('pointerup', (e) => {
      const p = local(e)
      const dn = this.down
      this.down = null
      if (e.pointerType !== 'mouse') this.pointer = null
      if (dn && Math.hypot(p.x - dn.x, p.y - dn.y) < 12) this.tap(p)
      if (this.d.coarse) this.focus()
    })
    canvas.addEventListener('pointercancel', () => {
      this.down = null
      this.pointer = null
    })
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.pointer = null
    })
    document.addEventListener('mouseleave', () => (this.pointer = null))
    window.addEventListener('blur', () => (this.pointer = null))
  }

  private tap(p: V): void {
    const now = performance.now()
    const lt = this.lastTap
    if (now - lt.t < 340 && Math.hypot(p.x - lt.x, p.y - lt.y) < 40) {
      if (now - this.lastPlant > 1800) this.plant(p, now)
      this.lastTap = { t: -1e9, x: 0, y: 0 }
      return
    }
    this.lastTap = { t: now, x: p.x, y: p.y }
    this.spawnFly(p, now)
  }

  private spawnFly(p: V, now: number): void {
    const active = this.flies.filter((f) => f.state !== 'leave')
    if (active.length >= 6) active[0].leave(this.W)
    const f = new Butterfly(p, this.W, this.H, now)
    const id = f.pick(this.reg, this.taken(), p, now)
    if (id !== null) f.target = id
    else {
      f.state = 'wander'
      f.until = now + 7000
    }
    this.flies.push(f)
  }

  private taken(): Set<number> {
    return new Set(this.flies.map((b) => b.target).filter((t): t is number => t !== null))
  }

  /**
   * Butterflies visit on their own while the garden has open blooms: one arrives every
   * 4 to 9 seconds, up to three at a time. A perched one stays 7 to 14 seconds, then
   * usually hops to another flower and sometimes flies off.
   */
  private visits(now: number): void {
    if (this.d.reduced()) return
    for (const f of this.flies) {
      if (f.state !== 'perch' || !f.restless) continue
      f.restless = false
      const taken = this.taken()
      if (f.target !== null) taken.add(f.target)
      const id = Math.random() < 0.7 ? f.pick(this.reg, taken, { x: f.x + (Math.random() - 0.5) * this.W, y: f.y }, now) : null
      if (id !== null) {
        f.target = id
        f.state = 'fly'
      } else f.leave(this.W)
    }
    const open = [...this.reg.values()].some((p) => now - p.bornAt > 700)
    if (!open) {
      this.nextVisit = Math.max(this.nextVisit, now + 1800)
      return
    }
    if (now < this.nextVisit) return
    this.nextVisit = now + 4000 + Math.random() * 5000
    const ambient = this.flies.filter((f) => f.ambient && f.state !== 'leave')
    if (ambient.length >= 3) return
    const p = { x: Math.random() * this.W, y: this.H * (0.3 + Math.random() * 0.4) }
    const f = new Butterfly(p, this.W, this.H, now)
    const id = f.pick(this.reg, this.taken(), p, now)
    if (id === null) return
    f.target = id
    f.ambient = true
    this.flies.push(f)
  }

  private plant(p: V, now: number): void {
    this.lastPlant = now
    if (this.planted.length >= 14) this.planted.shift()
    const s = Math.random() * 1e9
    this.planted.push({
      id: (s | 0) ^ 0x5eed,
      x: p.x,
      y: p.y,
      R: 0.24 * this.S,
      rot: (Math.random() - 0.5) * 1,
      ph1: Math.random() * Math.PI * 2,
      ph2: Math.random() * Math.PI * 2,
      born: now,
    })
  }

  // ---------- frame ----------
  private tick = (): void => {
    this.raf = requestAnimationFrame(this.tick)
    const now = performance.now()
    const dt = this.lastT ? Math.min(64, now - this.lastT) : 16
    this.lastT = now
    this.dt = dt
    this.now = now
    const reduced = this.d.reduced()

    const k = reduced ? 1 : 1 - Math.exp(-dt / 80)
    this.S += (this.targetS - this.S) * k
    for (const L of this.letters) {
      if (L.deadAt !== null) continue
      L.x += (L.tx - L.x) * k
      L.y += (L.ty - L.y) * k
    }
    this.caret.x += (this.caret.tx - this.caret.x) * k
    this.caret.y += (this.caret.ty - this.caret.y) * k

    const kl = 1 - Math.pow(1 - 0.07, dt / 16.67)
    const reach = Math.max(260, 3.2 * this.S)
    for (const L of this.letters) {
      let tx = 0
      let ty = 0
      const p = this.pointer
      if (p && !reduced && L.deadAt === null && !L.space) {
        const dx = p.x - L.x
        const dy = p.y - (L.y - 0.6 * this.S)
        const d = Math.hypot(dx, dy)
        if (d > 0) {
          const m = smooth(1 - d / reach)
          tx = (dx / d) * m
          ty = (dy / d) * m
        }
      }
      L.lean.x += (tx - L.lean.x) * kl
      L.lean.y += (ty - L.lean.y) * kl
    }

    const keep = reduced ? 0 : 300
    this.letters = this.letters.filter((L) => L.deadAt === null || now - L.deadAt < keep)
    for (const L of this.letters) {
      if (L.uncutAt !== null && now - L.uncutAt > keep) {
        L.cutAt = null
        L.uncutAt = null
      }
    }

    this.paint(true, true)
    this.frameNo++
    if (this.frameNo % 120 === 0) {
      for (const [id, e] of this.faces) if (e.f < this.frameNo - 4) this.faces.delete(id)
    }
  }

  private paint(caret: boolean, simulate: boolean): void {
    this.surf.setScale(this.dpr)
    this.draw(this.surf, caret, simulate)
  }

  private draw(surf: Surface, caret: boolean, simulate: boolean): void {
    const pal = this.d.palette()
    const kind = this.d.flower()
    const reduced = this.d.reduced()
    const now = this.now
    const S = this.S
    const boost = reduced ? 1e7 : 0
    surf.clear(pal.bg, this.W, this.H)
    if (simulate) this.reg.clear()

    const kF = 1 - Math.pow(1 - 0.09, this.dt / 16.67)
    const face = (id: number, x: number, y: number): V => {
      let e = this.faces.get(id)
      if (!e) {
        e = { v: { x: 0, y: 0 }, f: 0 }
        this.faces.set(id, e)
      }
      e.f = this.frameNo
      if (simulate) {
        let tx = 0
        let ty = 0
        const p = this.pointer
        if (p && !reduced) {
          const dx = p.x - x
          const dy = p.y - y
          const d = Math.hypot(dx, dy)
          if (d > 0 && d < 300) {
            const m = smooth(1 - d / 300) * Math.min(1, d / 40)
            tx = (dx / d) * m
            ty = (dy / d) * m
          }
        }
        e.v.x += (tx - e.v.x) * kF
        e.v.y += (ty - e.v.y) * kF
      }
      return { x: e.v.x, y: e.v.y }
    }

    renderScene(this.letters, {
      surf,
      pal,
      now,
      S,
      boil: !reduced,
      boilFrame: Math.floor(now / 120),
      witherDur: 260,
      boost,
      glyphFade: true,
      deform: (L, _gx, gy, out) => {
        out.x = 0
        out.y = 0
        if (reduced) return
        const h = -gy
        const t = (now - L.born) / 1000
        if (t < 2.5) {
          const e = Math.exp(-3.2 * t)
          const sg = L.odd ? -1 : 1
          out.x += sg * 0.07 * S * h * e * Math.sin(11 * t)
          out.y += sg * 0.035 * S * h * e * Math.sin(11 * t + 1.2)
        }
        const lx = L.lean.x
        const ly = L.lean.y
        if (lx !== 0 || ly !== 0) {
          const hc = Math.max(0, Math.min(2.5, h))
          const f = 0.5 * hc * hc + 0.5 * hc
          out.x += lx * 0.1 * S * f
          out.y += ly * 0.05 * S * f
        }
      },
      face,
      onPoppy: simulate ? (id, info) => this.reg.set(id, info) : undefined,
      flower: kind,
      rebloomAt: this.rebloomAt,
    })

    // Planted flowers.
    this.planted = this.planted.filter((p) => now - p.born < 60000)
    for (const p of this.planted) {
      const age = now - p.born
      const a = clamp01((60000 - age) / 2200)
      const y = p.y + (1 - a) * 0.3 * p.R
      const br = !reduced ? (hashUnit(p.id, Math.floor(now / 120) * 3 + 2) - 0.5) * 0.07 : 0
      const d: PoppyDraw = {
        x: p.x,
        y,
        R: p.R,
        rot: p.rot + br,
        ph1: p.ph1,
        ph2: p.ph2,
        seed: p.id,
        age: rebloomAge({ now, boost, rebloomAt: this.rebloomAt }, p.id, age + boost),
        face: face(p.id, p.x, y),
        bx: p.x,
        by: y + 0.38 * p.R,
        dir: -Math.PI / 2,
      }
      surf.alpha(a)
      drawBloom(kindFor(kind, p.id), surf, pal, d)
      surf.alpha(1)
      if (simulate) {
        const q = bloomPerch(kindFor(kind, p.id), d)
        this.reg.set(p.id, { x: q.x, y: q.y, R: q.R, bornAt: p.born - boost })
      }
    }

    // Butterflies.
    const size = Math.max(14, 0.15 * S)
    if (simulate) {
      this.visits(now)
      for (const f of this.flies) f.update(this.dt, now, this.reg, this.W, this.H)
      this.flies = this.flies.filter((f) => !f.gone)
    }
    const spot = spotColor(pal, kind)
    for (const f of this.flies) f.draw(surf, pal, size, now, spot)

    if (caret) {
      const grow = reduced ? 1 : easeOut((now - this.loadT) / 600)
      const h = 0.8 * S * grow
      const w = Math.max(2, 0.03 * S)
      const on = now - this.lastKey < 500 || Math.floor((now - this.loadT) / 530) % 2 === 0
      if (on && h > 0.5) surf.rect(this.caret.x - w / 2, this.caret.y - h / 2, w, h, pal.type)
    }
  }

  // ---------- export ----------
  async exportPNG(): Promise<void> {
    this.paint(false, false)
    const blob = await canvasBlob(this.d.canvas)
    downloadBlob(blob, `letterbloom-${slug(this.text)}.png`)
  }

  exportSVG(): void {
    const svg = new SvgSurface()
    this.draw(svg, false, false)
    downloadBlob(new Blob([svg.toString(this.W, this.H)], { type: 'image/svg+xml' }), `letterbloom-${slug(this.text)}.svg`)
  }
}
