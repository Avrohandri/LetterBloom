// Flower kinds. The garden geometry is the same for every kind; only the
// bloom at a stem tip and the unopened bud (the "pod" tip) change.
//   poppy:    one cupped red bloom (shapes.ts)
//   lavender: an upright spike of tiny florets that opens bottom to top
//   jasmine:  a small cluster of white pinwheel stars with pink-tipped buds
//   mix:      not a kind of its own; each word picks one of the three from its seed

import type { Palette } from './palettes'
import { hash32, hashUnit } from './rng'
import type { PoppyDraw } from './shapes'
import { ap, clamp01, drawPod, drawPoppy, easeOut, ellipse, mul, petalSpring, rot, sc, tr } from './shapes'
import type { M, Surface, V } from './surface'

export type FlowerKind = 'poppy' | 'lavender' | 'jasmine'
/** What the picker selects: one kind for every bloom, or a mix. */
export type FlowerChoice = FlowerKind | 'mix'

export const FLOWERS: { id: FlowerChoice; name: string }[] = [
  { id: 'poppy', name: 'Poppy' },
  { id: 'lavender', name: 'Lavender' },
  { id: 'jasmine', name: 'Jasmine' },
  { id: 'mix', name: 'Mix' },
]

const KINDS: FlowerKind[] = ['poppy', 'lavender', 'jasmine']

/** The kind a word grows. Under Mix the word's seed picks it, so a word keeps its flower. */
export function kindFor(c: FlowerChoice, seed: number): FlowerKind {
  return c === 'mix' ? KINDS[hash32(seed, 0xf10) % 3] : c
}

const TAU = Math.PI * 2
const UP = -Math.PI / 2
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Turn angle a toward b by fraction f. */
const toward = (a: number, b: number, f: number) => a + wrap(b - a) * f
const zero: V = { x: 0, y: 0 }

/** The flower's main colour in a palette (swatch dots). */
export function flowerColor(p: Palette, k: FlowerChoice): string {
  return k === 'lavender' ? p.lav : k === 'jasmine' ? p.jas : p.flower
}

/** Wing spot on the butterfly. White jasmine would vanish on white wings, so it borrows the bud pink. */
export function spotColor(p: Palette, k: FlowerChoice): string {
  return k === 'lavender' ? p.lav : k === 'jasmine' ? p.jasBud : p.flower
}

/** Petal outline for jasmine on light palettes, where white petals need an edge to read. */
export function flowerEdge(p: Palette, k: FlowerChoice): string | null {
  return k === 'jasmine' && p.jasEdge !== p.bg ? p.jasEdge : null
}

/** Closed outline as an open stroke that matches the smoothed fill. */
const loop = (pts: V[]): V[] => {
  const a = pts[pts.length - 1]
  const b = pts[0]
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return [m, ...pts, m]
}

// ---------- Lavender ----------
const SPIKE_N = 16

interface Spike {
  pts: V[]
  ang: number[]
  len: number
  n: number
}

function spike(p: PoppyDraw, face: V): Spike {
  const { R, seed } = p
  const len = R * (2.3 + 0.6 * hashUnit(seed, 2))
  const a0 = toward(p.dir, UP, 0.35) + 0.3 * p.rot
  const bend = Math.max(-1.1, Math.min(1.1, wrap(UP - a0) * 0.7))
  const pts: V[] = [{ x: p.bx, y: p.by }]
  let x = p.bx
  let y = p.by
  for (let i = 1; i <= SPIKE_N; i++) {
    const a = a0 + bend * ((i - 0.5) / SPIKE_N)
    x += (Math.cos(a) * len) / SPIKE_N
    y += (Math.sin(a) * len) / SPIKE_N
    const u = i / SPIKE_N
    const lean = 0.22 * len * u * u
    pts.push({ x: x + face.x * lean, y: y + face.y * lean })
  }
  const ang = [0]
  for (let i = 1; i <= SPIKE_N; i++) ang.push(Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x))
  ang[0] = ang[1]
  return { pts, ang, len, n: 8 + Math.floor(hashUnit(seed, 1) * 3) }
}

