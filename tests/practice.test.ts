import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeMidi } from 'midi-file'
import { Listener, Follower, evaluate, type Reading } from '../src/analysis'
import { barIndexAt, barStart, frequency, isDownbeat, library, measures, scoreMs, type Song } from '../src/music'
import { songGrid } from '../src/metronome'
import { midiDraft } from '../src/import'
import { reconstructedXML } from '../src/printing'

const frame = 1000 / 60
function play(steps: { midi: number; rms?: number; clarity?: number }[]) {
  const l = new Listener()
  const hits: number[] = []
  steps.forEach((s, i) => {
    const r = l.read(s.midi ? frequency(s.midi) : 0, s.rms ?? 0.2, i * frame, 440, s.clarity ?? 0.95)
    if (r.attack) hits.push(r.midi)
  })
  return hits
}
const hold = (midi: number, frames: number, extra = {}) => Array.from({ length: frames }, () => ({ midi, ...extra }))

test('Duas notas iguais seguidas: a troca de arco gera um novo ataque, sem silêncio', () => {
  // A deep dip between strokes.
  assert.deepEqual(play([...hold(69, 25), ...hold(69, 3, { rms: 0.11, clarity: 0.7 }), ...hold(69, 25)]), [69, 69])
  // A shallow dip with the scratch of the bow change.
  assert.deepEqual(play([...hold(69, 25), ...hold(69, 2, { rms: 0.16, clarity: 0.6 }), ...hold(69, 25)]), [69, 69])
  // The same shallow dip without the scratch is just the bow, not a new note.
  assert.deepEqual(play([...hold(69, 25), ...hold(69, 2, { rms: 0.16 }), ...hold(69, 25)]), [69])
})

test('Vibrato e variações de volume não criam ataques falsos', () => {
  const l = new Listener()
  const hits: number[] = []
  for (let i = 0; i < 120; i++) {
    const t = i * frame,
      phase = (2 * Math.PI * 5.5 * t) / 1000
    const hz = 440 * 2 ** ((0.25 * Math.sin(phase)) / 12)
    const r = l.read(hz, 0.2 * (1 + 0.12 * Math.sin(phase + 1)), t, 440, 0.93)
    if (r.attack) hits.push(r.midi)
  }
  assert.deepEqual(hits, [69])
  // A note hovering 45 cents sharp does not flicker into the next semitone.
  assert.deepEqual(
    play(Array.from({ length: 40 }, (_, i) => ({ midi: 69 + (i % 2 ? 0.55 : 0.45) }))),
    [69],
  )
})

test('Passagem rápida: semicolcheias a 150 BPM, com nota repetida', () => {
  const notes = [69, 71, 73, 74, 74, 76, 78, 76]
  const steps = notes.flatMap((midi, k) =>
    // 100 ms per note; the repeated note starts with a short bow change.
    hold(midi, 6).map((s, j) => (k === 4 && j < 2 ? { ...s, rms: 0.1, clarity: 0.6 } : s)),
  )
  assert.deepEqual(play(steps), notes)
})

test('Acompanhar aceita afinação próxima, pula nota perdida e exige novo arco na repetição', () => {
  const notes = [69, 69, 71, 72, 74].map((midi, at) => ({ midi, at, duration: 1 }))
  const f = new Follower(50)
  const hear = (value: number, index: number, onset = false) =>
    f.hear({ hz: 1, rms: 0.2, midi: Math.round(value), cents: 0, attack: false, value, onset } as Reading, notes, index, 4)
  assert.equal(hear(68.6, 0), -1)
  assert.equal(hear(68.6, 0), 0)
  for (let i = 0; i < 6; i++) assert.equal(hear(69, 1), -1)
  assert.equal(hear(69, 1, true), -1)
  assert.equal(hear(69, 1), 1)
  // B was missed; C is on the page right after it.
  assert.equal(hear(72, 2), -1)
  assert.equal(hear(72, 2), 3)
  // An octave error of the detector still counts as the written note.
  assert.equal(hear(62, 4), -1)
  assert.equal(hear(62, 4), 4)
  // Out of tune beyond the tolerance waits.
  const strict = new Follower(30)
  for (let i = 0; i < 4; i++)
    assert.equal(strict.hear({ hz: 1, rms: 0.2, midi: 69, cents: -40, attack: false, value: 68.6 }, notes, 0, 4), -1)
})

