// Scene renderer shared by Type mode, Poster mode and the SVG export.

import type { LetterGarden, Stem } from './garden'
import { growLetter, layerAt, reachTime, wordParams } from './garden'
import { glyphW } from './layout'
import type { Palette } from './palettes'
import { hash32, hashUnit } from './rng'
import type { FlowerChoice } from './flowers'
import { bloomPerch, drawBloom, drawBud, kindFor } from './flowers'
import type { PoppyDraw } from './shapes'
import { clamp01, drawLeaf, easeOut, springLeaf } from './shapes'
import type { Surface, V } from './surface'

export interface LetterState {
  ch: string
  space: boolean
  w: number
  garden: LetterGarden | null
  wordSeed: number
  idx: number
  odd: boolean
  born: number
  deadAt: number | null
  cutAt: number | null
  uncutAt: number | null
  lastSince: number | null
  lastUntil: number | null
  x: number
  y: number
  tx: number
  ty: number
  lean: V
  visible: boolean
}

export function makeLetter(ch: string, wordSeed: number, idx: number, prevW: number | null, born: number, odd: boolean): LetterState {
  const space = ch === ' '
  const w = glyphW(ch)
  const garden = space
    ? null
    : growLetter({ seed: hash32(wordSeed, idx), wp: wordParams(wordSeed), w, first: idx === 0, prevW })
  return {
    ch,
    space,
    w,
    garden,
    wordSeed,
    idx,
    odd,
    born,
    deadAt: null,
    cutAt: null,
    uncutAt: null,
    lastSince: space ? null : born,
    lastUntil: null,
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    lean: { x: 0, y: 0 },
    visible: true,
  }
}

export interface PoppyInfo {
  x: number
  y: number
  R: number
  bornAt: number
}

export interface RenderOpts {
  surf: Surface
  pal: Palette
  now: number
  S: number
  boil: boolean
  boilFrame: number
  witherDur: number
  /** Added to every animation age. Huge under reduced motion so all growth shows finished. */
  boost: number
  glyphFade: boolean
  /** Pixel offset for a garden point (gx, gy in S units, relative to the letter). */
  deform: (L: LetterState, gx: number, gy: number, out: V) => void
  spin?: (id: number, x: number, y: number) => number
  face: (id: number, x: number, y: number) => V
  onPoppy?: (id: number, info: PoppyInfo) => void
  flower: FlowerChoice
  /** Time the flower kind last changed. Open blooms fold and grow again from it. */
  rebloomAt?: number
}

/** Bloom age after a flower change: each bloom restarts with a small stagger. */
export function rebloomAge(o: { now: number; boost: number; rebloomAt?: number }, id: number, age: number): number {
  if (o.rebloomAt === undefined) return age
  return Math.min(age, o.now + o.boost - o.rebloomAt - 260 * hashUnit(id, 9))
}

interface Xf {
  cx: number
  cy: number
  c: number
  s: number
  dx: number
  dy: number
}

type Bucket = (() => void)[]

const applyXfs = (xfs: Xf[], p: V): V => {
  let x = p.x
  let y = p.y
  for (const f of xfs) {
    const rx = x - f.cx
    const ry = y - f.cy
    x = f.cx + rx * f.c - ry * f.s + f.dx
    y = f.cy + rx * f.s + ry * f.c + f.dy
  }
  return { x, y }
}

function boilRot(o: RenderOpts, id: number): number {
  return o.boil ? (hashUnit(id, o.boilFrame * 3 + 2) - 0.5) * 0.07 : 0
}

function boilXf(o: RenderOpts, id: number, base: V, full: boolean): Xf {
  const amp = Math.max(0.8, 0.01 * o.S)
  const r = (hashUnit(id, o.boilFrame * 3 + 2) - 0.5) * 0.07
  return {
    cx: base.x,
    cy: base.y,
    c: Math.cos(r),
    s: Math.sin(r),
    dx: full ? (hashUnit(id, o.boilFrame * 3) - 0.5) * 2 * amp : 0,
    dy: full ? (hashUnit(id, o.boilFrame * 3 + 1) - 0.5) * 2 * amp : 0,
  }
}

const tmp: V = { x: 0, y: 0 }

