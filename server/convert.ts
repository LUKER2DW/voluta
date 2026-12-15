import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp, readFile, rm, writeFile, stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import type {IncomingMessage,ServerResponse} from 'node:http'
import {unzipSync} from 'fflate'

const run=promisify(execFile)
const max=8*1024*1024
let converting=false
// Only local clients may send a MuseScore file to the installed Studio exporter.
// No path, command-line option or remote resource comes from the request.
export async function convertLocal(req:IncomingMessage,res:ServerResponse){
  const fail=(code:number,message:string)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(message)}
  const host=req.headers.host||''
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')||req.headers.origin!=='http://'+host)
    return fail(403,'Conversão disponível apenas no Voluta local.')
  if(req.method!=='POST'||req.headers['content-type']!=='application/x-musescore'||req.headers['x-arco-convert']!=='musicxml')return fail(400,'Formato inválido.')
  if(converting)return fail(429,'Aguarde a conversão em andamento.')
  converting=true
  let dir=''
  try{
    const chunks:Buffer[]=[]
    let size=0
    for await(const chunk of req){
      size+=chunk.length
      if(size>max)return fail(413,'O arquivo ultrapassa 8 MB.')
      chunks.push(chunk)
    }
    const bytes=Buffer.concat(chunks)
    const zip=bytes.toString('ascii',0,2)==='PK'
    let expanded=0
    const contents=zip?Object.values(unzipSync(bytes,{filter:file=>{
      expanded+=file.originalSize
      if(expanded>32*1024*1024||file.name.split(/[\\/]/).includes('..')||/^(?:[a-z]:|[\\/])/i.test(file.name))throw Error()
      return /^[^/\\]+\.mscx$/i.test(file.name)
    }}))[0]:bytes
    if(!contents||!/<museScore\s+version=/.test(new TextDecoder().decode(contents.subarray(0,512))))return fail(400,'Arquivo MuseScore inválido.')
    const exe=process.env.ARCO_MUSESCORE || join(process.env.ProgramFiles||'C:/Program Files','MuseScore 4','bin','MuseScore4.exe')
    if(!(await stat(exe).catch(()=>null))?.isFile())return fail(503,'MuseScore Studio 4 não encontrado.')
    dir=await mkdtemp(join(tmpdir(),'arco-studio-'))
    const src=join(dir,zip?'score.mscz':'score.mscx'),dest=join(dir,'score.musicxml')
    await writeFile(src,bytes)
    const abort=new AbortController()
    res.once('close',()=>abort.abort())
    await run(exe,['-o',dest,src],{cwd:dir,windowsHide:true,timeout:45000,maxBuffer:1024*1024,signal:abort.signal})
    if((await stat(dest)).size>32*1024*1024)throw Error()
    const xml=await readFile(dest)
    res.writeHead(200,{'Content-Type':'application/vnd.recordare.musicxml+xml','Cache-Control':'no-store'})
    res.end(xml)
  } catch {
    if(!res.destroyed)fail(422,'Não foi possível converter esta partitura com o MuseScore Studio local.')
  } finally{
    if(dir)await rm(dir,{recursive:true,force:true,maxRetries:2}).catch(()=>{})
    converting=false
  }
}
