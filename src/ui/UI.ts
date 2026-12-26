import { drawIcon } from '../game/Icons.ts'
import type { Best, Painting } from '../game/Storage.ts'
import { HALF, SHEET } from '../sim/Path.ts'
import type { Mode, PotKind, Race, Result } from '../sim/Race.ts'
import { SHEETS, pathOf } from '../sim/Sheets.ts'
import type { Sheet, SheetId } from '../sim/Sheets.ts'
import { PIGMENTS } from '../sim/Tank.ts'
import type { Colour } from '../sim/Tank.ts'

export type State = 'title' | 'playing' | 'paused' | 'ending' | 'results' | 'share' | 'sign' | 'folio' | 'failed'
export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T
const ABOUT: Record<Mode, string> = { race: 'Come first, and paint the most. Do both for three stars.', turf: 'Two minutes. Most of the road in your colour wins.', doodle: 'No rivals and no clock. Paint what you like.' }

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
export const clock = (s: number, tenths = false) => { const t = tenths ? Math.floor(s * 10) / 10 : Math.floor(s), m = Math.floor(t / 60), r = t - m * 60; return `${m}:${tenths ? r.toFixed(1).padStart(4, '0') : String(r).padStart(2, '0')}` }
export const day = (date: number) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const percent = (x: number) => `${Math.round(x * 100)}%`
const el = (tag: string, attributes: Record<string, string> = {}, ...children: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); e.append(...children); return e }
const star = (on: boolean) => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 6 6.5.6-4.9 4.3 1.5 6.4L12 16.7l-5.8 3.4 1.5-6.4L2.8 9.4l6.5-.6z"/></svg>`
const stars = (n: number) => [1, 2, 3].map(i => star(n >= i)).join('')
/** A sheet's road, small. */
function map(sheet: Sheet) {
  const path = pathOf(sheet), d = 'M' + Array.from({ length: 70 }, (_, i) => { const p = path.at(i / 70 * path.length); return `${p.x.toFixed(1)} ${p.z.toFixed(1)}` }).join('L') + 'Z', road = sheet.dark ? '#3c4f75' : '#fbf5e6'
  return `<svg viewBox="0 0 ${SHEET.w} ${SHEET.h}" aria-hidden="true"><path fill="${sheet.wash}" d="M0 0h${SHEET.w}v${SHEET.h}H0z"/><path d="${d}" fill="none" stroke="${sheet.gates ? '#d6195a' : road}" stroke-width="${sheet.gates ? 3 : HALF * 2.6}" stroke-linejoin="round" ${sheet.gates ? 'stroke-dasharray="7 7"' : ''}/></svg>`
}

