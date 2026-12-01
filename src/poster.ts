// Poster mode: the same garden on a 1080 square, looping with seven motion presets.

import { canvasBlob, downloadBlob, zipStore } from './download'
import type { FlowerKind } from './flowers'
import { bloomBounds, spotColor } from './flowers'
import type { Stem } from './garden'
import { layout } from './layout'
import type { Palette } from './palettes'
import type { LetterState, PoppyInfo } from './render'
import { makeLetter, renderScene } from './render'
import { hash32, hashUnit, randomSeed } from './rng'
import { clamp01, drawButterfly } from './shapes'
import { CanvasSurface, NullSurface } from './surface'
import type { Surface, V } from './surface'

export type PresetId = 'breathe' | 'grow' | 'typed' | 'gust' | 'reach' | 'scatter' | 'visitor'

export const PRESETS: { id: PresetId; title: string; sub: string; T: number }[] = [
  { id: 'breathe', title: 'Breathe', sub: 'Slow sway · 3s', T: 3000 },
  { id: 'grow', title: 'Grow & wither', sub: 'Bloom, then back · 6s', T: 6000 },
  { id: 'typed', title: 'Typed', sub: 'Type, cut, repeat · 5s', T: 5000 },
  { id: 'gust', title: 'Gust', sub: 'Wind sweeps through · 4s', T: 4000 },
  { id: 'reach', title: 'Reach', sub: 'Stems follow a light · 6s', T: 6000 },
  { id: 'scatter', title: 'Scatter', sub: 'Random bloom, fade · 6s', T: 6000 },
  { id: 'visitor', title: 'Visitor', sub: 'Butterfly drops by · 7s', T: 7000 },
]

const N = 1080
const FPS = 30
const TAU = Math.PI * 2
const smooth = (t: number) => {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}
const easeInOut = (t: number) => {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}
const bez = (a: V, b: V, c: V, d: V, t: number): V => {
  const u = 1 - t
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'garden'
  )
}

export class Poster {
  words = 'red poppy'
  seed = 7
  preset: PresetId = 'breathe'
  private letters: LetterState[] = []
  private S = 100
  private poppyA: number | null = null
  private poppyB: number | null = null
  private typeMin = 0
  private typeMax = N
  private surf: CanvasSurface
  private raf = 0
  private t0 = 0
  busy = false

  private palette: () => Palette
  private flower: () => FlowerKind

  constructor(canvas: HTMLCanvasElement, palette: () => Palette, flower: () => FlowerKind) {
    this.palette = palette
    this.flower = flower
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    this.surf = new CanvasSurface(ctx)
  }

  get T(): number {
    return PRESETS.find((p) => p.id === this.preset)?.T ?? 3000
  }