function onSpike(sp: Spike, u: number): { p: V; a: number } {
  const f = clamp01(u) * SPIKE_N
  const i = Math.min(SPIKE_N - 1, Math.floor(f))
  const t = f - i
  const a = sp.pts[i]
  const b = sp.pts[i + 1]
  return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, a: sp.ang[i + 1] }
}

const whorlU = (k: number, n: number) => 0.24 + 0.74 * Math.pow(k / (n - 1), 0.85)

/** One whorl: two florets angled out and up, one in the middle. Local +x runs up the spike. */
function whorl(s: Surface, pal: Palette, c: V, a: number, w: number, hi: [boolean, boolean] | null): void {
  const m = mul(tr(c.x, c.y), mul(rot(a), sc(w)))
  s.shape('wl', () => ellipse(0.22, -0.55, 0.6, 0.36, -0.8, 14), m, pal.lav)
  s.shape('wr', () => ellipse(0.22, 0.55, 0.6, 0.36, 0.8, 14), m, pal.lav)
  s.shape('wc', () => ellipse(0.32, 0, 0.52, 0.44, 0, 14), m, pal.lav)
  if (!hi) return
  if (hi[0]) {
    const q = ap(m, 0.58, -0.9)
    s.circle(q.x, q.y, 0.24 * w, pal.lavHi)
  }
  if (hi[1]) {
    const q = ap(m, 0.58, 0.9)
    s.circle(q.x, q.y, 0.24 * w, pal.lavHi)
  }
}

export function drawLavender(s: Surface, pal: Palette, p: PoppyDraw): void {
  const { R, age, seed } = p
  if (R < 0.6 || age <= 0) return
  const sp = spike(p, p.face)
  const { n } = sp
  const top = easeOut(age / (n * 55 + 260))
  const stalk: V[] = []
  for (let i = 0; i <= 10; i++) stalk.push(onSpike(sp, (i / 10) * top * 0.97).p)
  s.stroke(stalk, Math.max(0.8, 0.065 * R), pal.stem)
  for (let k = 0; k < n; k++) {
    const u = whorlU(k, n)
    if (u > top + 0.02) break
    const g = petalSpring((age - 120 - k * 55) / 1000)
    if (g <= 0.001) continue
    const w = R * 0.3 * (1 - 0.45 * u) * (k === n - 1 ? 0.72 : 1) * g
    const { p: c, a } = onSpike(sp, u)
    const j = (hashUnit(seed, 20 + k) - 0.5) * 0.16
    // Lavender opens from the bottom: only the lower whorls show bright florets.
    const hi: [boolean, boolean] | null =
      u < 0.7 && w > 1.4 ? [hashUnit(seed, 40 + 2 * k) < 0.65, hashUnit(seed, 41 + 2 * k) < 0.65] : null
    whorl(s, pal, c, a + j, w, hi)
  }
}

/** Closed spike on a pod tip: a short stalk with four tight whorls, no open florets. */
function drawLavenderBud(s: Surface, pal: Palette, x: number, y: number, ang: number, L: number): void {
  if (L < 0.5) return
  const ux = Math.cos(ang)
  const uy = Math.sin(ang)
  s.stroke([{ x, y }, { x: x + ux * L * 0.95, y: y + uy * L * 0.95 }], Math.max(0.7, 0.07 * L), pal.stem)
  for (let k = 0; k < 4; k++) {
    const u = 0.3 + 0.2 * k
    const w = L * 0.2 * (1 - 0.35 * (k / 3))
    whorl(s, pal, { x: x + ux * L * u, y: y + uy * L * u }, ang, w, null)
  }
}

