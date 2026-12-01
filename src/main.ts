import './style.css'
import { clearGlyphCache } from './layout'
import { PALETTES, isLight } from './palettes'
import { PRESETS, Poster } from './poster'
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

let palIndex = 0
const pal = () => PALETTES[palIndex]
let mode: 'type' | 'poster' = 'type'

const typeMode = new TypeMode({
  canvas,
  input,
  palette: pal,
  reduced: () => reduced,
  coarse,
  active: () => mode === 'type',
})
const poster = new Poster($<HTMLCanvasElement>('poster-canvas'), pal)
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
  b.style.setProperty('--sw-dot', p.flower)
  b.setAttribute('aria-label', `${p.name} palette`)
  b.title = p.name
  b.addEventListener('click', () => setPalette(i))
  return b
})
$('swatches').replaceChildren(...swatches)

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
  d1.style.background = p.flower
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
    s.setAttribute('aria-pressed', String(active))
    s.style.setProperty('--ring', active ? p.type : PALETTES[j].bg === p.bg ? line : 'transparent')
  })
  palCards.forEach((c, j) => c.setAttribute('aria-pressed', String(j === palIndex)))
}

function setPalette(i: number): void {
  palIndex = i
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

document.fonts?.load('600 100px "Playfair Display"').then(() => {
  clearGlyphCache()
  typeMode.refreshGlyphs()
  if (posterBuilt) poster.build()
})

// ---------- boot ----------
applyTheme()
syncMotion()
typeMode.start()
if (!coarse) setTimeout(() => typeMode.focus(), 50)
