import { t } from './i18n'
import { barAt, clamp, fullName, pitchMidi, scoreMs, type Note, type Song } from './music'

export type Reading = {
  hz: number
  rms: number
  midi: number
  cents: number
  attack: boolean
  /** Continuous pitch on the MIDI scale, 0 when unpitched. */
  value?: number
  /** Periodicity confidence, 0 to 1. */
  clarity?: number
  /** A new bow stroke started on this frame, even on the same pitch. */
  onset?: boolean
  /** When the reported note began, on the caller's clock. */
  start?: number
}

// Below this level the input is treated as silence.
export const GATE = 0.0035

// YIN cumulative mean normalized difference over the newest samples (the
// analyser returns the oldest sample first). A fixed comparison window for
// every delay keeps low strings from being favored.
export function detectPitch(buffer: Float32Array, rate: number) {
  const max = Math.min(Math.floor(buffer.length / 2), Math.ceil(rate / 165))
  const min = Math.max(2, Math.floor(rate / 2400))
  const window = Math.min(buffer.length - max, Math.ceil(rate * 0.02))
  const offset = buffer.length - window - max
  let power = 0
  for (let i = buffer.length - window; i < buffer.length; i++) power += buffer[i] * buffer[i]
  const rms = Math.sqrt(power / window)
  if (rms < GATE) return { rms, hz: 0, clarity: 0 }
  const d = new Float32Array(max + 2)
  let sum = 0,
    best = 0
  const dips: number[] = []
  const found = (lag: number) => {
    const a = d[lag - 1],
      b = d[lag],
      c = d[lag + 1]
    const curve = a + c - 2 * b
    const correction = curve > 0 ? (0.5 * (a - c)) / curve : 0
    return { rms, hz: rate / (lag + correction), clarity: clamp(1 - b, 0, 1) }
  }
  for (let lag = 1; lag <= max; lag++) {
    let diff = 0
    for (let i = 0; i < window; i++) {
      const delta = buffer[offset + i] - buffer[offset + i + lag]
      diff += delta * delta
    }
    sum += diff
    d[lag] = sum > 0 ? (diff * lag) / sum : 1
    const mid = lag - 1
    if (mid >= min && d[mid - 1] > d[mid] && d[lag] >= d[mid]) {
      if (d[mid] < 0.14) return found(mid)
      dips.push(mid)
      if (!best || d[mid] < d[best]) best = mid
    }
  }
  // A noisy room or a scratchy attack: accept a weaker dip, but take the
  // earliest one close to the deepest so the octave below is not chosen.
  if (best && d[best] < 0.33) return found(dips.find((lag) => d[lag] <= d[best] + 0.06) ?? best)
  return { rms, hz: 0, clarity: 0 }
}

// Turns pitch frames into note events. A note is reported once it is stable
// for a few milliseconds. The same pitch is reported again only after a new
// stroke: a short silence, a clear dip in level, or a noisy bow change.
export class Listener {
  private note = 0
  private since = -Infinity
  private sent = false
  private prev = 0
  private fresh = true
  private peak = 0
  private valley = Infinity
  private unclear = false
  private lastOnset = -Infinity
  private quietSince = 0
  private voicedAt = -Infinity
  read(hz: number, rms: number, now: number, ref: number, clarity = 1): Reading {
    const value = hz ? pitchMidi(hz, ref) : 0
    let onset = false
    if (rms < GATE) {
      if (!this.quietSince) this.quietSince = now
      if (now - this.quietSince >= 40) {
        this.fresh = true
        this.peak = 0
        this.valley = Infinity
      }
    } else {
      if (this.quietSince && now - this.quietSince >= 40) onset = true
      this.quietSince = 0
      if (!value || clarity < 0.8) this.unclear = true
      if (!onset && this.valley < Infinity && now - this.lastOnset >= 70) {
        const rise = rms / this.valley
        // Detached strokes dip deeply. A bow change on the same pitch dips
        // less, but loses periodicity for a moment. Vibrato does neither.
        onset =
          (this.valley <= this.peak * 0.62 && rise >= 1.3) ||
          (this.unclear && this.valley <= this.peak * 0.86 && rise >= 1.15 && !!value && clarity >= 0.8)
      }
      if (onset) {
        this.peak = rms
        this.valley = rms
        this.unclear = false
        this.lastOnset = now
        this.fresh = true
        this.since = now
        this.sent = false
      } else {
        this.peak = Math.max(rms, this.peak * 0.985)
        if (rms >= this.peak * 0.9 && value && clarity >= 0.8) {
          this.valley = rms
          this.unclear = false
        } else this.valley = Math.min(this.valley, rms)
      }
    }
    if (value) {
      this.voicedAt = now
      // Hysteresis: vibrato or a note played 40 cents off does not flicker
      // between two semitones.
      if (!this.note || Math.abs(value - this.note) >= 0.62) {
        this.note = Math.round(value)
        this.since = now
        this.sent = false
      }
    } else if (now - this.voicedAt > 90) this.note = 0
    const midi = value ? this.note : 0
    const attack = !!midi && !this.sent && now - this.since >= 28 && (midi !== this.prev || this.fresh)
    if (attack) {
      this.sent = true
      this.prev = midi
      this.fresh = false
    }
    return {
      hz,
      rms,
      midi,
      cents: midi ? Math.round((value - midi) * 100) : 0,
      attack,
      value,
      clarity,
      onset,
      start: this.since,
    }
  }
}