// ---------- Jasmine ----------
const PETAL: V[] = (() => {
  const up: V[] = []
  const lo: V[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const e = 0.2 * Math.sin(Math.PI * Math.pow(t, 1.3))
    up.push({ x: t, y: -e })
    lo.push({ x: t, y: e })
  }
  return [...up, ...lo.reverse().slice(1, -1)]
})()

interface JItem {
  x: number
  y: number
  a: number
  L: number
  bud: boolean
  delay: number
}

/** A main flower on the stem's line, side flowers fanned out, buds on the outside. */
function cluster(p: PoppyDraw): JItem[] {
  const { R, seed } = p
  const h = (k: number) => hashUnit(seed, k)
  const axis = toward(p.dir, UP, 0.3) + 0.25 * p.rot
  const nF = h(1) < 0.55 ? 3 : 2
  const nB = 1 + Math.floor(h(2) * 2.6)
  const at = (a: number, d: number) => ({ x: p.bx + Math.cos(a) * d * R, y: p.by + Math.sin(a) * d * R })
  const out: JItem[] = [{ ...at(axis, 0.5), a: axis + h(4) * TAU, L: 0.58 * R, bud: false, delay: 0 }]
  const side0 = h(3) < 0.5 ? -1 : 1
  for (let j = 0; j < nF - 1 + nB; j++) {
    const side = j % 2 ? -side0 : side0
    const bud = j >= nF - 1
    const a = axis + side * (0.74 + Math.floor(j / 2) * 0.46 + (h(10 + j) - 0.5) * 0.2)
    out.push({
      ...at(a, bud ? 0.76 : 1),
      a: bud ? a : a + h(30 + j) * TAU,
      L: (bud ? 0.3 : 0.47) * R * (0.9 + 0.2 * h(20 + j)),
      bud,
      delay: 110 + j * 90,
    })
  }
  return out
}

function squashFor(face: V): M {
  const fm = Math.hypot(face.x, face.y)
  if (fm <= 1e-4) return [1, 0, 0, 1, 0, 0]
  const a = Math.atan2(face.y, face.x)
  return mul(rot(a), mul(sc(1 - 0.28 * fm, 1), rot(-a)))
}

function jasFlower(s: Surface, pal: Palette, x: number, y: number, L: number, a0: number, sp: number, sq: M): void {
  const open = clamp01(sp)
  // The petals unfurl like a pinwheel: tightly twisted while closed, a slight twist once open.
  const twist = 0.32 + 1.25 * (1 - open)
  const len = L * (0.3 + 0.7 * sp)
  const base = mul(tr(x, y), sq)
  const edge = flowerEdge(pal, 'jasmine') ?? pal.bg
  const ew = 0.045 * L
  for (let i = 0; i < 5; i++) {
    const a = a0 + (i * TAU) / 5
    const m = mul(base, mul(rot(a), mul(tr(0.1 * L, 0), mul(rot(twist), sc(len, len * (0.75 + 0.25 * open))))))
    s.shape('jp', () => PETAL, m, pal.jas)
    if (ew > 0.45) s.line('jpe', () => loop(PETAL), m, ew, edge)
  }
  if (open > 0.5) s.circle(x, y, 0.12 * L * easeOut((open - 0.5) * 2), pal.jasCore)
}

function jasBud(s: Surface, pal: Palette, x: number, y: number, a: number, L: number): void {
  if (L < 0.5) return
  const m = mul(tr(x, y), mul(rot(a), sc(L)))
  s.shape('jb', () => ellipse(0.42, 0, 0.5, 0.19, 0, 18), m, pal.jas)
  const edge = flowerEdge(pal, 'jasmine')
  if (edge && 0.045 * L > 0.45) s.line('jbe', () => loop(ellipse(0.42, 0, 0.5, 0.19, 0, 18)), m, 0.045 * L, edge)
  s.shape('jt', () => ellipse(0.68, 0, 0.21, 0.14, 0, 14), m, pal.jasBud)
}

