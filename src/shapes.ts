// Shape drawers: feathery leaf, seed pod, poppy, butterfly. Lavender and jasmine live in flowers.ts.

import type { Palette } from './palettes'
import type { M, Surface, V } from './surface'
import { hashUnit } from './rng'

const TAU = Math.PI * 2

// ---------- 2D affine: x' = a x + c y + e, y' = b x + d y + f ----------
export type { M }
export const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
export const tr = (x: number, y: number): M => [1, 0, 0, 1, x, y]
export const rot = (r: number): M => {
  const c = Math.cos(r)
  const s = Math.sin(r)
  return [c, s, -s, c, 0, 0]
}
export const sc = (x: number, y = x): M => [x, 0, 0, y, 0, 0]
export const ap = (m: M, x: number, y: number): V => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] })
export const apAll = (m: M, pts: V[]): V[] => pts.map((p) => ap(m, p.x, p.y))

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3)
/** Leaf and pod spring: 1 - e^(-7t) cos(15t), t in seconds. */
export const springLeaf = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-7 * t) * Math.cos(15 * t))

export function ellipse(cx: number, cy: number, rx: number, ry: number, r: number, n: number, wav?: (th: number) => number): V[] {
  const c = Math.cos(r)
  const s = Math.sin(r)
  const out: V[] = []
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU
    const m = wav ? wav(th) : 1
    const x = rx * Math.cos(th) * m
    const y = ry * Math.sin(th) * m
    out.push({ x: cx + x * c - y * s, y: cy + x * s + y * c })
  }
  return out
}

// ---------- Feathery leaf ----------
const tooth = (x: number) => {
  const f = x - Math.floor(x)
  return f < 0.7 ? f / 0.7 : (1 - f) / 0.3
}

const leafCache = new Map<number, { outline: V[]; vein: V[] }>()

/** Unit-length leaf along +x. bend is a fraction of the length. */
function leafShape(bend: number): { outline: V[]; vein: V[] } {
  const key = Math.round(bend * 1e4)
  const hit = leafCache.get(key)
  if (hit) return hit
  const up: V[] = []
  const lo: V[] = []
  for (let i = 0; i < 44; i++) {
    const u = i / 43
    const env = 0.3 * Math.sin(Math.PI * Math.pow(u, 0.8))
    const yc = bend * Math.sin(Math.PI * u)
    up.push({ x: u, y: yc - env * (0.28 + 0.72 * tooth(u * 5.5)) })
    lo.push({ x: u, y: yc + env * (0.28 + 0.72 * tooth((u + 0.09) * 5.5)) })
  }
  const vein: V[] = []
  for (let i = 0; i <= 8; i++) {
    const u = 0.05 + (0.8 * i) / 8
    vein.push({ x: u, y: bend * Math.sin(Math.PI * u) })
  }
  const shape = { outline: [...up, ...lo.reverse()], vein }
  leafCache.set(key, shape)
  return shape
}

export function drawLeaf(s: Surface, pal: Palette, x: number, y: number, ang: number, L: number, bend: number): void {
  if (L < 0.5) return
  const key = Math.round(bend * 1e4)
  const m = mul(tr(x, y), mul(rot(ang), sc(L)))
  s.shape(`lf${key}`, () => leafShape(bend).outline, m, pal.stem)
  s.line(`lv${key}`, () => leafShape(bend).vein, m, Math.max(0.7, 0.022 * L), pal.bg)
}

// ---------- Seed pod ----------
const POD = (() => {
  const capsule = ellipse(0.55, 0, 0.55, 0.44, 0, 28)
  const crown = ellipse(1.12, 0, 0.1, 0.36, 0, 16)
  const rays: V[][] = []
  for (let k = 0; k < 5; k++) {
    const t = k - 2
    rays.push([
      { x: 1.06, y: t * 0.06 },
      { x: 1.24, y: t * 0.15 },
    ])
  }
  const ribs: V[][] = []
  for (const k of [-1, 0, 1]) {
    const rib: V[] = []
    for (let i = 0; i <= 8; i++) {
      const x = 0.14 + (0.82 * i) / 8
      const e = Math.sqrt(Math.max(0, 1 - ((x - 0.55) / 0.55) ** 2))
      rib.push({ x, y: k * 0.5 * 0.44 * e })
    }
    ribs.push(rib)
  }
  return { capsule, crown, rays, ribs }
})()