// Cents between a played pitch and a written note, forgiving the octave
// errors of pitch detection.
export function centsFrom(value: number, midi: number) {
  let best = (value - midi) * 100
  for (const octave of [-12, 12]) {
    const c = (value - midi - octave) * 100
    if (Math.abs(c) < Math.abs(best)) best = c
  }
  return best
}

// Follow mode: wait for the written note, at the player's own pace. Accept it
// within the tolerance once two frames agree. A note the detector missed can
// be skipped when the player is already on one of the next two. A repeated
// pitch needs a new stroke, so a sustained note never advances twice.
export class Follower {
  private candidate = -1
  private count = 0
  private fresh = true
  private held = 0
  constructor(public tolerance = 50) {}
  hear(r: Reading, notes: Note[], index: number, last: number) {
    if (r.onset || r.rms < GATE) this.fresh = true
    if (!r.value) {
      this.candidate = -1
      this.count = 0
      return -1
    }
    let match = -1
    for (let k = index; k <= Math.min(last, index + 2); k++) {
      if (k > index && notes[k].midi === notes[k - 1].midi) break
      if (notes[k].midi === this.held && !this.fresh) continue
      if (Math.abs(centsFrom(r.value, notes[k].midi)) <= this.tolerance) {
        match = k
        break
      }
    }
    if (match !== this.candidate) {
      this.candidate = match
      this.count = 0
    }
    if (match < 0 || ++this.count < 2) return -1
    this.held = notes[match].midi
    this.fresh = false
    this.candidate = -1
    this.count = 0
    return match
  }
}

export type Attempt = {
  time: number
  index: number
  midi: number
  cents: number
  delay: number
  bar: number
  /** Pitch, in cents from `midi`, sampled over the first part of the note. */
  samples?: number[]
}
type Feedback = {
  missed: number
  wrong: number
  sharp: number
  flat: number
  early: number
  late: number
  note?: number
  key: number
}

export type Result = {
  feedback?: Feedback
  part?: number
  id: string
  songId: string
  name: string
  date: number
  bpm: number
  score: number
  intonation: number
  rhythm: number
  correct: number
  count: number
  advice: string[]
  worst: number
  first: number
  last: number
  latency?: number
}

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0
}

// Align the detected entries with the written notes as two sequences, so a
// missed or extra note does not shift every match after it. A constant delay
// (speakers, Bluetooth, microphone) is measured and removed first.
export function evaluate(song: Song, bpm: number, first: number, last: number, events: Attempt[]): Result {
  const beat = 60000 / bpm
  const notes = song.notes.slice(first, last + 1)
  const played = [...events]
    .sort((a, b) => a.time - b.time)
    .map((e) => ({ time: e.time, value: e.midi + (e.samples?.length ? median(e.samples) : e.cents) / 100 }))
  const due = (n: Note) => scoreMs(song, bpm, n.at)
  const reach = Math.max(300, beat * 0.9)
  const guesses: number[] = []
  for (const n of notes) {
    let best = Infinity
    for (const p of played) {
      const delay = p.time - due(n)
      if (Math.abs(delay) <= Math.min(reach, 420) && Math.abs(centsFrom(p.value, n.midi)) <= 60 && Math.abs(delay) < Math.abs(best))
        best = delay
    }
    if (best !== Infinity) guesses.push(best)
  }
  const latency = guesses.length >= 3 ? Math.round(clamp(median(guesses), -120, 250)) : 0
  const N = notes.length,
    M = played.length
  const miss = 1,
    extra = 0.3
  const cost = new Float32Array((N + 1) * (M + 1))
  const step = new Uint8Array((N + 1) * (M + 1))
  const at = (i: number, j: number) => i * (M + 1) + j
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= M; j++) {
      if (!i && !j) continue
      let value = Infinity,
        move = 0
      if (i && cost[at(i - 1, j)] + miss < value) {
        value = cost[at(i - 1, j)] + miss
        move = 1
      }
      if (j && cost[at(i, j - 1)] + extra < value) {
        value = cost[at(i, j - 1)] + extra
        move = 2
      }
      if (i && j) {
        const deviation = Math.abs(played[j - 1].time - latency - due(notes[i - 1]))
        if (deviation <= reach) {
          const cents = Math.abs(centsFrom(played[j - 1].value, notes[i - 1].midi))
          const pitch = cents <= 75 ? cents / 75 : 1
          const c = cost[at(i - 1, j - 1)] + 0.6 * pitch + 0.4 * Math.min(1, deviation / reach)
          if (c < value) {
            value = c
            move = 3
          }
        }
      }
      cost[at(i, j)] = value
      step[at(i, j)] = move
    }
  const matched = new Map<number, number>()
  for (let i = N, j = M; i || j; ) {
    const move = step[at(i, j)]
    if (move === 3) matched.set(i - 1, j - 1)
    if (move !== 2) i--
    if (move !== 1) j--
  }
  let intonation = 0,
    rhythm = 0,
    correct = 0,
    sharp = 0,
    flat = 0,
    early = 0,
    late = 0,
    missed = 0,
    wrong = 0
  const penalties = new Map<number, number>()
  const mistakes = new Map<number, number>()
  notes.forEach((n, k) => {
    const i = first + k,
      bar = barAt(song, i)
    const j = matched.get(k)
    let pitch = 0,
      timing = 0
    if (j !== undefined) {
      const delay = played[j].time - latency - due(n)
      const cents = centsFrom(played[j].value, n.midi)
      timing = clamp(1 - (Math.abs(delay) - 70) / Math.max(160, beat * 0.45), 0, 1)
      if (Math.abs(cents) > 75) wrong++
      else {
        pitch = clamp(1 - (Math.abs(cents) - 12) / 52, 0, 1)
        if (cents > 15) sharp++
        if (cents < -15) flat++
        if (Math.abs(cents) <= 25) correct++
      }
      if (delay < -110) early++
      if (delay > 110) late++
    } else missed++
    if (pitch < 0.75) mistakes.set(n.midi, (mistakes.get(n.midi) ?? 0) + 1)
    penalties.set(bar, (penalties.get(bar) ?? 0) + 2 - pitch - timing)
    intonation += pitch
    rhythm += timing
  })
  const count = N
  intonation = Math.round((100 * intonation) / count)
  rhythm = Math.round((100 * rhythm) / count)
  const worst = [...penalties].sort((a, b) => b[1] - a[1])[0][0]
  const note = [...mistakes].sort((a, b) => b[1] - a[1])[0]?.[0]
  const feedback = { missed, wrong, sharp, flat, early, late, note, key: song.key }
  return {
    id: crypto.randomUUID(),
    songId: song.id,
    part: song.part,
    name: song.tracks?.length && song.tracks.length > 1 ? song.name + ' · ' + song.info : song.name,
    date: Date.now(),
    bpm,
    score: Math.round(0.65 * intonation + 0.35 * rhythm),
    intonation,
    rhythm,
    correct,
    count,
    feedback,
    advice: practiceAdvice(feedback, count, worst, bpm, latency),
    worst,
    first,
    last,
    latency,
  }
}