test('Avaliação alinha a sequência: uma nota perdida não desloca as seguintes', () => {
  const s = library[0]
  const events = s.notes
    .slice(0, 4)
    .map((n, i) => ({ midi: n.midi, index: i, time: i * 625, delay: 0, cents: 0, bar: 1 }))
  const result = evaluate(s, 96, 0, 3, events.filter((_, i) => i !== 1))
  assert.equal(result.intonation, 75)
  assert.equal(result.rhythm, 75)
  const wrong = evaluate(s, 96, 0, 3, events.map((e, i) => (i === 2 ? { ...e, midi: e.midi - 3 } : e)))
  assert.ok(wrong.advice.some((a) => a.includes('outra altura')))
  // The median of the sampled pitch, not the attack transient.
  const sampled = evaluate(s, 96, 0, 3, events.map((e) => ({ ...e, cents: 45, samples: [45, 3, 2, 1, 2] })))
  assert.equal(sampled.intonation, 100)
})

const changing: Song = {
  ...library[0],
  bars: [
    { at: 0, meter: [4, 4] },
    { at: 4, meter: [3, 4] },
    { at: 7, meter: [4, 4] },
  ],
  tempos: [
    { at: 0, bpm: 96 },
    { at: 7, bpm: 120 },
  ],
  notes: [
    { midi: 69, at: 0, duration: 4 },
    { midi: 71, at: 4, duration: 3 },
    { midi: 72, at: 7, duration: 4 },
  ],
}
test('Compassos que mudam de fórmula e andamentos escritos', () => {
  assert.equal(measures(changing), 3)
  assert.equal(barIndexAt(changing, 6.5), 1)
  assert.equal(barStart(changing, 3), 7)
  assert.ok(isDownbeat(changing, 7) && !isDownbeat(changing, 8))
  const grid = songGrid(changing)
  assert.deepEqual([grid(4).beat, grid(6).beat, grid(7).beat], [0, 2, 0])
  assert.equal(grid(7).count, 7)
  assert.equal(grid(6.5).next, 7)
  // 7 quarters at 96 BPM, then 1 quarter at 120 BPM.
  assert.equal(Math.round(scoreMs(changing, 96, 8)), Math.round(7 * 625 + 500))
})

test('MIDI com mudança de fórmula e de andamento', () => {
  const at = (beats: number) => beats * 480
  const bytes = writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
    tracks: [
      [
        { type: 'timeSignature', deltaTime: 0, numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
        { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: 500000 },
        { type: 'noteOn', channel: 0, noteNumber: 69, velocity: 90, deltaTime: 0 },
        { type: 'noteOff', channel: 0, noteNumber: 69, velocity: 0, deltaTime: at(4) },
        { type: 'timeSignature', deltaTime: 0, numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 },
        { type: 'noteOn', channel: 0, noteNumber: 71, velocity: 90, deltaTime: 0 },
        { type: 'noteOff', channel: 0, noteNumber: 71, velocity: 0, deltaTime: at(3) },
        { type: 'timeSignature', deltaTime: 0, numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
        { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: 750000 },
        { type: 'noteOn', channel: 0, noteNumber: 72, velocity: 90, deltaTime: 0 },
        { type: 'noteOff', channel: 0, noteNumber: 72, velocity: 0, deltaTime: at(4) },
        { type: 'endOfTrack', deltaTime: 0 },
      ],
    ],
  })
  const draft = midiDraft(Uint8Array.from(bytes), 'Mudanças')
  assert.deepEqual(draft.bars, [
    { at: 0, meter: [4, 4] },
    { at: 4, meter: [3, 4] },
    { at: 7, meter: [4, 4] },
  ])
  assert.deepEqual(draft.tempos, [
    { at: 0, bpm: 120 },
    { at: 7, bpm: 80 },
  ])
})

test('Partitura reconstruída do MIDI: compassos completos, ligaduras, quiálteras e fórmulas', () => {
  const song: Song = {
    ...changing,
    notes: [
      { midi: 69, at: 0, duration: 1.25 },
      { midi: 71, at: 1.25, duration: 0.75 },
      { midi: 72, at: 2, duration: 1 / 3 },
      { midi: 74, at: 2 + 1 / 3, duration: 1 / 3 },
      { midi: 76, at: 2 + 2 / 3, duration: 1 / 3 },
      { midi: 77, at: 3, duration: 1 },
      { midi: 71, at: 4, duration: 3 },
      { midi: 72, at: 7, duration: 4 },
    ],
  }
  const xml = reconstructedXML(song)
  const bars = xml.split('<measure ').slice(1)
  assert.deepEqual(
    bars.map((m) => [...m.matchAll(/<duration>(\d+)<\/duration>/g)].reduce((t, d) => t + Number(d[1]), 0)),
    [1920, 1440, 1920],
  )
  assert.ok(bars[0].includes('<tie type="start"/>'))
  assert.equal(bars[0].match(/<actual-notes>3<\/actual-notes>/g)?.length, 3)
  assert.ok(bars[1].includes('<beats>3</beats>') && bars[2].includes('<beats>4</beats>'))
  assert.ok(bars[2].includes('<per-minute>120</per-minute>'))
})
