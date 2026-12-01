// Garden generation. All geometry is in units of the type size S, relative to
// the letter's baseline centre (negative y is up). w is the letter width in S.

import { Rng, hash32 } from './rng'
import type { V } from './surface'

export type Layer = 0 | 1

export interface Seg {
  a: number
  b: number
  layer: Layer
}

export interface Hair {
  at: number
  side: number
}

export interface LeafSpec {
  id: number
  at: number
  side: number
  angle: number
  len: number
  bend: number
  layer: Layer
}

export interface PoppySpec {
  id: number
  R: number
  rot: number
  ph1: number
  ph2: number
  layer: Layer
  /** Offset from the default centre, in S units (used by twins). */
  dx: number
  dy: number
  delay: number
}

export type Tip =
  | { kind: 'poppy'; poppies: PoppySpec[] }
  | { kind: 'pod'; id: number; len: number; layer: Layer }
  | { kind: 'leaf'; id: number; len: number; bend: number; layer: Layer }
  | { kind: 'none' }

export interface Stem {
  id: number
  pts: V[]
  cum: number[]
  len: number
  width: number
  delay: number
  dur: number
  segs: Seg[]
  hairs: Hair[]
  leaves: LeafSpec[]
  tip: Tip
  branches: Stem[]
}

export interface WordParams {
  poppy: number
  leafy: number
  lean: number
  bloom: number
  curvy: number
  bridge: number
}

export interface LetterGarden {
  stems: Stem[]
  tendril: Stem
  cut: Stem[]
}

export function wordParams(seed: number): WordParams {
  const r = new Rng(hash32(seed, 0x77))
  return {
    poppy: r.range(0.24, 0.46),
    leafy: r.range(0.6, 1.4),
    lean: r.range(-0.3, 0.3),
    bloom: r.range(0.85, 1.3),
    curvy: r.range(0.8, 1.4),
    bridge: Math.min(0.95, r.range(0.45, 0.8)),
  }
}

const TAU = Math.PI * 2
const STEM_W = 0.017

function measure(pts: V[]): { cum: number[]; len: number } {
  const cum = [0]
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    cum.push(len)
  }
  return { cum, len }
}

function vine(r: Rng, base: V, dir: number, len: number, curvy: number): V[] {
  const amp = r.range(0.35, 0.8) * curvy
  const waves = r.range(1, 2.6)
  const bend = r.range(-0.6, 0.6)
  const phase = r.range(0, TAU)
  const step = len / 40
  const pts: V[] = [{ ...base }]
  let x = base.x
  let y = base.y
  for (let i = 1; i <= 40; i++) {
    const u = i / 40
    const h = dir + bend * u + amp * Math.sin(u * Math.PI * waves + phase) * Math.min(1, 3 * u)
    x += step * Math.cos(h)
    y += step * Math.sin(h)
    pts.push({ x, y })
  }
  return pts
}

function endHeading(pts: V[]): number {
  const n = pts.length
  const a = pts[Math.max(0, n - 3)]
  const b = pts[n - 1]
  return Math.atan2(b.y - a.y, b.x - a.x)
}

/** Append a 1.6-turn spiral (14 points) to either side of the tip. */
function curl(r: Rng, pts: V[]): V[] {
  const tip = pts[pts.length - 1]
  const h = endHeading(pts)
  const s = r.sign()
  const rad = r.range(0.05, 0.1)
  const nrm = h + (s * Math.PI) / 2
  const cx = tip.x + rad * Math.cos(nrm)
  const cy = tip.y + rad * Math.sin(nrm)
  const a0 = nrm + Math.PI
  const out = pts.slice()
  for (let i = 1; i <= 14; i++) {
    const f = i / 14
    const a = a0 + s * f * 1.6 * TAU
    const rr = rad * (1 - 0.5 * f)
    out.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) })
  }
  return out
}

function bezier(p0: V, p1: V, p2: V, p3: V, n: number): V[] {
  const out: V[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    })
  }
  return out
}

function truncate(pts: V[], frac: number): V[] {
  const { cum, len } = measure(pts)
  const target = len * frac
  const out: V[] = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] >= target) {
      const f = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
      out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f })
      return out
    }
    out.push(pts[i])
  }
  return out
}

/** Point and heading at fraction f of a polyline's length. */
export function along(pts: V[], cum: number[], len: number, f: number): { p: V; ang: number } {
  const target = len * Math.max(0, Math.min(1, f))
  let i = 1
  while (i < pts.length - 1 && cum[i] < target) i++
  const a = pts[i - 1]
  const b = pts[i]
  const span = cum[i] - cum[i - 1] || 1
  const t = Math.max(0, Math.min(1, (target - cum[i - 1]) / span))
  return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ang: Math.atan2(b.y - a.y, b.x - a.x) }
}

export function layerAt(segs: Seg[], f: number): Layer {
  for (const s of segs) if (f <= s.b) return s.layer
  return segs[segs.length - 1].layer
}

