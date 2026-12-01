// Seeded randomness. Every garden is reproducible from its word seed.

export function mulberry32(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Integer hash of any number of ints, returned as an unsigned 32-bit int. */
export function hash32(...ns: number[]): number {
  let h = 0x811c9dc5 | 0
  for (const n of ns) {
    h = Math.imul(h ^ (n | 0), 0x01000193)
    h ^= h >>> 15
    h = Math.imul(h, 0x2c1b3c6d)
    h ^= h >>> 12
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** Hash to [0, 1). */
export function hashUnit(a: number, b: number): number {
  return hash32(a, b) / 4294967296
}

export class Rng {
  private r: () => number
  constructor(seed: number) {
    this.r = mulberry32(hash32(seed))
  }
  next(): number {
    return this.r()
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.r()
  }
  chance(p: number): boolean {
    return this.r() < p
  }
  sign(): 1 | -1 {
    return this.r() < 0.5 ? -1 : 1
  }
}

export function randomSeed(): number {
  return (Math.random() * 4294967296) >>> 0
}
