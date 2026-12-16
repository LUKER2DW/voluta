import { t, isEnglish } from './i18n'
import { baseUrl } from './site'
export type Marking = {
  letter?: number
  alter?: number
  explicit?: boolean
  caution?: boolean
  slurStart?: string[]
  slurEnd?: string[]
  slurred?: boolean
  articulation?: string
  written?: number
  dots?: number
  beam?: string
}
export type Note = Marking & {
  midi: number
  at: number
  duration: number
  tied?: (Marking & { duration: number })[]
}
export type Track = {label:string; notes:Note[]; events?:Note[]; program?:number; sourcePart?:number; end?:number}
export type Song = {
  tracks?:Track[]
  part?:number
  levels?:number[]
  length?:number
  format?:string
  transpose?:number
  id: string
  name: string
  composer: string
  bpm: number
  key: number
  minor?: boolean
  meter: [number, number]
  notes: Note[]
  cover?: string
  imported?: boolean
  info?: string
  original?: boolean
  sourceUrl?: string
  /** Measure onsets in quarter notes with their meter, when the score has a pickup or changes meter. */
  bars?: Bar[]
  /** Quarter-note tempo marks, in score order. */
  tempos?: { at: number; bpm: number }[]
  /** Key signature changes after the first one. */
  keys?: { at: number; key: number }[]
  /** Timeline revision of an imported song. */
  timeline?: number
}
export type Bar = { at: number; meter: [number, number] }
export const strings = [55, 62, 69, 76]
// Four strips across the fingerboard. The reference pitch defines a
// physical distance from the nut, independent of the key or hand position.
export const fixedMarks = [
  { string: 76, midi: 78 }, // E string, F#5
  { string: 62, midi: 66 }, // D string, F#4
  { string: 62, midi: 68 }, // D string, G#4
  { string: 76, midi: 85 }, // E string, C#6
].map(({ string, midi }) => midi - string)
export function handPoints(f: Fingering) {
  return [0, ...f.markers].map((offset, finger) => ({
    offset,
    finger,
    midi: f.string + offset,
    active: finger === f.finger,
  }))
}
const fingers = ['Solta', 'Indicador', 'Médio', 'Anelar', 'Mínimo']
const englishFingers = ['Open', 'Index', 'Middle', 'Ring', 'Little']
export const fingerName = (index: number) => (isEnglish() ? englishFingers : fingers)[index]
// Note names follow the reader's preference: solfège (Dó, Ré) or letters (C, D).
const latin = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'],
  letter = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
let letters = false
export const setNoteLetters = (value: boolean) => {
  letters = value
}
export const stepName = (step: number) => (letters ? letter : latin)[step]
/** Letter index (0 = C) of a written name in either convention. */
export const stepOf = (name: string) => {
  const bare = name.replace(/[♭♯]/g, '')
  const i = latin.indexOf(bare)
  return i >= 0 ? i : letter.indexOf(bare)
}
const sharpSteps = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6],
  flatSteps = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6]
const sharpMarks = ['', '♯', '', '♯', '', '', '♯', '', '♯', '', '♯', ''],
  flatMarks = ['', '♭', '', '♭', '', '', '♭', '', '♭', '', '♭', '']
export const noteName = (midi: number, key = 0) => {
  const pc = ((midi % 12) + 12) % 12
  return key < 0 ? stepName(flatSteps[pc]) + flatMarks[pc] : stepName(sharpSteps[pc]) + sharpMarks[pc]
}
export const octave = (midi: number) => Math.floor(midi / 12) - 1
export const fullName = (midi: number, key = 0) => noteName(midi, key) + octave(midi)
export const frequency = (midi: number, reference = 440) => reference * 2 ** ((midi - 69) / 12)
export const pitchMidi = (hz: number, reference = 440) => 69 + 12 * Math.log2(hz / reference)
export const distance = (semitones: number, scale = 328) => scale * (1 - 2 ** (-semitones / 12))
export const keyName = (song: Song) =>
  noteName((song.key * 7 + 120 + (song.minor ? 9 : 0)) % 12, song.key) + (song.minor ? t(' menor', ' minor') : t(' maior', ' major'))
