import { t } from './i18n'
import {barList,keyAt,meterLength,octave,stepOf,type Song} from './music'
import {notation,type Glyph} from './notation'
import {originalFile} from './Original'
import type {Positions} from 'webmscore/schemas'

const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
const steps=['C','D','E','F','G','A','B']

const tickValues:[number,string,number,boolean][]=[
  // ticks, type, dots, triplet
  [1920,'whole',0,false],[1440,'half',1,false],[960,'half',0,false],[720,'quarter',1,false],[640,'half',0,true],
  [480,'quarter',0,false],[360,'eighth',1,false],[320,'quarter',0,true],[240,'eighth',0,false],[180,'16th',1,false],
  [160,'eighth',0,true],[120,'16th',0,false],[80,'16th',0,true],[60,'32nd',0,false],[40,'32nd',0,true],[30,'64th',0,false],
]
// Split a length into written values. A note that fits one value keeps it.
// Otherwise it is tied at the next beat. Rests are written beat by beat.
function pieces(start:number,length:number,beat:number,rest:boolean){
  const out:[number,string,number,boolean][]=[]
  let at=start,left=length
  while(left>=15){
    const fit=tickValues.filter(v=>v[0]<=left+2&&(!v[3]||at%80===0)&&(!rest||!v[2]||v[0]===beat))
    if(!fit.length)break
    const exact=fit.find(v=>Math.abs(v[0]-left)<=2)
    const onBeat=at%beat===0
    const pick=!rest&&exact?exact
      :onBeat?(fit.find(v=>v[0]%beat===0&&(!rest||v[0]<=beat*2))??fit[0])
      :(fit.find(v=>v[0]<=beat-(at%beat)+2)??fit.at(-1)!)
    out.push(pick)
    at+=pick[0]
    left-=pick[0]
  }
  return out
}
function noteXml(g:Glyph,s:Song,piece:[number,string,number,boolean],first:boolean,last:boolean,tuplet:string){
  const [ticks,type,dots,triplet]=piece
  let place='<rest/>',tie=''
  if(!g.gap){
    const pitch=s.notes[g.index].midi
    const step=stepOf(g.label)
    const alt=(g.label.match(/♯/g)?.length??0)-(g.label.match(/♭/g)?.length??0)
    // Si♯ and Dó♭ are written in the octave of their letter, not of the sounding pitch.
    place='<pitch><step>'+steps[step]+'</step><alter>'+alt+'</alter><octave>'+octave(pitch-alt)+'</octave></pitch>'
    const stop=!first||g.endTie,start=!last||g.startTie
    tie=(stop?'<tie type="stop"/>':'')+(start?'<tie type="start"/>':'')
  }
  const tied=tie.replace(/<tie /g,'<tied ')
  return '<note>'+place+'<duration>'+Math.round(ticks*divisions/480)+'</duration>'+tie+'<type>'+type+'</type>'+'<dot/>'.repeat(dots)+
    (triplet?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'')+
    (tied||tuplet?'<notations>'+tied+tuplet+'</notations>':'')+'</note>'
}
const divisions=480
// A MIDI import has pitches and times but no engraving. Rebuild a readable
// part with measures, meter, key and tempo changes, so the engraver can beam
// and group it. Genuine MusicXML or MuseScore notation is used when stored.
export function reconstructedXML(song:Song){
  const {bars}=notation(song)
  const list=barList(song)
  const part=escape(song.info||t('Violino', 'Violin'))
  let meter='',key=NaN
  const tempos=[...(song.tempos??[])]
  const measures=bars.map((row,i)=>{
    const bar=list[i]??list.at(-1)!
    const start=bar.at,end=list[i+1]?.at??start+meterLength(bar.meter)
    const k=keyAt(song,start)
    let attributes=''
    if(!i||k!==key)attributes+='<key><fifths>'+k+'</fifths></key>'
    if(bar.meter.join('/')!==meter)attributes+='<time><beats>'+bar.meter[0]+'</beats><beat-type>'+bar.meter[1]+'</beat-type></time>'
    if(!i)attributes='<divisions>'+divisions+'</divisions>'+attributes+'<clef><sign>G</sign><line>2</line></clef>'
    key=k
    meter=bar.meter.join('/')
    const beat=Math.round(1920/bar.meter[1])*(bar.meter[1]>=8&&bar.meter[0]%3===0&&bar.meter[0]>3?3:1)
    let open=0
    const whole=row.length===1&&row[0].gap
    const body=whole?'<note><rest measure="yes"/><duration>'+Math.round((end-start)*divisions)+'</duration></note>':row.map((g,j)=>{
      const from=Math.round((g.at-start)*480)
      const until=Math.round(((row[j+1]?.at??end)-start)*480)
      const parts=pieces(from,until-from,beat,!!g.gap)
      let pos=from,text=''
      while(tempos.length&&tempos[0].at<=g.at+1e-4){
        const t=tempos.shift()!
        if(t.at>=start-1e-4||!i)text+='<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>'+Math.round(t.bpm)+'</per-minute></metronome></direction-type><sound tempo="'+Math.round(t.bpm)+'"/></direction>'
      }
      if(!i&&!j&&!song.tempos?.length)text+='<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>'+song.bpm+'</per-minute></metronome></direction-type><sound tempo="'+song.bpm+'"/></direction>'
      parts.forEach((piece,n)=>{
        const span=piece[0]===320?960:480
        let tuplet=''
        if(piece[3]&&!open&&pos%span===0){tuplet+='<tuplet type="start" bracket="no"/>';open=span}
        if(piece[3]&&open&&(pos+piece[0])%open===0){tuplet+='<tuplet type="stop"/>';open=0}
        if(!piece[3])open=0
        text+=noteXml(g,song,piece,n===0,n===parts.length-1,tuplet)
        pos+=piece[0]
      })
      return text
    }).join('')
    const pickup=!i&&end-start<meterLength(bar.meter)-1e-3
    return '<measure number="'+(pickup?0:i+1)+'"'+(pickup?' implicit="yes"':'')+'>'+(attributes?'<attributes>'+attributes+'</attributes>':'')+body+'</measure>'
  })
  return '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>'+escape(song.name)+'</work-title></work><identification><creator type="composer">'+escape(song.composer)+'</creator></identification><part-list><score-part id="P1"><part-name>'+part+'</part-name></score-part></part-list><part id="P1">'+measures.join('')+'</part></score-partwise>'
}

