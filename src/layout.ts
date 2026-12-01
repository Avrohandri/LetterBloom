// Type layout: one huge centred word, shrinking to fit, wrapping phrases when
// the size would get too small.

export const fontString = (size: number) => `600 ${size}px "Playfair Display", Georgia, serif`

const cache = new Map<string, number>()
let mctx: CanvasRenderingContext2D | null = null

/** Glyph width in units of the type size (measured at 100 px, cached). */
export function glyphW(ch: string): number {
  const hit = cache.get(ch)
  if (hit !== undefined) return hit
  if (!mctx) mctx = document.createElement('canvas').getContext('2d')
  let w = 0.5
  if (mctx) {
    mctx.font = fontString(100)
    w = mctx.measureText(ch).width / 100
  }
  if (ch === ' ') w *= 1.4
  cache.set(ch, w)
  return w
}

export function clearGlyphCache(): void {
  cache.clear()
}

export interface LayoutResult {
  S: number
  pos: { x: number; y: number }[]
  wrapped: boolean
}

interface Word {
  idx: number[] // letter indices
  w: number // width at size 1
  spaces: number[] // indices of the spaces that follow it
  sw: number
}

function words(chars: string[], ws: number[]): Word[] {
  const out: Word[] = []
  let cur: Word | null = null
  chars.forEach((ch, i) => {
    if (ch === ' ') {
      if (cur) {
        cur.spaces.push(i)
        cur.sw += ws[i]
      }
      return
    }
    if (!cur || cur.spaces.length) {
      cur = { idx: [], w: 0, spaces: [], sw: 0 }
      out.push(cur)
    }
    cur.idx.push(i)
    cur.w += ws[i]
  })
  return out
}

/** Greedy wrap at size s. Returns lines of word indices, or null if a word is wider than maxW. */
function greedy(list: Word[], s: number, maxW: number): Word[][] | null {
  const lines: Word[][] = []
  let line: Word[] = []
  let lw = 0
  for (const w of list) {
    if (w.w * s > maxW) return null
    if (!line.length) {
      line = [w]
      lw = w.w
      continue
    }
    const prev = line[line.length - 1]
    const next = lw + prev.sw + w.w
    if (next * s > maxW) {
      lines.push(line)
      line = [w]
      lw = w.w
    } else {
      line.push(w)
      lw = next
    }
  }
  if (line.length) lines.push(line)
  return lines
}

export function layout(chars: string[], W: number, H: number, wasWrapped: boolean): LayoutResult {
  const S0 = 0.28 * H
  const n = chars.length
  if (!n) return { S: S0, pos: [], wrapped: false }
  const ws = chars.map(glyphW)
  const maxW = (W < 600 ? 0.68 : 0.8) * W
  const list = words(chars, ws)
  const pos: { x: number; y: number }[] = new Array(n)

  let total = 0
  let lastNonSpace = -1
  chars.forEach((c, i) => {
    if (c !== ' ') lastNonSpace = i
  })
  for (let i = 0; i <= lastNonSpace; i++) total += ws[i]
  let S = total > 0 ? Math.min(S0, maxW / total) : S0

  let lines: Word[][] = [list]
  let wrapped = false
  const threshold = (wasWrapped ? 0.14 : 0.1) * H
  if (list.length >= 2 && S < threshold) {
    let lo = 0.03 * H
    let hi = 0.15 * H
    const fits = (s: number) => {
      const ls = greedy(list, s, maxW)
      return !!ls && ls.length * 2.1 * s <= 0.82 * H
    }
    for (let k = 0; k < 22; k++) {
      const m = (lo + hi) / 2
      if (fits(m)) lo = m
      else hi = m
    }
    const ls = greedy(list, lo, maxW)
    if (ls) {
      S = lo
      lines = ls
      wrapped = true
    }
  }

  const lh = 2.1 * S
  const nl = lines.length
  lines.forEach((line, k) => {
    const y = H / 2 + (k - (nl - 1) / 2) * lh + 0.33 * S
    let lw = 0
    line.forEach((w, j) => {
      lw += w.w
      if (j < line.length - 1) lw += w.sw
    })
    let acc = W / 2 - (lw * S) / 2
    for (const w of line) {
      for (const i of [...w.idx, ...w.spaces]) {
        pos[i] = { x: acc + (ws[i] * S) / 2, y }
        acc += ws[i] * S
      }
    }
  })
  // Leading spaces never occur, but keep every index defined.
  for (let i = 0; i < n; i++) if (!pos[i]) pos[i] = { x: W / 2, y: H / 2 + 0.33 * S }
  return { S, pos, wrapped }
}
