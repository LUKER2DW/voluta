import { baseUrl } from './site'
// webmscore runs from files served next to the app (worker + WebAssembly).
// Build the address at run time so the bundler leaves the import alone, and
// load it once: the first engraving pays the start-up, the next ones do not.
type Engraver = (typeof import('webmscore'))['default']
let engraver: Promise<Engraver> | undefined
export function loadEngraver(): Promise<Engraver> {
  engraver ??= import(/* @vite-ignore */ new URL(baseUrl + 'librescore/webmscore.mjs', location.origin).href).then(
    (mod: typeof import('webmscore')) => mod.default,
  )
  engraver.catch(() => (engraver = undefined))
  return engraver
}
