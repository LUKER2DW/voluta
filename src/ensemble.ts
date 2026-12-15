import {endOf, fingering, indexAt, isDownbeat, type Note,type Song, type Track} from './music'

export function numberedTracks(tracks:Track[]){
  const counts=new Map<string,number>()
  const display=tracks.map(t=>t.label.trim().replace(/^Violin(?=\s|$)/i,'Violino').replace(/^Violoncello(?=\s|$)/i,'Violoncelo'))
  for(const name of display)counts.set(name,(counts.get(name)||0)+1)
  const order=new Map<string,number>()
  return tracks.map((t,i)=>{
    const name=display[i]
    const idx=(order.get(name)||0)+1
    order.set(name,idx)
    return {...t,label:counts.get(name)!>1?name+' '+idx:name}
  })
}

export function playable(track:Track,transpose=0){
  return track.notes.length>0&&track.notes.length<=12000&&track.notes.every(n=>n.midi+transpose>=55&&n.midi+transpose<=95)
}

export function arrange(song:Song,part:number,levels:number[]){
  const track=song.tracks?.[part]
  if(!track||!playable(track))return song
  return {...song,part,levels,notes:track.notes,info:track.label}
}

export function ensembleLength(tracks:Track[]){
  return tracks.reduce((t,track)=>Math.max(t,track.end??0,(track.events??track.notes).reduce((end,n)=>Math.max(end,endOf(n)),0)),0)
}
export function otherParts(tracks:Track[],part:number){
  return tracks.map((_,i)=>i===part?0:.78)
}

export function programOf(t:Track){
  if(t.program!=null)return t.program
  if(/piano|klavier|teclado/i.test(t.label))return 0
  if(/cello|violoncelo/i.test(t.label))return 42
  if(/viola\b/i.test(t.label))return 41
  if(/flute|flauta/i.test(t.label))return 73
  if(/clarinet/i.test(t.label))return 71
  return 40
}

export type Voice={part:number,program:number,notes:Note[],cursor:number,level:number}
export function voicesFor(song:Song,mode:'study'|'assess'|'follow',start:number):Voice[]{
  if(mode==='follow')return []
  const tracks=song.tracks??[{label:'Violino',notes:song.notes}]
  return tracks.flatMap((track,part)=>{
    const own=part===(song.part??0)
    if(own && mode==='assess')return []
    const level=song.levels?.[part]??(own?1:0)
    if(level<=0)return []
    const notes=track.events??track.notes
    // Include notes still sounding at a seek or loop boundary.
    const cursor=notes.findIndex(n=>endOf(n)>start+.00001)
    if(cursor===-1)return []
    return [{part,level,program:own?40:programOf(track),notes,cursor}]
  })
}

export function dueNotes(voices:Voice[],at:number,end:number,speed:number,song:Song,prefer:number,lookahead=.085){
  const result=[]
  const horizon=at+lookahead*speed/60
  for(const v of voices){
    while(v.cursor<v.notes.length && v.notes[v.cursor].at<=horizon && v.notes[v.cursor].at<end-.00001){
      const i=v.cursor++,n=v.notes[i]
      if(endOf(n)<=at)continue
      const next=v.notes[v.cursor],repeat=next?.midi===n.midi
      const ratio=n.articulation==='staccato'?.52:repeat?.89:next?.slurred?1:.976
      const length=(Math.min(endOf(n),end)-Math.max(n.at,at))*60/speed
      const violin=v.program===40 && n.midi>=55 && n.midi<=95
      const lane=violin?fingering(n.midi,song.key,v.part===(song.part??0)?prefer:0).string:0
      result.push({
        part:v.part,program:v.program,midi:n.midi,lane,level:v.level,
        duration:Math.max(.032,length*ratio),when:Math.max(0,n.at-at)*60/speed,
        phrase:{accent:n.articulation==='accent'||isDownbeat(song,n.at),slurred:!!n.slurred,repeat,index:i}
      })
    }
  }
  return result
}
export function isRest(song:Song,at:number){
  const n=song.notes[indexAt(song,at)]
  return at+1e-5<n.at || (at>=endOf(n)-1e-5 && (song.notes[indexAt(song,at)+1]?.at??Infinity)-endOf(n)>.1)
}