export function drawPod(s: Surface, pal: Palette, x: number, y: number, ang: number, L: number): void {
  if (L < 0.5) return
  const m = mul(tr(x, y), mul(rot(ang), sc(L)))
  s.shape('pod', () => POD.capsule, m, pal.stem)
  const ray = Math.max(0.8, 0.07 * L)
  POD.rays.forEach((r, i) => s.line(`podr${i}`, () => r, m, ray, pal.stem))
  s.shape('podc', () => POD.crown, m, pal.stem)
  const rw = Math.max(0.7, 0.045 * L)
  POD.ribs.forEach((r, i) => s.line(`podb${i}`, () => r, m, rw, pal.bg))
}

// ---------- Poppy ----------
const PETALS = [
  { cx: -0.42, cy: -0.24, rx: 0.6, ry: 0.56, r: -0.4, depth: 0, side: -1 },
  { cx: 0.44, cy: -0.22, rx: 0.6, ry: 0.56, r: 0.4, depth: 0, side: 1 },
  { cx: -0.38, cy: 0.24, rx: 0.6, ry: 0.5, r: 0.3, depth: 0.12, side: -1 },
  { cx: 0.4, cy: 0.26, rx: 0.6, ry: 0.5, r: -0.3, depth: 0.12, side: 1 },
]
const LINE_OFF = [-0.32, 0.05, 0.36]
const LINE_W = [1, 0.9, 0.75]
const CENTRE_START = 3 * 85 + 80

export interface PoppyDraw {
  x: number
  y: number
  R: number
  rot: number
  ph1: number
  ph2: number
  seed: number
  /** ms since the poppy appeared */
  age: number
  face: V
  /** Stem end the bloom sits on, and the heading from it to the bloom centre. */
  bx: number
  by: number
  dir: number
}

export const petalSpring = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-8 * t) * Math.cos(14 * t))

export function drawPoppy(s: Surface, pal: Palette, p: PoppyDraw): void {
  const { R } = p
  if (R < 0.6) return
  const fx = p.face.x
  const fy = p.face.y
  const fm = Math.hypot(fx, fy)
  let squash: M = [1, 0, 0, 1, 0, 0]
  if (fm > 1e-4) {
    const a = Math.atan2(fy, fx)
    squash = mul(rot(a), mul(sc(1 - 0.28 * fm, 1), rot(-a)))
  }
  const body = mul(squash, mul(rot(p.rot + 0.22 * fx), sc(R)))
  const at = (depth: number): M => mul(tr(p.x + fx * depth * R, p.y + fy * depth * R), body)

  PETALS.forEach((pt, i) => {
    const sp = petalSpring((p.age - i * 85) / 1000)
    if (sp <= 0.001) return
    const local = mul(tr(0, 0.45), mul(rot(pt.side * 0.5 * (1 - sp)), mul(sc(sp), tr(0, -0.45))))
    const m = mul(at(pt.depth), local)
    const wav = (th: number) =>
      1 + 0.045 * Math.sin(5 * th + p.ph1 + i) + 0.03 * Math.sin(9 * th + p.ph2) + 0.012 * Math.sin(15 * th + 2 * i)
    s.shape(`pp${p.seed}.${i}`, () => ellipse(pt.cx, pt.cy, pt.rx, pt.ry, pt.r, 34, wav), m, pal.flower)

    if (R >= 10 && sp > 0.4) {
      const lp = clamp01((sp - 0.4) / 0.5)
      for (let j = 0; j < 3; j++) {
        const w = 0.032 * R * LINE_W[j] * Math.min(1, sp)
        // Fully drawn lines never change in the petal's frame, so they can be cached with it.
        if (lp >= 1) s.line(`pl${p.seed}.${i}.${j}`, () => petalLine(pt, i, j, p.seed, 1), m, w, pal.line)
        else s.stroke(apAll(m, petalLine(pt, i, j, p.seed, lp)), w, pal.line)
      }
    }
  })

  const cp = easeOut((p.age - CENTRE_START) / 520)
  if (cp <= 0) return
  const core = at(0.3)
  const cw = (th: number) => 1 + 0.05 * Math.sin(7 * th + p.ph1)
  s.shape(`pc${p.seed}`, () => ellipse(0, 0, 0.24, 0.24 * 0.86, 0, 22, cw), mul(core, mul(tr(0, -0.02), sc(cp))), pal.core)
  if (R >= 9) {
    for (let k = 0; k < 11; k++) {
      const t = (p.age - CENTRE_START - k * 38) / 1000
      if (t <= 0) continue
      const pop = Math.max(0, 1 - Math.exp(-10 * t) * Math.cos(16 * t))
      const a = p.ph2 + (k / 11) * TAU
      const c = ap(core, 0.33 * Math.cos(a), -0.02 + 0.33 * Math.sin(a))
      s.circle(c.x, c.y, 0.045 * R * pop, pal.core)
    }
  }
  const cap = at(0.36)
  s.shape('pcap', () => ellipse(0, 0, 0.085, 0.075, 0, 14), mul(cap, mul(tr(0, -0.02), sc(cp))), pal.stem)
}

