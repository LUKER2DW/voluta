import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Repeat2,
  FileMusic,
  Maximize,
  Minimize,
  Minus,
  Plus,
} from 'lucide-react'
import { barEnd, barIndexAt, barStart, meterAt, octave, total, type Song } from './music'
import { notation, type Glyph, type Arc } from './notation'
import Printed from './Printed'
import { EngravedLines, useEngraving } from './Engraved'
import { t } from './i18n'

export type Loop = { first: number; last: number }
type Props = {
  song: Song
  index: number
  beat: number
  moving: boolean
  showOriginal: () => void
  seek: (i: number) => void
  seekBeat:(beat:number)=>void
  names: boolean
  setNames: (b: boolean) => void
  loop: Loop | null
  editLoop: () => void
  printed: boolean
  setPrinted: (b: boolean) => void
  /** Quarter-note tempo now, after written tempo changes. */
  tempo: number
}

const accidentals = ['\uE260', '\uE261', '\uE262']
const timeNumber = (n: number) =>
  String(n)
    .split('')
    .map((x) => String.fromCharCode(0xe080 + Number(x)))
    .join('')
const measureWidth = (notes: number) => Math.max(184, notes * 42 + 14)

function NoteSymbol({ x, n }: { x: number; n: Glyph }) {
  const { y, accidental } = n
  const duration = n.written ?? n.duration
  const dots = n.dots ?? ([3, 1.5, 0.75, 0.375, 0.1875].some((d) => Math.abs(duration - d) < 0.025) ? 1 : 0)
  const up = y > 65
  const stem = up ? 1 : -1,
    tail = y - stem * 36
  const whole = duration >= 3.98,
    half = duration >= 1.98
  const ledger: number[] = []
  for (let row = 32; row >= y - 0.2; row -= 11) ledger.push(row)
  for (let row = 98; row <= y + 0.2; row += 11) ledger.push(row)
  const flags = duration < 0.1 ? 4 : duration < 0.22 ? 3 : duration < 0.35 ? 2 : duration < 0.94 ? 1 : 0
  return (
    <g className="music-ink">
      {ledger.map((yy) => (
        <path d={`M${x - 11} ${yy}h22`} stroke="currentColor" strokeWidth="1.35" key={yy} />
      ))}
      {accidental !== undefined && (
        <g className="accidental">
          <text x={x - 19} y={y}>
            {accidental === 2 ? '\uE263' : accidental === -2 ? '\uE264' : accidentals[accidental + 1]}
          </text>
          {n.caution && (
            <>
              <text x={x - 26} y={y}>
                {'\uE26A'}
              </text>
              <text x={x - 12} y={y}>
                {'\uE26B'}
              </text>
            </>
          )}
        </g>
      )}
      <text x={x} y={y}>
        {whole ? '\uE0A2' : half ? '\uE0A3' : '\uE0A4'}
      </text>
      {!whole && (
        <path d={`M${x + stem * 6} ${y - stem * 1.7}V${tail}`} stroke="currentColor" strokeWidth="1.5" />
      )}
      {flags > 0 && (
        <text textAnchor="start" x={x + stem * 6 - 0.72} y={tail}>
          {String.fromCharCode(0xe240 + (flags - 1) * 2 + (up ? 0 : 1))}
        </text>
      )}
      {Array.from({ length: dots }, (_, i) => (
        <circle key={i} cx={x + 13 + i * 5} cy={y - (Number.isInteger(y) ? 5.5 : 0)} r="1.85" />
      ))}
      {n.articulation && (
        <text
          x={x}
          y={
            n.articulation === 'fermata'
              ? Math.min(31, y - 13)
              : up
                ? Math.max(y + 13, 93)
                : Math.min(y - 13, 37)
          }
        >
          {
            (
              {
                staccato: '\uE4A2',
                tenuto: '\uE4A4',
                accent: '\uE4A0',
                fermata: '\uE4C0',
                'strong-accent': '\uE4AC',
              } as Record<string, string>
            )[n.articulation]
          }
        </text>
      )}
    </g>
  )
}
function Curve({ arc, xs, start, end }: { arc: Arc; xs: Map<Glyph, number>; start: number; end: number }) {
  const { from, to, kind } = arc
  const a = xs.get(from),
    b = xs.get(to)
  if (a === undefined && b === undefined) return null
  const tie = kind === 'tie'
  const below = (from.y + to.y) / 2 > 65
  const side = below ? 1 : -1
  const x1 = a !== undefined ? a + 5 : start,
    x2 = b !== undefined ? b - 5 : end
  const y1 = (a === undefined ? to : from).y + side * (tie ? 6 : 10)
  const y2 = (b === undefined ? from : to).y + side * (tie ? 6 : 10)
  const h = side * (tie ? 8 : 15),
    w = (x2 - x1) / 3
  return (
    <path
      className={kind}
      fill="currentColor"
      pointerEvents="none"
      d={`M${x1} ${y1} C${x1 + w} ${y1 + h} ${x2 - w} ${y2 + h} ${x2} ${y2} C${x2 - w} ${y2 + h + side * 2.3} ${x1 + w} ${y1 + h + side * 2.3} ${x1} ${y1}`}
    />
  )
}

