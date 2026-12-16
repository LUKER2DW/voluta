import { useEffect, useMemo, useState } from 'react'
import type { Positions } from 'webmscore/schemas'
import { endOf, indexAt, stepName, type Song } from './music'
import { printSource } from './printing'
import { arrange, playable } from './ensemble'
import { loadEngraver } from './webmscore'
import {
  boxesOf,
  cuesOf,
  entries,
  fitLayout,
  placeHeads,
  markings,
  reach,
  svgHeads,
  svgShapes,
  systemsOf,
  studySvg,
  xmlOnsets,
  type Box,
  type Cue,
  type Mark,
  type Shape,
  type System,
} from './engrave'
import type { Loop } from './Score'
import { t } from './i18n'

export type Engraving = {
  key: string
  urls: string[]
  width: number
  height: number
  boxes: Box[]
  systems: System[]
  marks: Mark[]
  entry: number[]
  extent: { above: number; below: number }[]
  paint: Shape[][]
  starts: number[]
  sp: number
}

const partKey = (song: Song) => song.id + ':' + (song.part ?? 0) + ':' + (song.transpose ?? 0) + ':'
// Finished engravings stay in memory, so returning to a part or to a song
// read a moment ago is instant. Keep the most recent few.
const cache = new Map<string, Promise<Engraving>>()
export function engrave(song: Song, mm: number): Promise<Engraving> {
  const key = partKey(song) + mm
  const known = cache.get(key)
  if (known) {
    cache.delete(key)
    cache.set(key, known)
    return known
  }
  const job = build(song, mm, key)
  cache.set(key, job)
  job.catch(() => cache.delete(key))
  while (cache.size > 10) {
    const [oldest, value] = cache.entries().next().value!
    cache.delete(oldest)
    value.then((e) => e.urls.forEach((u) => URL.revokeObjectURL(u))).catch(() => {})
  }
  return job
}
async function build(song: Song, mm: number, key: string): Promise<Engraving> {
  const { xml, starts } = await printSource(song, false)
  const onsets = xmlOnsets(xml)
  const M = await loadEngraver()
  const score = await M.load('musicxml', new TextEncoder().encode(fitLayout(xml, mm)))
  const urls: string[] = []
  try {
    const count = await score.npages()
    const positions: Positions = JSON.parse(await score.savePositions(false))
    const shapes: Shape[][] = []
    for (let i = 0; i < count; i++) {
      const svg = studySvg(await score.saveSvg(i, false))
      shapes.push(svgShapes(svg))
      urls.push(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
    }
    const boxes = boxesOf(positions)
    if (!boxes.length) throw Error(t('Sem compassos.', 'No measures found.'))
    const systems = systemsOf(boxes),
      sp = boxes[0].h / 4
    return {
      key,
      urls,
      width: positions.pageSize.width,
      height: positions.pageSize.height,
      boxes,
      systems,
      marks: placeHeads(boxes, shapes.map(svgHeads), onsets),
      entry: entries(boxes, shapes),
      extent: reach(systems, shapes, sp),
      paint: shapes.map((page) => page.filter((x) => markings.has(x.kind))),
      starts,
      sp,
    }
  } catch (e) {
    urls.forEach((u) => URL.revokeObjectURL(u))
    throw e
  } finally {
    score.destroy(false)
  }
}
// After the visible part is ready, engrave the other parts one by one in the
// background, so choosing another part shows it at once.
let prefetching = 0
function prefetchParts(song: Song, mm: number) {
  const token = ++prefetching
  const tracks = song.tracks ?? []
  const others = tracks.map((_, i) => i).filter((i) => i !== (song.part ?? 0) && playable(tracks[i]))
  void (async () => {
    for (const i of others) {
      await new Promise((r) => setTimeout(r, 500))
      if (token !== prefetching) return
      await engrave(arrange(song, i, song.levels ?? tracks.map(() => 0)), mm).catch(() => {})
    }
  })()
}

// Engrave the part being read on a page as wide as the panel. The previous
// engraving stays on screen until the new one is ready.
export function useEngraving(song: Song, mm: number) {
  const [sheet, setSheet] = useState<Engraving | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    if (!mm) return
    let alive = true
    engrave(song, mm)
      .then((result) => {
        if (!alive) return
        setSheet(result)
        setFailed('')
        prefetchParts(song, mm)
      })
      .catch((e) => {
        if (alive) setFailed(e instanceof Error ? e.message || 'erro' : 'erro')
      })
    return () => {
      alive = false
    }
  }, [song, mm])
  const stale = !!sheet && !sheet.key.startsWith(partKey(song))
  return { sheet: stale ? null : sheet, failed }
}