  build(): void {
    const chars = [...this.words].slice(0, 40)
    const lay = layout(chars, N, N, false)
    const letters: LetterState[] = []
    let prev: LetterState | null = null
    let wi = 0
    let wordSeed = 0
    let idx = 0
    chars.forEach((ch, i) => {
      if (ch === ' ') {
        const sp = makeLetter(' ', 0, 0, null, 0, false)
        letters.push(sp)
        prev = sp
        return
      }
      const p: LetterState | null = prev
      const startWord = !p || p.space
      if (startWord) {
        wordSeed = hash32(this.seed, wi++)
        idx = 0
      } else idx++
      const L = makeLetter(ch, wordSeed, idx, startWord || !p ? null : p.w, 0, i % 2 === 1)
      letters.push(L)
      prev = L
    })
    letters.forEach((L, i) => {
      L.x = L.tx = lay.pos[i].x
      L.y = L.ty = lay.pos[i].y
    })

    // Fit the whole garden inside a 6% margin, centred on the type.
    let ext = 1
    const S0 = lay.S
    const kind = this.flower()
    const still: V = { x: 0, y: 0 }
    const grow = (x: number, y: number, r = 0) => {
      ext = Math.max(ext, Math.abs(x - N / 2) + r, Math.abs(y - N / 2) + r)
    }
    letters.forEach((L, i) => {
      if (L.space || !L.garden) return
      grow(L.x - (L.w / 2) * S0, L.y - 0.75 * S0)
      grow(L.x + (L.w / 2) * S0, L.y + 0.25 * S0)
      const next = letters[i + 1]
      const stems = [...L.garden.stems]
      if (!next || next.space) stems.push(L.garden.tendril)
      if (next?.space) stems.push(...L.garden.cut)
      const walk = (st: Stem) => {
        for (const p of st.pts) grow(L.x + p.x * S0, L.y + p.y * S0, 0.06 * S0)
        const end = st.pts[st.pts.length - 1]
        const ex = L.x + end.x * S0
        const ey = L.y + end.y * S0
        if (st.tip.kind === 'poppy') {
          const back = st.pts[Math.max(0, st.pts.length - 3)]
          const hd = Math.atan2(end.y - back.y, end.x - back.x)
          for (const pp of st.tip.poppies) {
            const R = pp.R * S0
            const cx = ex + Math.cos(hd) * 0.38 * R + pp.dx * S0
            const cy = ey + Math.sin(hd) * 0.38 * R + pp.dy * S0
            const d = { x: cx, y: cy, R, rot: pp.rot, ph1: 0, ph2: 0, seed: pp.id, age: 1e6, face: still, bx: ex, by: ey }
            for (const c of bloomBounds(kind, { ...d, dir: Math.atan2(cy - ey, cx - ex) })) grow(c.x, c.y, c.r)
          }
        } else if (st.tip.kind === 'pod') grow(ex, ey, st.tip.len * (kind === 'lavender' ? 1.4 : 1.3) * S0)
        else if (st.tip.kind === 'leaf') grow(ex, ey, st.tip.len * S0)
        for (const lf of st.leaves) {
          const p = st.pts[Math.min(st.pts.length - 1, Math.round(lf.at * (st.pts.length - 1)))]
          grow(L.x + p.x * S0, L.y + p.y * S0, lf.len * S0)
        }
        st.branches.forEach(walk)
      }
      stems.forEach(walk)
    })
    const k = Math.min(1.25, (0.44 * N) / ext)
    for (const L of letters) {
      L.x = L.tx = N / 2 + (L.x - N / 2) * k
      L.y = L.ty = N / 2 + (L.y - N / 2) * k
    }
    this.S = S0 * k
    this.letters = letters

    const vis = letters.filter((L) => !L.space)
    this.typeMin = vis.length ? Math.min(...vis.map((L) => L.x - (L.w / 2) * this.S)) : N * 0.25
    this.typeMax = vis.length ? Math.max(...vis.map((L) => L.x + (L.w / 2) * this.S)) : N * 0.75

    // Pick the Visitor's two poppies from a dry run of the fully grown garden.
    const reg = new Map<number, PoppyInfo>()
    const keep = this.preset
    this.preset = 'breathe'
    this.frame(new NullSurface(), 0, reg)
    this.preset = keep
    const pickNear = (x: number, not: number | null) => {
      let best: number | null = null
      let bd = Infinity
      for (const [id, p] of reg) {
        if (id === not) continue
        const d = Math.abs(p.x - x) + Math.abs(p.y - N / 2) * 0.15
        if (d < bd) {
          bd = d
          best = id
        }
      }
      return best
    }
    const span = this.typeMax - this.typeMin
    this.poppyA = pickNear(this.typeMin + span * 0.25, null)
    this.poppyB = pickNear(this.typeMin + span * 0.75, this.poppyA)
  }

  regrow(): void {
    this.seed = randomSeed()
    this.build()
  }