export const meterLength = (meter: [number, number]) => (meter[0] * 4) / meter[1]
/** Length of the opening measure. Use the bar functions below for positions. */
export const barLength = (song: Song) => meterLength(song.meter)
export const endOf = (n: Note) => n.at + n.duration
export const total = (song: Song) => Math.max(song.length??0,endOf(song.notes[song.notes.length - 1]))

// Every measure of the piece, including pickups and meter changes.
const barCache = new WeakMap<Song, Bar[]>()
export function barList(song: Song): Bar[] {
  let list = barCache.get(song)
  if (list) return list
  if (song.bars?.length) {
    list = song.bars
    const last = list.at(-1)!
    let at = last.at + meterLength(last.meter)
    if (at < total(song) - 0.001) list = [...list]
    while (at < total(song) - 0.001) {
      list.push({ at, meter: last.meter })
      at += meterLength(last.meter)
    }
  } else {
    const length = barLength(song)
    const count = Math.max(1, Math.ceil((total(song) - 0.0001) / length))
    list = Array.from({ length: count }, (_, i) => ({ at: i * length, meter: song.meter }))
  }
  barCache.set(song, list)
  return list
}
/** Zero-based measure sounding at a position. */
export function barIndexAt(song: Song, beat: number) {
  const list = barList(song)
  let lo = 0,
    hi = list.length
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (list[mid].at <= beat + 0.0001) lo = mid
    else hi = mid
  }
  return lo
}
/** One-based measure of a note. */
export const barAt = (song: Song, index: number) => barIndexAt(song, song.notes[index].at) + 1
export const measures = (song: Song) => barList(song).length
/** Start of a one-based measure. */
export const barStart = (song: Song, n: number) => {
  const list = barList(song)
  return list[clamp(n - 1, 0, list.length - 1)].at
}
/** End of a one-based measure. */
export const barEnd = (song: Song, n: number) => {
  const list = barList(song)
  const k = clamp(n - 1, 0, list.length - 1)
  return list[k + 1]?.at ?? Math.max(total(song), list[k].at + meterLength(list[k].meter))
}
export const meterAt = (song: Song, beat: number) => barList(song)[barIndexAt(song, beat)].meter
export const isDownbeat = (song: Song, beat: number) => Math.abs(barList(song)[barIndexAt(song, beat)].at - beat) < 0.0005
/** Written tempo at a position, as a ratio of the opening tempo. */
export function tempoRatio(song: Song, beat: number) {
  let bpm = song.bpm
  for (const t of song.tempos ?? []) {
    if (t.at > beat + 0.0001) break
    bpm = t.bpm
  }
  return bpm / song.bpm
}
/** Milliseconds from the start to a position, with the written tempo changes, at a chosen base tempo. */
export function scoreMs(song: Song, bpm: number, beat: number) {
  let ms = 0,
    at = 0,
    ratio = 1
  for (const t of song.tempos ?? []) {
    if (t.at >= beat) break
    if (t.at > at) {
      ms += ((t.at - at) * 60000) / (bpm * ratio)
      at = t.at
    }
    ratio = t.bpm / song.bpm
  }
  return ms + ((beat - at) * 60000) / (bpm * ratio)
}
export function keyAt(song: Song, beat: number) {
  let key = song.key
  for (const k of song.keys ?? []) {
    if (k.at > beat + 0.0001) break
    key = k.key
  }
  return key
}
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export function clock(seconds: number) {
  const s = Math.floor(seconds)
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
export function indexAt(song: Song, beat: number) {
  let lo = 0,
    hi = song.notes.length
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (song.notes[mid].at <= beat + 1e-6) lo = mid
    else hi = mid
  }
  return lo
}

