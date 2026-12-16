import { t } from './i18n'
import { voicesFor, dueNotes, isRest } from './ensemble'
import { useEffect, useRef, useState } from 'react'
import { sound, emptyReading } from './audio'
import { evaluate, Follower, type Attempt, type Result, type Reading } from './analysis'
import {
  barAt,
  barEnd,
  barStart,
  clamp,
  indexAt,
  meterAt,
  meterLength,
  scoreMs,
  tempoRatio,
  total,
  fingering,
  type Song,
} from './music'
import type { Loop } from './Score'
import {
  initialMetro,
  meterGrid,
  metronomeClock,
  melodyClock,
  songGrid,
  type MetronomeConfig,
  type Pulse,
} from './metronome'

export type Mode = 'study' | 'follow' | 'assess'
export function usePractice(song: Song, onResult: (result: Result) => void, prefer: number, tolerance = 50) {
  const [mode, setMode] = useState<Mode>('study')
  const [index, setIndex] = useState(0)
  const [beat, setBeat] = useState(0)
  const [bpm, setBpm] = useState(song.bpm)
  const [loop, setLoop] = useState<Loop | null>(null)
  const [metro, setMetro] = useState(initialMetro)
  const [solo, setSolo] = useState(false)
  const [pulse, setPulse] = useState<Pulse>({ beat: 0, number: 0, ms: 625 })
  const [status, setStatus] = useState<'idle' | 'preparing' | 'playing'>('idle')
  const [count, setCount] = useState(0)
  const [reading, setReading] = useState(emptyReading)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const clock = useRef({ frame: 0, serial: 0, metro, bpm: song.bpm, preview: 0, prefer, tolerance })
  const c = clock.current
  c.tolerance = tolerance
  useEffect(() => {
    c.prefer = prefer
    if (status === 'playing' && mode === 'study') {
      const midis = [...new Set(song.notes.map((n) => n.midi))]
      void sound.prepare(
        midis,
        midis.map((n) => fingering(n, song.key, prefer).string),
      )
    }
  }, [prefer, status, mode, c, song])
  const playing = status === 'playing'
  const configure = (change: Partial<MetronomeConfig>) => {
    const next = { ...c.metro, ...change }
    if (change.notes) next.linked = true
    if (change.linked === false) next.notes = false
    if (next.audible && next.volume === 0) next.volume = 0.55
    if (!next.visual && !next.audible) {
      if (change.visual === false) next.audible = true
      else next.visual = true
    }
    c.metro = next
    setMetro(next)
    if (!next.enabled && solo) stop()
    try {
      localStorage.setItem('arco.metro', JSON.stringify(next))
    } catch {
      /* private browsing */
    }
  }
  const setMetronome = (enabled: boolean) => configure({ enabled })
  const position = Math.min(beat, total(song) - 0.001)
  const meter = metro.linked ? meterAt(song, position).join('/') : metro.meter
  const metroBpm = metro.linked ? Math.round(bpm * tempoRatio(song, position)) : metro.bpm
  function tempo(v: number) {
    c.bpm = clamp(Math.round(v), 30, 220)
    setBpm(c.bpm)
  }
  function stop() {
    c.serial++
    c.preview++
    cancelAnimationFrame(c.frame)
    sound.stop()
    sound.closeMic()
    setSolo(false)
    setPulse({ beat: 0, number: 0, ms: 0 })
    setReading(emptyReading)
    setStatus('idle')
    setCount(0)
    setMessage('')
  }
  function toggleSolo() {
    stop()
    if (solo) return
    setMetronome(true)
    setSolo(true)
    sound.unlock()
    const id = c.serial,
      tick = metronomeClock(setPulse)
    const notes = melodyClock(song, setPulse)
    const { last } = range(loop)
    const origin = loop ? barStart(song, loop.first) : 0
    const finish = loop ? Math.min(barEnd(song, loop.last), total(song)) : total(song)
    let previous = performance.now(),
      linked = origin,
      free = 0
    function run(now: number) {
      if (id !== c.serial) return
      const m = c.metro,
        elapsed = Math.max(0, now - previous)
      previous = now
      if (m.linked) {
        linked += (elapsed * c.bpm * tempoRatio(song, linked)) / 60000
        if (linked >= finish) linked = origin + ((linked - origin) % (finish - origin))
        const speed = c.bpm * tempoRatio(song, linked)
        if (m.notes) notes(linked, speed, m, last)
        else tick(linked, songGrid(song), speed, m.audible, m.volume)
      } else {
        free += (elapsed * m.bpm) / 60000
        tick(free, meterGrid(m.meter), m.bpm, m.audible, m.volume)
      }
      c.frame = requestAnimationFrame(run)
    }
    run(previous)
  }
  useEffect(
    () => () => {
      c.serial++
      cancelAnimationFrame(c.frame)
      sound.stop()
      sound.closeMic()
    },
    [c],
  )
  const range = (limits: Loop | null) => {
    const first = limits ? song.notes.findIndex((_, i) => barAt(song, i) >= limits.first) : 0
    const last = limits
      ? song.notes.findLastIndex((_, i) => barAt(song, i) <= limits.last)
      : song.notes.length - 1
    return { first, last }
  }
  function chooseLoop(value: Loop | null, source = song) {
    stop()
    setLoop(value)
    if (value) {
      const i = source.notes.findIndex((_, i) => barAt(source, i) >= value.first)
      setIndex(i)
      setBeat(barStart(source, value.first))
    }
  }
  function chooseMode(value: Mode) {
    if (value === mode) return
    stop()
    setError('')
    setMode(value)
    if (value === 'follow') setBeat(song.notes[index].at)
    if (value === 'assess') {
      const { first } = range(loop)
      setIndex(first)
      setBeat(loop ? barStart(song, loop.first) : 0)
    }
  }
  async function hear(midi: number, string = fingering(midi, song.key, c.prefer).string) {
    if (status !== 'idle') stop()
    const id = ++c.preview
    sound.stop()
    await sound.prepare([midi], [string])
    if (id === c.preview) sound.play(midi, 1.35, 0, false, undefined, string)
  }
  function seekBeat(value: number) {
    const pos = clamp(value, 0, total(song))
    if (mode === 'follow') {
      seek(indexAt(song, pos), false)
      return
    }
    const next = loop && pos >= barStart(song, loop.first) && pos < barEnd(song, loop.last) ? loop : null
    if (!next) setLoop(null)
    const idx = indexAt(song, pos)
    stop()
    setBeat(pos)
    setIndex(idx)
    if (playing && mode === 'study') void begin(idx, next, pos)
  }
  function seek(value: number, preview = true) {
    const i = clamp(value, 0, song.notes.length - 1)
    const { first, last } = range(loop)
    const leave = i < first || i > last
    if (leave) setLoop(null)
    stop()
    setIndex(i)
    setBeat(song.notes[i].at)
    if (playing && mode === 'study') void begin(i, leave ? null : loop, song.notes[i].at)
    else if (preview && mode === 'study') void hear(song.notes[i].midi)
  }
  function reset(next: Song) {
    stop()
    setIndex(0)
    setBeat(0)
    setLoop(null)
    tempo(next.bpm)
    setError('')
  }
  function changePart(next: Song, position: number) {
    stop()
    const nextIndex = indexAt(next, position)
    setIndex(nextIndex)
    setBeat(mode === 'follow' ? next.notes[nextIndex].at : position)
    if (loop && !next.notes.some((_, i) => barAt(next, i) >= loop.first && barAt(next, i) <= loop.last))
      setLoop(null)
    setError('')
  }
  async function begin(start = index, limits = loop, from = beat) {
    stop()
    const id = c.serial
    setError('')
    setStatus('preparing')
    const { first, last } = range(limits)
    const assess = mode === 'assess',
      follow = mode === 'follow'
    const beginning = limits ? barStart(song, limits.first) : 0
    const finish = limits ? Math.min(barEnd(song, limits.last), total(song)) : total(song)
    let i = assess || from >= finish || start > last || start < first ? first : start
    const origin = follow ? song.notes[i].at : assess || from >= finish || from < beginning ? beginning : from
    const opening = meterAt(song, origin)
    const step = 4 / opening[1]
    let voices = voicesFor(song, mode, origin)
    let position = origin,
      previous = 0,
      lastUI = 0,
      startTime = Infinity,
      independent = 0
    const tick = metronomeClock(setPulse)
    const noteTick = melodyClock(song, setPulse)
    const follower = new Follower(c.tolerance)
    const attempts: Attempt[] = []
    let current: Attempt | undefined
    setIndex(i)
    setBeat(origin)
    function listen(r: Reading, now: number) {
      if (c.serial !== id || startTime === Infinity) return
      setReading(r)
      if (follow) {
        const k = follower.hear(r, song.notes, i, last)
        if (k < 0) return
        if (k >= last && !limits) {
          stop()
          setBeat(finish)
          setMessage(t('Trecho concluído! Todas as notas foram reconhecidas.', 'Passage complete! All notes were recognized.'))
          return
        }
        i = k >= last ? first : k + 1
        setIndex(i)
        setBeat(song.notes[i].at)
        return
      }
      if (!assess) return
      const start = r.start ?? now
      if (r.attack) {
        const time = scoreMs(song, bpm, origin) + start - startTime - 25
        current = undefined
        if (time >= scoreMs(song, bpm, origin) - 250) {
          current = { time, index: i, bar: barAt(song, i), midi: r.midi, cents: r.cents, delay: 0, samples: [r.cents] }
          attempts.push(current)
        }
      } else if (current?.samples && r.midi === current.midi && now - start < 260 && current.samples.length < 14)
        current.samples.push(r.cents)
    }
    try {
      if (voices.length) {
        await sound.prepareParts(voices, song.key, song.part ?? 0, c.prefer)
        if (c.serial !== id) return
      }
      if (assess || follow) {
        const ok = await sound.listen(listen, () => {
          stop()
          setError(t('O microfone foi desconectado. Verifique a entrada e tente novamente.', 'Microphone disconnected. Check your input device and try again.'))
        })
        if (!ok) return
      }
    } catch (e) {
      if (c.serial === id) {
        stop()
        setError((e as Error).message)
      }
      return
    }
    if (c.serial !== id) return
    if (assess) setCount(opening[0])
    setStatus('playing')
    const lead = assess ? meterLength(opening) : 0
    // Count in at the written tempo of the first measure.
    const entry = (assess ? bpm : c.bpm) * tempoRatio(song, origin)
    position = origin - lead
    startTime = performance.now() + (lead * 60000) / entry
    previous = performance.now()
    function frame(now: number) {
      if (c.serial !== id) return
      const base = assess ? bpm : c.bpm
      const speed = position < origin ? entry : base * tempoRatio(song, position)
      const elapsed = Math.max(0, now - previous)
      position += (elapsed * speed) / 60000
      if (position >= origin) independent += (elapsed * c.metro.bpm) / 60000
      previous = now
      const before = position < origin
      if (assess) setCount(before ? Math.ceil((origin - position) / step) : 0)
      if (!follow && position >= finish) {
        if (!assess && limits) {
          position = beginning + ((position - finish) % (finish - beginning))
          i = first
          setIndex(i)
          setBeat(position)
          voices = voicesFor(song, mode, beginning)
          independent = 0
        } else {
          stop()
          setIndex(last)
          setBeat(finish)
          if (assess) onResult(evaluate(song, bpm, first, last, attempts))
          return
        }
      }
      const m = c.metro
      if (before && assess)
        tick(position - origin, meterGrid(opening.join('/')), entry, m.audible, m.volume, 0)
      else if (m.enabled && m.notes) noteTick(follow ? song.notes[i].at : position, speed, m, last, follow)
      else if (m.enabled)
        tick(
          m.linked ? position : independent,
          m.linked ? songGrid(song) : meterGrid(m.meter),
          m.linked ? speed : m.bpm,
          m.audible,
          m.volume,
        )
      if (!follow && !before) {
        const at = indexAt(song, position)
        if (i !== at) {
          i = at
          setIndex(i)
        }
        if (now - lastUI >= 30) {
          setBeat(position)
          lastUI = now
        }
        const headroom = 1 / Math.sqrt(Math.max(1, voices.length))
        for (const event of dueNotes(voices, position, finish, speed, song, c.prefer)) {
          const { midi, lane, level, when, duration, program, phrase } = event
          if (lane) sound.play(midi, duration, when, false, phrase, lane, level * headroom)
          else sound.playInstrument(program, midi, duration, when, level * headroom)
        }
      }
      c.frame = requestAnimationFrame(frame)
    }
    c.frame = requestAnimationFrame(frame)
  }
  return {
    mode,
    index,
    beat,
    bpm,
    loop,
    metronome: metro.enabled,
    metro,
    pulse,
    configure,
    solo,
    toggleSolo,
    meter,
    metroBpm,
    playing,
    status,
    count,
    reading,
    message,
    error,
    setError,
    tempo,
    setMetronome,
    stop,
    chooseLoop,
    chooseMode,
    hear,
    seek,
    seekBeat,
    resting: mode !== 'follow' && beat < total(song) && isRest(song, beat),
    reset,
    changePart,
    toggle: () => (status === 'idle' ? void begin() : stop()),
  }
}
export type Practice = ReturnType<typeof usePractice>
