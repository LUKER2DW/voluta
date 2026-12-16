import { t as tr } from './i18n'
import { onPages } from './site'
import { parseMidi } from 'midi-file'
import { loadEngraver } from './webmscore'
import { unzipSync, strFromU8 } from 'fflate'
import { clamp, meterLength, type Bar, type Song, type Note, type Marking, type Track } from './music'
import {numberedTracks} from './ensemble'

export type Draft = Pick<Song, 'name' | 'composer' | 'meter' | 'key' | 'minor' | 'bpm' | 'bars' | 'tempos' | 'keys' | 'timeline'> & { tracks: Track[], converted?:File }

// Keep the timeline only when it differs from a constant meter from beat 0.
function timeline(draft: Draft, bars: Bar[], tempos: Map<number, number>, keys: Map<number, number>) {
  const valid = bars.filter((b) => b && b.meter[0] > 0 && [1, 2, 4, 8, 16, 32].includes(b.meter[1]))
  if (valid.length) draft.meter = valid[0].meter
  const regular = valid.every((b, i) => b.meter.join('/') === draft.meter.join('/') && Math.abs(b.at - i * meterLength(draft.meter)) < 0.001)
  draft.bars = regular ? undefined : valid
  const list = [...tempos].filter(([, bpm]) => bpm >= 20 && bpm <= 400).sort((a, b) => a[0] - b[0]).map(([at, bpm]) => ({ at, bpm }))
  if (list.length && list[0].at < 0.001) draft.bpm = list[0].bpm
  draft.tempos = list.some((t) => Math.abs(t.bpm - draft.bpm) > 0.5) ? list : undefined
  let key = draft.key
  const changes = [...keys].sort((a, b) => a[0] - b[0]).filter(([at, k]) => at > 0.001 && k !== key && ((key = k), true))
  draft.keys = changes.length ? changes.map(([at, k]) => ({ at, key: k })) : undefined
  draft.timeline = 2
}
function clean(draft: Draft) {
  draft.tracks = draft.tracks
    .filter((t) => t.notes.length)
    .map((t) => {
      const notes: Note[] = []
      for (const n of t.notes.sort((a, b) => a.at - b.at || b.midi - a.midi)) {
        if (
          !Number.isFinite(n.at + n.duration + n.midi) ||
          !Number.isInteger(n.midi) ||
          n.at < 0 ||
          n.duration <= 0 ||
          n.at > 16000
        )
          throw Error(tr('A partitura contém notas ou tempos inválidos.', 'This score contains invalid notes or timing.'))
        const prev = notes.at(-1)
        if (prev && n.at - prev.at < 0.04) continue
        if (prev&&prev.at+prev.duration>n.at)notes[notes.length-1]={...prev,duration:n.at-prev.at}
        notes.push(n)
      }
      return { ...t, notes, events:notes.length!==t.notes.length||notes.some((n,i)=>n!==t.notes[i])?t.notes.map(({at,midi,duration})=>({at,midi,duration})):undefined }
    })
  if (!draft.tracks.length) throw Error(tr('Não encontrei notas melódicas neste arquivo.', 'No melodic notes were found in this file.'))
  if (!Number.isFinite(draft.bpm + draft.key) || !Number.isInteger(draft.key))
    throw Error(tr('Andamento ou tonalidade inválidos.', 'Invalid tempo or key signature.'))
  draft.bpm = clamp(Math.round(draft.bpm), 30, 220)
  draft.key = clamp(draft.key, -7, 7)
  if (
    ![1, 2, 4, 8, 16].includes(draft.meter[1]) ||
    draft.meter[0] < 1 ||
    draft.meter[0] > 32 ||
    !Number.isInteger(draft.meter[0])
  )
    throw Error(tr('Fórmula de compasso incompatível.', 'Unsupported time signature.'))
  draft.tracks=numberedTracks(draft.tracks)
  return draft
}
export function midiDraft(bytes: Uint8Array, name: string): Draft {
  const data = parseMidi(bytes)
  const ppq = data.header.ticksPerBeat
  if (!ppq) throw Error(tr('Exporte como MIDI em pulsos por semínima ou como MusicXML.', 'Export as MIDI with ticks per quarter note or as MusicXML.'))
  const draft: Draft = { name, composer: tr('Arquivo MIDI', 'MIDI file'), bpm: 100, key: 0, meter: [4, 4], tracks: [] }
  let tempo = false,
    signature = false,
    end = 0
  const meters = new Map<number, [number, number]>(),
    tempos = new Map<number, number>(),
    keys = new Map<number, number>()
  data.tracks.forEach((events, index) => {
    let time = 0,
      label = tr('Faixa ', 'Track ') + (index + 1)
    const channels = new Map<number, Note[]>(),
      held = new Map<number, Note>()
    const programs = new Map<number,number>()
    for (const e of events) {
      time += e.deltaTime
      const at = time / ppq
      if(e.type==='programChange'&&!programs.has(e.channel))programs.set(e.channel,e.programNumber)
      if (e.type === 'trackName' && e.text.trim()) {
        const raw = e.text.replace(/\0/g, '').trim()
        try {
          label =
            new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))) ||
            label
        } catch {
          label = raw || label
        }
      }
      const mark = Math.round(at * 1000) / 1000
      if (e.type === 'setTempo') {
        if (!tempo) draft.bpm = 60000000 / e.microsecondsPerBeat
        tempo = true
        if (!tempos.has(mark)) tempos.set(mark, 60000000 / e.microsecondsPerBeat)
      }
      if (e.type === 'keySignature') {
        if (!signature) {
          draft.key = e.key
          draft.minor = e.scale === 1
        }
        signature = true
        if (!keys.has(mark)) keys.set(mark, e.key)
      }
      if (e.type === 'timeSignature' && !meters.has(mark)) meters.set(mark, [e.numerator, e.denominator])
      if ((e.type === 'noteOn' || e.type === 'noteOff') && e.channel !== 9) {
        const key = e.noteNumber + e.channel * 128
        if (e.type === 'noteOn' && e.velocity > 0) {
          const note = { midi: e.noteNumber, at, duration: 1 }
          if (!channels.has(e.channel)) channels.set(e.channel, [])
          channels.get(e.channel)!.push(note)
          held.set(key, note)
        } else {
          const n = held.get(key)
          if (n) n.duration = Math.max(0.025, at - n.at)
          held.delete(key)
        }
      }
    }
    for (const [channel, notes] of channels)
      draft.tracks.push({ label: label + (channels.size > 1 ? tr(' · canal ', ' · channel ') + (channel + 1) : ''), notes,program:programs.get(channel),sourcePart:index,end:time/ppq })
    for (const notes of channels.values()) for (const n of notes) end = Math.max(end, n.at + n.duration)
  })
  // Measures follow the time signature events, which normally fall on barlines.
  const changes = [...meters].sort((a, b) => a[0] - b[0])
  const bars: Bar[] = []
  let meter: [number, number] = changes[0]?.[0] < 0.001 ? changes[0][1] : [4, 4]
  for (let at = 0, next = 0; at < end - 0.001 && bars.length < 20000; ) {
    while (next < changes.length && changes[next][0] <= at + 0.001) meter = changes[next++][1]
    bars.push({ at, meter })
    const length = meterLength(meter)
    at = next < changes.length && changes[next][0] < at + length - 0.001 ? changes[next][0] : at + length
  }
  timeline(draft, bars, tempos, keys)
  return clean(draft)
}