type Props = {
  sheet: Engraving
  song: Song
  beat: number
  names: boolean
  moving: boolean
  full: boolean
  loop: Loop | null
  seek: (i: number) => void
  seekBeat: (beat: number) => void
}
export function EngravedLines({ sheet, song, beat, names, moving, full, loop, seek, seekBeat }: Props) {
  const { boxes, systems, marks, starts, sp } = sheet
  const barSystem = useMemo(() => {
    const map: number[] = []
    systems.forEach((s, i) => s.bars.forEach((k) => (map[k] = i)))
    return map
  }, [systems])
  const k = Math.min(boxes.length - 1, Math.max(0, starts.findLastIndex((s) => s <= beat + 1e-4)))
  const p = barSystem[k] ?? 0
  const loopStart = loop ? (barSystem[loop.first - 1] ?? -1) : -1
  const loopEnd = loop ? (barSystem[loop.last - 1] ?? -1) : -1
  const preview =
    p === loopEnd && loopStart >= 0 && loopStart !== p ? loopStart : p + 1 < systems.length ? p + 1 : p - 1
  const slots = full ? systems.map((_, i) => i) : p % 2 === 0 ? [p, preview] : [preview, p]
  const sounding = useMemo(() => {
    let found = -1
    for (let i = 0; i < marks.length && marks[i].t <= beat + 1e-4; i++) found = i
    if (found < 0) return -1
    const n = song.notes[indexAt(song, marks[found].t)]
    return n && beat < endOf(n) - 1e-4 ? found : -1
  }, [marks, beat, song])
  const endOfBar = (bar: number) => starts[bar + 1] ?? starts[bar] + (starts[bar] - (starts[bar - 1] ?? 0) || 4)

  function line(index: number, slot: number) {
    const s = systems[index]
    if (!s) return null
    const prev = systems[index - 1],
      next = systems[index + 1]
    // Fit the crop to what is drawn: tempo marks above, dynamics and hairpins
    // below, then the note names under everything.
    const { above, below } = sheet.extent[index]
    const baseline = Math.max(s.bottom + 2.9 * sp, below + 1.8 * sp)
    const top = Math.max(0, Math.min(s.top - 3.4 * sp, above - 2.1 * sp), prev?.page === s.page ? (prev.bottom + s.top) / 2 : -Infinity)
    const bottom = Math.min(
      sheet.height,
      names ? baseline + 0.8 * sp : Math.max(s.bottom + 2.4 * sp, below + 0.9 * sp),
      next?.page === s.page ? (s.bottom + next.top) / 2 : Infinity,
    )
    const left = s.left - 0.8 * sp,
      right = s.right + 0.8 * sp
    const own = marks.filter((m) => s.bars.includes(m.bar))
    const active = index === p
    // Cursor anchors: the written attacks, plus the barlines.
    const points: [number, number][] = []
    s.bars.forEach((bar) => {
      const b = boxes[bar]
      const first = own.find((m) => m.bar === bar)
      if (!first || first.t > starts[bar] + 1e-4) points.push([starts[bar] ?? 0, sheet.entry[bar] ?? b.x])
      own.filter((m) => m.bar === bar).forEach((m) => points.push([m.t, m.x]))
      // Reach the barline exactly when the measure ends, never earlier.
      points.push([endOfBar(bar), b.x + b.w - 0.5 * sp])
    })
    let x = points[0]?.[1] ?? s.left
    for (let i = 0; i < points.length; i++) {
      const [t0, x0] = points[i],
        [t1, x1] = points[i + 1] ?? points[i]
      if (beat >= t0 - 1e-4) x = t1 > t0 ? x0 + ((x1 - x0) * Math.min(1, (beat - t0) / (t1 - t0))) : x0
    }
    const bar = boxes[k]
    const lit = active ? litMarkings(sheet.paint[s.page] ?? [], s, x, own[own.indexOf(marks[sounding])], bar, sp) : []
    return (
      <div
        key={slot}
        aria-label={active ? t('Linha atual', 'Current line') : t('Próxima linha', 'Next line')}
        className={'staff-scroll ' + (active ? 'active-line' : 'preview-line')}
      >
        <svg
          key={index}
          className="staff engraved-line"
          viewBox={left + ' ' + top + ' ' + (right - left) + ' ' + (bottom - top)}
          preserveAspectRatio="xMidYMid meet"
          style={full ? { width: '100%', height: 'auto' } : undefined}
        >
          {active && bar && (
            <rect className="bar-now" x={bar.x} y={s.top - 1.2 * sp} width={bar.w} height={s.bottom - s.top + 2.4 * sp} rx={sp * 0.4} />
          )}
          <image href={sheet.urls[s.page]} x={0} y={0} width={sheet.width} height={sheet.height} />
          {s.bars.map((bar) => (
            <text key={'n' + bar} className="bar-num" x={boxes[bar].x + 0.25 * sp} y={top + 1.35 * sp} fontSize={sp * 1.1}>
              {bar + 1}
            </text>
          ))}
          {s.bars.map((bar) => (
            <rect
              key={'b' + bar}
              className="hit"
              x={boxes[bar].x}
              y={top}
              width={boxes[bar].w}
              height={bottom - top}
              onClick={() => seekBeat(starts[bar] ?? 0)}
            />
          ))}
          {own.map((m) => {
            const i = marks.indexOf(m),
              on = i === sounding,
              note = stepName(m.step) + (m.alter < 0 ? '♭' : '♯').repeat(Math.min(2, Math.abs(m.alter)))
            return (
              <g key={i} className={'mark' + (on ? ' on' : '')}>
                {on && m.d && <path className="now-note" d={m.d} transform={m.transform} />}
                {on && m.stem && <polyline className="now-stem" points={m.stem} strokeWidth={sp * 0.13} />}
                {on && !m.d && <circle className="now-note" cx={m.x} cy={m.y} r={sp * 0.7} />}
                {names && (
                  <text x={m.x} y={baseline} fontSize={sp * 1.45} textAnchor="middle">
                    {note}
                  </text>
                )}
                <rect
                  className="hit"
                  role="button"
                  aria-label={t('Nota ', 'Note ') + note + t(', compasso ', ', measure ') + (m.bar + 1)}
                  x={m.x - sp}
                  y={s.top - 3 * sp}
                  width={2 * sp}
                  height={s.bottom - s.top + 6 * sp}
                  onClick={() => seek(indexAt(song, m.t + 1e-4))}
                />
              </g>
            )
          })}
          {lit.map((m, i) =>
            m.d ? (
              <path key={'l' + i} className="now-mark" d={m.d} transform={m.transform} />
            ) : (
              <polyline
                key={'l' + i}
                className="now-line"
                points={m.points}
                transform={m.transform}
                strokeWidth={m.width ?? sp * 0.12}
                strokeDasharray={m.dash}
              />
            ),
          )}
          {active && (
            <g className={'playhead' + (moving ? ' moving' : '')} style={{ transform: 'translateX(' + x + 'px)' }}>
              <path d={'M0 ' + (s.top - 2.4 * sp) + 'V' + (s.bottom + 2.4 * sp)} stroke="currentColor" strokeWidth={sp * 0.17} strokeLinecap="round" />
              <path d={'M' + -sp * 0.45 + ' ' + (s.top - 2.8 * sp) + 'h' + sp * 0.9 + 'l' + -sp * 0.45 + ' ' + sp * 0.7 + 'Z'} fill="currentColor" />
            </g>
          )}
        </svg>
      </div>
    )
  }
  return <>{slots.map((index, slot) => (index >= 0 ? line(index, slot) : null))}</>
}

