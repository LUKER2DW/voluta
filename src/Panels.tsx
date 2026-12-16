import { baseUrl, onPages } from './site'
import { useEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  CircleHelp,
  FileMusic,
  Gauge,
  Mic,
  Music2,
  Search,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react'
import {
  barAt,
  clamp,
  clock,
  frequency,
  fullName,
  keyName,
  noteName,
  measures,
  strings,
  total,
  type Song,
} from './music'
import type { Settings } from './main'
import type { Loop } from './Score'
import type { Draft } from './import'
import type { Result } from './analysis'
import {playable,ensembleLength} from './ensemble'
import { sound, emptyReading } from './audio'
import { discoverHelper, requestBrowserMidi, scoreURL } from './scoreLink'
import { t, locale } from './i18n'

export function Library({
  songs,
  selected,
  select,
  remove,
  upload,
}: {
  songs: Song[]
  selected: string
  select: (s: Song) => void
  remove: (s: Song) => void
  upload: () => void
}) {
  const [search, setSearch] = useState('')
  const [confirm, setConfirm] = useState('')
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const filtered = songs.filter((s) => normalize(s.name + ' ' + s.composer).includes(normalize(search)))
  return (
    <div className="stack">
      <label className="search row">
        <Search size={18} />
        <input
          type="search"
          placeholder={t('Buscar por música ou compositor', 'Search by piece or composer')}
          aria-label={t('Buscar música', 'Search pieces')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="library-list">
        {filtered.map((s) => (
          <div key={s.id} className={'library-item row' + (s.id === selected ? ' selected' : '')}>
            <button className="row" onClick={() => select(s)}>
              {s.cover ? (
                <img className="art" src={s.cover} alt="" />
              ) : (
                <span className="art">
                  <Music2 size={18} />
                </span>
              )}
              <span className="truncate">
                <b>{s.name}</b>
                <small>
                  {s.composer} · {keyName(s)}
                </small>
              </span>
              <time>{clock((total(s) * 60) / s.bpm)}</time>
            </button>
            {s.imported && (
              <button className="icon delete" title={t('Excluir da biblioteca', 'Remove from library')} onClick={() => setConfirm(s.id)}>
                <Trash2 size={15} />
              </button>
            )}
            {confirm === s.id && (
              <div className="confirm row">
                {t('Excluir esta música? ', 'Remove this piece? ')}<button onClick={() => setConfirm('')}>{t('Cancelar', 'Cancel')}</button>
                <button
                  onClick={() => {
                    setConfirm('')
                    remove(s)
                  }}
                >
                  {t('Excluir', 'Remove')}
                </button>
              </div>
            )}
          </div>
        ))}
        {!filtered.length && <p>{t('Nenhuma música encontrada. Tente outro nome ou importe uma partitura.', 'No pieces found. Try another name or import a score.')}</p>}
      </div>
      <button className="primary" onClick={upload}>
        <Upload size={17} />
        {t('Importar partitura', 'Import score')}
      </button>
    </div>
  )
}

export function ImportPanel({ add }: { add: (s: Song, file?: File) => Promise<void> }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [url, setUrl] = useState('')
  const [fetching, setFetching] = useState(false)
  const [helper, setHelper] = useState(false)
  const [progress, setProgress] = useState('')
  const [link, setLink] = useState<string>()
  useEffect(() => {
    if (!onPages) return discoverHelper(() => setHelper(true))
  }, [])
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const source = useRef<File | null>(null)
  const [track, setTrack] = useState(0)
  const [shift, setShift] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  async function load(file?: File, direct = false) {
    if (!file || loading) return
    const sourceUrl = direct ? scoreURL(url) : undefined
    setLink(sourceUrl)
    setLoading(true)
    setError('')
    try {
      const { importScore } = await import('./import')
      const data = await importScore(file)
      source.current = file
      const available=data.tracks.findIndex(t=>playable(t))
      const violin=data.tracks.findIndex(t=>playable(t)&&(/violin|violon(?!cell)|geige/i.test(t.label)||t.program===40))
      const selected=violin>=0?violin:Math.max(0,available)
      if(direct&&data.tracks.length===1&&available>=0){
        if(!controller.current?.signal.aborted)await store(data,file,selected,0,sourceUrl)
        return
      }
      setTrack(selected)
      setShift(0)
      setDraft(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Arquivo inválido. Tente exportar de novo pelo MuseScore.', 'Invalid file. Try exporting it again from MuseScore.'))
    } finally {
      setLoading(false)
      if (input.current) input.current.value = ''
    }
  }
  async function byLink() {
    if (fetching || loading) return
    const input = scoreURL(url)
    if (!input) {
      setError(t('Cole o endereço HTTPS de uma partitura da comunidade do MuseScore.', 'Paste the HTTPS link to a score on the MuseScore community site.'))
      return
    }
    setError('')
    setFetching(true)
    const task = new AbortController()
    controller.current = task
    try {
      if (helper) {
        setProgress(t('Abrindo partitura…', 'Opening score…'))
        const file = await requestBrowserMidi(input, task.signal, setProgress)
        if (!task.signal.aborted) await load(file, true)
        return
      }
      const response = await fetch('/api/musescore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': locale() },
        body: JSON.stringify({ url: input }),
        signal: task.signal,
      })
      if (!response.ok || !response.headers.get('content-type')?.includes('audio/midi')) {
        const body = await response.json().catch(() => null)
        throw Error(
          body?.error ||
            t('A importação por link precisa do servidor local do Voluta. Você também pode escolher um arquivo.', 'Link import requires the local Voluta server. You can also choose a file.'),
        )
      }
      const name = decodeURIComponent(response.headers.get('X-Score-Name') || 'MuseScore.mid')
      await load(new File([await response.blob()], name), true)
    } catch (e) {
      if (!task.signal.aborted) setError((e as Error).message)
    } finally {
      setFetching(false)
    }
  }
  const line = draft?.tracks[track]
  const invalid = line?.notes.some((n) => n.midi + shift < 55 || n.midi + shift > 95)
  async function store(draft:Draft,file:File,part:number,transpose:number,sourceUrl?:string){
    const {tracks:raw,converted,...intro}=draft
    const tracks=raw.map(t=>transpose?{...t,notes:t.notes.map(n=>({...n,midi:n.midi+transpose})),events:t.events?.map(n=>({...n,midi:n.midi+transpose})).filter(n=>n.midi>=0&&n.midi<=127)}:t)
    const display=tracks[part]
    const format=file.name.split('.').at(-1)?.toUpperCase().replace(/^MID$/,'MIDI')
    const song:Song={...intro,name:intro.name.trim(),id:crypto.randomUUID(),sourceUrl,imported:true,
      info:display.label,format,notes:display.notes,tracks,part,levels:tracks.map((_,i)=>i===part?1:0),length:ensembleLength(tracks),transpose,
      composer:sourceUrl&&format==='MIDI'?'MuseScore · '+display.label:intro.composer}
    await add(song,converted??file)
  }
  function confirm(){
    if(!draft||!line||invalid||!source.current)return
    void store(draft,source.current,track,shift,link)
  }
  return (
    <div className="stack">
      <input
        ref={input}
        hidden
        type="file"
        accept=".midi,.mid,.xml,.musicxml,.mxl,.mscz,.mscx"
        onChange={(e) => load(e.target.files?.[0])}
      />
      {!draft && (
        <>
          {!onPages && (
            <form
              data-arco-import=""
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                void byLink()
              }}
            >
              <label>
                {t('Link do MuseScore', 'MuseScore link')}
                <input
                  type="text"
                  inputMode="url"
                  disabled={fetching}
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://musescore.com/user/…/scores/…"
                />
              </label>
              <button className="primary" disabled={loading || fetching || !url.trim()}>
                {fetching ? (helper ? progress : t('Buscando no MuseScore…', 'Searching MuseScore…')) : t('Importar por link', 'Import from link')}
              </button>
              {fetching && (
                <button type="button" onClick={() => controller.current?.abort()}>
                  {t('Cancelar importação', 'Cancel import')}
                </button>
              )}
              {helper ? (
                <small className="good">
                  {t('Auxiliar conectado. O LibreScore abre a partitura em uma aba temporária.', 'Helper connected. LibreScore opens the score in a temporary tab.')}
                </small>
              ) : (
                <small>
                  {t('Já usa o LibreScore no Tampermonkey?', 'Already using LibreScore in Tampermonkey?')}{' '}
                  <a href="/arco-midi.user.js" target="_blank" rel="noreferrer">
                    {t('Instale o auxiliar do Voluta', 'Install the Voluta helper')}
                  </a>{' '}
                  {t('e recarregue esta página para importar pelo navegador.', 'and reload this page to import in your browser.')}
                </small>
              )}
            </form>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button
            disabled={loading || fetching}
            className="drop"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!fetching) void load(e.dataTransfer.files[0])
            }}
          >
            <FileMusic size={36} />
            <b>{loading ? t('Lendo partitura…', 'Reading score…') : t('Escolha ou arraste um arquivo', 'Choose or drop a file')}</b>
            <small>{t('MIDI, MusicXML, MXL, MSCZ ou MSCX · até 8 MB', 'MIDI, MusicXML, MXL, MSCZ, or MSCX · up to 8 MB')}</small>
          </button>
          <small>
            {t('No MuseScore Studio, use ', 'In MuseScore Studio, use ')}<b>{t('Arquivo → Exportar → MusicXML', 'File → Export → MusicXML')}</b>{t(' para preservar as marcações. ', ' to preserve the markings. ')}
            {t('Use apenas partituras que você tem permissão para baixar. ', 'Only use scores you have permission to download. ')}
            {onPages
              ? t('A importação por link exige a versão local. Se o arquivo MSCZ ou MSCX for incompatível, exporte em MusicXML.', 'Link import requires the local version. If the MSCZ or MSCX file is incompatible, export it as MusicXML.')
              : t('A importação por link usa o LibreScore e traz apenas o MIDI.', 'Link import uses LibreScore and provides MIDI only.')}
          </small>
          <small>
            <a href={t('https://github.com/LUKER2DW/voluta/blob/main/README.pt-BR.md#importar-partituras', 'https://github.com/LUKER2DW/voluta/blob/main/docs/importing.md')} target="_blank" rel="noreferrer">
              {t('Guia do MuseScore e LibreScore', 'MuseScore and LibreScore guide')}
            </a>
            {' · '}
            <a href={baseUrl + 'first-shift.musicxml'} download>{t('Baixar exemplo MusicXML', 'Download MusicXML example')}</a>
          </small>
        </>
      )}
      {draft && line && (
        <>
          <label>
            {t('Nome da música', 'Piece title')}
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label>
            {t('Pauta para estudar', 'Part to study')}
            <select value={track} onChange={(e) => setTrack(+e.target.value)}>
              {draft.tracks.map((track, i) => (
                <option key={i} value={i}>
                  {track.label} ({track.notes.length} {track.notes.length === 1 ? t('nota', 'note') : t('notas', 'notes')})
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Transposição', 'Transposition')}
            <select value={shift} onChange={(e) => setShift(+e.target.value)}>
              {[-24, -12, 0, 12, 24].map((n) => (
                <option key={n} value={n}>
                  {n
                    ? (n < 0 ? '−' : '+') + Math.abs(n / 12) + t(' oitava', ' octave') + (Math.abs(n) === 24 ? 's' : '')
                    : t('Altura original', 'Original pitch')}
                </option>
              ))}
            </select>
          </label>
          <p>
            {draft.tracks.length > 1 && t(
              `As ${draft.tracks.length} partes ficarão disponíveis. Escolha o acompanhamento em Ouço. `,
              `All ${draft.tracks.length} parts will be available. Choose backing parts under I hear. `,
            )}
            {t('O dedilhado segue a nota mais aguda de cada acorde.', 'Fingering follows the highest note in each chord.')}
          </p>
          {invalid && (
            <p className="error">
              {t(
                `A parte ultrapassa a extensão de ${fullName(55)} a ${fullName(95)}. Ajuste a oitava ou escolha outra voz.`,
                `This part exceeds the ${fullName(55)}–${fullName(95)} range. Adjust the octave or choose another part.`,
              )}
            </p>
          )}
          {line.notes.length > 12000 && (
            <p className="error">{t('Escolha uma parte menor, com até 12 mil notas.', 'Choose a shorter part with up to 12,000 notes.')}</p>
          )}
          {source.current && !/\.midi?$/i.test(source.current.name) && !shift && (
            <small>{t('A vista impressa preserva as indicações do arquivo e permite alternar entre sua parte e a grade completa.', 'The printed view preserves the score markings and lets you switch between your part and the full score.')}</small>
          )}
          <button
            className="primary"
            disabled={invalid || !draft.name.trim() || line.notes.length > 12000}
            onClick={confirm}
          >
            {t('Adicionar à biblioteca', 'Add to library')}
          </button>
          <button onClick={() => setDraft(null)}>{t('Escolher outro arquivo', 'Choose another file')}</button>
        </>
      )}
    </div>
  )
}

export function Tuner({ reference, change }: { reference: number; change: (v: number) => void }) {
  const [listening, setListening] = useState(false)
  const [pending, setPending] = useState(false)
  const [selected, setSelected] = useState(0)
  const [reading, setReading] = useState(emptyReading)
  const [error, setError] = useState('')
  const note = selected || reading.midi
  const cents = reading.midi ? (reading.midi - note) * 100 + reading.cents : 0
  const accurate = !!reading.midi && Math.abs(cents) <= 5
  useEffect(
    () => () => {
      sound.closeMic()
      sound.stop()
    },
    [],
  )
  function stop() {
    sound.closeMic()
    setPending(false)
    setListening(false)
    setReading(emptyReading)
  }
  async function start() {
    if (listening || pending) {
      stop()
      return
    }
    setError('')
    setPending(true)
    sound.stop()
    try {
      const stream = await sound.listen(
        (r) => setReading(r),
        () => {
          stop()
          setError(t('A entrada de áudio foi desconectada.', 'Audio input was disconnected.'))
        },
      )
      setListening(!!stream)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="tuner stack">
      <div className="row string-tabs">
        {[0, ...strings].map((n) => (
          <button className={n === selected ? 'selected' : ''} key={n} onClick={() => setSelected(n)}>
            {n ? fullName(n) : 'Auto'}
          </button>
        ))}
      </div>
      <div className={'tuner-face' + (accurate ? ' good' : '')}>
        <strong>{note ? fullName(note) : '—'}</strong>
        <span>
          {reading.midi
            ? reading.hz.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' Hz · ' + (cents > 0 ? '+' : '') + cents.toLocaleString(locale()) + ' ¢'
            : selected
              ? frequency(note, reference).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' Hz'
              : t('Toque uma nota por vez', 'Play one note at a time')}
        </span>
        <div className="meter">
          {Array.from({ length: 41 }, (_, i) => (
            <i key={i} />
          ))}
          <b style={{ left: 50 + clamp(cents, -50, 50) + '%' }} />
        </div>
        <div className="meter-labels row">
          <span>−50</span>
          <span>0</span>
          <span>+50</span>
        </div>
        <b>
          {!reading.midi
            ? listening
              ? t('Ouvindo…', 'Listening…')
              : t('Microfone desligado', 'Microphone off')
            : accurate
              ? t('Afinado', 'In tune')
              : cents > 0
                ? t('Agudo · abaixe a nota', 'Sharp · lower the pitch')
                : t('Grave · suba a nota', 'Flat · raise the pitch')}
        </b>
      </div>
      <label className="row">
        {t(noteName(69) + ' de referência', 'Reference ' + noteName(69))}
        <select value={reference} onChange={(e) => change(+e.target.value)}>
          {[415, 432, 438, 439, 440, 441, 442, 443, 444].map((v) => (
            <option key={v} value={v}>
              {v} Hz
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary" onClick={start}>
        {pending || listening ? (
          <>
            <Square size={16} />
            {pending ? t('Cancelar', 'Cancel') : t('Parar escuta', 'Stop listening')}
          </>
        ) : (
          <>
            <Mic size={18} /> {t('Ativar microfone', 'Enable microphone')}
          </>
        )}
      </button>
      <button
        className="row centered"
        onClick={() => {
          sound.stop()
          sound.play(note || 69, 2, 0, true)
        }}
      >
        <Volume2 size={17} />
        {t('Ouvir', 'Hear')} {fullName(note || 69)}
      </button>
      <small>{t('O áudio é processado aqui e não é gravado.', 'Audio is processed here and is not recorded.')}</small>
    </div>
  )
}

export function Options({
  settings: s,
  update,
  help,
}: {
  settings: Settings
  update: (s: Partial<Settings>) => void
  help: () => void
}) {
  return (
    <div className="stack opts">
      <label>
        {t('Idioma', 'Language')}
        <select
          value={s.language}
          onChange={(e) => update({ language: e.target.value === 'en-US' ? 'en-US' : 'pt-BR' })}
        >
          <option value="pt-BR" lang="pt-BR">Português (Brasil)</option>
          <option value="en-US" lang="en">English</option>
        </select>
      </label>
      <label>
        {t('Som do violino', 'Violin sound')}
        <select value={s.bank} onChange={(e) => update({ bank: e.target.value })}>
          <option value="solo">{t('Solo por corda', 'Solo by string')}</option>
          <option value="vibrato">{t('Solo com vibrato', 'Solo with vibrato')}</option>
        </select>
      </label>
      <label>
        {t('Nomes das notas', 'Note names')}
        <select value={s.letters ? 'letters' : 'latin'} onChange={(e) => update({ letters: e.target.value === 'letters' })}>
          <option value="latin">Dó, Ré, Mi</option>
          <option value="letters">C, D, E</option>
        </select>
      </label>
      <label>
        {t('Tolerância da escuta', 'Listening tolerance')}
        <select value={s.tolerance} onChange={(e) => update({ tolerance: +e.target.value })}>
          <option value={30}>{t('Rigorosa · 30 cents', 'Strict · 30 cents')}</option>
          <option value={50}>{t('Normal · 50 cents', 'Normal · 50 cents')}</option>
          <option value={75}>{t('Flexível · 75 cents', 'Flexible · 75 cents')}</option>
        </select>
      </label>
      <label>
        {t('Tema', 'Theme')}
        <select
          value={s.light ? 'light' : 'dark'}
          onChange={(e) => update({ light: e.target.value === 'light' })}
        >
          <option value="dark">{t('Escuro', 'Dark')}</option>
          <option value="light">{t('Claro', 'Light')}</option>
        </select>
      </label>
      <label>
        {t('Exibir nomes das notas', 'Show note names')}
        <input type="checkbox" checked={s.names} onChange={(e) => update({ names: e.target.checked })} />
      </label>
      <label>
        {t('Mostrar os outros dedos', 'Show other fingers')}
        <input type="checkbox" checked={s.guides} onChange={(e) => update({ guides: e.target.checked })} />
      </label>
      <label>
        {t('Comprimento da corda', 'String length')}
        <select value={s.scale} onChange={(e) => update({ scale: +e.target.value })}>
          {[328, 325, 310, 285, 260, 235].map((v) => (
            <option key={v} value={v}>
              {v} mm
            </option>
          ))}
        </select>
      </label>
      <p>
        {t(
          'Use a distância entre a pestana e o cavalete para estimar onde apoiar cada dedo. Confirme a afinação de ouvido ou no afinador.',
          'Use the distance from the nut to the bridge to estimate finger placement. Check the pitch by ear or with the tuner.',
        )}
      </p>
      <button className="primary" onClick={help}>
        <CircleHelp size={18} />
        {t('Guia de estudo e atalhos', 'Study guide and shortcuts')}
      </button>
      <small>
        {t('Conversão por ', 'Conversion by ')}{' '}
        <a href="https://github.com/LibreScore/webmscore" target="_blank" rel="noreferrer">
          LibreScore
        </a>
        {t('. Violino por corda de Leonid Iogansen, ', '. Solo violin samples by Leonid Iogansen, ')}{' '}
        <a
          href="https://theremin.music.uiowa.edu/MIS-Pitches-2012/MISViolin2012.html"
          target="_blank"
          rel="noreferrer"
        >
          University of Iowa
        </a>
        {t('. Violino com vibrato de Sam Gossner e Simon Dalzell, ', '. Violin with vibrato by Sam Gossner and Simon Dalzell, ')}{' '}
        <a href="https://github.com/sgossner/VSCO-2-CE" target="_blank" rel="noreferrer">
          VS Chamber Orchestra Community Edition
        </a>{' '}
        (CC0).
      </small>
    </div>
  )
}
export function LoopPanel({
  song,
  current,
  loop,
  apply,
}: {
  song: Song
  current: number
  loop: Loop | null
  apply: (v: Loop | null) => void
}) {
  const [first, setFirst] = useState(loop?.first || current)
  const [last, setLast] = useState(loop?.last || Math.min(current + 3, measures(song)))
  const ok =
    Number.isInteger(first) &&
    Number.isInteger(last) &&
    first > 0 &&
    last >= first &&
    last <= measures(song) &&
    song.notes.some((_, i) => barAt(song, i) >= first && barAt(song, i) <= last)
  return (
    <div className="stack">
      <p>
        {t('Escolha os compassos de 1 a ', 'Choose measures 1 to ')}{measures(song)}{t('. Em Avaliar, o trecho é tocado uma vez por tentativa.', '. In Assess mode, the passage plays once per attempt.')}
      </p>
      <div className="row loop-inputs">
        <label>
          {t('Primeiro compasso', 'First measure')}
          <input
            type="number"
            min={1}
            max={measures(song)}
            value={first || ''}
            onChange={(e) => setFirst(+e.target.value)}
          />
        </label>
        <label>
          {t('Último compasso', 'Last measure')}
          <input
            type="number"
            min={1}
            max={measures(song)}
            value={last || ''}
            onChange={(e) => setLast(+e.target.value)}
          />
        </label>
      </div>
      {!ok && (
        <p role="alert" className="error">
          {t('Escolha um intervalo em ordem que contenha ao menos uma nota.', 'Choose an ordered range containing at least one note.')}
        </p>
      )}
      <button className="primary" disabled={!ok} onClick={() => apply({ first, last })}>
        {t('Repetir trecho', 'Loop measures')}
      </button>
      {loop && <button onClick={() => apply(null)}>{t('Desativar repetição', 'Turn off repeat')}</button>}
    </div>
  )
}
export function History({
  results,
  show,
  start,
}: {
  results: Result[]
  show: (r: Result) => void
  start: () => void
}) {
  if (!results.length)
    return (
      <div className="stack empty">
        <Gauge size={44} />
        <b>{t('Seu primeiro ensaio', 'Your first assessment')}</b>
        <p>
          {t(
            'Escolha Avaliar e toque junto com a partitura. Você verá sua pontuação, o compasso que mais precisa de atenção e sugestões para praticar.',
            'Choose Assess and play along. You’ll see your score, the measure that needs the most attention and suggestions for practice.',
          )}
        </p>
        <button className="primary" onClick={start}>
          {t('Ir para avaliação', 'Go to assessment')}
        </button>
      </div>
    )
  return (
    <div className="stack">
      <p>{t('Últimas avaliações salvas neste navegador', 'Recent assessments saved in this browser')}</p>
      {results.map((r) => (
        <button className="row history" key={r.id} onClick={() => show(r)}>
          <strong>{r.score}</strong>
          <span className="truncate">
            <b>{r.name}</b>
            <small>
              {new Date(r.date).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })} · {r.bpm}{' '}
              BPM
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  )
}
export function ResultPanel({ result: r, practice }: { result: Result; practice?: () => void }) {
  return (
    <div className="stack results">
      <span>
        {r.name} · {r.bpm} BPM
      </span>
      <div className="row">
        <strong>
          {r.score}
          <small>/100</small>
        </strong>
        <div>
          <b>{t('Afinação ', 'Intonation ')}{r.intonation}%</b>
          <b>{t('Ritmo ', 'Rhythm ')}{r.rhythm}%</b>
          <small>
            {r.correct}{t(' de ', ' of ')}{r.count}{t(' notas dentro de ±25 cents', ' notes within ±25 cents')}
          </small>
        </div>
      </div>
      {r.advice.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <small>
        {t('Estimativa por entrada detectada. Afinação vale 65% e ritmo, 35%. Ruído e latência do microfone podem afetar o resultado.', 'Estimate based on detected input. Intonation counts for 65% and rhythm for 35%. Noise and microphone latency may affect the result.')}
      </small>
      {practice && (
        <button className="primary" onClick={practice}>
          {t('Estudar compasso ', 'Practice measure ')}{r.worst}{t(' mais devagar', ' more slowly')}
        </button>
      )}
    </div>
  )
}