/** Everything on the screen apart from the painting. */
export class UI {
  readonly root: HTMLElement
  private toastEnds = 0
  private parts = [...document.querySelectorAll<HTMLElement>('[data-in]')]
  private pocket = ''
  private urls: string[] = []
  constructor(root: HTMLElement) {
    this.root = root
    // Enter finishes a name. iPhones can leave the page pushed up where the keyboard was.
    root.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('[type=text]')) (e.target as HTMLElement).blur() })
    root.addEventListener('focusout', () => scrollTo(0, 0))
    for (const sheet of SHEETS) {
      const label = el('label')
      label.innerHTML = `<input type="radio" name="sheet" value="${sheet.id}" /><span>${map(sheet)}<b>${sheet.name}</b><i class="got"></i></span>`
      $('sheets').append(label)
    }
  }

  /** Shows only what belongs to a state, and moves the focus there. */
  show(state: State) {
    this.root.dataset.state = state
    for (const part of this.parts) part.hidden = part.dataset.in !== state
    if (state !== 'playing' && state !== 'ending') $('toast').classList.remove('on')
    const to = { title: 'start', paused: 'resume', results: 'again', share: 'share-back', sign: 'signed', folio: 'folio-back' }[state as string]
    if (to) $(to).focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur()
  }
  /** How much of the screen the open panel covers, from the right or from the bottom. */
  cover() {
    const card = this.parts.find(p => !p.hidden && p.matches('.panel:not(.middle)'))?.querySelector('.card')
    if (!card) return { right: 0, bottom: 0 }
    const all = this.root.getBoundingClientRect(), upright = all.height >= all.width, style = getComputedStyle(card.parentElement!), low = card.parentElement!.matches('.bar')
    // Its own size, since it may still be sliding in.
    // Where there's only room for the panel, the painting fills the screen behind it.
    if (!upright && !low && (card as HTMLElement).offsetWidth > all.width * 0.7) return { right: 0, bottom: 0 }
    return upright || low ? { right: 0, bottom: Math.min(0.66, ((card as HTMLElement).offsetHeight + parseFloat(style.paddingBottom)) / all.height) } : { right: Math.min(0.62, ((card as HTMLElement).offsetWidth + parseFloat(style.paddingRight)) / all.width), bottom: 0 }
  }

  get choice() { const f = new FormData($<HTMLFormElement>('choose')); return { mode: f.get('mode') as Mode, sheet: f.get('sheet') as SheetId } }
  choose(mode: Mode, sheet: SheetId, best: (id: SheetId) => Best | null) {
    for (const [name, value] of [['mode', mode], ['sheet', sheet]] as const) document.querySelector<HTMLInputElement>(`[name=${name}][value=${value}]`)!.checked = true
    $('about').textContent = [SHEETS.find(s => s.id === sheet)!.about, ABOUT[mode]].filter(Boolean).join('. ')
    document.querySelectorAll('#sheets label').forEach((label, i) => {
      const got = best(SHEETS[i]!.id)?.stars ?? 0
      label.querySelector('.got')!.innerHTML = mode === 'doodle' ? '' : stars(got)
      label.querySelector('input')!.setAttribute('aria-label', `${SHEETS[i]!.name}${mode === 'doodle' ? '' : `, ${got} of 3 stars`}`)
    })
  }

  /** Something that shows for a moment, in the middle, with a dab of each colour that it's about. */
  toast(big: string, small = '', seconds = 1.4, colours: readonly Colour[] = []) {
    const t = $('toast'); t.children[0]!.textContent = big; t.children[1]!.replaceChildren(...colours.map(c => el('i', { style: `--c: ${PIGMENTS[c]!.hex}` })), small); t.classList.add('on')
    clearTimeout(this.toastEnds); this.toastEnds = window.setTimeout(() => t.classList.remove('on'), seconds * 1000)
  }
  hint(text: string) { const h = $('hint'); if (text) h.textContent = text; h.classList.toggle('on', !!text) }

  hud(race: Race) {
    const { you, mode } = race, text = (id: string, to: string) => { const e = $(id); if (e.textContent !== to) e.textContent = to }
    const share = race.racers.map(r => race.coverage.share(r.id)), first = 1 + share.filter(s => s > share[0]!).length
    text('place', mode === 'race' ? ordinal(race.place) : ''); text('lap', mode === 'race' ? `Lap ${Math.min(race.laps, you.lap + 1)} of ${race.laps}` : '')
    text('time', mode === 'doodle' ? 'Doodle' : clock(mode === 'turf' ? Math.max(0, Math.ceil(120 - Math.max(0, race.time))) : Math.max(0, race.time)))
    text('mine', mode === 'doodle' ? `${percent(share[0]!)} painted` : `${percent(share[0]!)} · ${ordinal(first)} for paint`)
    const { tank } = you, bar = $('tank'), [a, b] = [...bar.children] as HTMLElement[]
    for (const [i, c] of [[a!, tank.colour], [b!, tank.second ?? tank.colour]] as const) { i.style.setProperty('--c', PIGMENTS[c]!.hex); i.style.scale = `${tank.amount} 1` }
    bar.classList.toggle('low', tank.amount < 0.12); bar.setAttribute('aria-valuenow', String(Math.round(tank.amount * 100)))
    const bars = $('shares'), total = Math.max(0.3, share.reduce((x, y) => x + y, 0))
    if (bars.childElementCount !== share.length) bars.replaceChildren(...race.racers.map(r => el('i', { style: `--c: ${PIGMENTS[r.own]!.hex}` })))
    share.forEach((s, i) => { (bars.children[i] as HTMLElement).style.width = `${s / total * 100}%` })
    const pocket = you.pocket ? `${you.pocket}${you.pocketColour}` : ''
    if (pocket !== this.pocket) { this.pocket = pocket; this.pot(you.pocket, you.pocketColour) }
  }
  private pot(kind: PotKind | undefined, colour: number) {
    const b = $('pot'); b.hidden = !kind
    if (!kind) return
    b.style.setProperty('--c', kind === 'water' ? '#a8d3df' : PIGMENTS[colour]!.hex); b.classList.toggle('water', kind === 'water')
    b.firstElementChild!.innerHTML = drawIcon(kind); b.setAttribute('aria-label', `Use ${kind}`)
  }

  results(race: Race, r: Result, record: boolean) {
    const { mode } = race, both = r.place === 1 && r.paint === 1
    $('results-h').textContent = mode === 'doodle' ? 'What a picture' : mode === 'turf' ? r.place === 1 ? 'It’s all yours' : `${ordinal(r.place)} for paint` : both ? 'First at everything' : r.place === 1 ? 'You won the race' : r.paint === 1 ? 'Most paint on the road' : `${ordinal(r.place)} place`
    const s = $('stars'); s.hidden = mode === 'doodle'; s.innerHTML = stars(r.stars); s.setAttribute('aria-label', `${r.stars} of 3 stars`)
    const numbers: [string, string][] = mode === 'doodle' ? [['painted', percent(r.shares[0]!)], ['slid', `${Math.round(r.slid)} m`]]
      : mode === 'turf' ? [['painted', percent(r.shares[0]!)], ['slid', `${Math.round(r.slid)} m`]] : [['place', ordinal(r.place)], ['for paint', ordinal(r.paint)], [record ? 'your best time' : 'time', clock(r.time ?? race.time, true)]]
    $('numbers').replaceChildren(...numbers.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))))
    const most = Math.max(0.01, ...r.shares), board = $('board'); board.hidden = mode === 'doodle'
    board.replaceChildren(...r.order.map((id, i) => {
      const { own, style } = race.racers[id]!
      return el('li', { class: id ? '' : 'you', style: `--c: ${PIGMENTS[own]!.hex}` }, el('span', {}, `${i + 1}`), el('i'), el('span', {}, id ? style.name : 'You'), el('s', { style: `width: ${Math.max(2, r.shares[id]! / most * 100)}%` }), el('b', {}, percent(r.shares[id]!)))
    }))
  }
  kept(text: string) { $('kept').textContent = text }

  private url(blob: Blob) { const u = URL.createObjectURL(blob); this.urls.push(u); return u }
  /** Lets go of the pictures that were on the last screen. */
  private forget() { for (const u of this.urls.splice(0)) URL.revokeObjectURL(u) }
  crops(pictures: { name: string; about: string; picture: Blob }[], pick: (picture: Blob) => void) {
    this.forget()
    $('crops').replaceChildren(...pictures.map(({ name, about, picture }) => { const b = el('button', { type: 'button' }, el('img', { src: this.url(picture), alt: '' }), el('span', {}, el('strong', {}, name), about)); b.addEventListener('click', () => pick(picture)); return b }))
  }
  paintings(all: readonly Painting[], act: Record<'pin' | 'share' | 'name' | 'more', (p: Painting) => void>) {
    this.forget(); $('none').hidden = all.length > 0
    $('paintings').replaceChildren(...all.map(p => {
      const sheet = SHEETS.find(s => s.id === p.sheet)?.name ?? '', button = (text: string, press: () => void) => { const b = el('button', { type: 'button' }, text); b.addEventListener('click', press); return b }
      const pin = button('', () => { p.pinned = !p.pinned; label(); act.pin(p) }), send = button('Share', () => act.share(p)), more = button('Paint more', () => act.more(p)), picture = el('img', { src: this.url(p.picture), loading: 'lazy' })
      const name = el('input', { type: 'text', value: p.name ?? '', placeholder: sheet, maxlength: '40', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': `Name of the painting of ${sheet}, ${day(p.date)}` }) as HTMLInputElement
      const label = () => {
        const which = `${p.name || sheet}, ${day(p.date)}`
        pin.textContent = p.pinned ? 'Pinned' : 'Pin'; pin.setAttribute('aria-pressed', String(p.pinned)); picture.setAttribute('alt', `Your painting ${p.name || `of ${sheet}`}`)
        for (const [b, does] of [[pin, 'Pin'], [send, 'Share'], [more, 'Paint more of']] as const) b.setAttribute('aria-label', `${does} ${which}`)
      }
      name.addEventListener('change', () => { p.name = name.value.trim(); label(); act.name(p) }); label()
      return el('li', {}, picture, name, el('small', {}, `${day(p.date)}${p.time ? ` · ${clock(p.time, true)}` : ''}`), el('p', {}, ...p.more ? [more] : [], send, pin))
    }))
  }
}
