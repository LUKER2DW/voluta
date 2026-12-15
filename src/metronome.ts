import { sound } from './audio'
import { barIndexAt, barList, endOf, indexAt, isDownbeat, meterLength, type Song } from './music'

export type Pulse = { beat: number; number: number; ms: number; note?: number; rest?: boolean }
export type MetronomeConfig = {
  enabled: boolean
  visual: boolean
  audible: boolean
  volume: number
  linked: boolean
  notes: boolean
  bpm: number
  meter: string
}
export function initialMetro(): MetronomeConfig {
  const initial = {
    enabled: false,
    visual: true,
    audible: true,
    volume: 0.55,
    linked: true,
    notes: false,
    bpm: 96,
    meter: '4/4',
  }
  if (typeof window === 'undefined') return initial
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem('arco.metro') || '{}') }
  } catch {
    return initial
  }
}
export const signatures = [
  '2/4',
  '3/4',
  '4/4',
  '5/4',
  '6/4',
  '7/4',
  '2/2',
  '3/8',
  '6/8',
  '7/8',
  '9/8',
  '12/8',
]
export function beatInfo(quarter: number, meter: string, bpm: number) {
  const [beats, unit] = meter.split('/').map(Number)
  const length = 4 / unit
  const count = Math.floor(quarter / length + 0.00001)
  return { count, beat: ((count % beats) + beats) % beats, ms: (60000 * length) / bpm, beats, length }
}

// A beat grid answers which beat is sounding at a position, counting beats
// across the whole piece so a meter change does not restart the count.
export type Grid = (quarter: number) => { count: number; beat: number; length: number; beats: number; next: number }
const meterGrids = new Map<string, Grid>()
export function meterGrid(meter: string): Grid {
  let grid = meterGrids.get(meter)
  if (!grid)
    meterGrids.set(
      meter,
      (grid = (quarter) => {
        const { count, beat, length, beats } = beatInfo(quarter, meter, 60)
        return { count, beat, length, beats, next: (count + 1) * length }
      }),
    )
  return grid
}
const songGrids = new WeakMap<Song, Grid>()
export function songGrid(song: Song): Grid {
  let grid = songGrids.get(song)
  if (grid) return grid
  const list = barList(song)
  const before: number[] = []
  let sum = 0
  list.forEach((bar, k) => {
    before.push(sum)
    const end = list[k + 1]?.at ?? bar.at + meterLength(bar.meter)
    sum += Math.max(1, Math.ceil((end - bar.at) / (4 / bar.meter[1]) - 0.001))
  })
  grid = (quarter) => {
    if (quarter < list[0].at) return meterGrid(list[0].meter.join('/'))(quarter - list[0].at)
    const k = barIndexAt(song, quarter),
      bar = list[k]
    const length = 4 / bar.meter[1],
      beats = bar.meter[0]
    const end = list[k + 1]?.at ?? bar.at + meterLength(bar.meter)
    const within = Math.floor((quarter - bar.at) / length + 0.00001)
    // A pickup measure ends on the last beats of the meter.
    const missing = k === 0 ? Math.max(0, Math.round((meterLength(bar.meter) - (end - bar.at)) / length)) : 0
    return {
      count: before[k] + within,
      beat: (within + missing) % beats,
      length,
      beats,
      next: Math.min(bar.at + (within + 1) * length, end),
    }
  }
  songGrids.set(song, grid)
  return grid
}

// The visible beat and the audio click use the same musical position.
// Schedule audio slightly ahead, without advancing the visual pulse early.
export function metronomeClock(send: (pulse: Pulse) => void) {
  let last = -Infinity,
    scheduled = -Infinity,
    number = 0,
    current: Grid | undefined
  return (quarter: number, grid: Grid, bpm: number, audible: boolean, volume: number, until = Infinity) => {
    const info = grid(quarter)
    if (grid !== current || info.count < last) {
      last = scheduled = -Infinity
      current = grid
    }
    const next = info.next
    const wait = ((next - quarter) * 60) / bpm
    if (last !== info.count) {
      send({ beat: info.beat, number: ++number, ms: (info.length * 60000) / bpm })
      if (scheduled < info.count && audible && ((quarter - (next - info.length)) * 60) / bpm < 0.095) {
        sound.click(info.beat === 0, 0, volume)
      }
      last = scheduled = info.count
    }
    if (audible && next < until && wait < 0.065 && scheduled < info.count + 1) {
      sound.click(grid(next + 0.0001).beat === 0, Math.max(0, wait), volume)
      scheduled = info.count + 1
    }
  }
}

// Follow actual note onsets. A tie is a single attack, and a rest is silent.
export function melodyClock(
  song: Song,
  send: (pulse: Pulse) => void,
  click = (strong: boolean, delay: number, volume: number) => sound.click(strong, delay, volume),
) {
  const grid = songGrid(song)
  let last = -1,
    scheduled = -1,
    position = -Infinity,
    number = 0,
    silent = false
  return (at: number, bpm: number, m: MetronomeConfig, limit: number, waitForPlayer = false) => {
    if (at < position - 0.0001) {
      last = scheduled = -1
      silent = false
    }
    position = at
    const i = indexAt(song, at)
    const n = song.notes[i]
    const rest = at < n.at - 0.0001 || at >= endOf(n) - 0.0001
    if (last !== i || rest !== silent) {
      last = i
      silent = rest
      send({
        beat: grid(at).beat,
        ms: (n.duration * 60000) / bpm,
        number: ++number,
        note: i,
        rest,
      })
    }
    const horizon = waitForPlayer ? at + 0.0001 : at + (0.065 * bpm) / 60
    for (let j = Math.max(i, scheduled + 1); j <= limit && song.notes[j].at <= horizon; j++) {
      const item = song.notes[j]
      const delay = ((item.at - at) * 60) / bpm
      if (m.audible && delay > -0.1 && endOf(item) > at)
        click(isDownbeat(song, item.at), Math.max(0, delay), m.volume)
      scheduled = j
    }
  }
}
