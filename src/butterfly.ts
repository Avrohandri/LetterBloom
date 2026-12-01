// White butterflies: fly in from the nearer edge, perch on an open poppy.

import type { Palette } from './palettes'
import type { PoppyInfo } from './render'
import { drawButterfly } from './shapes'
import type { Surface, V } from './surface'

type State = 'fly' | 'perch' | 'wander' | 'leave'

export class Butterfly {
  x: number
  y: number
  vx = 0
  vy = 0
  tilt = 0
  open = 1
  seed = Math.random() * 10
  t0: number
  state: State = 'fly'
  target: number | null = null
  home: V
  until = 0
  exit: V = { x: 0, y: 0 }
  gone = false
  /** Time a perched butterfly gets restless and wants another flower. */
  perchUntil = 0
  restless = false
  /** Arrived on its own rather than called by a click. */
  ambient = false

  constructor(click: V, W: number, H: number, now: number) {
    const left = click.x < W / 2
    this.x = left ? -40 : W + 40
    this.y = H * (0.15 + Math.random() * 0.6)
    this.vx = left ? 0.15 : -0.15
    this.t0 = now
    this.home = { ...click }
  }

  pick(reg: Map<number, PoppyInfo>, taken: Set<number>, from: V, now: number): number | null {
    let best: number | null = null
    let bd = Infinity
    for (const [id, p] of reg) {
      if (taken.has(id) || now - p.bornAt < 700) continue
      const d = Math.hypot(p.x - from.x, p.y - from.y)
      if (d < bd) {
        bd = d
        best = id
      }
    }
    return best
  }

  leave(W: number): void {
    if (this.state === 'leave') return
    this.state = 'leave'
    this.target = null
    const dir = this.x < W / 2 ? -1 : 1
    this.exit = { x: this.x + dir * W * 0.6, y: -260 }
  }

  update(dt: number, now: number, reg: Map<number, PoppyInfo>, W: number, H: number): void {
    const t = (now - this.t0) / 1000
    let tx = this.x
    let ty = this.y
    if (this.state === 'fly' || this.state === 'perch') {
      const p = this.target !== null ? reg.get(this.target) : undefined
      if (!p) this.leave(W)
      else {
        tx = p.x
        ty = p.y - 0.55 * p.R
      }
    }
    if (this.state === 'wander') {
      tx = this.home.x + Math.cos(t * 1.4 + this.seed) * 70
      ty = this.home.y + Math.sin(t * 2.1 + this.seed) * 45
      if (now > this.until) this.leave(W)
    }
    if (this.state === 'leave') {
      tx = this.exit.x
      ty = this.exit.y
      if (this.y < -60 || this.x < -80 || this.x > W + 80 || this.y > H + 80) this.gone = true
    }

    if (this.state === 'perch') {
      if (now > this.perchUntil) this.restless = true
      // Ease onto the perch so a bloom that changes shape under the butterfly does not make it jump.
      const kp = 1 - Math.pow(1 - 0.2, dt / 16)
      this.x += (tx - this.x) * kp
      this.y += (ty - this.y) * kp
      this.vx = this.vy = 0
      const burst = Math.sin(0.9 * t + this.seed) > 0.75
      this.open = burst ? Math.abs(Math.cos(17 * t)) : 0.25 + 0.15 * Math.sin(2.3 * t + this.seed)
      this.tilt += (0 - this.tilt) * 0.1
      return
    }

    const dx = tx - this.x
    const dy = ty - this.y
    const d = Math.hypot(dx, dy)
    const sp = Math.min(0.34, 0.06 + 0.0016 * d)
    const k = 1 - Math.pow(1 - 0.06, dt / 16)
    const ux = d > 0 ? dx / d : 0
    const uy = d > 0 ? dy / d : 0
    this.vx += (ux * sp - this.vx) * k
    this.vy += (uy * sp - this.vy) * k
    const wob = this.state === 'fly' ? Math.min(1, d / 120) : 1
    this.x += (this.vx + Math.sin(7 * t + this.seed) * 0.12 * wob) * dt
    this.y += (this.vy + Math.cos(4.3 * t + this.seed) * 0.1 * wob) * dt
    this.open = Math.abs(Math.cos(17 * t))
    const tt = Math.max(-0.5, Math.min(0.5, this.vx * 1.6))
    this.tilt += (tt - this.tilt) * 0.12
    if (this.state === 'fly' && d < 6) {
      this.state = 'perch'
      this.perchUntil = now + 7000 + Math.random() * 7000
    }
  }

  draw(s: Surface, pal: Palette, size: number, now: number, spot: string): void {
    const t = (now - this.t0) / 1000
    const bob = this.state === 'perch' ? 0 : Math.sin(13 * t) * 0.6
    drawButterfly(s, pal, this.x, this.y + bob, size, this.tilt, this.open, spot)
  }
}
