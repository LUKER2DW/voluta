import { baseUrl } from './site'
import { createRoot } from 'react-dom/client'
import { Sun, Moon } from 'lucide-react'
import { Mixer, PartsBar } from './Parts'
import { arrange, ensembleLength, voicesFor } from './ensemble'
import { loadEngraver } from './webmscore'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Activity,
  AudioLines,
  BookOpen,
  ChartNoAxesColumn,
  ChevronDown,
  Headphones,
  LibraryBig,
  LoaderCircle,
  Mic,
  Music2,
  Pause,
  Play,
  Plus,
  Minus,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Square,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import '@fontsource-variable/alegreya'
import '@fontsource-variable/alegreya/wght-italic.css'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource/bravura'
import './style.css'
import './ensemble.css'
import './theme.css'
import { Original, originalFile } from './Original'
import Stage from './Stage'
import Score, { type Loop } from './Score'
import { barAt, barIndexAt, barStart, clock, fingering, fullName, keyAt, keyName, library, setNoteLetters, tempoRatio, total, type Song } from './music'
import { useCues } from './Engraved'
import { cuesAt } from './engrave'
import { usePractice, type Practice, type Mode } from './usePractice'
import { sound } from './audio'
import { glyphName } from './notation'
import { MetroDisplay, MetroPanel } from './Metro'
import type { Result } from './analysis'
import { ImportPanel, Tuner, ResultPanel, History, Options, LoopPanel } from './Panels'
import { LibraryPage } from './LibraryPage'

type Screen =
  | 'parts'
  | 'studio'
  | 'library'
  | 'tuner'
  | 'progress'
  | 'import'
  | 'settings'
  | 'loop'
  | 'result'
  | 'help'
  | 'original'
const tabs = [
  ['library', 'Biblioteca', LibraryBig],
  ['tuner', 'Afinador', Activity],
  ['progress', 'Progresso', ChartNoAxesColumn],
] as const
const modes = [
  ['study', 'Estudar', BookOpen],
  ['follow', 'Acompanhar', Headphones],
  ['assess', 'Avaliar', Mic],
] as const
const defaults = {
  names: true,
  guides: true,
  ref: 440,
  scale: 328,
  volume: 0.72,
  light: false,
  bank: 'solo',
  printed: false,
  tolerance: 50,
  letters: false,
}
export type Settings = typeof defaults

