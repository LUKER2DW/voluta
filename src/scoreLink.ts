export function scoreURL(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048) return
  try {
    const url = new URL(raw.trim().replace(/^https\\:/i, 'https:'))
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !['musescore.com', 'www.musescore.com', 's.musescore.com'].includes(url.hostname)
    )
      return
    const path = url.pathname
      .replace(/^\/[a-z]{2}(?:-[a-z]{2})?\/(?=user\/|[\w.-]+\/scores\/)/i, '/')
      .replace(/\/$/, '')
    if (!/^\/(?:(?:user\/\d+|[\w.-]+)\/)?scores\/\d+$/i.test(path)) return
    return 'https://musescore.com' + path
  } catch {
    return
  }
}

const errors: Record<string, string> = {
  official: 'Essa edição é oficial. Escolha um arranjo da comunidade.',
  button:
    'Não encontrei o botão Download MIDI. Confira se o LibreScore está habilitado na página do MuseScore.',
  download: 'O botão do LibreScore não concluiu o download. Tente de novo ou abra o arquivo local.',
  closed: 'A aba do MuseScore foi fechada antes de terminar a importação.',
  different: 'A página aberta não corresponde à partitura solicitada.',
  invalid: 'O arquivo retornado não é um MIDI válido de até 8 MB.',
  open: 'O Tampermonkey não conseguiu abrir a aba do MuseScore.',
  timeout:
    'O MuseScore demorou a responder. Abra a partitura no navegador e verifique se o MIDI está disponível.',
}
export function midiFromMessage(encoded: unknown) {
  if (typeof encoded !== 'string' || encoded.length > 11184812 || !encoded.startsWith('TVRoZA'))
    throw Error(errors.invalid)
  let binary: string
  try {
    binary = atob(encoded)
  } catch {
    throw Error(errors.invalid)
  }
  const bytes = Uint8Array.from(binary, (x) => x.charCodeAt(0))
  if (
    bytes.length > 8 * 1024 * 1024 ||
    bytes.length < 14 ||
    new DataView(bytes.buffer).getUint32(0) !== 0x4d546864
  )
    throw Error(errors.invalid)
  return bytes
}
function post(action: string, id?: string, url?: string) {
  document.dispatchEvent(
    new CustomEvent('arco-midi-request', { detail: JSON.stringify({ action, id, url }) }),
  )
}
function response(e: Event) {
  if (e.target !== document || !(e instanceof CustomEvent) || typeof e.detail !== 'string') return
  try {
    return JSON.parse(e.detail)
  } catch {
    return
  }
}
export function discoverHelper(ready: () => void) {
  const receive = (e: Event) => {
    if (response(e)?.action === 'ready') ready()
  }
  if (document.documentElement.dataset.arcoMidi) ready()
  document.addEventListener('arco-midi-response', receive)
  post('hello')
  return () => document.removeEventListener('arco-midi-response', receive)
}
export function requestBrowserMidi(
  url: string,
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<File> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const done = () => {
      clearTimeout(timer)
      document.removeEventListener('arco-midi-response', receive)
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      done()
      post('cancel', id)
      reject(Error(errors.timeout))
    }
    const receive = (e: Event) => {
      const info = response(e)
      if (info?.id !== id) return
      if (info.action === 'progress') {
        progress(
          info.stage === 'midi'
            ? 'Baixando MIDI…'
            : info.stage === 'reading'
              ? 'Lendo o arquivo…'
              : 'Aguardando o LibreScore…',
        )
        return
      }
      if (info.action !== 'result') return
      done()
      try {
        if (info.error) throw Error(errors[info.error] ?? errors.download)
        if (info.url !== url) throw Error(errors.different)
        const data = midiFromMessage(info.midi)
        const title = String(info.fileName || 'MuseScore.mid')
          .replace(/[\\/\u0000-\u001f]/g, ' ')
          .trim()
        resolve(new File([data], /\.midi?$/i.test(title) ? title : title + '.mid', { type: 'audio/midi' }))
      } catch (err) {
        reject(err)
      }
    }
    const timer = setTimeout(abort, 68000)
    document.addEventListener('arco-midi-response', receive)
    signal.addEventListener('abort', abort, { once: true })
    post('import', id, url)
  })
}
