// A short bow stroke leaves no time to establish vibrato. Crossfade by
// played duration, after tempo, rests and articulation have been applied.
export function vibratoMix(seconds:number,openString=false){
  if(openString||seconds<=.25)return 0
  if(seconds>=.45)return 1
  const t=(seconds-.25)/.20
  return t*t*(3-2*t)
}

// Match the perceived level of the recorded vibrato notes once, at decode.
// A shared stereo gain preserves the original image and pitch modulation.
const blockSeconds=.02
function energy(channels:Float32Array[],rate:number){
  const block=Math.round(rate*blockSeconds)
  const power=new Float64Array(Math.ceil(channels[0].length/block))
  // Approximate the ear's extra sensitivity to the upper violin partials
  // with a high shelf. The response is flat for low sustained notes.
  const a=Math.exp(-2*Math.PI*1600/rate)
  for(const channel of channels){
    let low=0
    for(let i=0;i<channel.length;i++){
      const x=channel[i]
      low+= (1-a)*(x-low)
      const weighted=x+.58*(x-low)
      power[Math.floor(i/block)]+=weighted*weighted/(block*channels.length)
    }
  }
  return power
}
export function levelVibrato(channels:Float32Array[],rate:number){
  const p=energy(channels,rate),block=Math.round(rate*blockSeconds)
  const envelope=new Float64Array(p.length)
  for(let i=0;i<p.length;i++){
    let sum=0,weight=0
    for(let j=Math.max(i-5,0);j<=Math.min(p.length-1,i+5);j++){
      const k=6-Math.abs(i-j)
      sum+=k*p[j];weight+=k
    }
    envelope[i]=Math.sqrt(sum/weight)
  }
  // Some soft samples have a long swell. Begin at the first stable section
  // instead of amplifying room noise and then jumping to the full sustain.
  const first=Math.max(0,envelope.findIndex((x,i)=>x>.060&&envelope[i+1]>.060))
  const start=first*blockSeconds
  const curve=Float64Array.from(envelope,x=>Math.min(3.25,.115/Math.max(x,.001)))
  for(let j=0;j<curve.length;j++){
    const left=curve[Math.max(0,j-1)],right=curve[Math.min(curve.length-1,j+1)]
    curve[j]=(left+2*curve[j]+right)/4
  }
  const offset=Math.max(0,Math.round(start*rate))
  const result:Float32Array[]=[]
  for(const channel of channels){
    const out=new Float32Array(channel.length-offset)
    for(let i=offset;i<channel.length;i++){
      const t=Math.max(0,i/block-.5),j=Math.floor(t),frac=t-j
      const gain=curve[j]+((curve[j+1]??curve[j])-curve[j])*frac
      const value=channel[i]*gain
      out[i-offset]=Math.abs(value)>.8?Math.sign(value)*(.8+.14*Math.tanh((Math.abs(value)-.8)/.14)):value
    }
    result.push(out)
  }
  return result
}
