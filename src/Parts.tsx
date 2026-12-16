import { type CSSProperties } from 'react'
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react'
import { playable, arrange } from './ensemble'
import type { Song } from './music'
import type { Mode } from './usePractice'
import { t as tr } from './i18n'

const levelsOf = (song: Song) => song.levels ?? song.tracks!.map((_, i) => (i === (song.part ?? 0) ? 1 : 0))

// One line: the part you play, and which parts you hear. Every change applies
// at once; volumes live in the mixer.
export function PartsBar({
  song,
  mode,
  apply,
  mixer,
}: {
  song: Song
  mode: Mode
  apply: (s: Song) => void
  mixer: () => void
}) {
  const tracks = song.tracks!
  const part = song.part ?? 0
  const levels = levelsOf(song)
  function choose(next: number) {
    // Swap roles: the old part keeps the new one's accompaniment volume and
    // the new part keeps your guide setting.
    const swapped = levels.map((v, i) => (i === next ? levels[part] : i === part ? levels[next] : v))
    apply(arrange(song, next, swapped))
  }
  const toggle = (i: number) =>
    apply(arrange(song, part, levels.map((v, k) => (k === i ? (v > 0 ? 0 : i === part ? 1 : 0.8) : v))))
  const muted = mode === 'follow'
  return (
    <div className="parts-bar">
      <label className="row part-pick">
        <span>{tr('Você toca', 'You play')}</span>
        <select aria-label={tr('Parte que você toca', 'Part you play')} value={part} onChange={(e) => choose(+e.target.value)}>
          {tracks.map((t, i) => (
            <option key={i} value={i} disabled={!playable(t)}>
              {t.label}
              {!playable(t) ? (tr(' · fora da extensão', ' · out of range')) : ''}
            </option>
          ))}
        </select>
      </label>
      <div className="row hear" role="group" aria-label={tr('Partes que você ouve', 'Parts you hear')}>
        <span>{tr('Ouço', 'I hear')}</span>
        {tracks.map((t, i) => {
          const own = i === part
          const silent = muted || (mode === 'assess' && own)
          const on = levels[i] > 0 && !silent
          return (
            <button
              key={i}
              className={'chip row' + (on ? ' on' : '') + (own ? ' own' : '')}
              aria-pressed={levels[i] > 0}
              disabled={silent}
              title={
                silent
                  ? muted
                    ? tr('Em Acompanhar, só o microfone é usado', 'In Follow mode, only the microphone is used')
                    : tr('Na avaliação, sua parte fica em silêncio', 'Your part is muted during assessment')
                  : (levels[i] > 0 ? tr('Silenciar ', 'Mute ') : tr('Ouvir ', 'Hear ')) + (own ? tr('a sua parte como guia', 'your part as a guide') : t.label)
              }
              onClick={() => toggle(i)}
            >
              {on ? <Volume2 size={14} /> : <VolumeX size={14} />}
              {own ? tr('Minha parte (guia)', 'My part (guide)') : t.label}
            </button>
          )
        })}
      </div>
      <button className="icon" title={tr('Volumes das partes', 'Part volumes')} aria-label={tr('Volumes das partes', 'Part volumes')} onClick={mixer}>
        <SlidersHorizontal size={17} />
      </button>
    </div>
  )
}

export function Mixer({ song, mode, apply }: { song: Song; mode: Mode; apply: (s: Song) => void }) {
  const tracks = song.tracks!
  const part = song.part ?? 0
  const levels = levelsOf(song)
  const set = (i: number, v: number) => apply(arrange(song, part, levels.map((x, k) => (k === i ? v : x))))
  return (
    <div className="stack part-editor">
      <p>
        {tr('Ajuste o volume de cada parte. Você toca ', 'Adjust each part’s volume. You play ')}<b>{tracks[part].label}</b>{tr('. Use a sua parte como guia e as demais como acompanhamento.', '. Use your part as a guide and the others as accompaniment.')}
      </p>
      <div className="mix-lanes">
        {tracks.map((t, i) => (
          <div key={i} className={'mix-lane' + (i === part ? ' chosen' : '')}>
            <div>
              <b>{t.label}</b>
              {i === part && <small>{tr('Minha parte · guia', 'My part · guide')}</small>}
            </div>
            <button
              className={'icon' + (levels[i] > 0 ? ' audible' : '')}
              title={(levels[i] ? tr('Silenciar ', 'Mute ') : tr('Ouvir ', 'Hear ')) + t.label}
              onClick={() => set(i, levels[i] > 0 ? 0 : 0.8)}
            >
              {levels[i] > 0 ? <Volume2 /> : <VolumeX />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              aria-label={tr('Volume de ', 'Volume for ') + t.label}
              value={Math.round(100 * levels[i])}
              style={{ '--fill': levels[i] * 100 + '%' } as CSSProperties}
              onChange={(e) => set(i, +e.target.value / 100)}
            />
            <span>{Math.round(levels[i] * 100)}%</span>
          </div>
        ))}
      </div>
      <small>
        {mode === 'follow'
          ? tr('Em Acompanhar, as partes ficam em silêncio e o Voluta só escuta o microfone.', 'In Follow mode, parts are muted and Voluta listens only to the microphone.')
          : mode === 'assess'
            ? tr('Na avaliação, sua parte fica em silêncio. Use fones para ouvir as demais.', 'Your part is muted during assessment. Use headphones to hear the others.')
            : tr('As mudanças valem na próxima vez que você tocar.', 'Changes take effect the next time you play.')}
      </small>
    </div>
  )
}
