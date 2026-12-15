import { useMemo, useState } from 'react'
import { FolderPlus, Folder, LibraryBig, Music2, Pencil, Search, Trash2, Upload } from 'lucide-react'
import { keyName, measures, type Song } from './music'
import { usePreview } from './Engraved'

type Shelf = { folders: { id: string; name: string }[]; place: Record<string, string> }
function readShelf(): Shelf {
  try {
    return { folders: [], place: {}, ...JSON.parse(localStorage.getItem('arco.shelf') || '{}') }
  } catch {
    return { folders: [], place: {} }
  }
}

// The library is a page of its own: folders on the side, the pieces as a
// grid of covers. Built-in pieces and imports can both be filed in folders.
export function LibraryPage({
  songs,
  selected,
  select,
  remove,
  rename,
  upload,
}: {
  songs: Song[]
  selected: string
  select: (s: Song) => void
  remove: (s: Song) => void
  rename: (s: Song, name: string) => void
  upload: () => void
}) {
  const [shelf, setShelf] = useState(readShelf)
  const [view, setView] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<'shelf' | 'name' | 'composer'>('shelf')
  const [naming, setNaming] = useState<string | null>(null)
  function store(next: Shelf) {
    setShelf(next)
    try {
      localStorage.setItem('arco.shelf', JSON.stringify(next))
    } catch {
      /* private browsing */
    }
  }
  function addFolder() {
    const name = prompt('Nome da pasta')?.trim()
    if (!name) return
    const id = crypto.randomUUID()
    store({ ...shelf, folders: [...shelf.folders, { id, name }] })
    setView(id)
  }
  function dropFolder(id: string) {
    const folder = shelf.folders.find((f) => f.id === id)
    if (!folder || !confirm('Apagar a pasta "' + folder.name + '"? As músicas continuam na biblioteca.')) return
    store({
      folders: shelf.folders.filter((f) => f.id !== id),
      place: Object.fromEntries(Object.entries(shelf.place).filter(([, f]) => f !== id)),
    })
    setView('all')
  }
  const move = (s: Song, folder: string) => {
    const place = { ...shelf.place }
    if (folder) place[s.id] = folder
    else delete place[s.id]
    store({ ...shelf, place })
  }
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR')
    const list = songs.filter(
      (s) =>
        (view === 'all' ||
          (view === 'imported' && s.imported) ||
          (view === 'examples' && !s.imported) ||
          shelf.place[s.id] === view) &&
        (!q || (s.name + ' ' + s.composer).toLocaleLowerCase('pt-BR').includes(q)),
    )
    if (order === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    if (order === 'composer') list.sort((a, b) => a.composer.localeCompare(b.composer, 'pt-BR'))
    return list
  }, [songs, view, query, order, shelf])
  const count = (filter: (s: Song) => boolean) => songs.filter(filter).length
  const places = [
    { id: 'all', name: 'Todas as músicas', count: songs.length },
    { id: 'imported', name: 'Importadas', count: count((s) => !!s.imported) },
    { id: 'examples', name: 'Exemplos do Voluta', count: count((s) => !s.imported) },
  ]
  const title =
    places.find((p) => p.id === view)?.name ?? shelf.folders.find((f) => f.id === view)?.name ?? 'Biblioteca'
  return (
    <section className="library-page" aria-label="Biblioteca">
      <aside className="shelf">
        <h2 className="row">
          <LibraryBig size={20} />
          Biblioteca
        </h2>
        <div className="collections" role="navigation" aria-label="Coleções">
          {places.map((p) => (
            <button key={p.id} className={'place row' + (view === p.id ? ' on' : '')} onClick={() => setView(p.id)}>
              <span>{p.name}</span>
              <small>{p.count}</small>
            </button>
          ))}
        </div>
        <div className="folders">
          <div className="row folders-head">
            <span>Pastas</span>
            <button className="icon" title="Nova pasta" aria-label="Nova pasta" onClick={addFolder}>
              <FolderPlus size={17} />
            </button>
          </div>
          {!shelf.folders.length && <p className="hint">Crie pastas para separar repertório, estudos e escalas.</p>}
          {shelf.folders.map((f) => (
            <div key={f.id} className={'place row folder' + (view === f.id ? ' on' : '')}>
              <button className="row" onClick={() => setView(f.id)}>
                <Folder size={16} />
                <span>{f.name}</span>
              </button>
              <small>{count((s) => shelf.place[s.id] === f.id)}</small>
              <button className="icon ghost" title={'Apagar a pasta ' + f.name} onClick={() => dropFolder(f.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </aside>
      <div className="shelf-main">
        <header className="row shelf-head">
          <h1>{title}</h1>
          <label className="row search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Buscar por música ou compositor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select aria-label="Ordenar" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
            <option value="shelf">Ordem da biblioteca</option>
            <option value="name">Nome</option>
            <option value="composer">Compositor</option>
          </select>
          <button className="primary row" onClick={upload}>
            <Upload size={16} />
            Importar partitura
          </button>
        </header>
        {!shown.length ? (
          <div className="shelf-empty">
            <p>{query ? 'Nenhuma música encontrada para "' + query + '".' : 'Esta pasta está vazia.'}</p>
            <small>
              {query
                ? 'Confira a grafia ou busque pelo compositor.'
                : 'Use "Mover para" em uma música para guardá-la aqui, ou importe uma partitura.'}
            </small>
          </div>
        ) : (
          <ul className="covers">
            {shown.map((s) => (
              <li key={s.id} className={'cover-card' + (s.id === selected ? ' current' : '')}>
                <button className="cover" onClick={() => select(s)} aria-label={'Estudar ' + s.name}>
                  {s.cover ? <img src={s.cover} alt="" /> : <Preview song={s} />}
                  {s.id === selected && <em>Aberta</em>}
                </button>
                <div className="cover-text">
                  {naming === s.id ? (
                    <input
                      autoFocus
                      defaultValue={s.name}
                      aria-label="Novo nome"
                      onBlur={(e) => {
                        if (e.target.value.trim()) rename(s, e.target.value.trim())
                        setNaming(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                        if (e.key === 'Escape') setNaming(null)
                      }}
                    />
                  ) : (
                    <b title={s.name}>{s.name}</b>
                  )}
                  <span>{s.composer}</span>
                  <small>
                    {keyName(s)}, {s.meter.join('/')}, {measures(s)} compassos
                    {s.tracks && s.tracks.length > 1 ? ', ' + s.tracks.length + ' partes' : ''}
                  </small>
                </div>
                <div className="row cover-actions">
                  <select
                    aria-label={'Mover ' + s.name + ' para'}
                    value={shelf.place[s.id] ?? ''}
                    onChange={(e) => move(s, e.target.value)}
                  >
                    <option value="">Sem pasta</option>
                    {shelf.folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  {s.imported && (
                    <>
                      <button className="icon ghost" title={'Renomear ' + s.name} onClick={() => setNaming(s.id)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon ghost"
                        title={'Remover ' + s.name}
                        onClick={() => {
                          if (confirm('Remover "' + s.name + '" da biblioteca?')) remove(s)
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

// The opening of the score, or the title's initial while it is engraved.
function Preview({ song }: { song: Song }) {
  const url = usePreview(song)
  return url ? (
    <span className="score-preview">
      <img src={url} alt={'Início da partitura de ' + song.name} />
    </span>
  ) : (
    <span className="monogram">
      <Music2 size={22} />
      {song.name.trim().charAt(0)}
    </span>
  )
}
