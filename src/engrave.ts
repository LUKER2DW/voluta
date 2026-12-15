import type { Positions } from 'webmscore/schemas'
import { meterLength } from './music'

const tenths = (mm: number) => ((mm * 40) / 7).toFixed(2)
const names = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si']

// Re-engrave a single part on narrow, short pages: one system per page, as
// wide as the study panel at a comfortable staff size, so no neighboring
// system can show inside a crop. Titles, credits and manual breaks are
// dropped: the panel shows systems, not pages.
export function fitLayout(xml: string, widthMM: number) {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  for (const node of dom.querySelectorAll(
    'defaults,credit,print,system-layout,staff-layout,multiple-rest,work,movement-title,movement-number,identification > creator',
  ))
    node.remove()
  for (const name of dom.querySelectorAll('score-part > part-name,score-part > part-abbreviation'))
    name.setAttribute('print-object', 'no')
  const defaults = new DOMParser().parseFromString(
    '<defaults><scaling><millimeters>7</millimeters><tenths>40</tenths></scaling><page-layout>' +
      '<page-height>' + tenths(48) + '</page-height><page-width>' + tenths(widthMM + 6) + '</page-width>' +
      '<page-margins type="both"><left-margin>' + tenths(3) + '</left-margin><right-margin>' + tenths(3) +
      '</right-margin><top-margin>' + tenths(2) + '</top-margin><bottom-margin>' + tenths(2) +
      '</bottom-margin></page-margins></page-layout><system-layout><system-margins><left-margin>0</left-margin>' +
      '<right-margin>0</right-margin></system-margins><system-distance>170</system-distance>' +
      '<top-system-distance>70</top-system-distance></system-layout></defaults>',
    'application/xml',
  ).documentElement
  dom.documentElement.insertBefore(dom.importNode(defaults, true), dom.querySelector('part-list'))
  return new XMLSerializer().serializeToString(dom)
}

export type Onset = { t: number; label: string; midi: number; step: number; alter: number }
// Every printed notehead position of the first part, per measure: the
// attack times, with the name of the highest note written there.
export function xmlOnsets(xml: string) {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  const text = (el: Element, sel: string) => el.querySelector(sel)?.textContent?.trim() || ''
  const part = dom.querySelector('part')
  const result: Onset[][] = []
  let divisions = 1,
    time = 0,
    meter: [number, number] = [4, 4]
  for (const m of part?.querySelectorAll(':scope > measure') ?? []) {
    let at = time,
      end = time,
      start = time
    const found = new Map<number, Onset>()
    for (const e of m.children) {
      if (e.localName === 'attributes') {
        divisions = Number(text(e, 'divisions') || divisions)
        const b = Number(text(e, 'time beats')),
          t = Number(text(e, 'time beat-type'))
        if (b > 0 && t > 0) meter = [b, t]
      }
      const duration = Number(text(e, 'duration')) / divisions || 0
      if (e.localName === 'backup') at -= duration
      if (e.localName === 'forward') at += duration
      if (e.localName !== 'note' || e.querySelector('grace')) continue
      if (!e.querySelector('chord')) {
        start = at
        at += duration
      }
      end = Math.max(end, at)
      const pitch = e.querySelector('pitch')
      if (!pitch || e.querySelector('cue')) continue
      const step = 'CDEFGAB'.indexOf(text(pitch, 'step')),
        alter = Number(text(pitch, 'alter')) || 0
      const midi = (Number(text(pitch, 'octave')) + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][step] + alter
      const key = Math.round(start * 10000)
      const prior = found.get(key)
      if (!prior || midi > prior.midi)
        found.set(key, {
          t: start,
          midi,
          step,
          alter,
          label: names[step] + (alter < 0 ? '♭' : '♯').repeat(Math.min(2, Math.abs(alter))),
        })
    }
    result.push([...found.values()].sort((a, b) => a.t - b.t))
    time = Math.max(end, at, time + (m.getAttribute('implicit') === 'yes' ? 0 : meterLength(meter)))
  }
  return result
}