  private setStates(t: number): void {
    const ls = this.letters
    const n = Math.max(1, ls.length)
    ls.forEach((L, i) => {
      const next = ls[i + 1]
      L.visible = true
      L.born = -1e7
      L.deadAt = null
      L.uncutAt = null
      L.cutAt = !L.space && next?.space ? -1e7 : null
      L.lastSince = !L.space && (!next || next.space) ? -1e7 : null
      L.lastUntil = null
      L.lean.x = 0
      L.lean.y = 0
    })
    const P = this.preset
    if (P === 'grow' || P === 'typed') {
      const step = P === 'grow' ? Math.min(110, 3000 / n) : Math.min(85, 3600 / n)
      const t0 = P === 'grow' ? 200 : 300
      ls.forEach((L, i) => (L.born = t0 + i * step))
      ls.forEach((L, i) => {
        if (L.space) return
        const next = ls[i + 1]
        L.lastSince = L.born
        L.lastUntil = next && !next.space ? next.born : null
        L.cutAt = next?.space ? next.born : null
      })
      if (P === 'grow') {
        const sp = Math.min(60, 900 / n)
        ls.forEach((L, i) => (L.deadAt = 4200 + (n - 1 - i) * sp))
      } else ls.forEach((L) => (L.visible = t >= L.born))
    } else if (P === 'scatter') {
      ls.forEach((L, i) => {
        L.born = 150 + hashUnit(this.seed, i * 2 + 1) * 2400
        L.deadAt = 4700 + hashUnit(this.seed, i * 2 + 2) * 600
        if (L.lastSince !== null) L.lastSince = L.born
        if (L.cutAt !== null) L.cutAt = L.born + 250
      })
    } else if (P === 'reach') {
      const lp = this.light(t)
      for (const L of ls) {
        const dx = lp.x - L.x
        const dy = lp.y - (L.y - 0.6 * this.S)
        const d = Math.hypot(dx, dy)
        if (d > 0) {
          const m = smooth(1 - d / 560)
          L.lean.x = (dx / d) * m
          L.lean.y = (dy / d) * m
        }
      }
    }
  }

  private light(t: number): V {
    const phi = (TAU * t) / this.T
    return { x: N / 2 + 430 * Math.sin(phi), y: N / 2 + 260 * Math.sin(2 * phi) }
  }