// Semitone ranges relative to an open string. Adjacent fingers may share a
// pitch in different hand frames. Pick the spelling in the current key.
const frames = [
  [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
  ],
  [
    [3, 4],
    [5, 6],
    [7, 8],
    [9, 10],
  ],
  [
    [5, 6],
    [7, 8],
    [8, 9],
    [10, 11, 12],
  ],
  [
    [7, 8],
    [9, 10],
    [10, 11, 12],
    [12, 13, 14],
  ],
  [
    [8, 9],
    [10, 11],
    [12, 13],
    [14, 15],
  ],
  [
    [10, 11],
    [12, 13],
    [14, 15],
    [16, 17],
  ],
  [
    [12, 13],
    [14, 15],
    [16, 17],
    [17, 18, 19],
  ],
]
export type Fingering = {
  string: number
  finger: number
  position: number
  offset: number
  markers: number[]
}
export function options(midi: number, key: number): Fingering[] {
  const result: Fingering[] = []
  const inScale = (value: number) => [0, 2, 4, 5, 7, 9, 11].includes((value - key * 7 + 120) % 12)
  for (const string of strings) {
    const offset = midi - string
    if (offset < 0 || offset > 19) continue
    frames.forEach((frame, i) => {
      const candidates = frame.map((group, j) => (group.includes(offset) ? j : -1)).filter((j) => j >= 0)
      const sharp = noteName(midi, key).includes('♯')
      const slot = (sharp ? candidates[0] : candidates.at(-1)) ?? -1
      if (slot === -1 && offset !== 0) return
      const markers = frame.map((group, j) => {
        if (j === slot) return offset
        const values = group.filter((v) => inScale(string + v))
        return values[0] ?? group[0]
      })
      // Keep neighboring fingers on separate pitches, even for accidentals.
      for (let j = slot - 1; j >= 0; j--) markers[j] = Math.min(markers[j], markers[j + 1] - 1)
      for (let j = Math.max(1, slot + 1); j < 4; j++) markers[j] = Math.max(markers[j], markers[j - 1] + 1)
      result.push({ string, finger: slot + 1, offset, position: i + 1, markers })
    })
  }
  return result
}
export function fingering(midi: number, key: number, preferred = 0) {
  const choices = options(midi, key)
  function cost(f: Fingering) {
    return (
      (preferred ? Math.abs(f.position - preferred) : f.position - 1) * 10 +
      (f.finger === 0 ? (preferred > 1 ? 6 : 0) : f.finger) +
      (f.offset === 8 && f.position === 1 ? 2 : 0)
    )
  }
  return choices.sort((a, b) => cost(a) - cost(b))[0]
}

function tune(
  id: string,
  name: string,
  composer: string,
  bpm: number,
  key: number,
  melody: string,
  beats = 4,
  cover?: string,
): Song {
  let at = 0
  const notes = melody
    .trim()
    .split(/\s+/)
    .flatMap((token) => {
      const [midi, duration = 1] = token.split('/').map(Number)
      const note = { midi, duration, at }
      at += duration
      return midi ? [note] : []
    })
  return { id, name, composer, bpm, key, notes, meter: [beats, 4], cover }
}
const joy = `66 66 67 69   69 67 66 64   62 62 64 66   66/1.5 64/0.5 64/2
  66 66 67 69   69 67 66 64   62 62 64 66   64/1.5 62/0.5 62/2`
const star = '62 62 69 69 71 71 69/2 67 67 66 66 64 64 62/2'
const down = '69 69 67 67 66 66 64/2'
export const library: Song[] = [
  tune(
    'joy',
    'Ode à Alegria',
    'Ludwig van Beethoven',
    96,
    2,
    joy +
      ` 64 64 66 62   64 66/0.5 67/0.5 66 62   64 66/0.5 67/0.5 66 64   62 64 57/2
    66 66 67 69   69 67 66 64   62 62 64 66   64/1.5 62/0.5 62/2`,
    4,
    baseUrl + 'beethoven.jpg',
  ),
  tune(
    'star',
    'Brilha, Brilha, Estrelinha',
    'Melodia tradicional francesa',
    84,
    2,
    [star, down, down, star].join(' '),
  ),
  tune(
    'bach',
    'Minueto em Sol maior',
    'Christian Petzold',
    92,
    1,
    `74 67/0.5 69/0.5 71/0.5 72/0.5 74 67 67 76 72/0.5 74/0.5 76/0.5 78/0.5 79 67 67
    72 74/0.5 72/0.5 71/0.5 69/0.5 71 72/0.5 71/0.5 69/0.5 67/0.5 66 67/0.5 69/0.5 71/0.5 67/0.5 69/3
    74 67/0.5 69/0.5 71/0.5 72/0.5 74 67 67 76 72/0.5 74/0.5 76/0.5 78/0.5 79 67 67
    72 74/0.5 72/0.5 71/0.5 69/0.5 71 72/0.5 71/0.5 69/0.5 67/0.5 69 71/0.5 69/0.5 67/0.5 66/0.5 67/3`,
    3,
  ),
  tune(
    'canon',
    'Cânone em Ré',
    'Johann Pachelbel',
    72,
    2,
    `78/2 76/2 74/2 73/2 71/2 69/2 71/2 73/2
    74/2 73/2 71/2 69/2 67/2 66/2 67/2 64/2
    62 66 69 67 66 62 66 64 62 59 62 69 67 71 69 67 66 62 64 73 74 78 81 69 71 67 69 66 62 74 74/2`,
  ),
  tune(
    'd-scale',
    'Escala de Ré maior',
    'Uma oitava',
    60,
    2,
    '62 64 66 67 69 71 73 74/2 73 71 69 67 66 64 62/2',
  ),
  tune(
    'g-scale',
    'Escala de Sol maior',
    'Duas oitavas',
    72,
    1,
    '55 57 59 60 62 64 66 67 69 71 72 74 76 78 79/2 78 76 74 72 71 69 67 66 64 62 60 59 57 55/2',
  ),
  tune(
    'shift',
    'Mudanças de posição',
    'Estudo na corda Mi',
    68,
    2,
    '78 79 81 83 79 81 83 85 81 83 85 86 86 85 83 81 85 83 81 79 83 81 79 78',
  ),
]

