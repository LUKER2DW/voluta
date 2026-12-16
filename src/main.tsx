import { initialLanguage, languageDefaults, setLanguage, t } from './i18n'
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
import { barAt, barIndexAt, barStart, clock, fingering, fullName, keyAt, keyName, library as repertoire, localizeSong, setNoteLetters, tempoRatio, total, type Song } from './music'
import { useCues } from './Engraved'
import { cuesAt } from './engrave'
import { usePractice, type Practice, type Mode } from './usePractice'
import { sound } from './audio'
import { glyphName } from './notation'
import { MetroDisplay, MetroPanel } from './Metro'
import { practiceAdvice, type Result } from './analysis'
import { ImportPanel, Tuner, ResultPanel, History, Options, LoopPanel } from './Panels'
import { LibraryPage } from './LibraryPage'
import { RecordingPlayer } from './RecordingPlayer'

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
  | 'recording'
  | 'help'
  | 'original'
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
  record: true,
  ...languageDefaults('pt-BR'),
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
      ? t('Pausar', 'Pause')
      : t('Parar', 'Stop')
    : p.mode === 'study'
      ? t('Reproduzir', 'Play')
      : p.mode === 'follow'
        ? t('Iniciar escuta', 'Start listening')
        : t('Começar avaliação', 'Start assessment')
  function slider(at: number) {
    p.seekBeat(at)
  }
  return (
    <footer>
      <div className="timeline row">
        <time>{clock((p.beat * 60) / p.bpm)}</time>
        <input
          aria-label={t('Andamento da reprodução', 'Playback position')}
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
            title={volume ? t('Silenciar', 'Mute') : t('Ativar som', 'Unmute')}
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
            title={t('Voltar ao início', 'Back to start')}
            onClick={() => p.seekBeat(p.loop ? barStart(song, p.loop.first) : 0)}
          >
            <RotateCcw />
          </button>
          <button
            className="icon skip"
            title={t('Nota anterior', 'Previous note')}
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
            title={t('Próxima nota', 'Next note')}
            disabled={p.index === song.notes.length - 1}
            onClick={() => p.seek(p.index + 1)}
          >
            <SkipForward />
          </button>
          <button
            className={'icon metro' + (p.metronome ? ' enabled' : '')}
            title={t('Metrônomo', 'Metronome')}
            aria-label={t('Metrônomo', 'Metronome')}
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
            aria-label={t('Diminuir andamento', 'Decrease tempo')}
            disabled={locked || p.bpm <= 30}
            onClick={() => p.tempo(p.bpm - 1)}
          >
            <Minus />
          </button>
          <button
            className="bpm row"
            disabled={locked}
            onClick={() => setSpeed(!speed)}
            title={t('Ajustar andamento', 'Set tempo')}
          >
            <span className="music-note">♩</span>
            {p.bpm} <small>BPM</small>
          </button>
          <button
            className="icon"
            aria-label={t('Aumentar andamento', 'Increase tempo')}
            disabled={locked || p.bpm >= 220}
            onClick={() => p.tempo(p.bpm + 1)}
          >
            <Plus />
          </button>
          {speed && !locked && (
            <div className="popup up speed-panel">
              <label>
                {t('Andamento', 'Tempo')}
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
                aria-label={t('Ajustar andamento', 'Set tempo')}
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

function Listening({ p, song, record, setRecord, replay }: {
  p: Practice
  song: Song
  record: boolean
  setRecord: (enabled: boolean) => void
  replay: () => void
}) {
  const live = p.playing,
    target = song.notes[p.index].midi,
    r = p.reading
  const error = (r.midi - target) * 100 + r.cents
  const actual = r.midi ? fullName(r.midi, song.key) : ''
  const text =
    p.mode === 'follow'
      ? t('Toque a nota indicada para avançar, no seu ritmo. Nas notas repetidas, troque o arco.', 'Play the highlighted note at your own pace. Change bow direction for repeated notes.')
      : t('Toque no pulso após a contagem. Use fones para ouvir o metrônomo.', 'Play in time after the count-in. Use headphones for the metronome.')
  const prompt = !live
    ? text
    : p.count
      ? t('Prepare-se em ', 'Get ready in ') + p.count
      : p.resting
        ? t('Pausa', 'Rest')
        : t('Toque ', 'Play ') + fullName(target, song.key)
  const label =
    p.status === 'preparing'
      ? t('Aguardando microfone…', 'Waiting for microphone…')
      : live
        ? t('Parar', 'Stop')
        : p.mode === 'follow'
          ? t('Iniciar escuta', 'Start listening')
          : t('Começar avaliação', 'Start assessment')
  return (
    <div className="listening row">
      <AudioLines className="accent" />
      {p.status === 'idle' && p.take?.state === 'ready' ? (
        <button className="row replay" onClick={replay}>
          <Play size={15} /> {t('Ouvir gravação', 'Listen back')}
        </button>
      ) : (
        <span>{p.message || prompt}</span>
      )}
      {live && !p.count && (
        <strong className={r.midi && Math.abs(error) <= 15 ? 'good' : ''}>
          {!actual
            ? t('Ouvindo…', 'Listening…')
            : actual +
              ' · ' +
              (Math.abs(error) <= 15 ? t('Afinado', 'In tune') : error < 0 ? t('Abaixo', 'Flat') : t('Acima', 'Sharp')) +
              ' (' +
              (error > 0 ? '+' : '') +
              error +
              ' ¢)'}
        </strong>
      )}
      <div className="row record-option">
        {typeof MediaRecorder === 'undefined' ? (
          <small>{t('Gravação indisponível neste navegador', 'Recording unavailable in this browser')}</small>
        ) : p.take?.state === 'recording' ? (
          <b className="recording-live" role="status">{t('Gravando', 'Recording')}</b>
        ) : (
          <>
            {p.take?.state === 'failed' && <small role="alert">{t('Falha na gravação', 'Recording failed')}</small>}
            {!live && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={record}
                  disabled={p.status !== 'idle'}
                  onChange={(event) => setRecord(event.target.checked)}
                />
                {t('Gravar', 'Record')}
              </label>
            )}
          </>
        )}
      </div>
      <button className="row listen-toggle" onClick={p.toggle}>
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
          <button className="icon" aria-label={t('Fechar', 'Close')} onClick={close}>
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
  const [settings, setSettings] = useState<Settings>(() => {
    const saved = get<Partial<Settings>>('settings', {})
    return { ...defaults, ...saved, ...initialLanguage(saved, navigator.language) }
  })
  setLanguage(settings.language)
  setNoteLetters(settings.letters)
  const library = useMemo(() => repertoire.map(localizeSong), [settings.language, settings.letters])
  const [selection, setSong] = useState(
    () => withMix([...library, ...saved].find((s) => s.id === get('song', 'joy')) ?? library[0]),
  )
  const song = useMemo(() => localizeSong(selection), [selection, settings.language, settings.letters])
  const tabs = [
    ['library', t('Biblioteca', 'Library'), LibraryBig],
    ['tuner', t('Afinador', 'Tuner'), Activity],
    ['progress', t('Progresso', 'Progress'), ChartNoAxesColumn],
  ] as const
  const modes = [
    ['study', t('Estudar', 'Study'), BookOpen],
    ['follow', t('Acompanhar', 'Follow'), Headphones],
    ['assess', t('Avaliar', 'Assess'), Mic],
  ] as const
  const [results, setResults] = useState(() => get<Result[]>('history', []))
  const [result, setResult] = useState<Result | null>(null)
  function displayResult(r: Result): Result {
    const piece = library.find((item) => item.id === r.songId)
    const part = piece?.tracks?.[r.part ?? 0]
    return {
      ...r,
      name: piece ? piece.name + (part ? ' · ' + part.label : '') : r.name,
      advice: r.feedback ? practiceAdvice(r.feedback, r.count, r.worst, r.bpm, r.latency) : r.advice,
    }
  }
  const [metroOpen, setMetroOpen] = useState(false)
  const [prefer, setPrefer] = useState(0)
  const [warning, setWarning] = useState('')
  const p = usePractice(song, {
    prefer,
    tolerance: settings.tolerance,
    record: settings.record,
    onResult: done,
    onReplay: () => setScreen('recording'),
  })
  const midi = song.notes[p.index].midi
  const key = keyAt(song, song.notes[p.index].at)
  const fing = useMemo(() => fingering(midi, key, prefer), [midi, key, prefer])
  const cues = useCues(song)
  const position = Math.min(p.beat, total(song) - 0.001)
  const directions = cuesAt(cues, position, barStart(song, barIndexAt(song, position) + 1))
  const titles = {
    parts: t('Volumes das partes', 'Part volumes'),
    original: t('Partitura completa', 'Full score'),
    studio: t('Estúdio', 'Studio'),
    library: t('Biblioteca', 'Library'),
    tuner: t('Afinador', 'Tuner'),
    progress: t('Progresso', 'Progress'),
    settings: t('Preferências', 'Preferences'),
    import: t('Importar partitura', 'Import score'),
    result: t('Resultado da execução', 'Assessment results'),
    recording: t('Ouvir gravação', 'Listen back'),
    loop: t('Repetir trecho', 'Loop measures'),
    help: t('Guia de estudo', 'Practice guide'),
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
            setWarning(t('Sem espaço local. As mudanças na biblioteca valem apenas nesta sessão.', 'Storage is full. Library changes will last only for this session.'))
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
    document.documentElement.lang = settings.language
    document.title = t('Voluta — Estúdio de violino', 'Voluta — Violin studio')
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
        (e.target as Element).matches('input,select,textarea,audio,.replay')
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
    if (!save('history', all)) setWarning(t('Sem espaço para salvar o histórico neste navegador.', 'This browser has no space left to save your history.'))
    setResult(value)
    setScreen('result')
  }
  function update(changes: Partial<Settings>) {
    if (changes.language) {
      setWarning('')
      p.setError('')
    }
    setSettings((s) => ({
      ...s,
      ...(changes.language && changes.language !== s.language ? languageDefaults(changes.language) : {}),
      ...changes,
    }))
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
      setWarning(t('Sem espaço local. As mudanças na biblioteca valem apenas nesta sessão.', 'Storage is full. Library changes will last only for this session.'))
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
          <button className="track row" onClick={() => open('library')} title={t('Escolher música', 'Choose a piece')}>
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
              aria-label={t('Importar partitura', 'Import score')}
              title={t('Importar partitura', 'Import score')}
              onClick={() => open('import')}
            >
              <Upload size={16} />
              {t('Importar', 'Import')}<span>{t(' partitura', ' score')}</span>
            </button>
            <button
              className="icon theme-switch"
              title={settings.light ? t('Usar tema escuro', 'Use dark theme') : t('Usar tema claro', 'Use light theme')}
              aria-label={settings.light ? t('Usar tema escuro', 'Use dark theme') : t('Usar tema claro', 'Use light theme')}
              onClick={() => update({ light: !settings.light })}
            >
              {settings.light ? <Moon /> : <Sun />}
            </button>
            <button
              className="icon language-switch"
              title={t('Switch to English', 'Mudar para português do Brasil')}
              onClick={() => update({ language: settings.language === 'pt-BR' ? 'en-US' : 'pt-BR' })}
            >
              {t('EN', 'PT')}
            </button>
            <button className="icon" title={t('Preferências', 'Preferences')} onClick={() => open('settings')}>
              <Settings2 />
            </button>
          </div>
        </div>
      </nav>
      <main className="wrap">
        {p.mode !== 'study' && (
          <Listening
            song={song}
            p={p}
            record={settings.record}
            setRecord={(record) => update({ record })}
            replay={() => open('recording')}
          />
        )}
        {(p.error || warning) && (
          <div className="error row" role="alert">
            {p.error || warning}
            <button
              className="icon"
              aria-label={t('Dispensar', 'Dismiss')}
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
            songs={[...saved.map(localizeSong), ...library]}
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
                {t('Voltar ao estúdio', 'Back to studio')}
              </button>
            </header>
            <div className={'app-page-body ' + screen}>
              {screen === 'settings' && <Options settings={settings} update={update} help={() => open('help')} />}
              {screen === 'progress' && (
                <History
                  results={results.map(displayResult)}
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
                      t('Não foi possível guardar a partitura completa. A melodia de estudo está disponível.', 'The full score could not be saved. You can still practice the melody.'),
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
          {screen === 'recording' && p.take && (
            <RecordingPlayer
              take={p.take}
              discard={() => {
                p.discard()
                open('studio')
              }}
            />
          )}
          {screen === 'result' && result && p.take?.resultId === result.id && (
            <RecordingPlayer take={p.take} discard={p.discard} />
          )}
          {screen === 'result' && result && (
            <ResultPanel
              result={displayResult(result)}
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
                <b>{t('Estudar', 'Study')}</b> · {t(
                  'Clique numa nota da partitura para ouvi-la. O círculo dourado mostra onde tocar. Os outros números servem de referência para a mão esquerda. O zero indica corda solta.',
                  'Click a note to hear it. The gold circle shows where to play. The other numbers guide your left hand. Zero means an open string.',
                )}
              </p>
              <p>
                <b>{t('Fitas fixas', 'Fixed tapes')}</b> · {t(
                  'As fitas ficam a 2, 4, 6 e 9 semitons da corda solta. Ao mudar de posição, você pode tocar a mesma nota com outro dedo.',
                  'The tapes mark 2, 4, 6 and 9 semitones above the open string. Shift positions to play the same pitch with another finger.',
                )}
              </p>
              <p>
                <b>{t('Metrônomo', 'Metronome')}</b> · {t(
                  'Abra o ícone ao lado da reprodução. Siga o pulso da música, marque os ataques das notas ou defina um compasso e andamento independentes. Desative Som para ver só os pulsos.',
                  'Open the metronome beside the playback controls. Follow the beat, click on each note attack or set a separate meter and tempo. Turn off sound for a visual pulse.',
                )}
              </p>
              <p>
                <b>{t('Acompanhar', 'Follow')}</b> · {t(
                  `Toque uma nota por vez, dentro de ${settings.tolerance} cents do alvo. Separe os ataques das notas repetidas. O metrônomo é opcional.`,
                  `Play one note at a time within ${settings.tolerance} cents of the target. Separate repeated notes with distinct attacks. The metronome is optional.`,
                )}
              </p>
              <p>
                <b>{t('Avaliar', 'Assess')}</b> · {t(
                  'Toque após um compasso de contagem. A afinação vale 65% e o ritmo, 35%. Use fones durante a escuta.',
                  'Play after a one-measure count-in. Intonation counts for 65% and rhythm for 35%. Use headphones when the microphone is on.',
                )}
              </p>
              <p>
                <b>{t('Gravar', 'Record')}</b> · {t(
                  'Em Acompanhar ou Avaliar, deixe Gravar marcado para ouvir sua execução ao terminar ou parar. Só a última gravação fica na aba. Baixe o áudio para guardar uma cópia. O Voluta não envia o áudio.',
                  'In Follow or Assess, leave Record checked to listen back when you finish or stop. Only the latest recording stays in this tab. Download it to keep a copy. Voluta never uploads your audio.',
                )}
              </p>
              <p>
                <b>{t('Teclado', 'Keyboard')}</b> · {t(
                  'Espaço inicia ou pausa. As setas trocam a nota e M liga ou desliga o metrônomo.',
                  'Press Space to start or pause, the arrow keys to change notes and M to toggle the metronome.',
                )}
              </p>
              <p>{t(
                'O áudio é analisado neste dispositivo. Suas partituras, preferências e resultados ficam salvos no navegador.',
                'Audio is analyzed on this device. Your scores, preferences and results stay in this browser.',
              )}</p>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