export function isolatePart(xml:string,partNumber:number,label:string){
  const dom=new DOMParser().parseFromString(xml,'application/xml')
  const parts=[...dom.querySelectorAll('part')]
  const keep=parts[partNumber]
  if(!keep)throw Error(t('Parte ausente neste arquivo.', 'This part is missing from the file.'))
  const id=keep.getAttribute('id')
  // Global tempo directions are commonly written on the top staff only.
  if(partNumber>0){
    const target=keep.querySelectorAll(':scope > measure')
    parts[0].querySelectorAll(':scope > measure').forEach((m,i)=>{
      const dest=target[i]
      if(!dest||dest.querySelector('metronome,sound[tempo]'))return
      for(const dir of m.querySelectorAll(':scope > direction')){
        if(dir.querySelector('metronome,sound[tempo]'))dest.insertBefore(dir.cloneNode(true),dest.querySelector(':scope > note'))
      }
    })
  }
  for(const item of dom.querySelectorAll('part,score-part,part-group')){
    if(item.localName==='part-group'||item.getAttribute('id')!==id)item.remove()
  }
  const name=dom.querySelector('score-part part-name')
  if(name)name.textContent=label
  // Orchestral print breaks and multi-measure rests would displace the
  // selected staff. Let the engraver space this part on its own.
  for(const node of dom.querySelectorAll('multiple-rest,print,system-layout,staff-layout'))node.remove()
  // Credits are placed for the original page; on a re-engraved part they
  // overlap the music. Keep the title and composer as metadata instead.
  const credits=[...dom.querySelectorAll('credit')]
  const title=credits.find(c=>c.querySelector('credit-type')?.textContent?.trim()==='title')?.querySelector('credit-words')?.textContent?.trim()
    ||dom.querySelector('work-title')?.textContent?.trim()||dom.querySelector('movement-title')?.textContent?.trim()
  credits.forEach(c=>c.remove())
  // The importer titles the page with movement-title, falling back to work-title.
  if(title){
    const root=dom.documentElement
    const movement=dom.querySelector('movement-title')??root.insertBefore(dom.createElement('movement-title'),dom.querySelector('identification,part-list'))
    movement.textContent=title
  }
  return new XMLSerializer().serializeToString(dom)
}