/** One of the three fine lines on a petal, in the petal's own frame, drawn to fraction lp. */
function petalLine(pt: (typeof PETALS)[number], i: number, j: number, seed: number, lp: number): V[] {
  const ccx = 0
  const ccy = -0.02
  const dx = pt.cx - ccx
  const dy = pt.cy - ccy
  const dist = Math.hypot(dx, dy)
  const a = Math.atan2(dy, dx) + LINE_OFF[j]
  const reach = dist + (0.55 + 0.1 * hashUnit(seed, i * 3 + j)) * pt.rx
  const ux = Math.cos(a)
  const uy = Math.sin(a)
  const sx = ccx + ux * 0.32 * reach
  const sy = ccy + uy * 0.32 * reach
  const ex = ccx + ux * reach
  const ey = ccy + uy * reach
  const bow = 0.05 * reach * (j === 0 ? -1 : 1)
  const qx = (sx + ex) / 2 - uy * bow
  const qy = (sy + ey) / 2 + ux * bow
  const line: V[] = []
  for (let k = 0; k <= 8; k++) {
    const t = (k / 8) * lp
    const u = 1 - t
    line.push({ x: u * u * sx + 2 * u * t * qx + t * t * ex, y: u * u * sy + 2 * u * t * qy + t * t * ey })
  }
  return line
}

// ---------- Butterfly ----------
export function drawButterfly(
  s: Surface,
  pal: Palette,
  x: number,
  y: number,
  size: number,
  tilt: number,
  open: number,
  spot = pal.flower,
): void {
  const k = 0.12 + 0.88 * Math.max(0, Math.min(1, open))
  const m = mul(tr(x, y), mul(rot(tilt), sc(size)))
  // Wings close by squeezing x, so the squeeze goes into the matrix and the wing shapes stay cached.
  const mk = mul(m, sc(k, 1))
  const wav = (th: number) => 1 + 0.035 * Math.sin(5 * th + 0.6)
  for (const sd of [-1, 1]) {
    s.shape(`bwl${sd}`, () => ellipse(sd * 0.46, 0.28, 0.36, 0.3, sd * 0.5, 26, wav), mk, pal.type)
    s.shape(`bwu${sd}`, () => ellipse(sd * 0.55, -0.32, 0.55, 0.36, -sd * 0.55, 30, wav), mk, pal.type)
  }
  if (open > 0.3) {
    const vw = Math.max(0.6, 0.022 * size)
    for (const sd of [-1, 1]) {
      const t = -sd * 0.55
      const ux = Math.cos(t) * sd
      const uy = Math.sin(t) * sd
      const dot = ap(m, (sd * 0.55 + ux * 0.36) * k, -0.32 + uy * 0.36)
      s.circle(dot.x, dot.y, 0.075 * size * Math.sqrt(k), spot)
      for (const off of [-0.32, 0.18]) {
        const vein = (): V[] => {
          const ex = sd * 0.55 + Math.cos(t + off * sd) * sd * 0.34
          const ey = -0.32 + Math.sin(t + off * sd) * sd * 0.34
          return [
            { x: sd * 0.08, y: -0.08 },
            { x: (sd * 0.08 + ex) / 2, y: (-0.08 + ey) / 2 + 0.03 },
            { x: ex, y: ey },
          ]
        }
        s.line(`bv${sd}${off}`, vein, mk, vw, pal.bg)
      }
    }
  }
  s.shape('bbody', () => ellipse(0, 0, 0.07, 0.46, 0, 16), m, pal.stem)
  const aw = Math.max(0.7, 0.03 * size)
  for (const sd of [-1, 1]) {
    const ant = (): V[] => [
      { x: sd * 0.02, y: -0.4 },
      { x: sd * 0.07, y: -0.62 },
      { x: sd * 0.2, y: -0.74 },
    ]
    s.line(`ba${sd}`, ant, m, aw, pal.stem)
  }
}