export function drawJasmine(s: Surface, pal: Palette, p: PoppyDraw): void {
  const { R, age } = p
  if (R < 0.6 || age <= 0) return
  const items = cluster(p)
  const pw = Math.max(0.7, 0.045 * R)
  const sq = squashFor(p.face)
  for (const it of items) {
    const g = easeOut((age - it.delay * 0.5) / 260)
    if (g <= 0) continue
    const ex = p.bx + (it.x - p.bx) * g
    const ey = p.by + (it.y - p.by) * g
    const dx = ex - p.bx
    const dy = ey - p.by
    const bow = Math.cos(p.dir) * dy - Math.sin(p.dir) * dx > 0 ? 0.08 : -0.08
    const mid = { x: p.bx + dx / 2 - dy * bow, y: p.by + dy / 2 + dx * bow }
    s.stroke([{ x: p.bx, y: p.by }, mid, { x: ex, y: ey }], pw, pal.stem)
  }
  for (const it of items) {
    if (!it.bud) continue
    const g = petalSpring((age - 80 - it.delay) / 1000)
    if (g > 0.001) jasBud(s, pal, it.x, it.y, it.a, it.L * g)
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.bud) continue
    const sp = petalSpring((age - 150 - it.delay) / 1000)
    if (sp <= 0.001) continue
    const fx = it.x + p.face.x * 0.15 * it.L
    const fy = it.y + p.face.y * 0.15 * it.L
    jasFlower(s, pal, fx, fy, it.L, it.a + 0.22 * p.face.x, sp, sq)
  }
}

// ---------- dispatch ----------
export function drawBloom(k: FlowerKind, s: Surface, pal: Palette, p: PoppyDraw): void {
  if (k === 'lavender') drawLavender(s, pal, p)
  else if (k === 'jasmine') drawJasmine(s, pal, p)
  else drawPoppy(s, pal, p)
}

/** The unopened tip: a poppy seed pod, a closed lavender spike or a jasmine bud. */
export function drawBud(k: FlowerKind, s: Surface, pal: Palette, x: number, y: number, ang: number, L: number): void {
  if (k === 'lavender') drawLavenderBud(s, pal, x, y, ang, L * 1.25)
  else if (k === 'jasmine') {
    s.stroke([{ x, y }, { x: x + Math.cos(ang) * L * 0.3, y: y + Math.sin(ang) * L * 0.3 }], Math.max(0.7, 0.08 * L), pal.stem)
    jasBud(s, pal, x + Math.cos(ang) * L * 0.25, y + Math.sin(ang) * L * 0.25, ang, L * 1.1)
  } else drawPod(s, pal, x, y, ang, L)
}

/** Where a butterfly lands. It sits at y - 0.55 R, like on a poppy. */
export function bloomPerch(k: FlowerKind, p: PoppyDraw): { x: number; y: number; R: number } {
  if (k === 'lavender') {
    const { p: c } = onSpike(spike(p, zero), 0.8)
    return { x: c.x, y: c.y, R: 0.3 * p.R }
  }
  if (k === 'jasmine') {
    const m = cluster(p)[0]
    return { x: m.x, y: m.y, R: 0.5 * m.L }
  }
  return { x: p.x, y: p.y, R: p.R }
}

/** Circles that cover the grown bloom, for fitting the poster. */
export function bloomBounds(k: FlowerKind, p: PoppyDraw): { x: number; y: number; r: number }[] {
  if (k === 'lavender') {
    const sp = spike(p, zero)
    return [0.3, 0.65, 1].map((u) => ({ ...onSpike(sp, u).p, r: 0.38 * p.R }))
  }
  if (k === 'jasmine') return cluster(p).map((it) => ({ x: it.x, y: it.y, r: it.L * 1.1 }))
  return [{ x: p.x, y: p.y, r: 1.45 * p.R }]
}