/** Split into 1 to 3 segments alternating behind (0) and in front of (1) the letters. */
function weave(r: Rng, start?: Layer): Seg[] {
  const n = 1 + Math.floor(r.next() * 3)
  const cuts: number[] = []
  for (let i = 0; i < n; i++) cuts.push(r.range(0.15, 0.85))
  cuts.sort((a, b) => a - b)
  let layer: Layer = start ?? (r.chance(0.5) ? 0 : 1)
  const segs: Seg[] = []
  let a = 0
  for (const c of cuts) {
    const gap = r.chance(0.3) ? r.range(0.02, 0.05) : 0
    const b = c - gap / 2
    if (b > a + 0.01) {
      segs.push({ a, b, layer })
      layer = layer === 0 ? 1 : 0
    }
    a = Math.max(a, c + gap / 2)
  }
  segs.push({ a: Math.min(a, 0.99), b: 1, layer })
  return segs
}

/** Time (ms after the stem's delay) at which its ease-out-cubic draw reaches fraction f. */
export function reachTime(dur: number, f: number): number {
  return dur * (1 - Math.cbrt(Math.max(0, 1 - f)))
}

type TipChoice = 'auto' | 'poppy' | 'pod' | 'leaf' | 'curl' | 'none' | 'bridge' | 'cut'

interface StemOpt {
  delay: number
  tip: TipChoice
  branch?: boolean
  startLayer?: Layer
  leaves?: boolean
  leafScale?: number
  hairs?: boolean
  fork?: boolean
}

interface Ctx {
  r: Rng
  wp: WordParams
  w: number
  id: () => number
}

function makeStem(c: Ctx, rawPts: V[], o: StemOpt): Stem {
  const { r, wp } = c
  let kind: TipChoice = o.tip
  if (kind === 'auto') {
    if (r.chance(wp.poppy)) kind = 'poppy'
    else {
      const x = r.next()
      kind = x < 0.45 ? 'pod' : x < 0.6 ? 'leaf' : 'curl'
    }
  } else if (kind === 'bridge') {
    const x = r.next()
    kind = x < 0.5 ? 'curl' : x < 0.75 ? 'leaf' : 'poppy'
  } else if (kind === 'cut') {
    kind = r.chance(0.5) ? 'poppy' : 'pod'
  }

  const pre = measure(rawPts).len
  const pts = kind === 'curl' ? curl(r, rawPts) : rawPts
  const { cum, len } = measure(pts)
  const pf = len > 0 ? pre / len : 1
  const dur = Math.max(320, len * 620)
  const segs = weave(r, o.startLayer)
  const branch = !!o.branch

  const hairs: Hair[] = []
  if (o.hairs !== false) {
    const nh = Math.floor(r.next() * 3)
    for (let i = 0; i < nh; i++) hairs.push({ at: r.range(0.15, 0.9) * pf, side: r.sign() })
  }

  const leaves: LeafSpec[] = []
  if (o.leaves !== false) {
    const nl = Math.min(3, Math.floor(r.next() * 2.8 * wp.leafy * (o.leafScale ?? 1)))
    let side: number = r.sign()
    for (let i = 0; i < nl; i++) {
      const at = (0.25 + (0.6 * (i + r.range(0.15, 0.85))) / nl) * pf
      leaves.push({
        id: c.id(),
        at,
        side,
        angle: r.range(0.55, 1.05),
        len: r.range(0.14, 0.34) * (branch ? 0.8 : 1),
        bend: r.range(-1, 1) * 0.6 * 0.15,
        layer: layerAt(segs, at),
      })
      side = -side
    }
  }

  let tip: Tip = { kind: 'none' }
  const endLayer = layerAt(segs, 1)
  if (kind === 'poppy') {
    const R = r.range(0.17, 0.33) * wp.bloom * (branch ? 0.75 : 1)
    const end = pts[pts.length - 1]
    const h = endHeading(pts)
    const cx = end.x + Math.cos(h) * 0.38 * R
    const cy = end.y + Math.sin(h) * 0.38 * R
    const overBody = cy > -0.78 && cy < 0.05 && Math.abs(cx) < c.w / 2
    const layer: Layer = overBody ? (r.chance(0.78) ? 0 : 1) : r.chance(0.6) ? 1 : 0
    const poppies: PoppySpec[] = [
      { id: c.id(), R, rot: r.range(-0.5, 0.5), ph1: r.range(0, TAU), ph2: r.range(0, TAU), layer, dx: 0, dy: 0, delay: 0 },
    ]
    if (r.chance(0.1)) {
      const Rt = R * r.range(0.6, 0.9)
      const side = h + (r.sign() * Math.PI) / 2 + r.range(-0.4, 0.4)
      const d = (R + Rt) * 0.78
      poppies.push({
        id: c.id(),
        R: Rt,
        rot: r.range(-0.5, 0.5),
        ph1: r.range(0, TAU),
        ph2: r.range(0, TAU),
        layer,
        dx: Math.cos(side) * d,
        dy: Math.sin(side) * d,
        delay: 120,
      })
    }
    tip = { kind: 'poppy', poppies }
  } else if (kind === 'pod') {
    tip = { kind: 'pod', id: c.id(), len: r.range(0.11, 0.16), layer: endLayer }
  } else if (kind === 'leaf') {
    tip = { kind: 'leaf', id: c.id(), len: r.range(0.16, 0.32), bend: r.range(-1, 1) * 0.09, layer: endLayer }
  }

  const branches: Stem[] = []
  if (o.fork && r.chance(0.3)) {
    const at = r.range(0.35, 0.7) * pf
    const { p, ang } = along(pts, cum, len, at)
    const bpts = vine(r, p, ang + r.sign() * r.range(0.45, 0.9), len * r.range(0.35, 0.55), wp.curvy)
    const child = makeStem(c, bpts, {
      delay: o.delay + reachTime(dur, at),
      tip: 'auto',
      branch: true,
      startLayer: layerAt(segs, at),
    })
    child.width = STEM_W * 0.82
    branches.push(child)
  }

  return { id: c.id(), pts, cum, len, width: STEM_W, delay: o.delay, dur, segs, hairs, leaves, tip, branches }
}

