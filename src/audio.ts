import { t } from './i18n'
import { baseUrl } from './site'
import { detectPitch, Listener, type Reading } from './analysis'
import { frequency } from './music'
import {levelVibrato,vibratoMix} from './vibrato'
import {Accompaniment} from './accompaniment'
import {fingering} from './music'
import type {Voice} from './ensemble'
import tuning from './tuning.json'
import soloTuning from './solo-tuning.json'
import { strings } from './music'

export function soloSample(midi: number, string: number) {
  const target =
    strings.includes(string) && midi >= string && midi - string <= 19
      ? string
      : (strings.findLast((s) => s <= midi) ?? 55)
  for (const delta of [0, -1, 1, -2, 2]) {
    const key = target + '-' + (midi + delta)
    if (Object.hasOwn(soloTuning, key))
      return { key, base: midi + delta, cents: soloTuning[key as keyof typeof soloTuning] }
  }
  return undefined
}

// The open A string and A played with a finger on D are the same pitch.
// Only the actual open string should override the selected vibrato bank.
export function stringSample(bank:string,midi:number,string:number){
  if(bank==='solo')return soloSample(midi,string)
  if(midi!==string||!strings.includes(string))return
  const sample=soloSample(midi,string)!
  return {...sample,key:'open:'+sample.key}
}

