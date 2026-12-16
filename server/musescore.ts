import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { scoreURL } from '../src/scoreLink.ts'
export { scoreURL }

const run = promisify(execFile)
const cli = resolve('node_modules/dl-librescore/dist/cli.js')
const unavailable =
  'O servidor não conseguiu acessar esta partitura. Instale o auxiliar do Voluta junto com o LibreScore no Tampermonkey e recarregue o Voluta, ou escolha um MIDI local.'
class ImportError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}
export function officialPage(html: string) {
  const tags = html.match(/<meta\s+[^>]*>/gi) ?? []
  return tags.some(
    (tag) =>
      /property=['"]musescore:author['"]/i.test(tag) &&
      /content=['"](?:Official Scores|Official Author|Hal Leonard|Faber|Made By Muse|ArrangeMe)['"]/i.test(
        tag,
      ),
  )
}

async function checkPage(input: string, signal: AbortSignal) {
  const response = await fetch(input, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
    redirect: 'manual',
  })
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 403)
      throw new ImportError(
        403,
        'O MuseScore pediu uma verificação no navegador. Ative o auxiliar do Voluta e o LibreScore no Tampermonkey e recarregue a página.',
      )
    if (response.status === 404)
      throw new ImportError(404, 'Não encontrei essa partitura. Confira o link ou abra o arquivo local.')
    throw new ImportError(502, unavailable)
  }
  const html = await response.text()
  if (officialPage(html))
    throw new ImportError(422, 'Essa edição é oficial. Escolha um arranjo da comunidade.')
}

type Download = { data: Buffer; name: string }
export async function download(url: string, signal: AbortSignal): Promise<Download> {
  const input = scoreURL(url)
  if (!input) throw Error('Endereço inválido.')
  await checkPage(input, signal)
  const folder = await mkdtemp(join(tmpdir(), 'arco-'))
  try {
    // Pass arguments without a shell. The CLI can also open local files, so
    // validate the URL first and confine its output to a fresh directory.
    const { stderr } = await run(
      process.execPath,
      [
        '--permission',
        '--allow-fs-read=' + resolve('node_modules'),
        '--allow-fs-read=' + folder,
        '--allow-fs-write=' + folder,
        ...(process.allowedNodeEnvironmentFlags.has('--allow-net') ? ['--allow-net'] : []),
        cli,
        '-i',
        input,
        '-t',
        'midi',
        '-o',
        folder,
      ],
      {
        timeout: 24000,
        windowsHide: true,
        signal,
        cwd: folder,
        maxBuffer: 512 * 1024,
        env: {
          SystemRoot: process.env.SystemRoot,
          LANG: 'en_US.UTF-8',
          TEMP: folder,
          TMP: folder,
          HOME: folder,
          NO_COLOR: '1',
        },
      },
    )
    const midi = (await readdir(folder, { withFileTypes: true })).find(
      (f) => f.isFile() && /\.midi?$/i.test(f.name),
    )
    if (!midi) {
      if (/permission|denied|module not found/i.test(stderr))
        console.warn('LibreScore indisponível. Verifique as dependências do servidor.')
      throw Error(unavailable)
    }
    const file = join(folder, midi.name)
    if ((await stat(file)).size > 8 * 1024 * 1024) throw Error('MIDI muito grande.')
    const data = await readFile(file)
    if (data.subarray(0, 4).toString() !== 'MThd') throw Error(unavailable)
    return { data, name: midi.name }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

const englishErrors: Record<number, string> = {
  400: 'Paste the HTTPS link to a community score, such as musescore.com/user/123/scores/456.',
  403: 'MuseScore requires browser verification. Check the Voluta helper and LibreScore, or choose a local MIDI file.',
  404: 'Score not found. Check the link or open a local file.',
  405: 'Use the import form.',
  413: 'The URL is too long.',
  422: 'This is an official edition. Choose a community arrangement.',
  429: 'Wait for the current import to finish.',
  502: 'Could not retrieve this score. Use the Voluta helper with LibreScore or choose a local MIDI file.',
  504: 'MuseScore timed out. Try again or choose a local file.',
}

let running = 0
export async function importMidi(req: IncomingMessage, res: ServerResponse, downloadFile = download) {
  const fail = (status: number, error: string, en = englishErrors[status]) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    const english = /^en\b/i.test(req.headers['accept-language'] ?? '')
    res.end(JSON.stringify({ error: english ? en ?? error : error }))
  }
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
    return fail(405, 'Use o formulário de importação.')
  if (
    req.headers.origin &&
    !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)
  )
    return fail(403, 'Origem inválida.', 'Invalid origin.')
  if (running >= 2) return fail(429, 'Aguarde a importação em andamento.')
  let url
  try {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 4096) return fail(413, 'Endereço muito longo.')
    }
    url = scoreURL(JSON.parse(body).url)
  } catch {
    /* invalid body */
  }
  if (!url) return fail(400, 'Cole o link HTTPS de uma partitura, como musescore.com/user/123/scores/456.')
  const abort = new AbortController()
  res.once('close', () => abort.abort())
  running++
  try {
    const { name, data } = await downloadFile(url, abort.signal)
    res.writeHead(200, {
      'Content-Type': 'audio/midi',
      'X-Score-Name': encodeURIComponent(name),
      'Cache-Control': 'no-store',
    })
    res.end(data)
  } catch (err) {
    if (!res.destroyed) {
      if (err instanceof ImportError) return fail(err.status, err.message)
      const timeout =
        !!(err as { killed?: boolean }).killed || (err instanceof Error && err.name === 'TimeoutError')
      fail(
        timeout ? 504 : 502,
        timeout ? 'O MuseScore demorou a responder. Tente de novo ou envie o arquivo.' : unavailable,
      )
    }
  } finally {
    running--
  }
}
