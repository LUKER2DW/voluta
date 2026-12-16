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
          placeholder="Buscar por música ou compositor"
          aria-label="Buscar música"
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
              <button className="icon delete" title="Excluir da biblioteca" onClick={() => setConfirm(s.id)}>
                <Trash2 size={15} />
              </button>
            )}
            {confirm === s.id && (
              <div className="confirm row">
                Excluir esta música? <button onClick={() => setConfirm('')}>Cancelar</button>
                <button
                  onClick={() => {
                    setConfirm('')
                    remove(s)
                  }}
                >
                  Excluir
                </button>
              </div>
            )}
          </div>
        ))}
        {!filtered.length && <p>Nenhuma música encontrada. Tente outro nome ou importe uma partitura.</p>}
      </div>
      <button className="primary" onClick={upload}>
        <Upload size={17} />
        Importar partitura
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
      setError(e instanceof Error ? e.message : 'Arquivo inválido. Tente exportar de novo pelo MuseScore.')
    } finally {
      setLoading(false)
      if (input.current) input.current.value = ''
    }
  }
  async function byLink() {
    if (fetching || loading) return
    const input = scoreURL(url)
    if (!input) {
      setError('Cole o endereço HTTPS de uma partitura da comunidade do MuseScore.')
      return
    }
    setError('')
    setFetching(true)
    const task = new AbortController()
    controller.current = task
    try {
      if (helper) {
        setProgress('Abrindo partitura…')
        const file = await requestBrowserMidi(input, task.signal, setProgress)
        if (!task.signal.aborted) await load(file, true)
        return
      }
      const response = await fetch('/api/musescore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: input }),
        signal: task.signal,
      })
      if (!response.ok || !response.headers.get('content-type')?.includes('audio/midi')) {
        const body = await response.json().catch(() => null)
        throw Error(
          body?.error ||
            'A importação por link precisa do servidor local do Voluta. Você também pode escolher um arquivo.',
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
                Link do MuseScore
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
                {fetching ? (helper ? progress : 'Buscando no MuseScore…') : 'Importar por link'}
              </button>
              {fetching && (
                <button type="button" onClick={() => controller.current?.abort()}>
                  Cancelar importação
                </button>
              )}
              {helper ? (
                <small className="good">
                  Auxiliar conectado. O LibreScore abre a partitura em uma aba temporária.
                </small>
              ) : (
                <small>
                  Já usa o LibreScore no Tampermonkey?{' '}
                  <a href="/arco-midi.user.js" target="_blank" rel="noreferrer">
                    Instale o auxiliar do Voluta
                  </a>{' '}
                  e recarregue esta página para importar pelo navegador.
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
            <b>{loading ? 'Lendo partitura…' : 'Escolha ou arraste um arquivo'}</b>
            <small>MIDI, MusicXML, MXL, MSCZ ou MSCX · até 8 MB</small>
          </button>
          <small>
            No MuseScore Studio, use <b>Arquivo → Exportar → MusicXML</b> para preservar as marcações.
            Use apenas partituras que você tem permissão para baixar.{' '}
            {onPages
              ? 'A importação por link exige a versão local. Se o arquivo MSCZ ou MSCX for incompatível, exporte em MusicXML.'
              : 'A importação por link usa o LibreScore e traz apenas o MIDI.'}
          </small>
          <small>
            <a href="https://github.com/LUKER2DW/voluta/blob/main/docs/importing.md" target="_blank" rel="noreferrer">
              Guia do MuseScore e LibreScore (em inglês)
            </a>
            {' · '}
            <a href={baseUrl + 'first-shift.musicxml'} download>Baixar exemplo MusicXML</a>
          </small>
        </>
      )}
      {draft && line && (
        <>
          <label>
            Nome da música
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label>
            Pauta para estudar
            <select value={track} onChange={(e) => setTrack(+e.target.value)}>
              {draft.tracks.map((t, i) => (
                <option key={i} value={i}>
                  {t.label} ({t.notes.length} notas)
                </option>
              ))}
            </select>
          </label>
          <label>
            Transposição
            <select value={shift} onChange={(e) => setShift(+e.target.value)}>
              {[-24, -12, 0, 12, 24].map((n) => (
                <option key={n} value={n}>
                  {n
                    ? (n < 0 ? '−' : '+') + Math.abs(n / 12) + ' oitava' + (Math.abs(n) === 24 ? 's' : '')
                    : 'Altura original'}
                </option>
              ))}
            </select>
          </label>
          <p>{draft.tracks.length>1?'Todas as '+draft.tracks.length+' partes ficarão disponíveis. Use Partes para escolher o que ouvir. ':''}O dedilhado segue a nota mais aguda de cada acorde.</p>
          {invalid && (
            <p className="error">
              A parte ultrapassa a extensão de Sol3 a Si6. Ajuste a oitava ou escolha outra voz.
            </p>
          )}
          {line.notes.length > 12000 && (
            <p className="error">Escolha uma parte menor, com até 12 mil notas.</p>
          )}
          {source.current && !/\.midi?$/i.test(source.current.name) && !shift && (
            <small>A vista impressa preserva as indicações do arquivo e permite alternar entre sua parte e a grade completa.</small>
          )}
          <button
            className="primary"
            disabled={invalid || !draft.name.trim() || line.notes.length > 12000}
            onClick={confirm}
          >
            Adicionar à biblioteca
          </button>
          <button onClick={() => setDraft(null)}>Escolher outro arquivo</button>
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
      const ok = await sound.listen(
        (r) => setReading(r),
        () => {
          stop()
          setError('A entrada de áudio foi desconectada.')
        },
      )
      setListening(ok)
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
            ? reading.hz.toFixed(1) + ' Hz · ' + (cents > 0 ? '+' : '') + cents + ' ¢'
            : selected
              ? frequency(note, reference).toFixed(1) + ' Hz'
              : 'Toque uma nota por vez'}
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
              ? 'Ouvindo…'
              : 'Microfone desligado'
            : accurate
              ? 'Afinado'
              : cents > 0
                ? 'Agudo · abaixe a nota'
                : 'Grave · suba a nota'}
        </b>
      </div>
      <label className="row">
        Lá de referência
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
            {pending ? 'Cancelar' : 'Parar escuta'}
          </>
        ) : (
          <>
            <Mic size={18} /> Ativar microfone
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
        Ouvir {fullName(note || 69)}
      </button>
      <small>O áudio é processado aqui e não é gravado.</small>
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
        Som do violino
        <select value={s.bank} onChange={(e) => update({ bank: e.target.value })}>
          <option value="solo">Solo por corda</option>
          <option value="vibrato">Solo com vibrato</option>
        </select>
      </label>
      <label>
        Nomes das notas
        <select value={s.letters ? 'letters' : 'latin'} onChange={(e) => update({ letters: e.target.value === 'letters' })}>
          <option value="latin">Dó, Ré, Mi</option>
          <option value="letters">C, D, E</option>
        </select>
      </label>
      <label>
        Tolerância da escuta
        <select value={s.tolerance} onChange={(e) => update({ tolerance: +e.target.value })}>
          <option value={30}>Rigorosa · 30 cents</option>
          <option value={50}>Normal · 50 cents</option>
          <option value={75}>Flexível · 75 cents</option>
        </select>
      </label>
      <label>
        Tema
        <select
          value={s.light ? 'light' : 'dark'}
          onChange={(e) => update({ light: e.target.value === 'light' })}
        >
          <option value="dark">Escuro</option>
          <option value="light">Claro</option>
        </select>
      </label>
      <label>
        Exibir nomes das notas
        <input type="checkbox" checked={s.names} onChange={(e) => update({ names: e.target.checked })} />
      </label>
      <label>
        Mostrar os outros dedos
        <input type="checkbox" checked={s.guides} onChange={(e) => update({ guides: e.target.checked })} />
      </label>
      <label>
        Comprimento da corda
        <select value={s.scale} onChange={(e) => update({ scale: +e.target.value })}>
          {[328, 325, 310, 285, 260, 235].map((v) => (
            <option key={v} value={v}>
              {v} mm
            </option>
          ))}
        </select>
      </label>
      <p>
        Use a distância entre a pestana e o cavalete para estimar onde apoiar cada dedo. As posições sugeridas
        servem de guia. Confirme a afinação de ouvido ou no afinador.
      </p>
      <button className="primary" onClick={help}>
        <CircleHelp size={18} />
        Guia de estudo e atalhos
      </button>
      <small>
        Conversão por{' '}
        <a href="https://github.com/LibreScore/webmscore" target="_blank" rel="noreferrer">
          LibreScore
        </a>
        . Violino por corda de Leonid Iogansen,{' '}
        <a
          href="https://theremin.music.uiowa.edu/MIS-Pitches-2012/MISViolin2012.html"
          target="_blank"
          rel="noreferrer"
        >
          University of Iowa
        </a>
        . Violino com vibrato de Sam Gossner e Simon Dalzell,{' '}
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
        Escolha os compassos de 1 a {measures(song)}. Em Avaliar, o trecho é tocado uma vez por tentativa.
      </p>
      <div className="row loop-inputs">
        <label>
          Primeiro compasso
          <input
            type="number"
            min={1}
            max={measures(song)}
            value={first || ''}
            onChange={(e) => setFirst(+e.target.value)}
          />
        </label>
        <label>
          Último compasso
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
          Escolha um intervalo em ordem que contenha ao menos uma nota.
        </p>
      )}
      <button className="primary" disabled={!ok} onClick={() => apply({ first, last })}>
        Repetir trecho
      </button>
      {loop && <button onClick={() => apply(null)}>Desativar repetição</button>}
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
        <b>Seu primeiro ensaio</b>
        <p>
          Escolha Avaliar e toque junto com a partitura. Você verá sua pontuação, o compasso que mais precisa
          de atenção e sugestões para praticar.
        </p>
        <button className="primary" onClick={start}>
          Ir para avaliação
        </button>
      </div>
    )
  return (
    <div className="stack">
      <p>Últimas avaliações salvas neste navegador</p>
      {results.map((r) => (
        <button className="row history" key={r.id} onClick={() => show(r)}>
          <strong>{r.score}</strong>
          <span className="truncate">
            <b>{r.name}</b>
            <small>
              {new Date(r.date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {r.bpm}{' '}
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
          <b>Afinação {r.intonation}%</b>
          <b>Ritmo {r.rhythm}%</b>
          <small>
            {r.correct} de {r.count} notas dentro de ±25 cents
          </small>
        </div>
      </div>
      {r.advice.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <small>
        Estimativa por entrada detectada. Afinação vale 65% e ritmo, 35%. Ruído e latência do microfone podem
        afetar o resultado.
      </small>
      {practice && (
        <button className="primary" onClick={practice}>
          Estudar compasso {r.worst} mais devagar
        </button>
      )}
    </div>
  )
}
