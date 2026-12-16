import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { loadEngraver } from './webmscore'
import { LoaderCircle } from 'lucide-react'
import type WebMscore from 'webmscore'
import type { Positions } from 'webmscore/schemas'
import { barLength, clamp, type Song } from './music'
import { boxes, cursorAt, printSource, type Box } from './printing'
import { t } from './i18n'

type Sheet = {
  pages: string[]
  count: number
  width: number
  height: number
  boxes: Box[]
  starts: number[]
  note?: string
}

export default function Printed({
  song,
  beat,
  all,
  zoom,
  moving,
  seekBeat,
}: {
  song: Song
  beat: number
  all: boolean
  zoom: number
  moving: boolean
  seekBeat: (beat: number) => void
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [error, setError] = useState('')
  const pane = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    let score: WebMscore | undefined
    const urls: string[] = []
    setSheet(null)
    setError('')
    async function start() {
      const { xml, starts, note } = await printSource(song, all)
      const M = await loadEngraver()
      if (!alive) return
      score = await M.load('musicxml', new TextEncoder().encode(xml))
      if (!alive) return score.destroy(false)
      const count = await score.npages()
      const bars: Positions = JSON.parse(await score.savePositions(false))
      const base = {
        count,
        width: bars.pageSize.width,
        height: bars.pageSize.height,
        boxes: boxes(bars, { ...bars, elements: [], events: [] }),
        starts,
        note,
      }
      for (let i = 0; i < count; i++) {
        const svg = await score.saveSvg(i, true)
        if (!alive) return
        urls.push(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
        setSheet({ ...base, pages: [...urls] })
      }
      // Note-by-note positions refine the cursor. The engraver traps on some
      // imported files, so ask for them last and keep the linear cursor then.
      try {
        const segments: Positions = JSON.parse(await score.savePositions(true))
        if (alive) setSheet({ ...base, boxes: boxes(bars, segments), pages: [...urls] })
      } catch {
        /* keep the measure-wide cursor */
      }
    }
    start().catch((e) => {
      if (alive)
        setError(
          e instanceof Error && e.message
            ? e.message
            : t('Não foi possível gerar a partitura impressa. A vista de estudo continua disponível.', 'Could not generate the printed score. The study view is still available.'),
        )
    })
    return () => {
      alive = false
      score?.destroy(false)
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [song, all])

  // Trim the empty page margins, keeping some air around the music, and join
  // the pages into one continuous strip.
  const frames = useMemo(() => {
    if (!sheet) return []
    const pad = sheet.width * 0.035
    const left = Math.max(0, Math.min(...sheet.boxes.map((b) => b.x)) - pad)
    const right = Math.min(sheet.width, Math.max(...sheet.boxes.map((b) => b.x + b.w)) + pad)
    return Array.from({ length: sheet.count }, (_, page) => {
      const on = sheet.boxes.filter((b) => b.page === page)
      const top = page === 0 || !on.length ? 0 : Math.max(0, Math.min(...on.map((b) => b.y)) - sheet.height * 0.03)
      const bottom = !on.length ? sheet.height : Math.min(sheet.height, Math.max(...on.map((b) => b.y + b.h)) + sheet.height * 0.035)
      return { top, bottom, left, right }
    })
  }, [sheet])
  const k = sheet ? clamp(sheet.starts.findLastIndex((s) => s <= beat + 1e-4), 0, sheet.boxes.length - 1) : -1
  const box = sheet?.boxes[k]
  const start = sheet?.starts[k] ?? 0
  const end = sheet?.starts[k + 1] ?? start + barLength(song)
  const cursor = box && cursorAt(box, clamp((beat - start) / Math.max(1e-3, end - start), 0, 0.999))
  // Turn the page like a reader: whenever the sounding measure moves to
  // another system, bring that system to the top and keep the next ones below.
  const system = box ? box.page + ':' + Math.round(box.y) : ''
  const first = !!box && box.page === 0 && !sheet?.boxes.some((b) => b.page === 0 && b.y < box.y - 1)
  useLayoutEffect(() => {
    const el = mark.current,
      frame = pane.current
    if (!el || !frame) return
    const r = el.getBoundingClientRect(),
      f = frame.getBoundingClientRect()
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    const top = first ? 0 : Math.max(0, frame.scrollTop + r.top - f.top - Math.min(f.height * 0.1, 44))
    const left =
      r.left < f.left + 8 || r.right > f.right - 8 ? frame.scrollLeft + r.left - f.left - f.width * 0.15 : frame.scrollLeft
    if (Math.abs(top - frame.scrollTop) > 3 || Math.abs(left - frame.scrollLeft) > 3)
      frame.scrollTo({ top, left, behavior })
  }, [system, first, sheet?.pages.length, zoom])
  // While zoomed in, also follow the measure sideways inside a long system.
  useLayoutEffect(() => {
    const el = mark.current,
      frame = pane.current
    if (!el || !frame || zoom <= 1) return
    const r = el.getBoundingClientRect(),
      f = frame.getBoundingClientRect()
    if (r.left < f.left + 8 || r.right > f.right - 8)
      frame.scrollTo({ left: frame.scrollLeft + r.left - f.left - f.width * 0.15, behavior: 'smooth' })
  }, [k, zoom])
  function pick(e: MouseEvent<HTMLDivElement>, page: number) {
    if (!sheet) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * sheet.width,
      y = ((e.clientY - rect.top) / rect.height) * sheet.height
    const hit = sheet.boxes.findIndex((b) => b.page === page && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
    if (hit >= 0 && sheet.starts[hit] !== undefined) seekBeat(sheet.starts[hit])
  }
  const pct = (v: number, of: number) => (v / of) * 100 + '%'
  return (
    <div className="printed" ref={pane} style={{ '--zoom': zoom } as CSSProperties}>
      {sheet?.note && <p className="print-note">{sheet.note}</p>}
      {error && <p className="error">{error}</p>}
      {!sheet && !error && (
        <p className="print-wait row">
          <LoaderCircle className="spin" size={18} />
          {t('Gravando a partitura…', 'Engraving score…')}
        </p>
      )}
      {sheet?.pages.map((url, page) => {
        const f = frames[page],
          wide = f.right - f.left
        return (
          <div key={page} className="paper-page" style={{ aspectRatio: wide + ' / ' + (f.bottom - f.top) }}>
            <div
              className="paper-inner"
              onClick={(e) => pick(e, page)}
              style={{
                width: (100 * sheet.width) / wide + '%',
                marginLeft: (-100 * f.left) / wide + '%',
                marginTop: (-100 * f.top) / wide + '%',
              }}
            >
              <img src={url} alt={t('Partitura, página ', 'Score, page ') + (page + 1)} draggable={false} />
              {box && box.page === page && (
                <>
                  <div
                    ref={mark}
                    className="bar-mark"
                    style={{
                      left: pct(box.x, sheet.width),
                      top: pct(box.y - box.h * 0.06, sheet.height),
                      width: pct(box.w, sheet.width),
                      height: pct(box.h * 1.12, sheet.height),
                    }}
                  />
                  {cursor !== undefined && (
                    <div
                      className={'print-cursor' + (moving ? ' moving' : '')}
                      style={{
                        left: pct(cursor, sheet.width),
                        top: pct(box.y - box.h * 0.1, sheet.height),
                        height: pct(box.h * 1.2, sheet.height),
                      }}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )
      })}
      {sheet && sheet.pages.length < sheet.count && (
        <p className="print-wait row">
          <LoaderCircle className="spin" size={16} />
          {t('Página ', 'Page ')}{sheet.pages.length + 1}{t(' de ', ' of ')}{sheet.count}…
        </p>
      )}
    </div>
  )
}