export default function Score({
  song,
  index,
  beat,
  moving,
  seekBeat,
  seek,
  names,
  setNames,
  loop,
  editLoop,
  showOriginal,
  printed,
  setPrinted,
  tempo,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [available, setWidth] = useState(1200)
  const [tall, setTall] = useState(0)
  const [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(1.3)
  const [paper, setPaper] = useState(1)
  // Study zoom: below 100% more measures fit on each line.
  const [study, setStudy] = useState(() => Number(localStorage.getItem('arco.studyZoom')) || 1)
  const zoomStudy = (v: number) => {
    setStudy(v)
    try {
      localStorage.setItem('arco.studyZoom', String(v))
    } catch {
      /* private browsing */
    }
  }
  const [all, setAll] = useState(false)
  const grid = !!(song.tracks && song.tracks.length > 1 && song.original && !song.transpose && song.format !== 'MIDI')
  const factor = full ? zoom : 1
  const scale = printed ? paper : full ? zoom : study
  const setScale = (v: number) => (printed ? setPaper(v) : full ? setZoom(v) : zoomStudy(v))
  const width = available / factor
  function expand() {
    if (full) {
      setFull(false)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    } else {
      setFull(true)
      if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => {})
    }
  }
  useLayoutEffect(() => {
    if (!full) return
    const fullscreen = () => {
      if (!document.fullscreenElement) setFull(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setFull(false)
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      }
    }
    document.addEventListener('fullscreenchange', fullscreen)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', fullscreen)
      document.removeEventListener('keydown', key)
    }
  }, [full])
  useLayoutEffect(() => {
    const el = container.current!
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth)
      setTall(el.clientHeight)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { bars, arcs } = useMemo(() => notation(song), [song])
  // Engrave the part so that two systems fill the panel at a readable size.
  const spacing = full ? 11 * zoom : Math.min(12.5, Math.max(7, (tall - 10) / 2 / 16.5)) * study
  const mm = available > 160 && (full || tall > 120) ? Math.max(64, Math.round((available * 1.75) / spacing / 8) * 8) : 0
  const { sheet: engraved, failed } = useEngraving(song, printed ? 0 : mm)
  // Wait for the engraving instead of flashing the drawn staff; fall back to
  // it only when the engraver cannot read this score.
  const waiting = !printed && !engraved && !failed

  const at = Math.max(0,Math.min(beat,total(song)-.001))
  const measure = barIndexAt(song, at) + 1
  const header = 78 + Math.abs(song.key) * 12
  const pages = useMemo(() => {
    const pages: number[][] = []
    let w = 0
    for (let i = 0; i < bars.length; i++) {
      const b = measureWidth(bars[i].length)
      if (!i || w + b > width || pages.at(-1)!.length >= 4) {
        pages.push([])
        w = header
      }
      pages.at(-1)!.push(i)
      w += b
    }
    return pages
  }, [bars, header, width])
  const p = Math.max(
    0,
    pages.findIndex((page) => page.includes(measure - 1)),
  )
  const current = pages[p]
  const system = engraved ? Math.max(0, engraved.systems.findIndex((s) => s.bars.includes(measure - 1))) : -1
  const lines = engraved ? engraved.systems.length : pages.length
  const shown = engraved ? system : p
  const go = (page: number) =>
    engraved
      ? seekBeat(engraved.starts[engraved.systems[page].bars[0]] ?? 0)
      : seekBeat(barStart(song, pages[page][0] + 1))
  // The reader's eyes stay on the same staff. Only replace the one they
  // have finished. At the end retain the other line for orientation.
  const loopStart = loop ? pages.findIndex((page) => page.includes(loop.first - 1)) : -1
  const loopEnd = loop ? pages.findIndex((page) => page.includes(loop.last - 1)) : -1
  const preview =
    p === loopEnd && loopStart >= 0 && loopStart !== p ? loopStart : p + 1 < pages.length ? p + 1 : p - 1
  const slots = p % 2 === 0 ? [p, preview] : [preview, p]
  const active = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const target = active.current??container.current?.querySelector('.active-line .playhead')
    const el = target?.closest('.staff-scroll')
    if (!target || !el) return
    const relative = target.getBoundingClientRect().x - el.getBoundingClientRect().x
    if (relative < 0 || relative > available - 45) el.scrollLeft += relative - available * 0.35
    if (index === bars[current[0]][0]?.index) el.scrollLeft = 0
    if (full) {
      const frame = container.current!,
        rect = el.getBoundingClientRect(),
        box = frame.getBoundingClientRect()
      if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1)
        frame.scrollTo({
          top: frame.scrollTop + rect.top - box.top - 8,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
    }
  }, [index, available, bars, current, full])
  function line(page: number, slot: number) {
    const current = pages[page]
    const label = page === p ? t('Linha atual', 'Current line') : page < p && p !== loopEnd ? t('Linha anterior', 'Previous line') : t('Próxima linha', 'Next line')
    const boxWidth = Math.max(width, header + current.reduce((s, b) => s + measureWidth(bars[b].length), 0))
    const barW = (boxWidth - header - 2) / current.length
    const ys = current.flatMap((b) => bars[b].map((g) => g.y))
    const top = Math.min(0, Math.min(...ys) - 30),
      bottom = Math.max(132, Math.max(...ys) + 40)
    const xs = new Map<Glyph, number>()

    // Interpolate between the printed attacks, including rests, instead of
    // assuming equal note values or moving a fixed distance per beat.
    const anchors = current.flatMap((bar, k) => {
      const w = barW / Math.max(1, bars[bar].length)
      return bars[bar].map((g, j) => ({
        at: g.at,
        x: header + k * barW + (j + 0.5) * w - Math.min(14, w * 0.32),
      }))
    })
    const last = bars[current.at(-1)!].at(-1)
    if (last) anchors.push({ at: last.at + last.duration, x: boxWidth - 4 })
    const prior = Math.max(
      0,
      anchors.findLastIndex((g) => g.at <= beat),
    )
    const before = anchors[prior],
      after = anchors[prior + 1]
    const progress = after ? Math.min(1, Math.max(0, (beat - before.at) / (after.at - before.at))) : 0
    const cursorX = before.x + (after ? progress * (after.x - before.x) : 0)
    return (
      <div
        key={slot}
        aria-label={label}
        className={'staff-scroll' + (page === p ? ' active-line' : ' preview-line')}
      >
        <svg
          key={page}
          className="staff"
          viewBox={`0 ${top} ${boxWidth} ${bottom - top}`}
          style={{ width: available, height: ((bottom - top) * available) / boxWidth }}
        >
          {[43, 54, 65, 76, 87].map((y) => (
            <path key={y} d={`M0 ${y}H${boxWidth}`} className="staff-line" />
          ))}
          <g className="music-ink">
            <text x={22} y={76}>
              {'\uE050'}
            </text>
            {(song.key > 0 ? [43, 59.5, 37.5, 54, 70.5, 48.5, 65] : [65, 48.5, 70.5, 54, 76, 59.5, 81.5])
              .slice(0, Math.abs(song.key))
              .map((y, i) => (
                <text key={i} x={49 + i * 12} y={y}>
                  {song.key > 0 ? accidentals[2] : accidentals[0]}
                </text>
              ))}
            {meterAt(song, barStart(song, current[0] + 1)).map((n, i) => (
              <text className="meter-number" x={header - 17} y={54 + i * 22} key={i}>
                {timeNumber(n)}
              </text>
            ))}
          </g>
          {current.map((bar, k) => {
            const left = header + k * barW
            const notesInBar = bars[bar]
            const length = barEnd(song, bar + 1) - barStart(song, bar + 1)

            const baseWidth = barW / (notesInBar.length || 1)

            return (
              <g key={bar}>
                <text x={left + 1} y={top + 14} className="bar-number">
                  {bar + 1}
                </text>
                <path d={`M${left + barW} 43v44`} className="bar-line" />
                {!notesInBar.length && (
                  <text className="music-ink" x={left + barW * 0.5} y={54}>
                    {'\uE4E3'}
                  </text>
                )}
                {notesInBar.map((n, j) => {
                  const i = n.index,
                    x = left + (j + 0.5) * baseWidth
                  if (n.gap) {
                    const symbol =
                      n.duration >= length - 0.01
                        ? 0xe4e3
                        : n.duration >= 2
                          ? 0xe4e4
                          : n.duration >= 1
                            ? 0xe4e5
                            : n.duration >= 0.5
                              ? 0xe4e6
                              : 0xe4e7
                    return (
                    <text key={j} role="button" className="music-ink rest-symbol" onClick={()=>seekBeat(n.at)} x={x} y={symbol === 0xe4e3 ? 54 : 65}>
                        {String.fromCharCode(symbol)}
                      </text>
                    )
                  }
                  xs.set(n, x)
                  const selected = i === index && n.at <= at + 0.0001 && at < n.at + n.duration
                  return (
                    <g
                      key={j}
                      ref={selected ? active : null}
                      className={'score-note' + (selected ? ' sounding' : '')}
                      role="button"
                      aria-label={t('Nota ', 'Note ') + n.label + octave(song.notes[i].midi) + t(', compasso ', ', measure ') + (bar + 1)}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => seek(i)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') seek(i)
                      }}
                    >
                      <rect
                        fill="transparent"
                        x={x - baseWidth / 2}
                        y={top}
                        width={baseWidth}
                        height={bottom - top}
                      />
                      <NoteSymbol x={x} n={n} />
                      {names && (
                        <text className="note-name" x={x} y={bottom - 14}>
                          {n.label}
                        </text>
                      )}
                    </g>
                  )
                })}
              </g>
            )
          })}
          {arcs.map((arc, i) => (
            <Curve key={i} arc={arc} xs={xs} start={header} end={boxWidth - 3} />
          ))}
          {page === p && (
            <g
              className={'playhead' + (moving ? ' moving' : '')}
              style={{ transform: 'translateX(' + cursorX + 'px)' }}
            >
              <path
                d={`M0 ${top + 19} V${bottom - 30}`}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity=".9"
              />
              <path d={`M-4 ${top + 16}h8l-4 6Z`} fill="currentColor" />
            </g>
          )}
        </svg>
      </div>
    )
  }
  return (
    <section className={'sheet' + (full ? ' full-score' : '')} aria-label={t('Partitura interativa', 'Interactive score')}>
      <header>
        <div className="row">
          <span className="tempo-mark" title={t('Andamento atual', 'Current tempo')}>
            <span className="music-note">♩</span> = {tempo}
          </span>
          <strong>{full ? song.name : t('Partitura', 'Score')}</strong>
          <span className="count">
            {t('Compasso ', 'Measure ')}{measure}{t(' de ', ' of ')}{bars.length}
          </span>
        </div>
        <div className="row sheet-tools">
          <div className="row view-switch" role="group" aria-label={t('Vista da partitura', 'Score view')}>
            <button aria-pressed={!printed} className={!printed ? 'on' : ''} onClick={() => setPrinted(false)}>
              {t('Estudo', 'Study')}
            </button>
            <button aria-pressed={printed} className={printed ? 'on' : ''} onClick={() => setPrinted(true)}>
              {t('Impressa', 'Printed')}
            </button>
          </div>
          {printed && grid && (
            <button role="switch" aria-checked={all} data-short-label={t('Grade', 'Full score')} onClick={() => setAll(!all)} className="row">
              {t('Grade completa', 'Full score')}
              <span className={'switch' + (all ? ' checked' : '')} />
            </button>
          )}
          {song.original && (
            <button
              className="icon original-button"
              title={t('Abrir partitura completa', 'Open full score')}
              aria-label={t('Abrir partitura completa', 'Open full score')}
              onClick={showOriginal}
            >
              <FileMusic size={18} />
            </button>
          )}
          {!printed && (
            <button role="switch" aria-checked={names} data-short-label={t('Nomes', 'Names')} onClick={() => setNames(!names)} className="row">
              {t('Nomes das notas', 'Note names')}
              <span className={'switch' + (names ? ' checked' : '')} />
            </button>
          )}
          <button
            className={'row loop' + (loop ? ' selected' : '')}
            onClick={editLoop}
            title={t('Repetir trecho', 'Loop measures')}
          >
            <Repeat2 size={17} />
            <span>{loop ? loop.first + ' – ' + loop.last : t('Repetir trecho', 'Loop measures')}</span>
          </button>
          {!printed && <div className="row arrows">
            <button className="icon" disabled={!shown} title={t('Compassos anteriores', 'Previous measures')} onClick={() => go(shown - 1)}>
              <ChevronLeft />
            </button>
            <button
              className="icon"
              disabled={shown >= lines - 1}
              title={t('Próximos compassos', 'Next measures')}
              onClick={() => go(shown + 1)}
            >
              <ChevronRight />
            </button>
          </div>}
          <button
            className="icon score-expand"
            title={full ? t('Sair da tela cheia', 'Exit full screen') : t('Partitura em tela cheia', 'Full-screen score')}
            aria-label={full ? t('Sair da tela cheia', 'Exit full screen') : t('Partitura em tela cheia', 'Full-screen score')}
            onClick={expand}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </header>
      <div className={'sheet-lines' + (printed ? ' printed-host' : engraved ? ' engraved-host' : '')} ref={container}>
        {printed ? (
          <Printed song={song} beat={at} all={grid && all} zoom={paper} moving={moving} seekBeat={seekBeat} />
        ) : waiting ? (
          <p className="print-wait row">{t('Preparando a partitura…', 'Preparing score…')}</p>
        ) : engraved ? (
          <EngravedLines
            sheet={engraved}
            song={song}
            beat={at}
            names={names}
            moving={moving}
            full={full}
            loop={loop}
            seek={seek}
            seekBeat={seekBeat}
          />
        ) : full ? (
          pages.map((_, i) => line(i, i))
        ) : (
          slots.map((page, slot) => (page >= 0 ? line(page, slot) : null))
        )}
      </div>
      {(full || printed || engraved) && (
        <div className="row score-zoom floating" role="group" aria-label={t('Zoom da partitura', 'Score zoom')}>
          <button
            className="icon"
            title={t('Diminuir partitura', 'Zoom out')}
            disabled={scale <= (printed || full ? 0.81 : 0.51)}
            onClick={() => setScale(Math.round((scale - 0.1) * 10) / 10)}
          >
            <Minus />
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button
            className="icon"
            title={t('Aumentar partitura', 'Zoom in')}
            disabled={scale >= (printed || full ? 1.99 : 1.49)}
            onClick={() => setScale(Math.round((scale + 0.1) * 10) / 10)}
          >
            <Plus />
          </button>
        </div>
      )}
    </section>
  )
}
