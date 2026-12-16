import { Download, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { t } from './i18n'
import { audioExtension, type Take } from './recording'

export function RecordingPlayer({ take, discard }: { take: Take; discard: () => void }) {
  const player = useRef<HTMLAudioElement>(null)
  const [url, setUrl] = useState('')
  const [playbackError, setPlaybackError] = useState(false)
  useLayoutEffect(() => {
    if (take.state !== 'ready') return
    const audio = player.current
    const source = URL.createObjectURL(take.audio)
    setUrl(source)
    return () => {
      audio?.pause()
      URL.revokeObjectURL(source)
    }
  }, [take])
  if (take.state === 'failed')
    return <p role="alert">{t('Não foi possível gravar o áudio.', 'Could not record audio.')}</p>
  if (take.state !== 'ready')
    return <p role="status">{t('Preparando gravação…', 'Preparing recording…')}</p>

  return (
    <section className="recording-player">
      <b>{t('Sua gravação', 'Your recording')} · {take.name}</b>
      <audio
        ref={player}
        controls
        src={url || undefined}
        aria-label={t('Sua gravação', 'Your recording')}
        onError={() => setPlaybackError(true)}
      />
      {playbackError && (
        <small role="alert">{t(
          'Não foi possível reproduzir aqui. Baixe o áudio para ouvir em outro aplicativo.',
          'Playback failed. Download the audio to listen in another app.',
        )}</small>
      )}
      <div className="row">
        <a className="row" href={url} download={`Voluta - ${take.name}.${audioExtension(take.audio.type)}`}>
          <Download size={16} /> {t('Baixar áudio', 'Download audio')}
        </a>
        <button className="row" onClick={discard}>
          <Trash2 size={16} /> {t('Apagar', 'Delete')}
        </button>
      </div>
      <small>{t(
        'Só nesta aba. Baixe o áudio antes de gravar de novo, recarregar ou fechar a página.',
        'Only in this tab. Download the audio before recording again, reloading or closing the page.',
      )}</small>
    </section>
  )
}
