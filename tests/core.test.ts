import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeMidi } from 'midi-file'
import { detectPitch, Listener, evaluate } from '../src/analysis'
import { fingering, frequency, library, distance, measures, total, type Song } from '../src/music'
import { notation } from '../src/notation'
import { midiDraft } from '../src/import'
import { importMidi, scoreURL } from '../server/musescore'
import { createServer } from 'node:http'

test('Dedilhado coerente da corda Sol até Si6 em todas as preferências', () => {
  for (let note = 55; note <= 95; note++)
    for (let hand = 0; hand <= 7; hand++) {
      const f = fingering(note, 2, hand)
      assert.equal(f.offset + f.string, note)
      assert.ok(f.finger === 0 || f.markers[f.finger - 1] === f.offset)
      assert.ok(f.markers.every((n, i, a) => i === 0 || n > a[i - 1]))
    }
  assert.equal(fingering(66, 2).finger, 2)
  assert.equal(fingering(74, 2, 3).finger, 1)
  assert.equal(fingering(74, 2, 3).string, 69)
  assert.equal(fingering(73, 2, 2).finger, 1)
  assert.equal(distance(12), 164)
  assert.equal(distance(0), 0)
})
test('Ode termina no final do 16º compasso', () => {
  assert.equal(measures(library[0]), 16)
  assert.equal(total(library[0]), 64)
})
test('Afinação com harmônicos em 44,1 e 48 kHz', () => {
  for (const sr of [44100, 48000])
    for (const note of [55, 62, 66, 69, 76, 86, 95]) {
      const hz = frequency(note, 442)
      const buffer = Float32Array.from({ length: 2048 }, (_, i) => {
        const x = (2 * Math.PI * i * hz) / sr
        return 0.19 * Math.sin(x) + 0.34 * Math.sin(2 * x) + 0.08 * Math.sin(3 * x)
      })
      const reading = detectPitch(buffer, sr)
      assert.ok(Math.abs(1200 * Math.log2(reading.hz / hz)) < 5, note + ' ' + reading.hz)
    }
  assert.equal(detectPitch(new Float32Array(2048), 48000).hz, 0)
})
test('Uma nota sustentada não conta como vários ataques', () => {
  const l = new Listener()
  const hits = []
  for (let i = 0; i < 35; i++) {
    const hz = i >= 12 && i < 16 ? 0 : i < 26 ? 440 : 493.88
    const r = l.read(hz, hz ? 0.2 : 0, i * 30, 440)
    if (r.attack) hits.push(r.midi)
  }
  assert.deepEqual(hits, [69, 69, 71])
})
test('Avaliação diferencia afinação, ritmo e silêncio', () => {
  const s = library[0]
  const events = s.notes
    .slice(0, 4)
    .map((n, i) => ({ midi: n.midi, index: i, time: i * 625, delay: 0, cents: 0, bar: 1 }))
  assert.equal(evaluate(s, 96, 0, 3, events).score, 100)
  assert.equal(evaluate(s, 96, 0, 3, []).score, 0)
  assert.ok(
    evaluate(
      s,
      96,
      0,
      3,
      events.map((e) => ({ ...e, cents: 40 })),
    ).intonation < 50,
  )
  // A constant delay (speakers, Bluetooth) is measured and removed.
  const delayed = evaluate(
    s,
    96,
    0,
    3,
    events.map((e) => ({ ...e, time: e.time + 200 })),
  )
  assert.equal(delayed.latency, 200)
  assert.equal(delayed.rhythm, 100)
  // Irregular entries still cost rhythm points.
  assert.ok(
    evaluate(
      s,
      96,
      0,
      3,
      events.map((e, i) => ({ ...e, time: e.time + (i % 2 ? -180 : 230) })),
    ).rhythm < 60,
  )
})
test('Armadura, bequadro, sustenido, bemol, ligadura de expressão e prolongamento', () => {
  const s: Song = {
    ...library[0],
    notes: [
      { midi: 66, duration: 1, at: 0, slurStart: ['a'] },
      { midi: 65, duration: 1, at: 1 },
      { midi: 66, duration: 1, at: 2, slurEnd: ['a'] },
      { midi: 70, at: 3, duration: 2, letter: 6, alter: -1 },
      { midi: 69, at: 6, duration: 1 },
    ],
  }
  const { bars, arcs } = notation(s)
  assert.deepEqual(
    bars[0].map((g) => g.accidental),
    [undefined, 0, 1, -1],
  )
  assert.equal(bars[0][3].label, 'Si♭')
  assert.equal(bars[1][0].endTie, true)
  assert.ok(bars[1][1].gap)
  assert.deepEqual(
    arcs.map((a) => a.kind),
    ['slur', 'tie'],
  )
})
const midi = Buffer.from(
  writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
    tracks: [
      [
        { type: 'trackName', deltaTime: 0, text: 'Violin' },
        { type: 'noteOn', channel: 0, noteNumber: 69, velocity: 100, deltaTime: 0 },
        { type: 'noteOff', channel: 0, noteNumber: 69, velocity: 0, deltaTime: 480 },
        { type: 'endOfTrack', deltaTime: 0 },
      ],
    ],
  }),
)
test('MIDI preserva altura e duração da voz selecionada', () => {
  const score = midiDraft(midi, 'Violin')
  assert.deepEqual(score.tracks[0].notes, [{ midi: 69, at: 0, duration: 1 }])
})
test('Importador aceita somente links de partitura e descarta parâmetros', async () => {
  const url = 'https://musescore.com/user/55767/scores/73663'
  assert.equal(scoreURL(url + '?share=copy#test'), url)
  for (const invalid of [
    'file:///a',
    'https://musescore.com.example.com/user/1/scores/2',
    'https://musescore.com@other.com/scores/1',
    '--input',
    'https://musescore.com/',
    'http://localhost:80',
  ])
    assert.equal(scoreURL(invalid), undefined)
  const server = createServer((req, res) => {
    void importMidi(req, res, async (u) => {
      assert.equal(u, url)
      return { name: 'Violino.mid', data: midi }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const addr = server.address()
    assert.ok(addr && typeof addr !== 'string')
    const response = await fetch('http://127.0.0.1:' + addr.port, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    assert.equal(response.status, 200)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), midi)
  } finally {
    server.close()
  }
})

import { fixedMarks, handPoints } from '../src/music'
import { beatInfo } from '../src/metronome'
test('Quatro fitas em Fá♯ na Mi, Fá♯ e Sol♯ na Ré e Dó♯ na Mi', () => {
  assert.deepEqual(fixedMarks, [2, 4, 6, 9])
  assert.deepEqual(
    [55, 62, 69, 76].map((s) => s + fixedMarks[0]),
    [57, 64, 71, 78],
  )
  assert.equal(62 + fixedMarks[1], 66)
  assert.equal(62 + fixedMarks[2], 68)
  assert.equal(76 + fixedMarks[3], 85)
})
test('A nota permanece idêntica ao mudar a preferência de posição', () => {
  for (let hand = 0; hand <= 7; hand++)
    for (let midi = 55; midi <= 95; midi++) {
      const f = fingering(midi, 2, hand)
      const points = handPoints(f)
      assert.equal(points.find((p) => p.active)?.midi, midi)
      assert.ok(points.every((p) => p.midi === f.string + p.offset))
    }
  for (const n of [67, 69, 71]) {
    assert.deepEqual(
      handPoints(fingering(n, 1, 3)).map((p) => p.midi),
      [62, 67, 69, 71, 72],
    )
    assert.deepEqual(
      handPoints(fingering(n, 2, 3)).map((p) => p.midi),
      [62, 67, 69, 71, 73],
    )
  }
  assert.notEqual(distance(10), distance(11))
})
test('Metrônomo segue a unidade de tempo e a acentuação do compasso', () => {
  assert.equal(beatInfo(3, '3/4', 120).beat, 0)
  assert.equal(beatInfo(3, '4/4', 120).beat, 3)
  assert.equal(beatInfo(0.5, '6/8', 120).ms, 250)
  assert.equal(beatInfo(2.5, '6/8', 120).beat, 5)
  assert.equal(beatInfo(-1, '3/4', 120).beat, 2)
})

import { melodyClock, initialMetro } from '../src/metronome'
import { soloSample } from '../src/audio'
import { existsSync } from 'node:fs'
test('O clique das notas segue subdivisões, silencia nas pausas e une ligaduras', () => {
  const s: Song = {
    ...library[0],
    notes: [
      { midi: 66, at: 0, duration: 0.25 },
      { midi: 67, at: 0.25, duration: 0.5 },
      { midi: 67, at: 1, duration: 2, tied: [{ duration: 1 }, { duration: 1 }] },
      { midi: 69, at: 3, duration: 1 },
    ],
  }
  const clicks: number[] = [],
    durations: number[] = []
  let now = 0
  const tick = melodyClock(
    s,
    (p) => {
      if (!p.rest) durations.push(p.ms)
    },
    (_, wait) => clicks.push(Math.round((now + wait) * 1000)),
  )
  const settings = { ...initialMetro(), enabled: true, notes: true }
  for (let f = 0; f < 400; f++) {
    now = f / 100
    tick(now, 60, settings, 3)
  }
  assert.deepEqual(durations, [250, 500, 2000, 1000])
  assert.deepEqual(clicks, [0, 250, 1000, 3000])
  settings.audible = false
  tick(0, 60, settings, 3)
  assert.equal(clicks.length, 4)
})
test('O banco solo tem amostras para cada corda e respeita a posição', () => {
  for (const lane of [55, 62, 69, 76])
    for (let i = 0; i < 20; i++) {
      const sample = soloSample(lane + i, lane)!
      assert.ok(sample.key.startsWith(lane + '-'))
      assert.ok(Math.abs(sample.base - lane - i) <= 1)
      assert.ok(existsSync('public/solo/' + sample.key + '.mp3'))
    }
  assert.notEqual(soloSample(69, 62)?.key, soloSample(69, 69)?.key)
})
