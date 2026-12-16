export type Take = {
  name: string
  resultId?: string
} & (
  | { state: 'recording' | 'finishing' | 'failed' }
  | { state: 'ready'; audio: Blob }
)

export function audioExtension(mime: string) {
  switch (mime.split(';')[0]) {
    case 'audio/mp4':
      return 'm4a'
    case 'audio/ogg':
      return 'ogg'
    case 'audio/mpeg':
      return 'mp3'
    case 'audio/wav':
      return 'wav'
    default:
      return 'webm'
  }
}

// Only the practice session owns the microphone. The recorder reads its stream
// and can finish asynchronously after the session has released the tracks.
export class PracticeRecorder {
  private current?: { recorder: MediaRecorder; name: string; finishing: boolean; resultId?: string }

  constructor(private update: (take: Take) => void) {}

  get active() {
    return !!this.current && !this.current.finishing
  }

  start(stream: MediaStream, name: string) {
    this.dispose()
    const chunks: Blob[] = []
    try {
      const recorder = new MediaRecorder(stream)
      this.current = { recorder, name, finishing: false }
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data)
      }
      recorder.onerror = () => {
        if (recorder === this.current?.recorder) this.fail(name)
      }
      recorder.onstop = () => {
        // A previous encoder may finish after a new attempt has started.
        if (recorder !== this.current?.recorder) return
        if (!chunks.length) return this.fail(name)
        const { resultId } = this.current
        this.current = undefined
        const audio = new Blob(chunks, { type: chunks[0].type || recorder.mimeType })
        this.update({ state: 'ready', name, resultId, audio })
      }
      recorder.start()
      this.update({ state: 'recording', name })
    } catch {
      this.fail(name)
    }
  }

  finish(resultId?: string) {
    if (!this.current || this.current.finishing) return
    const { recorder, name } = this.current
    this.current.finishing = true
    this.current.resultId = resultId
    this.update({ state: 'finishing', name, resultId })
    try {
      if (recorder.state !== 'inactive') recorder.stop()
    } catch {
      this.fail(name)
    }
  }

  private fail(name: string) {
    const resultId = this.current?.resultId
    this.dispose()
    this.update({ state: 'failed', name, resultId })
  }

  dispose() {
    const recorder = this.current?.recorder
    this.current = undefined
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // The practice session still closes the microphone independently.
      }
    }
  }
}