function documentFrom(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror'))
    throw Error(tr('XML ilegível. Exporte a partitura em MusicXML e tente de novo.', 'Cannot read this XML. Export the score as MusicXML and try again.'))
  return doc
}
export function xmlDraft(xml: string, name: string): Draft {
  const doc = documentFrom(xml)
  if (doc.documentElement.localName !== 'score-partwise')
    throw Error(tr('Use MusicXML organizado por partes (score-partwise).', 'Use partwise MusicXML (score-partwise).'))
  const read = (el: Document | Element, selector: string) =>
    el.querySelector(selector)?.textContent?.trim() || ''
  const draft: Draft = {
    name: read(doc, 'work-title') || read(doc, 'movement-title') || name,
    composer: read(doc, 'creator[type="composer"]') || tr('Partitura importada', 'Imported score'),
    key: Number(read(doc, 'key fifths')),
    minor: read(doc, 'key mode') === 'minor',
    meter: [Number(read(doc, 'time beats') || 4), Number(read(doc, 'time beat-type') || 4)],
    bpm: Number(doc.querySelector('sound[tempo]')?.getAttribute('tempo') || read(doc, 'per-minute') || 96),
    tracks: [],
  }
  const labels = new Map(
    Array.from(doc.querySelectorAll('score-part')).map((el) => [el.id, read(el, 'part-name')]),
  )
  const parts=Array.from(doc.querySelectorAll('part'))
  const starts:number[]=[0]
  const bars: Bar[] = []
  const tempos = new Map<number, number>(),
    keys = new Map<number, number>()
  const units: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }
  for (const [sourcePart,part] of parts.entries()) {
    const label = labels.get(part.id) || part.id || tr('Melodia', 'Melody')
    const gm=Number(read(doc.querySelectorAll('score-part')[sourcePart]??part,'midi-program'))
    let divisions = 1,
      time = 0,
      meter: [number, number] = [...draft.meter]
    const voices = new Map<string, Note[]>()
    const ties = new Map<string, Note>()
    const slurs = new Set<string>()
    for (const [measure,m] of Array.from(part.querySelectorAll('measure')).entries()) {
      time=starts[measure]??time
      let at = time,
        previous = time,
        end = time
      for (const e of m.children) {
        if (e.localName === 'attributes') {
          divisions = Number(read(e, 'divisions') || divisions)
          const beats = Number(read(e, 'time beats')),
            type = Number(read(e, 'time beat-type'))
          if (beats > 0 && type > 0) meter = [beats, type]
          const fifths = read(e, 'key fifths')
          if (fifths && sourcePart === 0) keys.set(Math.round(at * 1000) / 1000, Number(fifths))
        }
        if (e.localName === 'direction' || e.localName === 'sound') {
          const sound = e.localName === 'sound' ? e : e.querySelector('sound[tempo]')
          let bpm = Number(sound?.getAttribute('tempo'))
          const mark = e.querySelector('metronome')
          if (!bpm && mark) {
            const unit = units[read(mark, 'beat-unit')] ?? 1
            bpm = Number(read(mark, 'per-minute')) * unit * (mark.querySelector('beat-unit-dot') ? 1.5 : 1)
          }
          const key = Math.round(at * 1000) / 1000
          if (bpm > 0 && !tempos.has(key)) tempos.set(key, bpm)
        }
        const duration = Number(read(e, 'duration')) / divisions
        if (e.localName === 'backup') at -= duration
        if (e.localName === 'forward') at += duration
        if (e.localName !== 'note' || e.querySelector('grace')) continue
        if (!e.querySelector('chord')) {
          previous = at
          at += duration
        }
        end = Math.max(end, at)
        const p = e.querySelector('pitch')
        if (!p || !duration) continue
        const voice = read(e, 'voice') || '1'
        if (!voices.has(voice)) voices.set(voice, [])
        const letter = 'CDEFGAB'.indexOf(read(p, 'step')),
          alter = Number(read(p, 'alter'))
        const midi = (Number(read(p, 'octave')) + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][letter] + alter
        const id = voice + '-' + midi
        const tied = e.querySelector('tie[type="stop"],tied[type="stop"]') && ties.get(id)
        const links = (type: string) =>
          Array.from(
            e.querySelectorAll('slur[type="' + type + '"]'),
            (s) => voice + ':' + (s.getAttribute('number') || '1'),
          )
        const slurStart = links('start'),
          slurEnd = links('stop')
        const written: Record<string, number> = {
          whole: 4,
          half: 2,
          quarter: 1,
          eighth: 0.5,
          '16th': 0.25,
          '32nd': 0.125,
          '64th': 0.0625,
        }
        const mark:Marking = {
          letter,
          alter,
          explicit: e.querySelector('accidental')?true:undefined,
          caution: e.querySelector('accidental[parentheses="yes"]')?true:undefined,
          written: written[read(e, 'type')],
          dots: e.querySelectorAll('dot').length||undefined,
          beam: read(e, 'beam')||undefined,
          articulation: e.querySelector('articulations > *,fermata')?.localName,
          slurred: [...slurs].some((k) => k.startsWith(voice + ':'))||undefined,
          slurStart:slurStart.length?slurStart:undefined,
          slurEnd:slurEnd.length?slurEnd:undefined,
        }
        slurEnd.forEach((s) => slurs.delete(s))
        slurStart.forEach((s) => slurs.add(s))
        const n: Note = tied || { midi, at: previous, duration, ...mark }
        if (tied) {
          tied.tied ??= [{ ...tied }]
          tied.tied.push({ ...mark, duration })
          tied.duration += duration
        } else voices.get(voice)!.push(n)
        if (e.querySelector('tie[type="start"],tied[type="start"]')) ties.set(id, n)
        else ties.delete(id)
      }
      if (sourcePart === 0) bars[measure] = { at: time, meter }
      time = Math.max(end,at,time+(m.getAttribute('implicit')==='yes'?0:meterLength(meter)))
      starts[measure+1]??=time
    }
    const notes=[...voices.values()].flat()
    if(notes.length)draft.tracks.push({label,notes,program:gm>0?gm-1:undefined,sourcePart,end:time})
  }
  timeline(draft, bars, tempos, keys)
  return clean(draft)
}