  /** Draw the loop at time t (ms, wrapped to the preset length). */
  frame(surf: Surface, tIn: number, regOut?: Map<number, PoppyInfo>): void {
    const pal = this.palette()
    const T = this.T
    const t = ((tIn % T) + T) % T
    const P = this.preset
    const S = this.S
    surf.clear(pal.bg, N, N)
    if (P === 'typed' && t >= 4400) return
    this.setStates(t)

    const phi = (TAU * t) / T
    const reg = regOut ?? new Map<number, PoppyInfo>()
    const zero: V = { x: 0, y: 0 }
    const front = N * (-0.35 + (1.9 * t) / T)
    const gust = (x: number) => {
      const d = (x - front) / 300
      return d > 0 ? Math.exp(-40 * d * d) : Math.exp(2.2 * d) * Math.cos(9 * d)
    }
    const lp = this.light(t)

    const deform = (L: LetterState, gx: number, gy: number, out: V) => {
      out.x = 0
      out.y = 0
      const h = -gy
      if (P === 'breathe' || P === 'visitor') {
        const amp = P === 'visitor' ? 0.5 : 1
        const ph = P === 'visitor' ? phi * 2 : phi
        out.x = Math.sin(ph + 0.004 * L.x + 1.1 * h) * 0.03 * S * h * amp
        out.y = Math.cos(ph + 0.003 * L.x) * 0.008 * S * h * amp
      } else if (P === 'gust') {
        const px = L.x + gx * S
        const g = gust(px)
        const ah = Math.abs(h)
        out.x = (0.13 * g + 0.012 * Math.sin(2 * phi + px * 0.004)) * S * ah
        out.y = 0.03 * g * S * ah * ah
      } else if (P === 'reach') {
        const hc = Math.max(0, Math.min(2.5, h))
        const f = 0.5 * hc * hc + 0.5 * hc
        out.x = L.lean.x * 0.14 * S * f
        out.y = L.lean.y * 0.07 * S * f
      } else {
        const tt = (t - L.born) / 1000
        if (tt > 0 && tt < 2.5) {
          const e = Math.exp(-3.2 * tt)
          const sg = L.odd ? -1 : 1
          out.x = sg * 0.07 * S * h * e * Math.sin(11 * tt)
          out.y = sg * 0.035 * S * h * e * Math.sin(11 * tt + 1.2)
        }
      }
    }
    const spin = (id: number, x: number) => {
      if (P === 'breathe') return Math.sin(phi + 0.7 * id) * 0.12
      if (P === 'visitor') return Math.sin(phi * 2 + 0.7 * id) * 0.06
      if (P === 'gust') return 0.2 * gust(x)
      return 0
    }
    const face = (_id: number, x: number, y: number): V => {
      if (P !== 'reach') return zero
      const dx = lp.x - x
      const dy = lp.y - y
      const d = Math.hypot(dx, dy)
      if (d <= 0 || d > 560) return zero
      const m = smooth(1 - d / 560) * Math.min(1, d / 40)
      return { x: (dx / d) * m, y: (dy / d) * m }
    }

    renderScene(this.letters, {
      surf,
      pal,
      now: t,
      S,
      boil: true,
      boilFrame: Math.floor(t / 120),
      witherDur: 600,
      boost: 0,
      glyphFade: false,
      deform,
      spin,
      face,
      onPoppy: (id, info) => reg.set(id, info),
      flower: this.flower(),
    })

    if (P === 'reach') {
      const r = 0.09 * S
      surf.alpha(0.22)
      surf.circle(lp.x, lp.y, r * 2.2, pal.line)
      surf.alpha(1)
      surf.circle(lp.x, lp.y, r, pal.line)
    }

    if (P === 'visitor') this.visitor(surf, pal, t, reg)

    if (P === 'typed') {
      const shown = this.letters.filter((L) => L.visible)
      const last = shown[shown.length - 1]
      const cx = last ? last.x + (last.w / 2) * S + 0.07 * S : N / 2
      const cy = last ? last.y - 0.33 * S : N / 2
      const recent = last ? t - last.born < 500 : false
      if (recent || Math.floor(t / 400) % 2 === 0) {
        const w = Math.max(2, 0.03 * S)
        const h = 0.8 * S
        surf.rect(cx - w / 2, cy - h / 2, w, h, pal.type)
      }
    }
  }

  private visitor(surf: Surface, pal: Palette, t: number, reg: Map<number, PoppyInfo>): void {
    const perch = (id: number | null, fx: number): V => {
      const p = id !== null ? reg.get(id) : undefined
      return p ? { x: p.x, y: p.y - 0.55 * p.R } : { x: fx, y: N * 0.4 }
    }
    const A = perch(this.poppyA, N * 0.3)
    const B = perch(this.poppyB, N * 0.7)
    const start = { x: -80, y: N * 0.34 }
    const exit = { x: N + 90, y: -90 }
    const pos = (tt: number): V => {
      if (tt < 1800) {
        const u = easeInOut(tt / 1800)
        return bez(start, { x: start.x + 260, y: start.y - 240 }, { x: A.x - 140, y: A.y - 200 }, A, u)
      }
      if (tt < 3400) return A
      if (tt < 4600) {
        const u = easeInOut((tt - 3400) / 1200)
        return bez(A, { x: A.x + 90, y: A.y - 230 }, { x: B.x - 90, y: B.y - 230 }, B, u)
      }
      if (tt < 6000) return B
      const u = clamp01((tt - 6000) / 1000)
      return bez(B, { x: B.x + 60, y: B.y - 160 }, { x: exit.x - 220, y: exit.y + 120 }, exit, u * u)
    }
    const p = pos(t)
    const q = pos(Math.min(t + 16, this.T - 1))
    const flying = t < 1800 || (t >= 3400 && t < 4600) || t >= 6000
    const ts = t / 1000
    let open: number
    if (flying) open = Math.abs(Math.cos(17 * ts))
    else {
      const flap = (t >= 2400 && t < 2800) || (t >= 5000 && t < 5300)
      open = flap ? Math.abs(Math.cos(17 * ts)) : 0.25 + 0.15 * Math.sin(2.3 * ts)
    }
    const vx = (q.x - p.x) / 16
    const tilt = flying ? Math.max(-0.5, Math.min(0.5, vx * 1.6)) : 0
    const bob = flying ? Math.sin(13 * ts) * 0.6 : 0
    drawButterfly(surf, pal, p.x, p.y + bob, Math.max(14, 0.15 * this.S), tilt, open, spotColor(pal, this.flower()))
  }