function stemPass(
  o: RenderOpts,
  L: LetterState,
  stem: Stem,
  t: number,
  Sx: number,
  b: Bucket[],
  parent: Xf[],
  progOverride?: number,
): void {
  const st = t - stem.delay
  let prog: number
  if (progOverride !== undefined) prog = progOverride
  else {
    if (st <= 0) return
    prog = easeOut(st / stem.dur)
  }
  if (prog <= 0.002) return
  const { pts, cum, len } = stem
  const target = prog * len
  let last = 1
  while (last < pts.length - 1 && cum[last] < target) last++

  const scr: V[] = new Array(last + 1)
  for (let i = 0; i <= last; i++) {
    const p = pts[i]
    o.deform(L, p.x, p.y, tmp)
    scr[i] = { x: L.x + p.x * Sx + tmp.x, y: L.y + p.y * Sx + tmp.y }
  }
  let xfs = parent
  if (o.boil) {
    const base = parent.length ? applyXfs(parent, scr[0]) : scr[0]
    xfs = [...parent, boilXf(o, stem.id, base, parent.length === 0)]
  }
  if (xfs.length) for (let i = 0; i <= last; i++) scr[i] = applyXfs(xfs, scr[i])

  const at = (f: number): { p: V; ang: number } => {
    const tl = Math.min(f, prog) * len
    let i = 1
    while (i < last && cum[i] < tl) i++
    const a = scr[i - 1]
    const c = scr[i]
    const u = clamp01((tl - cum[i - 1]) / (cum[i] - cum[i - 1] || 1))
    return { p: { x: a.x + (c.x - a.x) * u, y: a.y + (c.y - a.y) * u }, ang: Math.atan2(c.y - a.y, c.x - a.x) }
  }
  const slice = (fa: number, fb: number): V[] => {
    const out = [at(fa).p]
    const la = fa * len
    const lb = fb * len
    for (let i = 1; i <= last; i++) if (cum[i] > la && cum[i] < lb) out.push(scr[i])
    out.push(at(fb).p)
    return out
  }

  const { surf, pal } = o
  const w = stem.width * Sx
  for (const seg of stem.segs) {
    const fb = Math.min(seg.b, prog)
    if (fb - seg.a < 0.002) continue
    const line = slice(seg.a, fb)
    b[seg.layer * 3].push(() => surf.stroke(line, w, pal.stem))
  }

  for (const h of stem.hairs) {
    if (prog < h.at) continue
    const { p, ang } = at(h.at)
    const d = ang + h.side * 2.5
    const e = { x: p.x + Math.cos(d) * 0.035 * Sx, y: p.y + Math.sin(d) * 0.035 * Sx }
    b[layerAt(stem.segs, h.at) * 3].push(() => surf.stroke([p, e], 0.012 * Sx, pal.stem))
  }

  const spin = o.spin
  for (const lf of stem.leaves) {
    if (prog < lf.at) continue
    const age = progOverride !== undefined ? 1e6 : st - reachTime(stem.dur, lf.at)
    const L2 = lf.len * Sx * springLeaf(age / 1000)
    const { p, ang } = at(lf.at)
    const a = ang + lf.side * lf.angle + boilRot(o, lf.id) + (spin ? spin(lf.id, p.x, p.y) : 0)
    b[lf.layer * 3 + 1].push(() => drawLeaf(surf, pal, p.x, p.y, a, L2, lf.bend * lf.side))
  }

  const tipReady = progOverride !== undefined ? prog >= 0.999 : st >= 0.8 * stem.dur
  if (tipReady && stem.tip.kind !== 'none') {
    const tipAge = progOverride !== undefined ? 1e6 : st - 0.8 * stem.dur
    const end = at(prog).p
    const back = at(Math.max(0, prog - 0.06)).p
    const dir = Math.atan2(end.y - back.y, end.x - back.x)
    const tip = stem.tip
    if (tip.kind === 'poppy') {
      let up = dir + Math.PI / 2
      up = Math.atan2(Math.sin(up), Math.cos(up))
      const tilt = Math.max(-0.4, Math.min(0.4, up * 0.3))
      for (const pp of tip.poppies) {
        const age0 = tipAge - pp.delay
        if (age0 <= 0) continue
        const R = pp.R * Sx
        const cx = end.x + Math.cos(dir) * 0.38 * R + pp.dx * Sx
        const cy = end.y + Math.sin(dir) * 0.38 * R + pp.dy * Sx
        const rot = pp.rot + tilt + boilRot(o, pp.id) + (spin ? spin(pp.id, cx, cy) : 0)
        const face = o.face(pp.id, cx, cy)
        const age = rebloomAge(o, pp.id, age0)
        const d: PoppyDraw = {
          x: cx,
          y: cy,
          R,
          rot,
          ph1: pp.ph1,
          ph2: pp.ph2,
          seed: pp.id,
          age,
          face,
          bx: end.x,
          by: end.y,
          dir: Math.atan2(cy - end.y, cx - end.x),
        }
        if (o.onPoppy) {
          const q = bloomPerch(kindFor(o.flower, L.wordSeed), d)
          o.onPoppy(pp.id, { x: q.x, y: q.y, R: q.R, bornAt: o.now - age0 })
        }
        if (age > 0) b[pp.layer * 3 + 2].push(() => drawBloom(kindFor(o.flower, L.wordSeed), surf, pal, d))
      }
    } else {
      const Lp = tip.len * Sx * springLeaf((tip.kind === 'pod' ? rebloomAge(o, tip.id, tipAge) : tipAge) / 1000)
      const a = dir + boilRot(o, tip.id) + (spin ? spin(tip.id, end.x, end.y) : 0)
      if (tip.kind === 'pod') b[tip.layer * 3 + 1].push(() => drawBud(kindFor(o.flower, L.wordSeed), surf, pal, end.x, end.y, a, Lp))
      else b[tip.layer * 3 + 1].push(() => drawLeaf(surf, pal, end.x, end.y, a, Lp, tip.bend))
    }
  }

  for (const br of stem.branches) stemPass(o, L, br, t, Sx, b, xfs)
}

