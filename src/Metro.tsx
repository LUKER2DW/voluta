import { useEffect, type CSSProperties } from 'react'
import { Play, Square, Volume2, VolumeX, X } from 'lucide-react'
import { clamp, barAt, barEnd, barStart, indexAt, meterAt, noteName, type Song } from './music'
import { signatures } from './metronome'
import type { Practice } from './usePractice'
import { t, locale } from './i18n'

function BeatStrip({ p, signature }: { p: Practice; signature: string }) {
  const n = Number(signature.split('/')[0])
  const live = p.playing || p.solo
  return (
    <div
      className="beats"
      role="img"
      aria-label={live ? t('Tempo ', 'Beat ') + (p.pulse.beat + 1) + t(' de ', ' of ') + n : t('Compasso ', 'Time signature ') + signature}
    >
      {Array.from({ length: n }, (_, i) => {
        const on = live && i === p.pulse.beat
        return (
          <span key={i} className={(on ? 'struck ' : '') + (i === 0 ? 'downbeat' : '')}>
            {on && <i key={p.pulse.number} style={{ animationDuration: p.pulse.ms + 'ms' }} />}
            <b>{i + 1}</b>
          </span>
        )
      })}
    </div>
  )
}

function MelodyStrip({ p, song }: { p: Practice; song: Song }) {
  const playing = (p.playing || p.solo) && p.pulse.note !== undefined
  const index = playing ? p.pulse.note! : p.index
  const bar = barAt(song, index) - 1
  const from = barStart(song, bar + 1),
    to = barEnd(song, bar + 1),
    length = to - from
  const first = indexAt(song, from)
  const last = indexAt(song, to - 0.0001)
  const notes = song.notes.slice(first, last + 1)
  return (
    <div className="beats melody-beats" role="img" aria-label={t('Ritmo do compasso ', 'Rhythm of measure ') + (bar + 1)}>
      {notes.map((n, k) => {
        const on = playing && first + k === index && !p.pulse.rest
        const left = Math.max(n.at, from)
        const right = Math.min(n.at + n.duration, to)
        if (right <= left) return null
        return (
          <span
            key={k}
            className={on ? 'struck' : ''}
            style={{
              left: ((left - from) * 100) / length + '%',
              width: 'calc(' + ((right - left) * 100) / length + '% - 3px)',
            }}
            title={noteDuration(n.duration, meterAt(song, n.at)[1])}
          >
            {on && <i key={p.pulse.number} style={{ animationDuration: p.pulse.ms + 'ms' }} />}
            <b>{noteName(n.midi, song.key)}</b>
          </span>
        )
      })}
    </div>
  )
}

function noteDuration(n: number, denominator: number) {
  const types = [t('Semifusa', 'Sixty-fourth note'), t('Fusa', 'Thirty-second note'), t('Semicolcheia', 'Sixteenth note'), t('Colcheia', 'Eighth note'), t('Semínima', 'Quarter note'), t('Mínima', 'Half note'), t('Semibreve', 'Whole note')]
  const values = [0.0625, 0.125, 0.25, 0.5, 1, 2, 4]
  const basic = values.findIndex((x) => Math.abs(x - n) < 0.018)
  const dot = values.findIndex((x) => Math.abs(x * 1.5 - n) < 0.018)
  const name = basic >= 0
    ? types[basic]
    : dot >= 0
      ? t(types[dot] + ' pontuada', 'Dotted ' + types[dot].toLowerCase())
      : t('Duração', 'Duration')
  const beats = Math.round(((n * denominator) / 4) * 100) / 100
  return name + ' · ' + beats.toLocaleString(locale()) + (beats === 1 ? t(' tempo', ' beat') : t(' tempos', ' beats'))
}
export function MetroDisplay({ p, song, open }: { p: Practice; song: Song; open: () => void }) {
  const m = p.metro
  if (!m.enabled || (!m.visual && !p.solo)) return null
  return (
    <div className="metro-strip row">
      <button className="metro-value" onClick={open} title={t('Configurar metrônomo', 'Configure metronome')}>
        {p.meter} <span>· {p.metroBpm} BPM</span>
      </button>
      {m.visual ? (
        m.notes && !p.count ? (
          <MelodyStrip p={p} song={song} />
        ) : (
          <BeatStrip p={p} signature={p.meter} />
        )
      ) : (
        <span>{t('Som ligado', 'Sound on')}</span>
      )}
      <span className="duration">
        {p.solo && !m.notes
          ? t('Metrônomo', 'Metronome')
          : p.count
            ? t('Prepare-se', 'Get ready')
            : m.notes && p.pulse.rest
              ? t('Pausa', 'Rest')
              : noteDuration(
                  song.notes[m.notes ? (p.pulse.note ?? p.index) : p.index].duration,
                  meterAt(song, song.notes[p.index].at)[1],
                )}
      </span>
      <button
        className="icon"
        title={m.audible ? t('Silenciar metrônomo', 'Mute metronome') : t('Ouvir metrônomo', 'Hear metronome')}
        onClick={() => p.configure({ audible: !m.audible })}
      >
        {m.audible ? <Volume2 /> : <VolumeX />}
      </button>
      <button
        className="icon"
        title={p.solo ? t('Parar metrônomo', 'Stop metronome') : t('Desligar metrônomo', 'Turn off metronome')}
        onClick={() => (p.solo ? p.stop() : p.setMetronome(false))}
      >
        {p.solo ? <Square /> : <X />}
      </button>
    </div>
  )
}

