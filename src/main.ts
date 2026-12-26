import './style.css'
import { Game } from './game/Game.ts'
import { sheetOf } from './sim/Sheets.ts'

// Full height on the iPhone home screen: see the trovster-games skill.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}

// ?sheet=teacup and ?mode=race|turf|doodle start straight away, ?bot drives by itself, ?laps=1 is a short race, ?seed=7 sets out the same pots,
// ?print goes straight to the finished picture, ?touch=1 shows the touch controls and ?stats shows the numbers.
const params = new URLSearchParams(location.search), app = document.getElementById('app')!
const number = (key: string) => { const v = params.get(key); return v && Number.isFinite(Number(v)) ? Number(v) : undefined }
try {
  const laps = number('laps'), print = params.has('print')
  const game = new Game(app, { sheet: sheetOf(params.get('sheet'))?.id, mode: (['race', 'turf', 'doodle'] as const).find(m => m === params.get('mode')), bot: params.has('bot') || print, laps: laps && Math.max(1, Math.round(laps)), seed: number('seed'), print, touch: params.has('touch'), stats: params.has('stats') })
  if (import.meta.env.DEV) Object.assign(window, { game })
  if (import.meta.hot) import.meta.hot.dispose(() => game.dispose())
} catch (error) {
  app.dataset.state = 'failed'
  document.getElementById('splash')!.innerHTML = '<p>Wet Paint Racing needs WebGL. Turn on graphics acceleration in your browser, then reload.</p>'
  console.error(error)
}

// Offline: sw.js (emitted by the build) stores the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
