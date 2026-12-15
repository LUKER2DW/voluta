import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { writeMidi } from 'midi-file'
import { scoreURL, midiFromMessage } from '../src/scoreLink'
import { midiDraft } from '../src/import'
import { officialPage } from '../server/musescore'

const script = readFileSync(new URL('../public/arco-midi.user.js', import.meta.url), 'utf8')
const url = 'https://musescore.com/user/35077848/scores/6728747'
const id = '38b4ac19-962b-4bc5-b7cb-f8bd52731474'
const midi = Buffer.from(
  writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
    tracks: [
      [
        { type: 'trackName', deltaTime: 0, text: Buffer.from('B♭ Clarinet\0', 'utf8').toString('latin1') },
        { type: 'noteOn', channel: 0, deltaTime: 0, noteNumber: 69, velocity: 90 },
        { type: 'noteOff', channel: 0, deltaTime: 480, noteNumber: 69, velocity: 0 },
        { type: 'endOfTrack', deltaTime: 0 },
      ],
    ],
  }),
)

test('Normaliza o link da partitura, sem parâmetros de compartilhamento ou endereços externos', () => {
  assert.equal(scoreURL(url), url)
  assert.equal(scoreURL(url.replace('/user/', '/pt-BR/user/') + '/?share=copy#x'), url)
  assert.equal(scoreURL(url.replace('https:', 'https\\:')), url)
  assert.equal(scoreURL('https://musescore.com/user/35077848/scores/6728747/data'), undefined)
  assert.equal(scoreURL('https://musescore.com:8000/user/35077848/scores/6728747'), undefined)
})

test('Rejeita resposta não musical e preserva caracteres Unicode no nome da parte', () => {
  assert.throws(() => midiFromMessage('PGh0bWw+'))
  assert.throws(() => midiFromMessage('TVRoZA!'))
  const draft = midiDraft(midiFromMessage(midi.toString('base64')), 'Exemplo')
  assert.equal(draft.tracks[0].label, 'B♭ Clarinet')
})

test('A versão instalada inicializa no Arco e ignora outros endereços locais', () => {
  for (const origin of ['http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:3000']) {
    const replies: string[] = []
    const document = Object.assign(new EventTarget(), { documentElement: { dataset: {} } })
    document.addEventListener('arco-midi-response', (event) =>
      replies.push(JSON.parse((event as CustomEvent).detail).action),
    )
    runInNewContext(script, { document, location: new URL(origin), CustomEvent })
    document.dispatchEvent(
      new CustomEvent('arco-midi-request', { detail: JSON.stringify({ action: 'hello' }) }),
    )
    assert.deepEqual(replies, origin.endsWith('3000') ? [] : ['ready', 'ready'])
  }
})
test('O auxiliar só age na partitura pedida e não aciona o botão de uma edição oficial', () => {
  for (const kind of ['official', 'different', 'unrequested', 'community']) {
    let action = 0,
      reply = '',
      poll: undefined | (() => void)
    const page = {
      Element: class {
        attachShadow() {
          return {}
        }
      },
      HTMLAnchorElement: class extends EventTarget {},
      UGAPP: { store: { page: { data: { score: { is_official: kind === 'official' } } } } },
    }
    const document = {
      querySelector: (s: string) =>
        s.includes('al:ios:url')
          ? { content: 'musescore://score/' + (kind === 'different' ? '123' : '6728747') }
          : s.startsWith('#')
            ? {
                shadowRoot: {
                  querySelectorAll: () => [{ textContent: 'Download MIDI', click: () => action++ }],
                },
              }
            : null,
    }
    const attach = page.Element.prototype.attachShadow
    runInNewContext(script, {
      location: new URL(url + '#arco-midi=' + id),
      document,
      unsafeWindow: page,
      GM_getValue: () => (kind === 'unrequested' ? undefined : { url, until: Date.now() + 5000 }),
      GM_setValue: (_key: string, result: { error?: string; progress: string }) => {
        reply = result.error || result.progress
      },
      setTimeout: () => 1,
      setInterval: (fn: () => void) => {
        poll = fn
        return 2
      },
      clearTimeout,
      clearInterval,
    })
    poll?.()
    assert.equal(action, kind === 'community' ? 1 : 0)
    assert.equal(reply, kind === 'unrequested' ? '' : kind === 'community' ? 'midi' : kind)
    assert.equal(page.Element.prototype.attachShadow, attach)
  }
  assert.equal(officialPage('<meta content="Official Scores" property="musescore:author">'), true)
  assert.equal(officialPage('<meta content="Student" property="musescore:author">'), false)
})