export function MetroPanel({ p, song, close }: { p: Practice; song: Song; close: () => void }) {
  const m = p.metro
  const locked = p.playing && p.mode === 'assess'
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [close])
  function tempo(value: number) {
    const v = clamp(Math.round(value), 30, 220)
    if (m.linked) p.tempo(v)
    else p.configure({ bpm: v })
  }
  return (
    <section aria-label={t('Ajustes do metrônomo', 'Metronome settings')} className="metro-dock">
      <header className="row">
        <strong>{t('Metrônomo', 'Metronome')}</strong>
        <button
          role="switch"
          aria-label={t('Ativar metrônomo', 'Enable metronome')}
          aria-checked={m.enabled}
          className="row"
          onClick={() => p.setMetronome(!m.enabled)}
        >
          {m.enabled ? t('Ligado', 'On') : t('Desligado', 'Off')}
          <span className={'switch' + (m.enabled ? ' checked' : '')} />
        </button>
        <button className="solo-button row" onClick={p.toggleSolo}>
          {p.solo ? (
            <>
              <Square size={14} />
              {t('Parar metrônomo', 'Stop metronome')}
            </>
          ) : (
            <>
              <Play size={14} />
              {t('Tocar só o metrônomo', 'Play metronome only')}
            </>
          )}
        </button>
        <button className="icon" title={t('Fechar metrônomo', 'Close metronome')} aria-label={t('Fechar ajustes', 'Close settings')} onClick={close}>
          <X />
        </button>
      </header>
      <div className="row dock-controls">
        <select
          aria-label={t('Modo do metrônomo', 'Metronome mode')}
          value={m.notes ? 'notes' : m.linked ? 'song' : 'free'}
          onChange={(e) =>
            p.configure({
              notes: e.target.value === 'notes',
              linked: e.target.value !== 'free',
              enabled: true,
              bpm: p.bpm,
              meter: song.meter.join('/'),
            })
          }
        >
          <option value="song">{t('Seguir a música', 'Follow the piece')}</option>
          <option value="notes">{t('Seguir as notas', 'Follow the notes')}</option>
          <option value="free">{t('Independente', 'Independent')}</option>
        </select>
        <select
          aria-label={t('Compasso do metrônomo', 'Metronome time signature')}
          value={p.meter}
          onChange={(e) =>
            p.configure({ linked: false, meter: e.target.value, bpm: p.metroBpm, enabled: true })
          }
        >
          {[...new Set([...signatures, song.meter.join('/')])].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <label className="row bpm-dock">
          <input
            type="number"
            aria-label={t('BPM do metrônomo', 'Metronome BPM')}
            key={p.metroBpm}
            min="30"
            max="220"
            defaultValue={p.metroBpm}
            disabled={locked && m.linked}
            onBlur={(e) => {
              if (e.target.value) tempo(+e.target.value)
              else e.target.value = String(p.metroBpm)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          BPM
        </label>
        <div className="row dock-sound">
          <label className="row">
            <input
              type="checkbox"
              checked={m.visual}
              onChange={() => p.configure({ visual: !m.visual, enabled: true })}
            />
            Visual
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={m.audible}
              onChange={() => p.configure({ audible: !m.audible, enabled: true })}
            />
            {t('Som', 'Sound')}
          </label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
              aria-label={t('Volume do metrônomo', 'Metronome volume')}
            value={m.audible ? m.volume : 0}
            style={{ '--fill': (m.audible ? m.volume * 100 : 0) + '%' } as CSSProperties}
            onChange={(e) =>
              p.configure({ volume: +e.target.value, audible: +e.target.value > 0, enabled: true })
            }
          />
        </div>
      </div>
    </section>
  )
}
