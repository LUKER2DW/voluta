import { useEffect, useRef, useState } from 'react'
import { loadEngraver } from './webmscore'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import type WebMscore from 'webmscore'
import type { InputFileFormat } from 'webmscore/schemas'
import { clamp } from './music'
import { t } from './i18n'

export function originalFile(id: string, update?: File | null): Promise<File | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('arco-score-files', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('files', update === undefined ? 'readonly' : 'readwrite')
      const files = tx.objectStore('files')
      const request =
        update === undefined ? files.get(id) : update === null ? files.delete(id) : files.put(update, id)
      tx.oncomplete = () => {
        db.close()
        resolve(update === undefined ? request.result : undefined)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
export function Original({ id }: { id: string }) {
  const [score, setScore] = useState<WebMscore>()
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [image, setImage] = useState('')
  const [error, setError] = useState(false)
  const pane = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    let worker: WebMscore | undefined
    const timer = window.setTimeout(() => setError(true), 30000)
    async function start() {
      const file = await originalFile(id)
      if (!file) throw Error()
      const M = await loadEngraver()
      const ext = file.name.split('.').pop()!.toLowerCase()
      const format = (ext === 'mid' ? 'midi' : ext) as InputFileFormat
      if (!alive) return
      worker = await M.load(format, new Uint8Array(await file.arrayBuffer()))
      if (!alive) {
        worker.destroy(false)
        return
      }
      const max = await worker.npages()
      if (alive) {
        setPages(max)
        setScore(worker)
        window.clearTimeout(timer)
      }
    }
    start().catch(() => {
      if (alive) setError(true)
    })
    return () => {
      alive = false
      window.clearTimeout(timer)
      worker?.destroy(false)
    }
  }, [id])
  useEffect(() => {
    if (!score) return
    let alive = true,
      url = ''
    setImage('')
    score
      .saveSvg(page, true)
      .then((svg) => {
        if (!alive) return
        url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setImage(url)
        pane.current?.scrollTo(0, 0)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [page, score])
  if (error)
    return (
      <p className="error">
        {t('Não foi possível abrir a edição completa. A linha de estudo continua disponível.', 'Could not open the full edition. The study line is still available.')}
      </p>
    )
  return (
    <div className="edition">
      <div className="row">
        <button
          className="icon"
          disabled={page === 0}
          title={t('Página anterior', 'Previous page')}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft />
        </button>
        <span>{pages ? t('Página ', 'Page ') + (page + 1) + t(' de ', ' of ') + pages : t('Preparando partitura…', 'Preparing score…')}</span>
        <button
          className="icon"
          disabled={page >= pages - 1}
          title={t('Próxima página', 'Next page')}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight />
        </button>
        <button className="icon" title={t('Reduzir', 'Zoom out')} onClick={() => setZoom(clamp(zoom - 0.25, 0.75, 3))}>
          <Minus />
        </button>
        <button className="icon" title={t('Ampliar', 'Zoom in')} onClick={() => setZoom(clamp(zoom + 0.25, 0.75, 3))}>
          <Plus />
        </button>
      </div>
      <div ref={pane} className="paper">
        {image ? (
          <img src={image} alt={t('Partitura, página ', 'Score, page ') + (page + 1)} style={{ width: zoom * 100 + '%' }} />
        ) : (
          <p>{t('Carregando a página…', 'Loading page…')}</p>
        )}
      </div>
    </div>
  )
}