function get<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem('arco.' + key) ?? 'null') ?? initial
  } catch {
    return initial
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem('arco.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
// Songs imported before measures, tempo and key changes were tracked are
// read again from their stored file, keeping the reader's part and mix.
async function refresh(s: Song): Promise<Song | null> {
  if (!s.imported || !s.original || s.timeline === 2) return null
  const file = await originalFile(s.id)
  if (!file) return null
  const { importScore } = await import('./import')
  const { tracks: raw, converted, ...draft } = await importScore(file)
  void converted
  const shift = s.transpose ?? 0
  const tracks = raw.map((t) =>
    shift
      ? {
          ...t,
          notes: t.notes.map((n) => ({ ...n, midi: n.midi + shift })),
          events: t.events?.map((n) => ({ ...n, midi: n.midi + shift })).filter((n) => n.midi >= 0 && n.midi <= 127),
        }
      : t,
  )
  const label = s.tracks?.[s.part ?? 0]?.label ?? s.info
  const found = tracks.findIndex((t) => t.label === label)
  const part = found >= 0 ? found : Math.min(s.part ?? 0, tracks.length - 1)
  return {
    ...s,
    meter: draft.meter,
    key: draft.key,
    minor: draft.minor,
    bpm: draft.bpm,
    bars: draft.bars,
    tempos: draft.tempos,
    keys: draft.keys,
    timeline: 2,
    tracks,
    part,
    levels: s.levels?.length === tracks.length ? s.levels : tracks.map((_, i) => (i === part ? 1 : 0)),
    notes: tracks[part].notes,
    info: tracks[part].label,
    length: ensembleLength(tracks),
  }
}
function Metronome() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M13.8 4 13 2h-3L4 21h15l-2.3-8M10 17 20 3m-4 2 3 2M6 17h11" />
    </svg>
  )
}
function Transport({
  p,
  song,
  volume,
  changeVolume,
  metroOpen,
  setMetroOpen,
}: {
  metroOpen: boolean
  setMetroOpen: (v: boolean) => void
  p: Practice
  song: Song
  volume: number
  changeVolume: (v: number) => void
}) {
  const [speed, setSpeed] = useState(false)
  const [prior, setPrior] = useState(0.72)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setSpeed(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  const running = p.status !== 'idle'
  const locked = running && p.mode === 'assess'
  const playLabel = running
    ? p.mode === 'study'
      ? 'Pausar'
      : 'Parar'
    : p.mode === 'study'
      ? 'Reproduzir'
      : p.mode === 'follow'
        ? 'Iniciar escuta'
        : 'Começar avaliação'
  function slider(at: number) {
    p.seekBeat(at)
  }
  return (
    <footer>
      <div className="timeline row">
        <time>{clock((p.beat * 60) / p.bpm)}</time>
        <input
          aria-label="Andamento da reprodução"
          type="range"
          min={0}
          max={total(song)}
          step={0.01}
          value={p.beat}
          disabled={locked}
          style={{ '--fill': (p.beat / total(song)) * 100 + '%' } as CSSProperties}
          onChange={(e) => slider(Number(e.target.value))}
        />
        <time>{clock((total(song) * 60) / p.bpm)}</time>
      </div>
      <div className="transport">
        <div className="row volume">
          <button
            className="icon"
            title={volume ? 'Silenciar' : 'Ativar som'}
            onClick={() => {
              if (volume) setPrior(volume)
              changeVolume(volume ? 0 : prior)
            }}
          >
            {volume === 0 ? <VolumeX /> : volume > 0.5 ? <Volume2 /> : <Volume1 />}
          </button>
          <input
            aria-label="Volume"
            style={{ '--fill': volume * 100 + '%' } as CSSProperties}
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => changeVolume(+e.target.value)}
          />
        </div>
        <div className="row playback">
          <button
            className="icon"
            title="Voltar ao início"
            onClick={() => p.seekBeat(p.loop ? barStart(song, p.loop.first) : 0)}
          >
            <RotateCcw />
          </button>
          <button
            className="icon skip"
            title="Nota anterior"
            disabled={p.index === 0}
            onClick={() => p.seek(p.index - 1)}
          >
            <SkipBack />
          </button>
          <button className="play" onClick={p.toggle} title={playLabel} aria-label={playLabel}>
            {p.status === 'preparing' ? (
              <LoaderCircle className="spin" />
            ) : p.playing ? (
              p.mode === 'study' ? (
                <Pause />
              ) : (
                <Square />
              )
            ) : p.mode === 'study' ? (
              <Play className="play-symbol" />
            ) : (
              <Mic className="mic" />
            )}
          </button>
          <button
            className="icon skip"
            title="Próxima nota"
            disabled={p.index === song.notes.length - 1}
            onClick={() => p.seek(p.index + 1)}
          >
            <SkipForward />
          </button>
          <button
            className={'icon metro' + (p.metronome ? ' enabled' : '')}
            title="Metrônomo"
            aria-label="Metrônomo"
            aria-expanded={metroOpen}
            onClick={() => {
              if (!metroOpen && !p.metronome) p.setMetronome(true)
              setMetroOpen(!metroOpen)
            }}
          >
            <Metronome />
          </button>
        </div>
        <div className="row speed" ref={wrap}>
          <button
            className="icon"
            aria-label="Diminuir andamento"
            disabled={locked || p.bpm <= 30}
            onClick={() => p.tempo(p.bpm - 1)}
          >
            <Minus />
          </button>
          <button
            className="bpm row"
            disabled={locked}
            onClick={() => setSpeed(!speed)}
            title="Ajustar andamento"
          >
            <span className="music-note">♩</span>
            {p.bpm} <small>BPM</small>
          </button>
          <button
            className="icon"
            aria-label="Aumentar andamento"
            disabled={locked || p.bpm >= 220}
            onClick={() => p.tempo(p.bpm + 1)}
          >
            <Plus />
          </button>
          {speed && !locked && (
            <div className="popup up speed-panel">
              <label>
                Andamento
                <input
                  aria-label="BPM"
                  type="number"
                  min="30"
                  max="220"
                  value={p.bpm}
                  onChange={(e) => p.tempo(+e.target.value)}
                />
              </label>
              <input
                aria-label="Ajustar andamento"
                type="range"
                min="30"
                max="220"
                value={p.bpm}
                style={{ '--fill': (p.bpm - 30) / 1.9 + '%' } as CSSProperties}
                onChange={(e) => p.tempo(+e.target.value)}
              />
              <button
                onClick={() => {
                  p.tempo(song.bpm)
                  setSpeed(false)
                }}
              >
                Original ({song.bpm} BPM)
              </button>
            </div>
          )}
        </div>
      </div>
    </footer>
  )
}