// What the reader should be obeying at the cursor: the latest dynamic, the
// hairpin or line (cresc., rit.) being crossed, the tempo or text written in
// this measure, and the articulation of the sounding note.
function litMarkings(all: Shape[], s: System, x: number, note: Mark | undefined, bar: Box | undefined, sp: number) {
  const here = all.filter((m) => m.x1 >= s.left - sp && m.x0 <= s.right + sp && m.y1 > s.top - 9 * sp && m.y0 < s.bottom + 9 * sp)
  const lit: Shape[] = []
  const dynamics = here.filter((m) => m.kind === 'Dynamic' && m.x0 <= x + sp * 0.5)
  const last = Math.max(-Infinity, ...dynamics.map((m) => m.x0))
  lit.push(...dynamics.filter((m) => m.x0 >= last - sp * 0.3))
  // Join the pieces of one line (its text and its dashes) into a single span.
  for (const kind of ['HairpinSegment', 'TextLineSegment']) {
    const pieces = here.filter((m) => m.kind === kind).sort((a, b) => a.x0 - b.x0)
    let group: Shape[] = []
    const flush = () => {
      if (group.length && Math.min(...group.map((m) => m.x0)) <= x + sp * 0.3 && Math.max(...group.map((m) => m.x1)) >= x - sp * 0.3)
        lit.push(...group)
      group = []
    }
    for (const m of pieces) {
      const prev = group.at(-1)
      if (prev && (m.x0 > Math.max(...group.map((g) => g.x1)) + sp || Math.abs(m.y0 - prev.y0) > 3 * sp)) flush()
      group.push(m)
    }
    flush()
  }
  if (bar)
    lit.push(
      ...here.filter(
        (m) =>
          ['Tempo', 'StaffText', 'Expression', 'SystemText'].includes(m.kind) &&
          m.x0 >= bar.x - sp &&
          m.x0 < bar.x + bar.w &&
          m.x0 <= x + sp,
      ),
    )
  if (note)
    lit.push(...here.filter((m) => (m.kind === 'Articulation' || m.kind === 'Fermata') && Math.abs((m.x0 + m.x1) / 2 - note.x) < sp * 1.1))
  return lit
}