function unpack(bytes: Uint8Array) {
  let expanded = 0
  return unzipSync(bytes, {
    filter: (entry) => {
      expanded += entry.originalSize
      if (expanded > 32 * 1024 * 1024)
        throw Error(tr('Arquivo compactado muito grande. Exporte só a parte de violino.', 'This archive is too large. Export just the violin part.'))
      return /\.(musicxml|xml|mscx)$/i.test(entry.name)
    },
  })
}
export async function convertMuseScore(bytes: Uint8Array, extension: 'mscx' | 'mscz') {
  const xml=extension==='mscz'?Object.entries(unpack(bytes)).find(([path])=>/^[^/]+\.mscx$/i.test(path))?.[1]:bytes
  if(!xml)throw Error(tr('Arquivo MuseScore incompleto.', 'Incomplete MuseScore file.'))
  const header=new TextDecoder().decode(xml.subarray(0,512))
  if(!onPages && /<museScore\s+version=["'][4-9]\./.test(header)){
    const res=await fetch('/api/convert',{method:'POST',headers:{'Content-Type':'application/x-musescore','X-Arco-Convert':'musicxml'},body:new Uint8Array(bytes),signal:AbortSignal.timeout(49000)})
    if(!res.ok)throw Error(tr('A conversão requer o MuseScore Studio 4 local.', 'Conversion requires a local installation of MuseScore Studio 4.'))
    return res.text()
  }
  const WebMscore = await loadEngraver()
  // Without layout, webmscore can export MusicXML metadata with no measures.
  const score = await WebMscore.load(extension, bytes)
  try {
    return await score.saveXml()
  } finally {
    score.destroy(false)
  }
}

function mxlText(bytes: Uint8Array) {
  const parts = unpack(bytes)
  const meta = parts['META-INF/container.xml']
  const filePath =
    meta && documentFrom(strFromU8(meta)).querySelector('rootfile')?.getAttribute('full-path')
  const path = filePath || Object.keys(parts).find((s) => !s.startsWith('META-INF/'))
  if (!path || !parts[path]) throw Error(tr('Partitura ausente no MXL.', 'No score found in this MXL file.'))
  return strFromU8(parts[path])
}

// The engraved notation of a stored score file, as MusicXML text.
export async function sourceXml(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase()
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (ext === 'musicxml' || ext === 'xml') return strFromU8(bytes)
  if (ext === 'mxl') return mxlText(bytes)
  if (ext === 'mscz' || ext === 'mscx') return convertMuseScore(bytes, ext)
  throw Error(tr('Este arquivo não guarda a notação impressa.', 'This file does not contain printed notation.'))
}

export async function importScore(file: File): Promise<Draft> {
  if (file.size > 8 * 1024 * 1024) throw Error(tr('Escolha um arquivo de até 8 MB.', 'Choose a file up to 8 MB.'))
  const name = file.name.replace(/\.[^.]*$/, '')
  const ext = file.name.split('.').pop()?.toLowerCase()
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (ext === 'mid' || ext === 'midi') return midiDraft(bytes, name)
  if (ext === 'musicxml' || ext === 'xml') return xmlDraft(strFromU8(bytes), name)
  if (ext === 'mxl') return xmlDraft(mxlText(bytes), name)
  if (ext === 'mscx' || ext === 'mscz') {
    let timeout = 0
    try {
      const xml = await Promise.race([
        convertMuseScore(bytes, ext),
        new Promise<never>((_, reject) => {
              timeout = window.setTimeout(() => reject(Error()), 50000)
        }),
      ])
      return {...xmlDraft(xml,name),converted:new File([xml],name+'.musicxml',{type:'application/vnd.recordare.musicxml+xml'})}
    } catch {
      throw Error(
        tr('Não consegui ler esta partitura. No MuseScore Studio, use Arquivo → Exportar → MusicXML e importe o arquivo exportado.', 'Cannot read this score. In MuseScore Studio, choose File → Export → MusicXML and import the exported file.'),
      )
    } finally {
      window.clearTimeout(timeout)
    }
  }
  throw Error(tr('Selecione um arquivo MIDI, MusicXML, MXL, MSCZ ou MSCX.', 'Select a MIDI, MusicXML, MXL, MSCZ or MSCX file.'))
}