// Keep the measurements so previous takes can be read in either language.
export function practiceAdvice(data: Feedback, count: number, worst: number, bpm: number, latency = 0) {
  const { missed, wrong, sharp, flat, early, late, note, key } = data
  if (missed === count)
    return [t(
      'Nenhuma entrada coincidiu com a partitura. Confira o microfone no afinador e toque uma nota de cada vez.',
      'No attacks matched the score. Check the microphone in the tuner and play one note at a time.',
    )]

  const advice: string[] = []
  if (missed) {
    const slower = Math.max(30, Math.round(bpm * 0.75))
    advice.push(t(
      `Não reconheci ${missed} de ${count} notas. Isole o compasso ${worst} e repita a ${slower} BPM.`,
      `Missed ${missed} of ${count} notes. Loop measure ${worst} at ${slower} BPM.`,
    ))
  }
  if (wrong)
    advice.push(t(
      `${wrong} ${wrong > 1 ? 'notas soaram' : 'nota soou'} em outra altura. Confira os dedos indicados no violino.`,
      `${wrong} ${wrong === 1 ? 'note was' : 'notes were'} off pitch. Check the fingering on the violin.`,
    ))
  if (sharp + flat)
    advice.push(sharp > flat
      ? t('As notas tenderam ao agudo. Nas notas presas, aproxime o dedo um pouco da pestana.',
          'You tended to play sharp. On stopped notes, move your finger a little closer to the nut.')
      : t('As notas tenderam ao grave. Nas notas presas, deslize o dedo um pouco em direção ao cavalete.',
          'You tended to play flat. On stopped notes, move your finger a little closer to the bridge.'))
  if (note) {
    const pitch = fullName(note, key)
    advice.push(t(
      `Pratique ${pitch} no afinador até manter a indicação no centro.`,
      `Practice ${pitch} with the tuner until the indicator stays centered.`,
    ))
  }
  if (late + early)
    advice.push(late >= early
      ? t('Algumas entradas atrasaram. Prepare o próximo dedo antes do clique.',
          'Some notes started late. Prepare your next finger before the click.')
      : t('Algumas entradas se adiantaram. Espere o clique para iniciar o movimento do arco.',
          'Some notes started early. Wait for the click to start your bow stroke.'))
  if (!advice.length)
    advice.push(t('Ótima precisão. Experimente subir 5 BPM e manter a mesma regularidade.',
      'Great accuracy. Try going up 5 BPM and keeping the same steady pulse.'))
  if (Math.abs(latency) >= 90)
    advice.push(t(
      `Descontei um atraso constante de ${Math.abs(latency)} ms entre o clique e o seu som. Fones Bluetooth costumam causar isso.`,
      `Adjusted for a consistent ${Math.abs(latency)} ms delay between the click and your playing. Bluetooth headphones can cause this.`,
    ))
  return advice
}