/** Draws gardens and letters. Callers add butterflies, planted poppies and the caret after. */
export function renderScene(letters: LetterState[], o: RenderOpts): void {
  const { now, boost, S, witherDur } = o
  const b: Bucket[] = [[], [], [], [], [], []]

  for (const L of letters) {
    if (L.space || !L.garden || now < L.born) continue
    let ws = 1
    if (L.deadAt !== null) ws = 1 - easeOut((now - L.deadAt + boost) / witherDur)
    if (ws <= 0.002) continue
    const Sx = S * ws
    const g = L.garden
    const t = now - L.born + boost
    for (const stem of g.stems) stemPass(o, L, stem, t, Sx, b, [])

    if (L.lastSince !== null && now >= L.lastSince && (L.lastUntil === null || now < L.lastUntil)) {
      let prog = easeOut((now - L.lastSince - 150 + boost) / 450)
      if (L.cutAt !== null && now >= L.cutAt) {
        const rc = Math.min(0.85, 20 / (0.6 * S))
        let f = easeOut((now - L.cutAt + boost) / 150)
        if (L.uncutAt !== null) f *= 1 - easeOut((now - L.uncutAt + boost) / 150)
        prog *= 1 - rc * f
      }
      if (prog > 0.002) stemPass(o, L, g.tendril, 1e9, Sx, b, [], prog)
    }

    if (L.cutAt !== null && now >= L.cutAt) {
      const cs = L.uncutAt !== null ? 1 - easeOut((now - L.uncutAt + boost) / witherDur) : 1
      if (cs > 0.002) for (const stem of g.cut) stemPass(o, L, stem, now - L.cutAt + boost, Sx * cs, b, [])
    }
  }

  const run = (k: number) => {
    for (const f of b[k]) f()
  }
  run(0)
  run(1)
  run(2)
  for (const L of letters) {
    if (L.space || !L.visible) continue
    let a = 1
    if (L.deadAt !== null && o.glyphFade) a = 1 - clamp01((now - L.deadAt + boost) / witherDur)
    if (a <= 0) continue
    o.surf.alpha(a)
    o.surf.text(L.ch, L.x, L.y, S, o.pal.type)
  }
  o.surf.alpha(1)
  run(3)
  run(4)
  run(5)
}
