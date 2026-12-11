import './style.css'
import type { FlowerChoice } from './flowers'
import { FLOWERS, drawBloom, flowerColor, flowerEdge } from './flowers'
import { clearGlyphCache } from './layout'
import type { Palette } from './palettes'
import { PALETTES, isLight } from './palettes'
import { PRESETS, Poster } from './poster'
import { SvgSurface } from './surface'
import { TypeMode } from './typeMode'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const root = document.documentElement
const app = $('app')
const canvas = $<HTMLCanvasElement>('garden')
const input = $<HTMLInputElement>('sink')
const posterEl = $('poster')
const wordsInput = $<HTMLInputElement>('words')
const videoBtn = $<HTMLButtonElement>('export-video')
const framesBtn = $<HTMLButtonElement>('export-frames')
const status = $('export-status')
const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')

const coarse = matchMedia('(pointer: coarse)').matches
const rm = matchMedia('(prefers-reduced-motion: reduce)')
let reduced = rm.matches
rm.addEventListener('change', (e) => (reduced = e.matches))

// The chosen palette and flower come back on the next visit. Storage can be missing or
// blocked (private windows), so every read and write is guarded.
const STORE = { palette: 'letterbloom:palette', flower: 'letterbloom:flower' }
function load(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}

let palIndex = Math.max(
  0,
  PALETTES.findIndex((p) => p.name === load(STORE.palette)),
)
const pal = () => PALETTES[palIndex]
let mode: 'type' | 'poster' = 'type'
let flower: FlowerChoice = FLOWERS.find((f) => f.id === load(STORE.flower))?.id ?? 'poppy'
const flw = () => flower

const typeMode = new TypeMode({
  canvas,
  input,
  palette: pal,
  flower: flw,
  reduced: () => reduced,
  coarse,
  active: () => mode === 'type',
  // The canvas is the garden itself, so screen readers get the typed words as its label.
  onText: (t) => canvas.setAttribute('aria-label', t.trim() ? `Garden growing from: ${t.trim()}` : 'Empty garden'),
})
const poster = new Poster($<HTMLCanvasElement>('poster-canvas'), pal, flw)
let posterBuilt = false

// ---------- hints ----------
const hints = coarse
  ? ['tap to type', 'space cuts', '⌫ withers', 'return clears']
  : ['type to grow', 'space cuts', 'backspace withers', 'enter clears']
$('hints').replaceChildren(
  ...hints.map((h) => {
    const li = document.createElement('li')
    li.textContent = h
    return li
  }),
)

// ---------- palettes ----------
const swatches: HTMLButtonElement[] = PALETTES.map((p, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'swatch'
  b.style.setProperty('--sw-bg', p.bg)
  b.setAttribute('aria-label', `${p.name} palette`)
  b.title = p.name
  b.addEventListener('click', () => setPalette(i))
  return b
})
$('swatches').replaceChildren(...swatches)

const palDots: HTMLElement[] = []
const palCards: HTMLButtonElement[] = PALETTES.map((p, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'card pal-card'
  const prev = document.createElement('span')
  prev.className = 'pal-prev'
  prev.style.background = p.bg
  const dots = document.createElement('span')
  dots.className = 'pal-dots'
  const d1 = document.createElement('i')
  palDots.push(d1)
  const d2 = document.createElement('i')
  d2.style.background = p.stem
  dots.append(d1, d2)
  const aa = document.createElement('span')
  aa.className = 'pal-aa'
  aa.style.color = p.type
  aa.textContent = 'Aa'
  prev.append(dots, aa)
  const name = document.createElement('span')
  name.className = 'pal-name'
  name.textContent = p.name
  b.append(prev, name)
  b.addEventListener('click', () => setPalette(i))
  return b
})
$('palettes').replaceChildren(...palCards)