function Listening({ p, song }: { p: Practice; song: Song }) {
  const live = p.playing,
    target = song.notes[p.index].midi,
    r = p.reading
  const error = (r.midi - target) * 100 + r.cents
  const actual = r.midi ? fullName(r.midi, song.key) : ''
  const text =
    p.mode === 'follow'
      ? 'Toque a nota indicada para avançar, no seu ritmo. Nas notas repetidas, troque o arco.'
      : 'Toque no pulso após a contagem. Use fones para ouvir o metrônomo.'
  const label =
    p.status === 'preparing'
      ? 'Aguardando microfone…'
      : live
        ? 'Parar'
        : p.mode === 'follow'
          ? 'Iniciar escuta'
          : 'Começar avaliação'
  return (
    <div className="listening row">
      <AudioLines className="accent" />
      <span>
        {p.message ||
          (!live ? text : p.count ? 'Prepare-se em ' + p.count : p.resting?'Pausa':'Toque ' + fullName(target, song.key))}
      </span>
      {live && !p.count && (
        <strong className={r.midi && Math.abs(error) <= 15 ? 'good' : ''}>
          {!actual
            ? 'Ouvindo…'
            : actual +
              ' · ' +
              (Math.abs(error) <= 15 ? 'Afinado' : error < 0 ? 'Abaixo' : 'Acima') +
              ' (' +
              (error > 0 ? '+' : '') +
              error +
              ' ¢)'}
        </strong>
      )}
      <button className="row" onClick={p.toggle}>
        {live ? <Square size={15} /> : <Mic size={15} />}
        {label}
      </button>
    </div>
  )
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-inner">
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Fechar" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

function App() {
  const [screen, setScreen] = useState<Screen>('studio')
  const [saved, setSaved] = useState(() => get<Song[]>('library', []).map(s=>({...s,notes:s.tracks?.[s.part??0]?.notes??s.notes})))
  const withMix=(s:Song)=>{
    const mix=get<{part:number;levels:number[]}|null>('mix.'+s.id,null)
    return mix&&s.tracks?.length===mix.levels?.length?arrange(s,mix.part,mix.levels):s
  }
  const [song, setSong] = useState(
    () => withMix([...library, ...saved].find((s) => s.id === get('song', 'joy')) ?? library[0]),
  )
  const [settings, setSettings] = useState<Settings>(() => ({ ...defaults, ...get('settings', {}) }))
  setNoteLetters(settings.letters)
  const [results, setResults] = useState(() => get<Result[]>('history', []))
  const [result, setResult] = useState<Result | null>(null)
  const [metroOpen, setMetroOpen] = useState(false)
  const [prefer, setPrefer] = useState(0)
  const [warning, setWarning] = useState('')
  const p = usePractice(song, done, prefer, settings.tolerance)
  const midi = song.notes[p.index].midi
  const key = keyAt(song, song.notes[p.index].at)
  const fing = useMemo(() => fingering(midi, key, prefer), [midi, key, prefer])
  const cues = useCues(song)
  const position = Math.min(p.beat, total(song) - 0.001)
  const directions = cuesAt(cues, position, barStart(song, barIndexAt(song, position) + 1))
  const titles = {
    parts: 'Volumes das partes',
    original: 'Partitura completa',
    studio: 'Estúdio',
    library: 'Biblioteca',
    tuner: 'Afinador',
    progress: 'Progresso',
    settings: 'Preferências',
    import: 'Importar partitura',
    result: 'Resultado da execução',
    loop: 'Repetir trecho',
    help: 'Guia de estudo',
  }
  // Warm up the engraver (worker and WebAssembly) while the page settles.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const tiny =
        '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>-</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><note><rest measure="yes"/><duration>4</duration></note></measure></part></score-partwise>'
      loadEngraver()
        .then((M) => M.load('musicxml', new TextEncoder().encode(tiny)))
        .then((s) => s.destroy(false))
        .catch(() => {})
    }, 200)
    return () => window.clearTimeout(id)
  }, [])
  // Decode the sounds of the parts you will hear before you press play.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const voices = voicesFor(song, 'study', 0)
      if (voices.length) void sound.prepareParts(voices, song.key, song.part ?? 0, 0).catch(() => {})
    }, 1500)
    return () => window.clearTimeout(id)
  }, [song])
  useEffect(() => {
    let alive = true
    refresh(song)
      .then((next) => {
        if (!alive || !next) return
        setSaved((list) => {
          const updated = list.map((x) => (x.id === next.id ? next : x))
          if (!save('library', updated.map((s) => (s.tracks?.length ? { ...s, notes: undefined } : s))))
            setWarning('Sem espaço local. As mudanças na biblioteca valem apenas nesta sessão.')
          return updated
        })
        const shown = withMix(next)
        p.reset(shown)
        setSong(shown)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
    // Only when another song is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song.id])
  useEffect(() => {
    document.documentElement.dataset.theme = settings.light ? 'light' : 'dark'
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', settings.light ? '#f4f4f6' : '#18181b')
    sound.setVolume(settings.volume)
    sound.reference = settings.ref
    sound.bank = settings.bank
    save('settings', settings)
  }, [settings])
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if (
        screen !== 'studio' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as Element).matches('input,select,textarea')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) p.toggle()
      }
      if (e.key === 'ArrowLeft') p.seek(p.index - 1)
      if (e.key === 'ArrowRight') p.seek(p.index + 1)
      if (e.key === 'm' || e.key === 'M') p.setMetronome(!p.metronome)
      if (e.key === '?') open('help')
    }
    const stopOnHide = () => {
      if (document.hidden && (p.solo || p.status !== 'idle')) p.stop()
    }
    window.addEventListener('keydown', hotkey)
    document.addEventListener('visibilitychange', stopOnHide)
    return () => {
      window.removeEventListener('keydown', hotkey)
      document.removeEventListener('visibilitychange', stopOnHide)
    }
  })
  function open(next: Screen) {
    if (next !== 'studio') {
      p.stop()
      setMetroOpen(false)
    }
    setScreen(next)
  }
  function done(value: Result) {
    const all = [value, ...results].slice(0, 100)
    setResults(all)
    if (!save('history', all)) setWarning('Sem espaço para salvar o histórico neste navegador.')
    setResult(value)
    setScreen('result')
  }
  function update(changes: Partial<Settings>) {
    setSettings((s) => ({ ...s, ...changes }))
  }
  function select(value: Song) {
    const selected=withMix(value)
    p.reset(selected)
    setSong(selected)
    setPrefer(0)
    save('song', value.id)
    open('studio')
  }
  function commit(list: Song[]) {
    if (!save('library', list.map(s=>s.tracks?.length?{...s,notes:undefined}:s)))
      setWarning('Sem espaço local. As mudanças na biblioteca valem apenas nesta sessão.')
    setSaved(list)
  }
  function practiceBar(value: Result) {
    let s = [...saved, ...library].find((s) => s.id === value.songId)
    if (!s) return
    if(s.tracks&&value.part!=null){
      s=arrange(s,value.part,s.tracks.map((_,i)=>i===value.part?1:0))
      save('mix.'+s.id,{part:s.part,levels:s.levels})
    }
    select(s)
    p.chooseMode('study')
    p.tempo(Math.max(30, Math.round(value.bpm * 0.75)))
    p.chooseLoop({ first: value.worst, last: value.worst }, s)
  }
  const chooseMode = (mode: Mode) => p.chooseMode(mode)
  // A new part or mix applies at once and is remembered for this song.
  function applyMix(next: Song) {
    save('mix.' + next.id, { part: next.part, levels: next.levels })
    if (next.part !== song.part) {
      p.changePart(next, p.beat >= total(next) ? 0 : p.beat)
      setPrefer(0)
    } else p.stop()
    setSong(next)
  }
  return (
    <>
      <nav>
        <div className="wrap navbar">
          <button className="brand row" onClick={() => open('studio')}>
            <img alt="" src={baseUrl + 'voluta.svg'} />
            Voluta
          </button>
          <button className="track row" onClick={() => open('library')} title="Escolher música">
            {song.cover ? (
              <img className="art" src={song.cover} alt="" />
            ) : (
              <span className="art">
                <Music2 />
              </span>
            )}
            <div>
              <h1>
                {song.name}
                <ChevronDown size={19} />
              </h1>
              <div className="metadata">
                <span>{song.composer}</span>
                <i />
                {keyName(song)}
                <i />
                {song.meter.join('/')}
              </div>
            </div>
          </button>
          <div className="modes row">
            {modes.map(([key, label, Icon]) => (
              <button
                className={'row ' + (p.mode === key ? 'on' : '')}
                aria-pressed={p.mode === key}
                key={key}
                onClick={() => chooseMode(key)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </div>
          <div className="tabs row">
            {tabs.map(([id, label, Icon]) => (
              <button
                key={id}
                aria-label={label}
                title={label}
                className={'row ' + (screen === id ? 'active' : '')}
                onClick={() => open(id)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="row nav-tools">
            <button
              className="import row"
              aria-label="Importar partitura"
              title="Importar partitura"
              onClick={() => open('import')}
            >
              <Upload size={16} />
              Importar<span> partitura</span>
            </button>
            <button
              className="icon theme-switch"
              title={settings.light ? 'Usar tema escuro' : 'Usar tema claro'}
              aria-label={settings.light ? 'Usar tema escuro' : 'Usar tema claro'}
              onClick={() => update({ light: !settings.light })}
            >
              {settings.light ? <Moon /> : <Sun />}
            </button>
            <button className="icon" title="Preferências" onClick={() => open('settings')}>
              <Settings2 />
            </button>
          </div>
        </div>
      </nav>
      <main className="wrap">
        {p.mode !== 'study' && <Listening song={song} p={p} />}
        {(p.error || warning) && (
          <div className="error row" role="alert">
            {p.error || warning}
            <button
              className="icon"
              aria-label="Dispensar"
              onClick={() => {
                p.setError('')
                setWarning('')
              }}
            >
              <X />
            </button>
          </div>
        )}
        {screen === 'library' && (
          <LibraryPage
            songs={[...saved, ...library]}
            selected={song.id}
            select={select}
            remove={(s) => {
              if (s.original) void originalFile(s.id, null).catch(() => {})
              localStorage.removeItem('arco.mix.' + s.id)
              commit(saved.filter((x) => x.id !== s.id))
              if (s.id === song.id) select(library[0])
            }}
            rename={(s, name) => {
              if (!s.imported) return
              commit(saved.map((x) => (x.id === s.id ? { ...x, name } : x)))
              if (s.id === song.id) setSong((current) => ({ ...current, name }))
            }}
            upload={() => open('import')}
          />
        )}
        {(screen === 'progress' || screen === 'settings') && (
          <section className="app-page" aria-label={titles[screen]}>
            <header className="row app-page-head">
              <h1>{titles[screen]}</h1>
              <button className="row" onClick={() => open('studio')}>
                <X size={16} />
                Voltar ao estúdio
              </button>
            </header>
            <div className={'app-page-body ' + screen}>
              {screen === 'settings' && <Options settings={settings} update={update} help={() => open('help')} />}
              {screen === 'progress' && (
                <History
                  results={results}
                  show={(r) => {
                    setResult(r)
                    open('result')
                  }}
                  start={() => {
                    chooseMode('assess')
                    open('studio')
                  }}
                />
              )}
            </div>
          </section>
        )}
        <div className="workspace" hidden={['library', 'progress', 'settings'].includes(screen)}>
          <Stage
            midi={midi}
            label={glyphName(midi, song.key, song.notes[p.index])}
            signature={song.key}
            fing={fing}
            prefer={prefer}
            resting={p.resting}
            directions={directions}
            setPrefer={setPrefer}
            hear={p.hear}
            scale={settings.scale}
            guides={settings.guides}
            setGuides={(guides) => update({ guides })}
          />
          <div className="music-side">
            {song.tracks && song.tracks.length > 1 && (
              <PartsBar song={song} mode={p.mode} apply={applyMix} mixer={() => open('parts')} />
            )}
            {metroOpen && <MetroPanel p={p} song={song} close={() => setMetroOpen(false)} />}
            <MetroDisplay p={p} song={song} open={() => setMetroOpen(!metroOpen)} />
            <Score
              song={song}
              index={p.index}
              beat={p.beat}
              moving={p.playing && p.mode !== 'follow'}
              seekBeat={p.seekBeat}
              showOriginal={() => open('original')}
              seek={p.seek}
              names={settings.names}
              setNames={(names) => update({ names })}
              loop={p.loop}
              editLoop={() => open('loop')}
              printed={settings.printed}
              setPrinted={(printed) => update({ printed })}
              tempo={Math.round(p.bpm * tempoRatio(song, position))}
            />
          </div>
          <Transport
            metroOpen={metroOpen}
            setMetroOpen={setMetroOpen}
            p={p}
            song={song}
            volume={settings.volume}
            changeVolume={(volume) => update({ volume })}
          />
        </div>
      </main>
      {!['studio', 'library', 'progress', 'settings'].includes(screen) && (
        <Modal key={screen} title={titles[screen]} close={() => open('studio')}>
          {screen === 'parts' && <Mixer song={song} mode={p.mode} apply={applyMix} />}
          {screen === 'tuner' && <Tuner reference={settings.ref} change={(ref) => update({ ref })} />}
          {screen === 'original' && <Original id={song.id} />}
          {screen === 'import' && (
            <ImportPanel
              add={async (s, file) => {
                const same =
                  s.sourceUrl &&
                  saved.find(
                    (x) =>
                      x.sourceUrl === s.sourceUrl &&
                      x.format===s.format && x.tracks?.length===s.tracks?.length &&
                      x.info === s.info &&
                      JSON.stringify(x.notes) === JSON.stringify(s.notes),
                  )
                if (same) {
                  select(same)
                  return
                }
                if (file) {
                  try {
                    await originalFile(s.id, file)
                    s.original = true
                  } catch {
                    setWarning(
                      'Não foi possível guardar a partitura completa. A melodia de estudo está disponível.',
                    )
                  }
                }
                commit([s, ...saved])
                select(s)
              }}
            />
          )}
          {screen === 'loop' && (
            <LoopPanel
              song={song}
              current={barAt(song, p.index)}
              loop={p.loop}
              apply={(loop: Loop | null) => {
                p.chooseLoop(loop)
                open('studio')
              }}
            />
          )}
          {screen === 'result' && result && (
            <ResultPanel
              result={result}
              practice={
                [...library, ...saved].some((s) => s.id === result.songId)
                  ? () => practiceBar(result)
                  : undefined
              }
            />
          )}
          {screen === 'help' && (
            <div className="stack help">
              <p>
                <b>Estudar</b> · Clique numa nota da partitura para ouvi-la. O círculo dourado mostra onde
                tocar. Os outros números servem de referência para a mão esquerda. O zero indica corda solta.
              </p>
              <p>
                <b>Fitas fixas</b> · A partir da pestana, as linhas passam por Fá♯ na corda Mi, Fá♯ na Ré,
                Sol♯ na Ré e Dó♯ na Mi. Ao mudar de posição, os dedos podem mudar de corda para tocar a mesma
                nota.
              </p>
              <p>
                <b>Metrônomo</b> · Abra o ícone à direita dos controles de reprodução. Escolha Seguir a música
                para marcar o pulso, Seguir as notas para ouvir cada ataque ou Independente para definir outro
                compasso e andamento. Desative Som para ver só os pulsos.
              </p>
              <p>
                <b>Acompanhar</b> · Ative a escuta e toque uma nota por vez, dentro de {settings.tolerance} cents do alvo. Para
                repetir a nota, separe os ataques. O metrônomo é opcional.
              </p>
              <p>
                <b>Avaliar</b> · Toque após um compasso de contagem. A avaliação considera as entradas
                detectadas, com peso de 65% para afinação e 35% para ritmo. Use fones durante a escuta.
              </p>
              <p>
                <b>Teclado</b> · Espaço inicia ou pausa. As setas trocam a nota e M liga o metrônomo.
              </p>
              <p>
                O áudio é analisado neste dispositivo. Somente as partituras importadas, preferências e
                resultados ficam salvos no navegador.
              </p>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