  // ---------- live preview ----------
  play(): void {
    if (this.raf) return
    this.t0 = performance.now()
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      if (!this.busy) this.frame(this.surf, performance.now() - this.t0)
    }
    this.raf = requestAnimationFrame(loop)
  }

  pause(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  restart(): void {
    this.t0 = performance.now()
  }

  // ---------- export ----------
  static videoMime(): string | null {
    if (typeof MediaRecorder === 'undefined') return null
    const list = [
      'video/mp4;codecs=avc1.640028',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ]
    return list.find((m) => MediaRecorder.isTypeSupported(m)) ?? null
  }

  private offscreen(): { c: HTMLCanvasElement; s: CanvasSurface } {
    const c = document.createElement('canvas')
    c.width = N
    c.height = N
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')
    return { c, s: new CanvasSurface(ctx) }
  }

  async exportVideo(progress: (msg: string) => void): Promise<string> {
    const mime = Poster.videoMime()
    if (!mime) throw new Error('This browser cannot record video')
    const frames = Math.round((this.T / 1000) * FPS)
    const { c, s } = this.offscreen()
    this.frame(s, 0)
    let stream = c.captureStream(0)
    let track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
    const manual = typeof track.requestFrame === 'function'
    if (!manual) {
      stream = c.captureStream(FPS)
      track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 14_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()))
    rec.start()
    const t0 = performance.now()
    for (let i = 0; i < frames; i++) {
      this.frame(s, (i * 1000) / FPS)
      if (manual) track.requestFrame()
      progress(`Recording ${i + 1}/${frames}`)
      await sleep(Math.max(0, t0 + ((i + 1) * 1000) / FPS - performance.now()))
    }
    rec.stop()
    await stopped
    track.stop()
    const ext = mime.includes('mp4') ? 'mp4' : 'webm'
    downloadBlob(new Blob(chunks, { type: mime.split(';')[0] }), `letterbloom-${slug(this.words)}-${this.preset}.${ext}`)
    return `Saved ${ext.toUpperCase()} · ${frames} frames`
  }

  async exportFrames(progress: (msg: string) => void): Promise<string> {
    const frames = Math.round((this.T / 1000) * FPS)
    const { c, s } = this.offscreen()
    const files: { name: string; data: Uint8Array }[] = []
    for (let i = 0; i < frames; i++) {
      this.frame(s, (i * 1000) / FPS)
      const blob = await canvasBlob(c)
      files.push({ name: `frame-${String(i + 1).padStart(4, '0')}.png`, data: new Uint8Array(await blob.arrayBuffer()) })
      progress(`Rendering ${i + 1}/${frames}`)
    }
    progress('Packing zip')
    downloadBlob(zipStore(files), `letterbloom-${slug(this.words)}-${this.preset}-frames.zip`)
    return `Saved ${frames} PNG frames`
  }
}