// ---------- flowers ----------
/** Fully grown blooms drawn with the real flower code, as inline SVG. Lavender gets a fan of three spikes. */
function flowerIcon(k: FlowerChoice, p: Palette, size: number): string {
  const s = new SvgSurface()
  const c = size / 2
  const bloom = (R: number, by: number, dir: number, rot: number, seed: number, kind = k, bx = c) =>
    drawBloom(kind === 'mix' ? 'poppy' : kind, s, p, {
      x: bx + Math.cos(dir) * 0.38 * R,
      y: by + Math.sin(dir) * 0.38 * R,
      R,
      rot,
      ph1: 1.3,
      ph2: 0.6,
      seed,
      age: 1e6,
      face: { x: 0, y: 0 },
      bx,
      by,
      dir,
    })
  const up = -Math.PI / 2
  if (k === 'mix') {
    // One of each side by side: a lavender spike, a poppy, a jasmine cluster.
    bloom(size * 0.3, size * 0.98, up, 0, 4, 'lavender', size * 0.13)
    bloom(size * 0.27, size * 0.52, up, 0, 11, 'poppy', size * 0.45)
    bloom(size * 0.26, size * 0.95, up, 0, 23, 'jasmine', size * 0.8)
  } else if (k === 'poppy') bloom(size * 0.4, c + 0.05 * size, up, 0, 11)
  else if (k === 'jasmine') bloom(size * 0.42, size * 0.9, up, 0, 23)
  else {
    const by = size * 0.98
    bloom(size * 0.25, by, up - 0.6, -0.9, 7)
    bloom(size * 0.25, by, up + 0.6, 0.9, 9)
    bloom(size * 0.3, by, up, 0, 4)
  }
  return s.toString(size, size, false)
}

const flowerBtns = FLOWERS.map((f) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'flower'
  const icon = document.createElement('span')
  icon.className = 'flower-ic'
  icon.setAttribute('aria-hidden', 'true')
  const name = document.createElement('span')
  name.textContent = f.name
  b.append(icon, name)
  b.addEventListener('click', () => setFlower(f.id))
  return { b, icon, id: f.id }
})
$('flowers').replaceChildren(...flowerBtns.map((f) => f.b))

const flowerCards = FLOWERS.map((f) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'card pal-card flower-card'
  const prev = document.createElement('span')
  prev.className = 'pal-prev'
  prev.setAttribute('aria-hidden', 'true')
  const name = document.createElement('span')
  name.className = 'pal-name'
  name.textContent = f.name
  b.append(prev, name)
  b.addEventListener('click', () => setFlower(f.id))
  return { b, prev, id: f.id }
})
$('flower-cards').replaceChildren(...flowerCards.map((f) => f.b))

function setFlower(k: FlowerChoice): void {
  if (k === flower) return
  flower = k
  save(STORE.flower, k)
  typeMode.rebloom()
  if (posterBuilt) poster.build()
  applyTheme()
}

function applyTheme(): void {
  const p = pal()
  const line = isLight(p) ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.22)'
  root.style.setProperty('--bg', p.bg)
  root.style.setProperty('--fg', p.type)
  root.style.setProperty('--line', line)
  const bg = mode === 'poster' ? '#111110' : p.bg
  root.style.background = bg
  document.body.style.background = bg
  app.style.background = bg
  themeMeta?.setAttribute('content', bg)
  root.style.colorScheme = mode === 'poster' || !isLight(p) ? 'dark' : 'light'
  swatches.forEach((s, j) => {
    const active = j === palIndex
    const q = PALETTES[j]
    s.setAttribute('aria-pressed', String(active))
    s.style.setProperty('--ring', active ? p.type : q.bg === p.bg ? line : 'transparent')
    s.style.setProperty('--sw-dot', flowerColor(q, flower))
    s.style.setProperty('--sw-edge', flowerEdge(q, flower) ?? 'transparent')
  })
  palCards.forEach((c, j) => c.setAttribute('aria-pressed', String(j === palIndex)))
  palDots.forEach((d, j) => {
    const edge = flowerEdge(PALETTES[j], flower)
    d.style.background = flowerColor(PALETTES[j], flower)
    d.style.boxShadow = edge ? `0 0 0 1px ${edge}` : ''
  })
  for (const f of flowerBtns) {
    f.b.setAttribute('aria-pressed', String(f.id === flower))
    f.icon.innerHTML = flowerIcon(f.id, p, 22)
  }
  for (const f of flowerCards) {
    f.b.setAttribute('aria-pressed', String(f.id === flower))
    f.prev.style.background = p.bg
    f.prev.innerHTML = flowerIcon(f.id, p, 40)
  }
}

function setPalette(i: number): void {
  palIndex = i
  save(STORE.palette, PALETTES[i].name)
  applyTheme()
}

// ---------- poster panel ----------
const motionCards: HTMLButtonElement[] = PRESETS.map((pr) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'card'
  const t = document.createElement('span')
  t.className = 't'
  t.textContent = pr.title
  const s = document.createElement('span')
  s.className = 's'
  s.textContent = pr.sub
  b.append(t, s)
  b.addEventListener('click', () => {
    poster.preset = pr.id
    poster.restart()
    syncMotion()
  })
  return b
})
$('motions').replaceChildren(...motionCards)

