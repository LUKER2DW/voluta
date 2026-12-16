import { baseUrl } from './site'
import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import {
  Box,
  ChevronDown,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RotateCcw,
  Orbit,
  Volume2,
  Info,
  X,
} from 'lucide-react'
import {
  clamp,
  distance,
  fingerName,
  handPoints,
  noteName,
  octave,
  strings,
  type Fingering,
} from './music'
import type { Dot, Pose, createInstrument } from './instrument'
import stills from './still.json'
import { dynamicText, type cuesAt } from './engrave'
import { t, locale } from './i18n'
const initial: Pose = { turn: 0, tilt: 0, vertical: true, whole: false, zoom: 1 }
type Props = {
  resting:boolean
  directions: ReturnType<typeof cuesAt>
  midi: number
  label: string
  signature: number
  fing: Fingering
  prefer: number
  setPrefer: (pos: number) => void
  hear: (midi: number, string?: number) => void
  scale: number
  guides: boolean
  setGuides: (show: boolean) => void
}

export default function Stage({
  resting,
  directions,
  midi,
  label,
  signature,
  fing,
  prefer,
  setPrefer,
  hear,
  scale,
  guides,
  setGuides,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<ReturnType<typeof createInstrument> | null>(null)
  const [size, setSize] = useState([0, 0])
  const [dots, setDots] = useState<Dot[]>([])
  const [pose, setPose] = useState(initial)
  const [fallback, setFallback] = useState(false)
  // The flat front view is the default: sharp and light on any computer.
  // The 3D instrument loads only when chosen.
  const [flat, setFlat] = useState(() => localStorage.getItem('arco.render') !== '3d')
  const flatMode = flat || fallback
  // 2D: pre-rendered stills of the 3D front view, one per hand framing and
  // lit string. The camera is orthographic and centred, so zoom is a scale
  // around the panel centre and each string is a straight line on the image.
  const frame = fing.position <= 3 ? 0 : fing.position <= 5 ? 1 : 2
  const lit = strings.indexOf(fing.string)
  // The stills were rendered at a wide zoom; scale them to match the live
  // orthographic camera (same span rule as the 3D engine), centred.
  const span = clamp(size[1] * 0.29, 206, 228)
  const fit = size[1] ? (228 * pose.zoom * size[1]) / (stills.zoom * stills.h * span) : 0
  const left = size[0] / 2 - (stills.w * fit) / 2,
    top = size[1] / 2 - (stills.h * fit) / 2
  const stillSrc = (f: number, i: number) => baseUrl + 'still/front-' + (guides ? 1 : 0) + '-' + f + '-' + i + '.webp'
  useEffect(() => {
    if (!flatMode) return
    for (let f = 0; f < 3; f++) for (let i = 0; i < 4; i++) new Image().src = stillSrc(f, i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatMode, guides])
  const chooseRender = (two: boolean) => {
    setFlat(two)
    try {
      localStorage.setItem('arco.render', two ? '2d' : '3d')
    } catch {
      /* private browsing */
    }
  }
  const [expanded, setExpanded] = useState(false)
  const [panel, setPanel] = useState('')
  const [ready, setReady] = useState(false)
  const drag = useRef<{ x: number; y: number; pose: Pose } | null>(null)
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = root.current!
    const listener = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]))
    listener.observe(el)
    return () => listener.disconnect()
  }, [])
  useEffect(() => {
    if (flat) return
    let alive = true
    import('./instrument')
      .then((mod) => {
        if (!alive || !canvas.current) return
        engine.current = mod.createInstrument(canvas.current)
        setReady(true)
      })
      .catch(() => {
        if (alive) setFallback(true)
      })
    return () => {
      alive = false
      engine.current?.dispose()
      engine.current = null
      setReady(false)
    }
  }, [flat])
  useLayoutEffect(() => {
    if (flatMode) {
      const [x0, y0, x1, y1] = stills.lines[(frame + '-' + lit) as keyof typeof stills.lines]
      const reach = distance(14)
      setDots(
        handPoints(fing).map((p) => {
          const t = distance(p.offset) / reach
          return { finger: p.finger, active: p.active, midi: p.midi, x: left + (x0 + (x1 - x0) * t) * fit, y: top + (y0 + (y1 - y0) * t) * fit }
        }),
      )
    } else if (ready && engine.current) setDots(engine.current.draw(pose, fing, size[0], size[1], guides))
  }, [size, pose, ready, flatMode, fing, guides, frame, lit, fit, left, top])
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.menu-wrap')) setPanel('')
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false)
        setPanel('')
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [])
  const toggle = (key: string) => setPanel(panel === key ? '' : key)
  const zoom = (v: number) => setPose((p) => ({ ...p, zoom: clamp(p.zoom + v, 0.65, 1.65) }))
  const activeName = label + octave(midi)
  const positionName = (n: number) => n + t('ª', ['', 'st', 'nd', 'rd'][n] ?? 'th')
  const placing = fing.finger ? fingerName(fing.finger) : t('Corda solta', 'Open string')
  const choices = [
    [t('Vista frontal', 'Front view'), initial],
    [t('Violino 3D', '3D violin'), { ...initial, tilt: -0.38 }],
    ['Horizontal', { ...initial, vertical: false, turn: 0.07, tilt: -0.45 }],
    [t('Corpo do violino', 'Violin body'), { ...initial, whole: true, body: true }],
    [t('Violino inteiro', 'Whole violin'), { ...initial, whole: true }],
  ] as const
  const inPlace = flatMode || (pose.vertical && !pose.whole && Math.abs(pose.turn) < 0.14)
  // Size by projected finger spacing. The number of screen pixels per
  // semitone decreases when zooming out or playing high on the fingerboard.
  const distances = dots.slice(2).map((dot,i)=>Math.hypot(dot.x-dots[i+1].x,dot.y-dots[i+1].y))
  const gap=Math.min(...distances)
  const markerScale=pose.zoom*Math.min(1.1,(pose.vertical?size[1]:size[0])/650)
  const marker=pose.whole?clamp(16*markerScale,14,19):clamp(Math.min(27*markerScale,gap-2),16,27)
  const guideSize=clamp(Math.min(marker*.83,gap-4),12,22)
  const labelSize=clamp(gap-2,14,24)
  const info = (
    <div className="stage-info">
      {resting?<span className="pitch rest-pitch">{t('Pausa', 'Rest')}</span>:<button className="pitch" onClick={() => hear(midi, fing.string)} title={t('Ouvir ', 'Hear ') + activeName}>
        {label}
        <sub>{octave(midi)}</sub>
        <Volume2 size={19} />
      </button>}

      <div className="detail">
        <small>{t('Corda', 'String')}</small>
        <span className="string-map" aria-label={t('Corda ', 'String ') + noteName(fing.string)}>
          {strings.map((s) => (
            <i key={s} className={s === fing.string ? 'on' : ''}>
              {noteName(s)}
            </i>
          ))}
        </span>
      </div>
      <div className="detail menu-wrap">
        <small>{t('Dedo', 'Finger')}</small>
        <button onClick={() => toggle('tip')}>
          {fing.finger ? fing.finger + t('º · ', ' · ') + placing : t('Solta', 'Open')} <Info size={14} />
        </button>
        {panel === 'tip' && (
          <div className="popup position-tip">
            <button className="icon closer" onClick={() => setPanel('')} aria-label={t('Fechar', 'Close')}>
              <X size={16} />
            </button>
            <strong>
              {activeName} {t('na corda ' + noteName(fing.string), 'on the ' + noteName(fing.string) + ' string')}
            </strong>
            <p>
              {fing.finger
                ? t('Apoie o dedo ', 'Place your ') +
                  placing.toLowerCase() +
                  t(' a cerca de ', ' finger about ') +
                  (distance(fing.offset, scale) / 10).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) +
                  t(' cm da pestana, em direção ao cavalete. Confira o som com o afinador.', ' cm from the nut, toward the bridge. Check the pitch with the tuner.')
                : t('Toque a corda solta, sem pressioná-la com a mão esquerda.', 'Play the open string without pressing it with your left hand.')}
            </p>
            <button className="row" onClick={() => hear(midi, fing.string)}>
              <Volume2 size={16} /> {t('Ouvir referência', 'Hear reference pitch')}
            </button>
          </div>
        )}
      </div>
      <div className="detail cue-detail">
        <small>{t('Indicações', 'Markings')}</small>
        <span className="cues row" aria-label={t('Indicações em vigor', 'Current markings')}>
          {directions.tempo && !/^[♩♪𝅗𝅥𝅝]/u.test(directions.tempo.label) && (
            <span className="cue tempo">{directions.tempo.label}</span>
          )}
          {directions.dynamic && (
            <span className="cue dynamic" title={t('Dinâmica ', 'Dynamic ') + directions.dynamic.label}>
              {dynamicText(directions.dynamic.label)}
            </span>
          )}
          {directions.wedge && (
            <span className="cue wedge" title={directions.wedge.label === '<' ? 'Crescendo' : 'Diminuendo'}>
              {directions.wedge.label}
            </span>
          )}
          {directions.line && <span className="cue words">{directions.line.label}</span>}
          {directions.text && <span className="cue words">{directions.text.label}</span>}
          {!(directions.tempo && !/^[♩♪𝅗𝅥𝅝]/u.test(directions.tempo.label)) && !directions.dynamic && !directions.wedge && !directions.line && !directions.text && (
            <span className="muted">—</span>
          )}
        </span>
      </div>
      <div className="detail menu-wrap">
        <small>{t('Posição', 'Position')}</small>
        <button title={t('Preferência de posição', 'Position preference')} onClick={() => toggle('hand')}>
          {positionName(fing.position)} <ChevronDown size={15} />
        </button>
        {panel === 'hand' && (
          <div className="popup positions">
            <span>{t('Posição preferida', 'Preferred position')}</span>
            <div>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                <button
                  key={n}
                  className={prefer === n ? 'selected' : ''}
                  onClick={() => {
                    setPrefer(n)
                    setPanel('')
                  }}
                >
                  {n ? positionName(n) : 'Auto'}
                </button>
              ))}
            </div>
            <small>{t('Quando a nota estiver fora do alcance, o Voluta sugere a posição mais próxima.', 'When a note is out of reach, Voluta suggests the nearest position.')}</small>
          </div>
        )}
      </div>
    </div>
  )
  return (
    <>
      {info}
      <section
        ref={root}
        className={'stage' + (expanded ? ' expanded' : '') + (pose.whole ? ' whole' : '')}
        aria-label={t('Violino interativo', 'Interactive violin')}
      >
        {flatMode && size[1] > 0 && (
          <img
            className="violin-shot"
            alt=""
            draggable={false}
            src={stillSrc(frame, lit)}
            style={{
              width: stills.w,
              height: stills.h,
              transform: 'translate(' + left + 'px,' + top + 'px) scale(' + fit + ')',
            }}
          />
        )}
        {!flatMode && <canvas
          aria-label={t('Espelho do violino, ', 'Violin fingerboard, ') + activeName + t(' na corda ', ' on string ') + noteName(fing.string)}
          ref={canvas}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY, pose }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerUp={() => {
            drag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d)
              setPose({
                ...d.pose,
                tilt: clamp(
                  d.pose.tilt - (pose.vertical ? e.clientX - d.x : e.clientY - d.y) * 0.009,
                  -1.2,
                  1.2,
                ),
                turn: clamp(
                  d.pose.turn + (pose.vertical ? e.clientY - d.y : d.x - e.clientX) * 0.004,
                  -0.6,
                  0.6,
                ),
              })
          }}
        />}
        {!resting&&dots.map((dot) => {
          if (!dot.active && (!guides || !dot.finger || pose.whole)) return null
          const pitch = dot.midi
          const written = dot.active && pitch === midi ? label : noteName(pitch, signature)
          const diameter=dot.active?marker:guideSize
          const markerStyle={
            left:dot.x,width:diameter,height:diameter,
            fontSize:clamp(diameter*(written.length>2?.405:.48),8,12),
            borderWidth:dot.active?1.35:1,
            boxShadow:dot.active
              ? pose.whole?'0 0 0 1.5px #271602b3, 0 1px 4px #0006':'0 0 0 2px #ffb6567d, 0 0 10px #ffaa4059'
              :'0 1px 3px #0006'
          }
          const title = t('Ouvir ', 'Hear ') + written + octave(pitch) + ' · ' + fingerName(dot.finger)
          if (inPlace && guides) {
            const labelX = size[0] * 0.5 + Math.min(size[0] * 0.205, 105)
            return (
              <div
                className={'finger-row' + (dot.active ? ' lit' : '')}
                key={pitch}
                data-midi={pitch}
                style={{ top: dot.y }}
              >
                <i style={{ left:dot.x+diameter/2+3,width:Math.max(0,labelX-dot.x-diameter/2-11) }}/>
                <button
                  className={'finger-label row' + (dot.y > size[1] * 0.7 ? ' lower' : '')}
                  title={title}
                  style={{ left: labelX }}
                  onClick={() => hear(pitch, fing.string)}
                >
                  <b style={{width:labelSize,height:labelSize,fontSize:clamp(labelSize*.52,9,12)}}>{dot.finger}</b>
                  <span>{fingerName(dot.finger)}</span>
                </button>
                <button
                  title={t('Tocar ', 'Play ') + written + octave(pitch)}
                  className={dot.active ? 'target' : 'guide-note'}
                  onClick={() => hear(pitch, fing.string)}
                  style={markerStyle}
                >
                  {written}
                </button>
              </div>
            )
          }
          return (
            <button
              key={dot.finger}
              className={'dot' + (dot.active ? ' current' : '')}
              style={{ ...markerStyle, top: dot.y }}
              onClick={() => hear(pitch, fing.string)}
              title={title}
            >
              {written}
            </button>
          )
        })}
        <button
          className="icon glass expand"
          aria-label={expanded ? t('Sair da tela cheia', 'Exit full screen') : t('Ampliar violino', 'Expand violin')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </button>
        {!fallback && (
          <>
            <div className="camera menu-wrap">
              <button className="glass row" onClick={() => toggle('view')}>
                <Box size={17} />
                {flat
                  ? t('Vista frontal 2D', '2D front view')
                  : pose.body
                  ? t('Corpo do violino', 'Violin body')
                  : pose.whole
                    ? t('Violino inteiro', 'Whole violin')
                    : !pose.vertical
                      ? 'Horizontal'
                      : pose.turn === 0 && pose.tilt === 0
                        ? t('Vista frontal', 'Front view')
                        : t('Violino 3D', '3D violin')}
                <ChevronDown size={15} />
              </button>
              {panel === 'view' && (
                <div className="popup">
                  <button
                    onClick={() => {
                      chooseRender(true)
                      setPose(initial)
                      setPanel('')
                    }}
                  >
                    {t('Vista frontal 2D', '2D front view')}
                  </button>
                  {choices.map(([name, v]) => (
                    <button
                      key={name}
                      onClick={() => {
                        chooseRender(false)
                        setPose(v)
                        setPanel('')
                      }}
                    >
                      {name}
                    </button>
                  ))}
                  <label>
                    {t('Marcações dos dedos', 'Finger markings')}
                    <input type="checkbox" checked={guides} onChange={() => setGuides(!guides)} />
                  </label>
                </div>
              )}
            </div>
            {!flat && (
              <span className="drag-hint row">
                <Orbit size={17} />
                {t('Arraste para girar', 'Drag to rotate')}
              </span>
            )}
            <div className="zoom row">
              <div className="glass row">
                <button
                  className="icon"
                  title={t('Afastar', 'Zoom out')}
                  disabled={pose.zoom <= 0.65}
                  onClick={() => zoom(-0.2)}
                >
                  <Minus />
                </button>
                <i />
                <button
                  className="icon"
                  title={t('Aproximar', 'Zoom in')}
                  disabled={pose.zoom >= 1.65}
                  onClick={() => zoom(0.2)}
                >
                  <Plus />
                </button>
              </div>
              <button className="icon glass" title={t('Restaurar câmera', 'Reset camera')} onClick={() => setPose(initial)}>
                <RotateCcw />
              </button>
            </div>
          </>
        )}
        {fallback && <span className="drag-hint">{t('Vista plana · WebGL indisponível', 'Flat view · WebGL unavailable')}</span>}
        {expanded && info}
      </section>
    </>
  )
}