export type Head = { x: number; y: number; w: number; d?: string; transform?: string; stem?: string }
export type Shape = {
  kind: string
  x0: number
  x1: number
  y0: number
  y1: number
  d?: string
  transform?: string
  points?: string
  width?: number
  dash?: string
}
// Markings that can be repainted when the music reaches them.
export const markings = new Set([
  'Dynamic',
  'HairpinSegment',
  'TextLineSegment',
  'Tempo',
  'StaffText',
  'Expression',
  'SystemText',
  'Articulation',
  'Fermata',
])
// Bounding boxes of the drawn elements, in page units. Noteheads keep their
// outline and stems their points, to repaint the sounding note.
export function svgShapes(svg: string): Shape[] {
  const shapes: Shape[] = []
  for (const match of svg.matchAll(/<(path|polyline) class="([A-Za-z]+)"([^>]*)>/g)) {
    const [, tag, kind, attrs] = match
    if (kind === 'Page' || kind === 'StaffLines') continue
    const source = tag === 'path' ? /\sd="([^"]+)"/.exec(attrs)?.[1] : /\spoints="([^"]+)"/.exec(attrs)?.[1]
    if (!source) continue
    const transform = /transform="(matrix\([^)]+\))"/.exec(attrs)?.[1]
    const [a, , , dd, e, f] = transform?.slice(7, -1).split(/[ ,]+/).map(Number) ?? [1, 0, 0, 1, 0, 0]
    const values = source.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)?.map(Number) ?? []
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    for (let i = 0; i + 1 < values.length; i += 2) {
      x0 = Math.min(x0, values[i])
      x1 = Math.max(x1, values[i])
      y0 = Math.min(y0, values[i + 1])
      y1 = Math.max(y1, values[i + 1])
    }
    if (x1 < x0 || y1 < y0) continue
    const xs = [a * x0 + e, a * x1 + e],
      ys = [dd * y0 + f, dd * y1 + f]
    const paint = kind === 'Note' || markings.has(kind)
    shapes.push({
      kind,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys),
      y1: Math.max(...ys),
      ...(kind === 'Stem'
        ? { points: source }
        : paint && tag === 'path'
          ? { d: source, transform }
          : paint
            ? {
                points: source,
                transform,
                width: Number(/stroke-width="([^"]+)"/.exec(attrs)?.[1]) || undefined,
                dash: /stroke-dasharray="([^"]+)"/.exec(attrs)?.[1],
              }
            : {}),
    })
  }
  return shapes
}
// Prepare a page for the study crop: page and measure numbers are drawn by
// the app, and staff lines, barlines and ledger lines are softened so the
// notes stand out.
export const studySvg = (svg: string) =>
  svg
    .replace(/<path class="(?:Page|MeasureNumber)"[^>]*>/g, '')
    .replace(/<(polyline|path) class="(?:StaffLines|BarLine|LedgerLine)"[^>]*>/g, (tag) => tag.replace(/#000000/g, '#878992'))
export function svgHeads(shapes: Shape[]): Head[] {
  const stems = shapes.filter((s) => s.kind === 'Stem')
  return shapes
    .filter((s) => s.kind === 'Note')
    .map((s) => {
      const w = s.x1 - s.x0,
        y = (s.y0 + s.y1) / 2
      const stem = stems.find(
        (t) => (Math.abs(t.x0 - s.x0) < w * 0.25 || Math.abs(t.x1 - s.x1) < w * 0.25) && t.y0 <= y + w && t.y1 >= y - w,
      )
      return { x: (s.x0 + s.x1) / 2, y, w, d: s.d, transform: s.transform, stem: stem?.points }
    })
}
// How far the drawn music reaches above and below each system's staff.
export function reach(systems: System[], pages: Shape[][], sp: number) {
  return systems.map((s) => {
    const near = (pages[s.page] ?? []).filter((x) => x.x1 >= s.left - 2 * sp && x.x0 <= s.right + 2 * sp)
    const above = near.filter((x) => x.y1 < s.top + 0.5 * sp).map((x) => x.y0)
    const below = near.filter((x) => x.y0 > s.bottom - 0.5 * sp).map((x) => x.y1)
    return { above: Math.min(s.top, ...above), below: Math.max(s.bottom, ...below) }
  })
}

// Where the music of each measure begins, after any clef, key or time signature.
export function entries(boxes: Box[], pages: Shape[][]) {
  return boxes.map((b) => {
    const signs = (pages[b.page] ?? []).filter(
      (s) =>
        (s.kind === 'Clef' || s.kind === 'KeySig' || s.kind === 'TimeSig') &&
        s.x0 >= b.x - 2 &&
        s.x1 <= b.x + b.w &&
        s.y1 > b.y - b.h &&
        s.y0 < b.y + 2 * b.h,
    )
    return signs.length ? Math.max(...signs.map((s) => s.x1)) + b.h * 0.2 : b.x + b.h * 0.22
  })
}

export type Mark = { page: number; x: number; y: number; t: number; label: string; midi: number; step: number; alter: number; bar: number; d?: string; transform?: string; stem?: string }
export type System = { page: number; top: number; bottom: number; left: number; right: number; bars: number[] }
export type Box = { page: number; x: number; y: number; w: number; h: number }

export function systemsOf(boxes: Box[]): System[] {
  const systems: System[] = []
  boxes.forEach((b, k) => {
    const last = systems.at(-1)
    if (last && last.page === b.page && Math.abs(last.top - b.y) < b.h * 0.5) {
      last.bars.push(k)
      last.right = Math.max(last.right, b.x + b.w)
      last.bottom = Math.max(last.bottom, b.y + b.h)
    } else systems.push({ page: b.page, top: b.y, bottom: b.y + b.h, left: b.x, right: b.x + b.w, bars: [k] })
  })
  return systems
}

// Pair the drawn noteheads of each measure with the written attacks, in order.
// Grace and cue notes are drawn smaller and have no attack of their own. A
// measure whose counts disagree keeps only the measure-wide cursor.
export function placeHeads(boxes: Box[], pages: Head[][], onsets: Onset[][]): Mark[] {
  const marks: Mark[] = []
  const widths = pages.flat().map((h) => h.w).sort((a, b) => a - b)
  const usual = widths[widths.length >> 1] ?? 0
  boxes.forEach((b, k) => {
    const wanted = onsets[k] ?? []
    if (!wanted.length) return
    const found = (pages[b.page] ?? [])
      .filter((h) => h.w >= usual * 0.8 && h.x >= b.x && h.x < b.x + b.w && h.y > b.y - b.h * 2.2 && h.y < b.y + b.h * 3.2)
      .sort((p, q) => p.x - q.x)
    const columns: Head[] = []
    for (const h of found) {
      const last = columns.at(-1)
      if (last && Math.abs(h.x - last.x) < usual * 0.45) {
        if (h.y < last.y) columns[columns.length - 1] = h
      } else columns.push(h)
    }
    if (columns.length !== wanted.length) return
    columns.forEach((h, j) =>
      marks.push({ page: b.page, x: h.x, y: h.y, bar: k, d: h.d, transform: h.transform, stem: h.stem, ...wanted[j] }),
    )
  })
  return marks
}

export function boxesOf(p: Positions): Box[] {
  return p.elements.map((e) => ({ page: e.page, x: e.x, y: e.y, w: e.sx, h: e.sy }))
}

export type Cue = { t: number; end?: number; kind: 'tempo' | 'dynamic' | 'wedge' | 'text' | 'line'; label: string }
const gradual = /^(rit|rall|accel|allarg|string|smorz|calando|morendo|cresc|dim|decresc)/i
// The written directions of the first part, with their times: tempo words,
// dynamics, hairpins, and expression or tempo-change words.
export function cuesOf(xml: string) {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  const text = (el: Element, sel: string) => el.querySelector(sel)?.textContent?.trim() || ''
  const part = dom.querySelector('part')
  const cues: Cue[] = []
  const open = new Map<string, Cue>()
  let divisions = 1,
    time = 0,
    meter: [number, number] = [4, 4]
  for (const m of part?.querySelectorAll(':scope > measure') ?? []) {
    let at = time,
      end = time
    for (const e of m.children) {
      if (e.localName === 'attributes') {
        divisions = Number(text(e, 'divisions') || divisions)
        const b = Number(text(e, 'time beats')),
          t = Number(text(e, 'time beat-type'))
        if (b > 0 && t > 0) meter = [b, t]
      }
      const duration = Number(text(e, 'duration')) / divisions || 0
      if (e.localName === 'backup') at -= duration
      if (e.localName === 'forward') at += duration
      if (e.localName === 'direction') {
        const when = at + (Number(text(e, ':scope > offset')) / divisions || 0)
        const tempo = !!e.querySelector('sound[tempo], metronome')
        for (const w of e.querySelectorAll('direction-type > wedge')) {
          const id = 'w' + (w.getAttribute('number') || '1'),
            type = w.getAttribute('type')
          if (type === 'crescendo' || type === 'diminuendo') {
            const cue: Cue = { t: when, kind: 'wedge', label: type === 'crescendo' ? '<' : '>' }
            cues.push(cue)
            open.set(id, cue)
          } else if (type === 'stop' && open.has(id)) {
            open.get(id)!.end = when
            open.delete(id)
          }
        }
        for (const d of e.querySelectorAll('direction-type > dashes')) {
          const id = 'd' + (d.getAttribute('number') || '1')
          if (d.getAttribute('type') === 'stop' && open.has(id)) {
            open.get(id)!.end = when
            open.delete(id)
          }
        }
        const dynamic = e.querySelector('direction-type > dynamics > *')
        if (dynamic)
          cues.push({ t: when, kind: 'dynamic', label: dynamic.localName === 'other-dynamics' ? dynamic.textContent?.trim() || '' : dynamic.localName })
        const words = [...e.querySelectorAll('direction-type > words')].map((w) => w.textContent?.trim()).filter(Boolean).join(' ')
        if (words) {
          const cue: Cue = { t: when, kind: tempo ? 'tempo' : gradual.test(words) ? 'line' : 'text', label: words }
          cues.push(cue)
          if (e.querySelector('direction-type > dashes[type="start"]'))
            open.set('d' + (e.querySelector('direction-type > dashes')!.getAttribute('number') || '1'), cue)
        } else if (tempo && e.querySelector('metronome')) {
          const mark = e.querySelector('metronome')!
          const unit = text(mark, 'beat-unit')
          const symbols: Record<string, string> = { whole: '𝅝', half: '𝅗𝅥', quarter: '♩', eighth: '♪' }
          cues.push({ t: when, kind: 'tempo', label: (symbols[unit] ?? '♩') + (mark.querySelector('beat-unit-dot') ? '.' : '') + ' = ' + text(mark, 'per-minute') })
        }
      }
      if (e.localName !== 'note' || e.querySelector('grace')) continue
      if (!e.querySelector('chord')) at += duration
      end = Math.max(end, at)
    }
    time = Math.max(end, at, time + (m.getAttribute('implicit') === 'yes' ? 0 : meterLength(meter)))
  }
  // A gradual change without a dashed line lasts until the next tempo word.
  for (const c of cues)
    if (c.kind === 'line' && c.end === undefined) c.end = cues.find((n) => n.kind === 'tempo' && n.t > c.t)?.t ?? c.t + 8
  return cues.sort((a, b) => a.t - b.t)
}

// What is in force at a position: the tempo word, the dynamic, a hairpin or
// gradual change in progress, and an expression written in the last measure.
export function cuesAt(cues: Cue[], at: number, barFrom: number) {
  const past = cues.filter((c) => c.t <= at + 1e-4)
  const last = (kind: Cue['kind']) => past.filter((c) => c.kind === kind).at(-1)
  const running = (kind: Cue['kind']) => past.filter((c) => c.kind === kind && (c.end ?? -1) > at).at(-1)
  const text = last('text')
  return {
    tempo: last('tempo'),
    dynamic: last('dynamic'),
    wedge: running('wedge'),
    line: running('line'),
    text: text && text.t >= barFrom - 1e-4 ? text : undefined,
  }
}

const dynamicGlyphs: Record<string, string> = { p: '', m: '', f: '', r: '', s: '', z: '', n: '' }
/** A dynamic written with the music font's dynamic letters, when it has them. */
export const dynamicText = (label: string) =>
  /^[pmfrszn]+$/.test(label) ? [...label].map((c) => dynamicGlyphs[c]).join('') : label