function syncMotion(): void {
  motionCards.forEach((c, i) => c.setAttribute('aria-pressed', String(PRESETS[i].id === poster.preset)))
  $('loop-info').textContent = `1:1 · ${poster.T / 1000}s loop · 30 fps`
}

wordsInput.addEventListener('input', () => {
  poster.words = wordsInput.value.slice(0, 40)
  poster.build()
})
$('regrow').addEventListener('click', () => poster.regrow())

const mime = Poster.videoMime()
const videoLabel = mime && !mime.includes('mp4') ? 'Export WebM loop' : 'Export MP4 loop'
videoBtn.textContent = videoLabel
if (!mime) {
  videoBtn.disabled = true
  status.textContent = 'This browser cannot record video. PNG frames still work.'
}

async function runExport(btn: HTMLButtonElement, label: string, job: (p: (m: string) => void) => Promise<string>) {
  if (poster.busy) return
  poster.busy = true
  videoBtn.disabled = true
  framesBtn.disabled = true
  status.textContent = ''
  try {
    const msg = await job((m) => (btn.textContent = m))
    btn.textContent = msg
    status.textContent = msg
  } catch (err) {
    btn.textContent = label
    status.textContent = err instanceof Error ? err.message : 'Export failed'
  } finally {
    poster.busy = false
    videoBtn.disabled = !mime
    framesBtn.disabled = false
    setTimeout(() => {
      if (!poster.busy) btn.textContent = label
    }, 2600)
  }
}
videoBtn.addEventListener('click', () => runExport(videoBtn, videoLabel, (p) => poster.exportVideo(p)))
framesBtn.addEventListener('click', () => runExport(framesBtn, 'PNG frames (.zip)', (p) => poster.exportFrames(p)))

// ---------- modes ----------
const toggles = [...document.querySelectorAll<HTMLButtonElement>('.toggle button')]
toggles.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode === 'poster' ? 'poster' : 'type')))

function setMode(m: 'type' | 'poster'): void {
  if (m === mode) return
  mode = m
  app.classList.toggle('is-poster', m === 'poster')
  posterEl.setAttribute('aria-hidden', String(m !== 'poster'))
  toggles.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)))
  if (m === 'poster') {
    typeMode.stop()
    input.blur()
    poster.words = (typeMode.text.trim() || 'red poppy').slice(0, 40)
    wordsInput.value = poster.words
    poster.build()
    posterBuilt = true
    poster.restart()
    poster.play()
    syncMotion()
  } else {
    poster.pause()
    typeMode.resize()
    typeMode.start()
    typeMode.focus()
  }
  applyTheme()
}

// ---------- input, focus, viewport ----------
window.addEventListener('keydown', typeMode.onKeyDown)
// Escape leaves the poster screen, unless an export is still recording.
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mode === 'poster' && !poster.busy) setMode('type')
})
$('png').addEventListener('click', () => void typeMode.exportPNG())
$('svg').addEventListener('click', () => typeMode.exportSVG())

app.addEventListener('pointerdown', () => {
  if (mode !== 'type' || coarse) return
  setTimeout(() => typeMode.focus(), 0)
})

let resizeQueued = false
function queueResize(): void {
  if (resizeQueued) return
  resizeQueued = true
  requestAnimationFrame(() => {
    resizeQueued = false
    if (mode === 'type') typeMode.resize()
  })
}
window.addEventListener('resize', queueResize)

const vv = window.visualViewport
if (vv && coarse) {
  let lastH = vv.height
  const onVV = () => {
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
    root.style.setProperty('--vv-h', `${vv.height}px`)
    if (document.activeElement === input && vv.height > lastH + 80 && vv.height > window.innerHeight * 0.85) input.blur()
    lastH = vv.height
    queueResize()
  }
  vv.addEventListener('resize', onVV)
  vv.addEventListener('scroll', onVV)
  onVV()
}

// The font stylesheet loads without blocking paint, so Playfair may arrive after the first
// letters are measured. Remeasure whenever a font finishes loading.
function refreshFonts(): void {
  clearGlyphCache()
  typeMode.refreshGlyphs()
  if (posterBuilt) poster.build()
}
document.fonts?.addEventListener('loadingdone', refreshFonts)
document.fonts?.load('600 100px "Playfair Display"').then(refreshFonts)

// ---------- boot ----------
applyTheme()
syncMotion()
typeMode.start()
if (!coarse) setTimeout(() => typeMode.focus(), 50)