const samples: [number, string][] = [
  [55, 'G3'],
  [57, 'A3'],
  [60, 'C4'],
  [64, 'E4'],
  [67, 'G4'],
  [69, 'A4'],
  [72, 'C5'],
  [76, 'E5'],
  [79, 'G5'],
  [81, 'A5'],
  [84, 'C6'],
  [88, 'E6'],
  [91, 'G6'],
  [93, 'A6'],
  [96, 'C7'],
]
export const emptyReading: Reading = { hz: 0, midi: 0, cents: 0, rms: 0, attack: false }
class Sound {
  private accompaniment=new Accompaniment()
  private ctx?: AudioContext
  private output?: GainNode
  private room?: ConvolverNode
  private loaded = new Map<string, AudioBuffer>()
  private pending = new Map<string, Promise<void>>()
  private playing = new Set<AudioScheduledSourceNode>()
  private volume = 0.72
  private stream?: MediaStream
  private frame = 0
  private serial = 0
  reference = 440
  bank = 'solo'
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.output = this.ctx.createGain()
      this.output.connect(this.ctx.destination)
      this.output.gain.value = this.volume
      // Short stereo room response with a gap before the first reflections.
      const ctx = this.ctx,
        rate = ctx.sampleRate
      const response = ctx.createBuffer(2, Math.floor(rate * 1.25), rate)
      for (let channel = 0; channel < 2; channel++) {
        const data = response.getChannelData(channel)
        for (let i = Math.floor(0.016 * rate); i < data.length; i++) {
          const t = i / rate - 0.016
          data[i] = (Math.random() * 2 - 1) * Math.exp(-5.8 * t)
        }
      }
      this.room = ctx.createConvolver()
      this.room.buffer = response
      const wet = ctx.createGain()
      wet.gain.value = 0.29
      const damp = ctx.createBiquadFilter()
      damp.type = 'lowpass'
      damp.frequency.value = 4800
      this.room.connect(damp).connect(wet).connect(this.output)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }
  setVolume(volume: number) {
    this.volume = volume
    if (this.output) this.output.gain.value = volume
  }
  private nearest(midi: number) {
    return samples.reduce((a, b) => (Math.abs(midi - a[0]) <= Math.abs(midi - b[0]) ? a : b))
  }
  async prepareParts(voices:Voice[],key:number,part:number,prefer:number){
    const notes=new Map<string,{program:number,midi:number,lane:number}>()
    for(const voice of voices){
      for(const n of voice.notes){
        const id=voice.part+':'+n.midi
        if(notes.has(id))continue
        const lane=voice.program===40&&n.midi>=55&&n.midi<=95?fingering(n.midi,key,part===voice.part?prefer:0).string:0
        notes.set(id,{program:voice.program,midi:n.midi,lane})
      }
    }
    const all=[...notes.values()],solo=all.filter(n=>n.lane)
    await Promise.all([this.prepare(solo.map(x=>x.midi),solo.map(x=>x.lane)),this.accompaniment.prepare(this.unlock(),all.filter(n=>!n.lane))])
  }
  playInstrument(program:number,midi:number,duration:number,when:number,level:number){
    const voice=this.accompaniment.get(program,midi)
    if(!voice)return
    const {buffer,zone}=voice
    const ctx=this.unlock(),start=ctx.currentTime+when,source=ctx.createBufferSource()
    const env=ctx.createGain()
    source.buffer=buffer
    source.playbackRate.value=frequency(midi,this.reference)/frequency(zone.root)
    if(zone.loopEnd>zone.loopStart+.001&&zone.loopEnd<buffer.duration+.04){
      source.loop=true
      source.loopStart=zone.loopStart
      source.loopEnd=Math.min(zone.loopEnd,buffer.duration)
    }
    const plucked=program<8||program>=24&&program<40||program===46
    const gain=level*(plucked?.85:.82)
    env.gain.setValueAtTime(0,start)
    env.gain.linearRampToValueAtTime(gain,start+Math.min(.4*duration,plucked?.004:.019))
    env.gain.linearRampToValueAtTime(gain*(plucked?Math.max(.18,Math.exp(-duration*.98)):.85),start+duration)
    const release=plucked?.23:.087
    env.gain.exponentialRampToValueAtTime(.00001,start+duration+release)
    env.connect(this.room!)
    this.schedule(source,env,start,start+duration+release+.01)
  }
  async prepare(midis: number[], lanes: number[] = []) {
    const ctx = this.unlock()
    const names = new Set<string>()
    midis.forEach((midi, i) => {
      const detail = stringSample(this.bank,midi,lanes[i])
      if (detail) names.add(detail.key)
      else {
        // BPM can change mid-phrase. Both attacks must be ready before the
        // transport starts so a fast note never falls back to a sine wave.
        const straight=soloSample(midi,lanes[i])
        if(straight)names.add('open:'+straight.key)
        const base = this.nearest(midi)[1]
        names.add(base + 'p')
        names.add(base + 'f')
      }
    })
    const queue = [...names]
    const load = async () => {
      while (queue.length) {
        const key = queue.shift()!
        if (!this.pending.has(key)) {
          const folder = key.includes('-') ? 'solo' : 'violin'
          this.pending.set(
            key,
            fetch(baseUrl + folder + '/' + key.replace(/^open:/,'') + '.mp3')
              .then((r) => {
                if (!r.ok) throw Error(t('Não foi possível carregar o violino.', 'Could not load the violin samples.'))
                return r.arrayBuffer()
              })
              .then((buf) => ctx.decodeAudioData(buf))
              .then((audio) => {
                if(folder==='violin'||key.startsWith('open:')){
                  const tracks=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))
                  const leveled=levelVibrato(tracks,audio.sampleRate)
                  audio=ctx.createBuffer(leveled.length,leveled[0].length,audio.sampleRate)
                  leveled.forEach((ch,i)=>audio.getChannelData(i).set(ch))
                }
                this.loaded.set(key, audio)
              })
              .catch(() => {
                this.pending.delete(key)
              }),
          )
        }
        await this.pending.get(key)
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, load))
  }
  stop() {
    for (const voice of this.playing) voice.stop()
    this.playing.clear()
  }
  private schedule(voice: AudioScheduledSourceNode, env: GainNode, start: number, stop: number, offset = 0) {
    voice.connect(env).connect(this.output!)
    if (voice instanceof AudioBufferSourceNode) voice.start(start, offset)
    else voice.start(start)
    voice.stop(stop)
    this.playing.add(voice)
    voice.onended = () => {
      this.playing.delete(voice)
      env.disconnect()
    }
  }
  play(
    midi: number,
    duration = 1.35,
    when = 0,
    sine = false,
    phrase?: { accent: boolean; slurred: boolean; repeat: boolean; index: number },
    string = 0,
    level=1,
  ) {
    const ctx = this.unlock(),
      time = ctx.currentTime + when
    const [id, name] = this.nearest(midi)
    const strong = this.bank==='vibrato'
      ? !phrase?.slurred
      : phrase?.accent || (!phrase?.slurred && (phrase?.index ?? 0) % 3 === 2)
    const layer = strong ? 'f' : 'p'
    const key = this.loaded.has(name + layer) ? name + layer : name + (strong ? 'p' : 'f')
    const natural=soloSample(midi,string)
    const mix=this.bank==='solo'?0:vibratoMix(duration,midi===string)
    const straight=natural&&this.loaded.get((this.bank==='solo'?'':'open:')+natural.key)
    const expressive=this.loaded.get(key)
    const audio=straight??expressive
    if (sine || !audio) {
      const voice = ctx.createOscillator(),
        env = ctx.createGain()
      voice.type = 'sine'
      voice.frequency.value = frequency(midi, this.reference)
      env.gain.setValueAtTime(0, time)
      env.gain.linearRampToValueAtTime(0.19*level, time + 0.022)
      env.gain.setValueAtTime(0.19*level, time + Math.max(0.03, duration - 0.06))
      env.gain.linearRampToValueAtTime(0, time + duration + 0.04)
      this.schedule(voice, env, time, time + duration + 0.05)
      return
    }
    const blend=straight&&expressive?mix:straight?0:1
    if(straight&&blend<1)this.bow(ctx,straight,time,midi,duration,phrase,natural!.base,natural!.cents,level*Math.cos(blend*Math.PI/2),true,!!strong)
    if(expressive&&blend>0)this.bow(ctx,expressive,time,midi,duration,phrase,id,tuning[key as keyof typeof tuning],level*Math.sin(blend*Math.PI/2),false,!!strong)
  }
  private bow(ctx:AudioContext,audio:AudioBuffer,time:number,midi:number,duration:number,
    phrase:{accent:boolean,slurred:boolean,repeat:boolean,index:number}|undefined,
    base:number,cents:number,level:number,solo:boolean,strong:boolean){
    // Play real bowed attacks. Start inside the sustain for legato changes.
    const rate = (frequency(midi, this.reference) / frequency(base)) * 2 ** (cents / 1200)
    const gain = level*(this.bank==='solo' ? (phrase?.accent ? 1 : 0.9) * (strong ? 1 : 0.95) * 1.08 : 1.15)
    const connected = phrase?.slurred
    const release = phrase?.repeat ? 0.055 : connected ? 0.086 : Math.min(0.19, 0.075 + duration * 0.071)
    const attack = Math.min(duration * 0.32, connected ? 0.055 : 0.019)
    const length = Math.max(0.065, duration)
    const startOffset = connected ? 0.12 : phrase?.repeat ? 0.016 : 0
    // Change bows on long notes by overlapping sustained samples, with no hard loop point.
    const span = Math.max(0.16, Math.min(4.15, (audio.duration * (solo ? 0.78 : 0.91) - 0.16) / rate - 0.09))
    for (let elapsed = 0; elapsed < length - 0.0001; elapsed += span) {
      const t = time + elapsed,
        segment = Math.min(span, length - elapsed)
      const crossing = elapsed + span < length
      const tail = crossing ? 0.12 : release
      const env = ctx.createGain(),
        voice = ctx.createBufferSource()
      voice.buffer = audio
      voice.playbackRate.value = rate
      const rise = Math.min(segment * 0.4, elapsed ? 0.11 : attack)
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(gain, t + rise)
      env.gain.linearRampToValueAtTime(gain * (connected ? 0.98 : 0.87), t + segment * 0.62)
      env.gain.linearRampToValueAtTime(gain * 0.79, t + segment)
      if (crossing) {
        env.gain.linearRampToValueAtTime(gain * 0.42, t + segment + tail * 0.55)
        env.gain.linearRampToValueAtTime(0, t + segment + tail)
      } else env.gain.exponentialRampToValueAtTime(0.0005, t + segment + tail)
      env.connect(this.room!)
      this.schedule(voice, env, t, t + segment + tail + 0.005, elapsed ? 0.15 : startOffset)
    }
  }
  click(strong: boolean, when = 0, volume = 0.55) {
    const ctx = this.unlock(),
      time = ctx.currentTime + when
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.frequency.value = strong ? 1480 : 990
    gain.gain.setValueAtTime(Math.max(0.0001, (strong ? 0.52 : 0.36) * volume), time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.047)
    osc.connect(gain).connect(ctx.destination)
    osc.start(time)
    osc.stop(time + 0.05)
    this.playing.add(osc)
    osc.onended = () => {
      this.playing.delete(osc)
      gain.disconnect()
    }
  }
  closeMic() {
    this.serial++
    cancelAnimationFrame(this.frame)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = undefined
  }
  async listen(callback: (r: Reading, time: number) => void, disconnected: () => void) {
    this.closeMic()
    const id = this.serial
    const ctx = this.unlock()
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error(t('O microfone precisa de localhost ou HTTPS. Abra o Voluta em um endereço seguro.', 'The microphone requires localhost or HTTPS. Open Voluta at a secure address.'))
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      })
    } catch (e) {
      const reason = (e as DOMException).name
      throw Error(
        reason === 'NotAllowedError'
          ? t('O acesso ao microfone foi bloqueado. Permita o microfone nas configurações deste site e tente de novo.', 'Microphone access was blocked. Allow it in your site settings and try again.')
          : reason === 'NotFoundError'
            ? t('Nenhum microfone encontrado. Conecte um dispositivo de entrada e tente de novo.', 'No microphone found. Connect an input device and try again.')
            : t('Não consegui abrir o microfone. Confira se outro aplicativo está usando o dispositivo.', 'Could not start the microphone. Check whether another app is using it.'),
      )
    }
    if (id !== this.serial) {
      stream.getTracks().forEach((t) => t.stop())
      return false
    }
    this.stream = stream
    stream.getAudioTracks()[0].onended = () => {
      if (id === this.serial) disconnected()
    }
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buffer = new Float32Array(analyser.fftSize),
      listener = new Listener()
    let last = -Infinity
    // Read every display frame: fast passages leave 60-100 ms per note, and
    // the detector needs a few agreeing frames.
    const tick = (time: number) => {
      if (id !== this.serial) return
      if (time - last >= 10) {
        analyser.getFloatTimeDomainData(buffer)
        const { hz, rms, clarity } = detectPitch(buffer, ctx.sampleRate)
        callback(listener.read(hz, rms, time, this.reference, clarity), time)
        last = time
      }
      if (id === this.serial) this.frame = requestAnimationFrame(tick)
    }
    this.frame = requestAnimationFrame(tick)
    return stream
  }
}
export const sound = new Sound()
