import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { PracticeRecorder, audioExtension, type Take } from '../src/recording'

class Encoder {
  state = 'inactive'
  mimeType = 'audio/ogg'
  ondataavailable?: (event: { data: Blob }) => void
  onstop?: () => void
  onerror?: () => void
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
  }
  data(text: string) {
    this.ondataavailable?.({ data: new Blob([text]) })
  }
}

function fixture(t: TestContext) {
  const encoders: Encoder[] = []
  const original = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder')
  Object.defineProperty(globalThis, 'MediaRecorder', {
    configurable: true,
    value: class extends Encoder {
      constructor() {
        super()
        encoders.push(this)
      }
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'MediaRecorder', original)
    else Reflect.deleteProperty(globalThis, 'MediaRecorder')
  })
  const changes: Take[] = []
  const recorder = new PracticeRecorder((take) => changes.push(take))
  const start = () => recorder.start({} as MediaStream, 'Scale')
  start()
  return { recorder, encoders, changes, start }
}

test('Final chunks belong to the completed assessment even if stop is called twice', async (t) => {
  const { recorder, encoders: [encoder], changes } = fixture(t)
  assert.ok(recorder.active)
  encoder.data('first')
  recorder.finish('assessment')
  recorder.finish()
  assert.equal(encoder.state, 'inactive')
  assert.equal(recorder.active, false)
  encoder.data('')
  encoder.data('last')
  encoder.onstop!()
  assert.deepEqual(changes.map((take) => take.state), ['recording', 'finishing', 'ready'])
  const take = changes.at(-1)
  assert.ok(take?.state === 'ready')
  assert.equal(take.resultId, 'assessment')
  assert.equal(take.audio.type, 'audio/ogg')
  assert.equal(await take.audio.text(), 'firstlast')
})

test('Late events cannot overwrite a new recording or survive disposal', (t) => {
  const { recorder, encoders, changes, start } = fixture(t)
  recorder.finish('old')
  start()
  encoders[0].data('old')
  encoders[0].onerror!()
  encoders[0].onstop!()
  assert.equal(changes.at(-1)?.state, 'recording')
  recorder.dispose()
  assert.equal(encoders[1].state, 'inactive')
  encoders[1].onstop!()
  assert.equal(changes.length, 3)
})

test('Empty recordings and encoder errors do not offer unusable audio', (t) => {
  const { recorder, encoders, changes, start } = fixture(t)
  recorder.finish('silent')
  encoders[0].data('')
  encoders[0].onstop!()
  assert.deepEqual(changes.at(-1), { name: 'Scale', resultId: 'silent', state: 'failed' })
  start()
  encoders[1].onerror!()
  assert.equal(recorder.active, false)
  assert.equal(changes.at(-1)?.state, 'failed')
  Reflect.deleteProperty(globalThis, 'MediaRecorder')
  start()
  assert.equal(changes.at(-1)?.state, 'failed')
  assert.equal(recorder.active, false)
})

test('Downloads use the file extension of the browser encoder', () => {
  assert.equal(audioExtension('audio/mp4;codecs=mp4a.40.2'), 'm4a')
  assert.equal(audioExtension('audio/ogg;codecs=opus'), 'ogg')
  assert.equal(audioExtension('audio/webm;codecs=opus'), 'webm')
})