// The written directions of the part being read: tempo words, dynamics,
// hairpins and expressions, with their positions.
export function useCues(song: Song) {
  const [cues, setCues] = useState<Cue[]>([])
  useEffect(() => {
    let alive = true
    setCues([])
    printSource(song, false)
      .then(({ xml }) => {
        if (alive) setCues(cuesOf(xml))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [song])
  return cues
}

// A thumbnail of the opening system, for library covers. One engraving at a
// time, so a full library does not start a worker per piece.
const previews = new Map<string, Promise<string>>()
let line: Promise<unknown> = Promise.resolve()
export function scorePreview(song: Song) {
  const key = partKey(song)
  let job = previews.get(key)
  if (!job) {
    job = line.then(async () => {
      const { xml } = await printSource(song, false)
      const M = await loadEngraver()
      const score = await M.load('musicxml', new TextEncoder().encode(fitLayout(xml, 120)))
      try {
        const first: Positions = JSON.parse(await score.savePositions(false))
        const svg = studySvg(await score.saveSvg(first.elements[0]?.page ?? 0, false))
        return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      } finally {
        score.destroy(false)
      }
    })
    line = job.catch(() => {})
    previews.set(key, job)
    job.catch(() => previews.delete(key))
  }
  return job
}
export function usePreview(song: Song) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let alive = true
    scorePreview(song)
      .then((u) => alive && setUrl(u))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [song])
  return url
}
