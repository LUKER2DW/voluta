import { t } from './i18n'
import { baseUrl } from './site'
// Read the melodic presets from FluidR3 Mono. SF3 stores compressed Ogg
// samples inside RIFF. Only decode the zones actually used by the other parts.
export type Zone={sample:number;root:number;loopStart:number;loopEnd:number;from:number;to:number}
export function readFont(bytes:ArrayBuffer){
  const data=new DataView(bytes)
  const u16=(i:number)=>data.getUint16(i,true),u32=(i:number)=>data.getUint32(i,true)
  const chunks:Record<string,{offset:number,length:number}>={}
  function scan(start:number,end:number){
    for(let i=start;i+8<=end;){
      const key=String.fromCharCode(...new Uint8Array(bytes,i,4)),length=u32(i+4)
      if(i+8+length>end)throw Error(t('Banco de áudio incompleto.', 'Incomplete sound bank.'))
      if(key==='LIST')scan(i+12,i+8+length)
      else chunks[key]={offset:i+8,length}
      i+=8+length+(length%2)
    }
  }
  scan(12,bytes.byteLength)
  const {smpl,shdr,phdr,inst}=chunks
  function zones(type:'p'|'i',first:number,last:number){
    const bag=chunks[type+'bag'].offset,gen=chunks[type+'gen'].offset
    const rows:Record<number,number>[]=[]
    let global:Record<number,number>={}
    for(let i=first;i<last;i++){
      const row={...global}
      for(let k=u16(bag+i*4);k<u16(bag+i*4+4);k++){
        const ix=gen+k*4
        row[u16(ix)]=data.getInt16(ix+2,true)
      }
      if(row[type==='p'?41:53]===undefined)global=row
      else rows.push(row)
    }
    return rows
  }
  function has(row:Record<number,number>,op:number,n:number){
    return row[op]===undefined || n>=(row[op]&255) && n<=(row[op]>>8)
  }
  const presets=new Map<number,number>()
  for(let i=phdr.offset;i<phdr.offset+phdr.length-38;i+=38)
    if(u16(i+22)===0)presets.set(u16(i+20),i)
  const memo=new Map<number,Zone>()
  return (program:number,midi:number)=>{
    const key=program*128+midi
    const cached=memo.get(key)
    if(cached)return cached
    const start=presets.get(program)??presets.get(0)!
    for(const preset of zones('p',u16(start+24),u16(start+62))){
      if(!has(preset,44,87)||!has(preset,43,midi))continue
      const offset=inst.offset+preset[41]*22+20
      for(const row of zones('i',u16(offset),u16(offset+22))){
        if(!has(row,44,87)||!has(row,43,midi))continue
        const sample=row[53],h=shdr.offset+sample*46
        const rate=u32(h+36)
        const coarse=(row[51]??0)+(preset[51]??0),fine=(row[52]??0)+(preset[52]??0)+data.getInt8(h+41)
        const zone={sample,root:(row[58]??data.getUint8(h+40))-coarse-fine/100,
          loopStart:u32(h+28)/rate,loopEnd:row[54]&1?u32(h+32)/rate:0,
          from:smpl.offset+u32(h+20),to:smpl.offset+u32(h+24)}
        memo.set(key,zone)
        return zone
      }
    }
    if(program!==0)return lookupPiano(midi)
    throw Error(t('Amostra de acompanhamento indisponível.', 'Accompaniment sample unavailable.'))
  }
  function lookupPiano(midi:number):Zone{
    const closest=[...memo.values()].find(z=>Math.abs(z.root-midi)<7)
    if(!closest)throw Error(t('Instrumento sem amostra para essa altura.', 'No sample for this pitch on this instrument.'))
    return closest
  }
}
export class Accompaniment{
  private source?:Promise<{bytes:ArrayBuffer,find:ReturnType<typeof readFont>}>
  private voices=new Map<string,{zone:Zone,buffer:AudioBuffer}>()
  private decoded=new Map<number,Promise<AudioBuffer>>()
  async prepare(ctx:AudioContext,requests:{program:number,midi:number}[]){
    if(!requests.length)return
    if(!this.source)this.source=fetch(baseUrl + 'librescore/FluidR3Mono_GM.sf3.wasm').then(async r=>{
      if(!r.ok)throw Error(t('Não foi possível carregar os instrumentos de acompanhamento.', 'Could not load the backing instruments.'))
      const bytes=await r.arrayBuffer()
      return {bytes,find:readFont(bytes)}
    }).catch(err=>{this.source=undefined;throw err})
    const {bytes,find}=await this.source
    await Promise.all(requests.map(async({program,midi})=>{
      const zone=find(program,midi)
      if(!this.decoded.has(zone.sample)){
        const promise=ctx.decodeAudioData(bytes.slice(zone.from,zone.to)).then(buffer=>{
          const samples=buffer.getChannelData(0)
          const count=Math.min(samples.length,Math.floor(buffer.sampleRate*.5))
          let power=0
          for(let i=0;i<count;i++)power+=samples[i]*samples[i]
          const gain=Math.min(8,.105/Math.max(.001,Math.sqrt(power/count)))
          for(let i=0;i<samples.length;i++)samples[i]*=gain
          return buffer
        }).catch(err=>{this.decoded.delete(zone.sample);throw err})
        this.decoded.set(zone.sample,promise)
      }
      this.voices.set(program+':'+midi,{zone,buffer:await this.decoded.get(zone.sample)!})
    }))
  }
  get(program:number,midi:number){return this.voices.get(program+':'+midi)}
}
