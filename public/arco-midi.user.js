// ==UserScript==
// @name         Voluta • MIDI do LibreScore
// @namespace    local.arco.violin
// @version      1.0.1
// @description  Abre a partitura pedida pelo Voluta e entrega à aba local o MIDI gerado pelo botão do LibreScore.
// @match        http://127.0.0.1/*
// @match        http://localhost/*
// @match        https://musescore.com/*
// @match        https://www.musescore.com/*
// @noframes
// @run-at       document-start
// @grant        GM_openInTab
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        unsafeWindow
// ==/UserScript==

(() => {
  'use strict'
  const prefix = 'arco-midi:'
  const idPattern = /^[a-f0-9-]{36}$/
  const urlPattern = /^https:\/\/musescore\.com\/(?:[a-z]{2}\/)?(?:(?:user\/\d+|[\w.-]+)\/)?scores\/(\d+)$/
  const maxSize = 8 * 1024 * 1024
  const expire = 65000
  if (location.protocol === 'http:') {
    if (!['localhost', '127.0.0.1'].includes(location.hostname) || !['5173', '4173'].includes(location.port)) return
    let current = null
    const post = data => document.dispatchEvent(new CustomEvent('arco-midi-response',{detail:JSON.stringify(data)}))
    document.addEventListener('arco-midi-request', event => {
      if(event.target!==document || typeof event.detail!=='string')return
      const { action,id,url } = JSON.parse(event.detail)
      if (action === 'hello') { post({action:'ready'}); return }
      if (!idPattern.test(id))return
      if (action === 'cancel' && current?.id === id){ current.finish(); return }
      if (action !== 'import' || !urlPattern.test(url) || current || !document.querySelector('[data-arco-import]')) return
      const key=prefix+id
      let tab,deadline,watch
      const finish = response => {
        if (current?.id !== id)return
        current = null
        clearTimeout(deadline)
        if(watch!==undefined)GM_removeValueChangeListener(watch)
        GM_deleteValue(key)
        GM_deleteValue(key+':reply')
        if(tab && !tab.closed)tab.close()
        if(response)post({action:'result',id,...response})
      }
      current={id,finish}
      try {
        GM_setValue(key, {url,until:Date.now()+expire})
        watch=GM_addValueChangeListener(key+':reply',(_,oldValue,result,remote)=>{
          if(!remote || !result || result.url!==url)return
          if(result.progress)post({action:'progress',id,stage:result.progress})
          else finish(result)
        })
        deadline=setTimeout(()=>finish({error:'timeout'}),expire)
        tab=GM_openInTab(url+'#arco-midi='+id,{active:false,insert:true,setParent:true})
        if(tab)tab.onclose=()=>finish({error:'closed'})
      } catch { finish({error:'open'}) }
    })
    const announce=()=>{document.documentElement.dataset.arcoMidi='1.0.1';post({action:'ready'})}
    if(document.documentElement)announce()
    else document.addEventListener('DOMContentLoaded',announce,{once:true})
    return
  }

  // Other MuseScore tabs are untouched. Only a live, one-time request
  // created by this script in the studio may start the transfer.
  const id=location.hash.match(/^#arco-midi=([a-f0-9-]{36})$/)?.[1]
  if(!id)return
  const key=prefix+id
  const ticket=GM_getValue(key)
  if(!ticket || ticket.until<Date.now() || !urlPattern.test(ticket.url))return
  const scoreId=ticket.url.split('/').pop()
  if(!location.pathname.endsWith('/scores/'+scoreId))return
  const page=unsafeWindow
  const report=progress=>GM_setValue(key+':reply',{url:ticket.url,progress})
  report('page')
  let root,finished=false,started=false,interval,timer
  const element=page.Element.prototype
  const attach=element.attachShadow
  const anchor=page.HTMLAnchorElement.prototype
  const own=Object.getOwnPropertyDescriptor(anchor,'dispatchEvent')
  const dispatch=anchor.dispatchEvent
  const selector='#ELEMENT_ID_SCORE_DOWNLOAD_SECTION > section'
  const restore=()=>{
    if(element.attachShadow===capturePanel)element.attachShadow=attach
    if(anchor.dispatchEvent===onDownload){
      if(own)Object.defineProperty(anchor,'dispatchEvent',own)
      else delete anchor.dispatchEvent
    }
  }
  function finish(data) {
    if(finished)return
    finished=true
    clearInterval(interval)
    clearTimeout(timer)
    restore()
    if(!GM_getValue(key))return
    GM_setValue(key+':reply',{url:ticket.url,...data})
  }
  function capturePanel(options){
    const panel=attach.call(this,options)
    if(this.matches(selector))root=panel
    return panel
  }
  // LibreScore 0.35 creates a temporary download anchor and immediately
  // revokes the blob. Read only that MIDI while the requested action is pending.
  function onDownload(event){
    if(!started || finished || event.type!=='click' || !this.download ||
       !this.href.startsWith('blob:'+location.origin+'/') || this.isConnected)
      return dispatch.call(this,event)
    const fileURL=this.href
    const title=document.querySelector('meta[property="og:title"]')?.content || this.download
    const fileName=title.replace(/\.midi?$/i,'').slice(0,155)+'.mid'
    report('reading')
    fetch(fileURL).then(r=>r.blob()).then(async blob=>{
      if(blob.size>maxSize || blob.size<14 || await blob.slice(0,4).text()!=='MThd'){
        finish({error:'invalid'})
        return
      }
      const reader=new FileReader()
      reader.onload=()=>finish({fileName,midi:reader.result.split(',')[1]})
      reader.onerror=()=>finish({error:'invalid'})
      reader.readAsDataURL(blob)
    }).catch(()=>finish({error:'invalid'}))
    return true
  }
  function check(){
    if(finished||started)return
    if(!GM_getValue(key)){finish({error:'closed'});return}
    const score=page.UGAPP?.store?.page?.data?.score
    const author=document.querySelector('meta[property="musescore:author"]')?.content
    if(score?.is_official || ['Official Scores','Official Author','Hal Leonard','Faber','Made By Muse','ArrangeMe'].includes(author)){
      finish({error:'official'});return
    }
    const pageId=document.querySelector('meta[property="al:ios:url"]')?.content?.match(/(\d+)$/)?.[1]
    if(!pageId || !score)return
    if(pageId!==scoreId){finish({error:'different'});return}
    const panel=root || document.querySelector(selector)?.shadowRoot
    const button=Array.from(panel?.querySelectorAll('button')||[]).find(b=>/\bMIDI\b/i.test(b.textContent))
    if(!button || button.disabled)return
    started=true
    restore()
    anchor.dispatchEvent=onDownload
    report('midi')
    button.click()
  }
  element.attachShadow=capturePanel
  interval=setInterval(check,200)
  timer=setTimeout(()=>finish({error:started?'download':'button'}),Math.max(1000,ticket.until-Date.now()-1500))
})()
