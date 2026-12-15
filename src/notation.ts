import { barIndexAt, barList, endOf, noteName, octave, stepName, stepOf, total, type Song, type Marking } from './music'

const fifths = [3, 0, 4, 1, 5, 2, 6]
export type Glyph = Marking & {
  at: number
  duration: number
  index: number
  y: number
  label: string
  accidental?: number
  startTie?: boolean
  endTie?: boolean
  gap?: boolean
}
export type Arc = { from: Glyph; to: Glyph; kind: 'tie' | 'slur' }
export const glyphName = (midi: number, key: number, mark: Marking) => {
  if (mark.letter === undefined) return noteName(midi, key)
  const alt = mark.alter ?? 0
  return stepName(mark.letter) + (alt < 0 ? '♭' : '♯').repeat(Math.min(2, Math.abs(alt)))
}

function yFor(midi: number, key: number, mark: Marking) {
  const name = glyphName(midi, key, mark)
  const letter = mark.letter ?? stepOf(name)
  const neutral = mark.letter === undefined ? midi : midi - (mark.alter ?? 0)
  return 87 - (octave(neutral) * 7 + letter - 30) * 5.5
}

// An attack may span several written notes. Keep its practice index for
// playback and pitch matching, but give each printed note a separate glyph.
export function notation(song: Song) {
  const list = barList(song)
  const bars: Glyph[][] = Array.from({ length: list.length }, () => [])
  const keySteps = (song.key < 0 ? [...fifths].reverse() : fifths).slice(0, Math.abs(song.key))
  const arcs: Arc[] = []
  const open = new Map<string, Glyph>()
  const accidentals = new Map<string, number>()
  function add(at: number, duration: number, index: number, mark: Marking, first = true, last = true) {
    const n = song.notes[index]
    const bar = barIndexAt(song, at)
    const row = bars[bar]
    if (!row) return
    if (!n) {
      row.push({ at, duration, index, gap: true, y: 65, label: '' })
      return
    }
    const y = yFor(n.midi, song.key, mark),
      label = glyphName(n.midi, song.key, mark)
    const alt = mark.alter ?? (label.includes('♯') ? 1 : label.includes('♭') ? -1 : 0)
    const step = mark.letter ?? stepOf(label)
    const key = bar + '_' + y,
      prior = accidentals.get(key) ?? (keySteps.includes(step) ? Math.sign(song.key) : 0)
    const accidental = mark.explicit || (first && alt !== prior) ? alt : undefined
    if (first || mark.explicit) accidentals.set(key, alt)
    const glyph: Glyph = {
      ...mark,
      index,
      y,
      label,
      at,
      duration,
      accidental,
      startTie: !last,
      endTie: !first,
    }
    const tieId = 'tie' + index
    if (!first && open.has(tieId)) arcs.push({ from: open.get(tieId)!, to: glyph, kind: 'tie' })
    if (!last) open.set(tieId, glyph)
    else open.delete(tieId)
    for (const id of mark.slurEnd ?? []) {
      if (open.has(id)) arcs.push({ from: open.get(id)!, to: glyph, kind: 'slur' })
      open.delete(id)
    }
    for (const id of mark.slurStart ?? []) open.set(id, glyph)
    row.push(glyph)
  }
  function split(at: number, duration: number, index: number, mark: Marking, first = true, last = true) {
    const end = at + duration
    let firstPiece = first
    while (at < end - 0.005) {
      const boundary = list[barIndexAt(song, at) + 1]?.at ?? Infinity
      const part = Math.min(end, boundary) - at
      add(at, part, index, mark, firstPiece, last && at + part >= end - 0.005)
      firstPiece = false
      at += part
    }
  }
  let cursor = 0
  song.notes.forEach((n, index) => {
    if (n.at - cursor > 0.105) split(cursor, n.at - cursor, -1, {})
    let at = n.at
    const parts = n.tied || [n]
    parts.forEach((item, j) => {
      const duration = Math.min(item.duration, endOf(n) - at)
      split(at, duration, index, item, j === 0, j === parts.length - 1)
      at += duration
    })
    cursor = endOf(n)
  })
  if(total(song)-cursor>.005)split(cursor,total(song)-cursor,-1,{})
  return { bars, arcs }
}