// Measure onsets in quarter notes, read exactly as the importer reads them
// (first part, current time signature), so the practice clock and the
// printed page agree on which bar is sounding.
export function measureStarts(xml:string){
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  const text=(el:Element|Document,sel:string)=>el.querySelector(sel)?.textContent?.trim()||''
  let beats=Number(text(doc,'time beats')||4),type=Number(text(doc,'time beat-type')||4)
  const part=doc.querySelector('part')
  const starts:number[]=[]
  let divisions=1,time=0
  for(const m of part?.querySelectorAll(':scope > measure')??[]){
    starts.push(time)
    let at=time,end=time
    for(const e of m.children){
      if(e.localName==='attributes'){
        divisions=Number(text(e,'divisions')||divisions)
        const b=Number(text(e,'time beats')),t=Number(text(e,'time beat-type'))
        if(b>0&&t>0){beats=b;type=t}
      }
      const duration=Number(text(e,'duration'))/divisions||0
      if(e.localName==='backup')at-=duration
      if(e.localName==='forward')at+=duration
      if(e.localName!=='note'||e.querySelector('grace'))continue
      if(!e.querySelector('chord'))at+=duration
      end=Math.max(end,at)
    }
    time=Math.max(end,at,time+(m.getAttribute('implicit')==='yes'?0:beats*4/type))
  }
  return starts
}

// One box per printed measure, in page units, with the x of each rhythmic
// position inside it. The fractions come from the engraver's own playback
// times, so the cursor follows the real note spacing.
export type Box={page:number;x:number;y:number;w:number;h:number;anchors:[number,number][]}
export function boxes(measures:Positions,segments:Positions):Box[]{
  const firstTime=(p:Positions)=>{
    const map=new Map<number,number>()
    for(const e of p.events)if(!map.has(e.elid))map.set(e.elid,e.position)
    return map
  }
  const bars=firstTime(measures),beats=firstTime(segments)
  return measures.elements.map((el,k)=>{
    const start=bars.get(el.id),next=bars.get(measures.elements[k+1]?.id)
    const anchors:[number,number][]=start===undefined||next===undefined||next<=start?[]:
      segments.elements
        .filter(s=>s.page===el.page&&s.x>=el.x-1&&s.x<el.x+el.sx-1&&s.y<el.y+el.sy&&s.y+s.sy>el.y)
        .map(s=>[((beats.get(s.id)??NaN)-start)/(next-start),s.x] as [number,number])
        .filter(([f])=>f>=0&&f<1)
        .sort((a,b)=>a[0]-b[0]||a[1]-b[1])
        .filter((a,i,all)=>!i||a[0]>all[i-1][0]+1e-6)
    return {page:el.page,x:el.x,y:el.y,w:el.sx,h:el.sy,anchors}
  })
}
export function cursorAt(box:Box,fraction:number){
  const points:[number,number][]=[...box.anchors]
  if(!points.length||points[0][0]>0)points.unshift([0,box.x+Math.min(box.w*.08,28)])
  points.push([1,box.x+box.w-2])
  const i=Math.max(0,points.findLastIndex(p=>p[0]<=fraction))
  const [f0,x0]=points[i],[f1,x1]=points[Math.min(i+1,points.length-1)]
  return f1>f0?x0+(x1-x0)*(fraction-f0)/(f1-f0):x0
}

export async function printSource(song:Song,all:boolean){
  const file=song.original?await originalFile(song.id):undefined
  if(!file||song.transpose||/\.midi?$/i.test(file.name)){
    const xml=reconstructedXML(song)
    const note=!file?undefined:song.transpose?t('Transposta: notação gerada a partir das notas.', 'Transposed score. Notation was reconstructed from the notes.'):t('Gerada a partir do MIDI. Ligaduras e articulações podem faltar.', 'Reconstructed from MIDI. Slurs, ties and articulations may be missing.')
    return {xml,starts:measureStarts(xml),note}
  }
  const {sourceXml}=await import('./import')
  const text=await sourceXml(file)
  const selected=song.tracks?.[song.part??0]
  const xml=all||!selected?text:isolatePart(text,selected.sourcePart??song.part??0,selected.label)
  return {xml,starts:measureStarts(text),note:undefined}
}