// A short round with staggered entrances to practice reading one line
// while the other two continue through its rests.
const round = tune('round','Frei João','Cânone tradicional',88,2,
  '62 64 66 62 62 64 66 62 66 67 69/2 66 67 69/2 69/0.5 71/0.5 69/0.5 67/0.5 66 62 69/0.5 71/0.5 69/0.5 67/0.5 66 62 62 57 62/2 62 57 62/2')
const entries=[0,8,16].map((delay,i)=>({
  label:'Violino '+(i+1),program:40,notes:round.notes.map(n=>({...n,at:n.at+delay}))
}))
library.splice(1,0,{...round,tracks:entries,levels:[1,0,0],part:1,notes:entries[1].notes,info:'Violino 2',length:48})

// Keep the identity, notes, selected part and mix when changing presentation.
// Titles and credits supplied by the player stay in their original language.
export function trackLabel(label: string) {
  return label
    .replace(/^(Violino|Violin)(?=\s|$)/i, t('Violino', 'Violin'))
    .replace(/^(Violoncelo|Violoncello|Cello)(?=\s|$)/i, t('Violoncelo', 'Cello'))
    .replace(/^(Faixa|Track) (?=\d+)/, t('Faixa ', 'Track '))
    .replace(/ · (canal|channel) (?=\d+$)/, t(' · canal ', ' · channel '))
    .replace(/^(Melodia|Melody)$/, t('Melodia', 'Melody'))
}

export function localizeSong(song: Song): Song {
  const source = song.imported ? undefined : library.find((item) => item.id === song.id)
  let name = song.name
  let composer = source?.composer ?? song.composer
  if (source) {
    const key = keyName(song)
    switch (source.id) {
      case 'joy': name = t(source.name, 'Ode to Joy'); break
      case 'round':
        name = t(source.name, 'Brother John')
        composer = t(source.composer, 'Traditional round')
        break
      case 'star':
        name = t(source.name, 'Twinkle, Twinkle, Little Star')
        composer = t(source.composer, 'Traditional French melody')
        break
      case 'bach': name = t('Minueto em ', 'Minuet in ') + key; break
      case 'canon': name = t('Cânone em ', 'Canon in ') + noteName(62); break
      case 'd-scale':
      case 'g-scale':
        name = t('Escala de ' + key, key + ' scale')
        composer = source.id === 'd-scale' ? t('Uma oitava', 'One octave') : t('Duas oitavas', 'Two octaves')
        break
      case 'shift':
        name = t(source.name, 'Position shifts')
        composer = t('Estudo na corda ' + noteName(76), noteName(76) + ' string study')
        break
    }
  } else if (composer === 'Arquivo MIDI' || composer === 'MIDI file') {
    composer = t('Arquivo MIDI', 'MIDI file')
  } else if (composer === 'Partitura importada' || composer === 'Imported score') {
    composer = t('Partitura importada', 'Imported score')
  }
  const tracks = song.tracks?.map((track) => ({ ...track, label: trackLabel(track.label) }))
  const info = song.info && trackLabel(song.info)
  return { ...song, name, composer, tracks, info }
}