export interface GrowOpts {
  seed: number
  wp: WordParams
  w: number
  first: boolean
  prevW: number | null
}

export function growLetter(o: GrowOpts): LetterGarden {
  const r = new Rng(o.seed)
  let n = 0
  const c: Ctx = { r, wp: o.wp, w: o.w, id: () => hash32(o.seed, ++n) | 0 }
  const { w, wp } = o
  const stems: Stem[] = []

  // Upward stems.
  const nUp = r.chance(0.45) ? 2 : 1
  for (let i = 0; i < nUp; i++) {
    const base = { x: r.range(-0.35, 0.35) * w, y: r.range(-0.3, 0) }
    const dir = -Math.PI / 2 + wp.lean / 2 + r.range(-0.35, 0.35)
    const pts = vine(r, base, dir, r.range(0.6, 1.1), wp.curvy)
    stems.push(makeStem(c, pts, { delay: i === 0 ? 40 : 170, tip: i === 0 && o.first ? 'poppy' : 'auto', fork: true }))
  }

  // Downward stem.
  if (r.chance(0.4)) {
    const base = { x: r.range(-0.35, 0.35) * w, y: r.range(-0.45, -0.1) }
    const pts = vine(r, base, Math.PI / 2 + r.range(-0.4, 0.4), r.range(0.35, 0.7), wp.curvy)
    stems.push(makeStem(c, pts, { delay: 160, tip: 'auto', fork: true }))
  }

  // Bridge back to the previous letter of the same word.
  if (o.prevW !== null && r.chance(wp.bridge)) {
    const pw = o.prevW
    const p0 = { x: r.range(-0.3, 0.3) * w, y: r.range(-0.6, -0.05) }
    const p3 = { x: -(w + pw) / 2 + r.range(-0.3, 0.3) * pw, y: r.range(-0.6, -0.05) }
    const bulge = r.sign() * r.range(0.4, 0.8)
    const p1 = { x: p0.x + (p3.x - p0.x) / 3, y: p0.y + (p3.y - p0.y) / 3 + bulge }
    const p2 = { x: p0.x + ((p3.x - p0.x) * 2) / 3, y: p0.y + ((p3.y - p0.y) * 2) / 3 + bulge }
    let pts = bezier(p0, p1, p2, p3, 40)
    if (r.chance(0.45)) pts = truncate(pts, r.range(0.7, 0.9))
    stems.push(makeStem(c, pts, { delay: 90, tip: 'bridge', fork: true }))
  }

  // Side curl on the first letter of a word.
  if (o.first) {
    const base = { x: -0.3 * w, y: r.range(-0.5, -0.15) }
    const pts = vine(r, base, Math.PI + r.range(-0.1, 0.5), r.range(0.45, 0.75), wp.curvy)
    stems.push(makeStem(c, pts, { delay: 120, tip: 'curl', leafScale: 0.6 }))
  }

  // Hidden tendril, shown only while this is the last letter of its word.
  const tbase = { x: 0.25 * w, y: r.range(-0.45, -0.2) }
  const tdir = r.sign() * 0.7 + r.range(-0.15, 0.15)
  const tendril = makeStem(c, vine(r, tbase, tdir, r.range(0.45, 0.7), wp.curvy), {
    delay: 0,
    tip: 'curl',
    leaves: false,
    hairs: false,
  })

  // Extra blooms for when a space cuts the word after this letter.
  const rc = new Rng(hash32(o.seed, 0x5bd1))
  const cc: Ctx = { ...c, r: rc }
  const cut: Stem[] = []
  const nc = 1 + Math.floor(rc.next() * 3)
  for (let k = 0; k < nc; k++) {
    const base = { x: rc.range(0, 0.35) * w, y: rc.range(-0.45, -0.1) }
    const dir = -Math.PI / 4 + (k - (nc - 1) / 2) * 0.55 + rc.range(-0.15, 0.15)
    const pts = vine(rc, base, dir, rc.range(0.4, 0.85), wp.curvy)
    cut.push(makeStem(cc, pts, { delay: k * 90, tip: k === 0 ? 'poppy' : 'cut' }))
  }

  return { stems, tendril, cut }
}
