import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { importMidi } from './server/musescore.ts'
import { convertLocal } from './server/convert.ts'

// Keep webmscore's worker and its relative WebAssembly URLs together, on this origin.
const runtime = ['webmscore.mjs', 'webmscore.lib.wasm', 'webmscore.lib.data', 'webmscore.lib.mem.wasm','FluidR3Mono_GM.sf3.wasm','FluidR3Mono_License.md']
const file = (name: string) => resolve(name.startsWith('FluidR3')?'node_modules/@librescore/sf3':'node_modules/webmscore', name)
export default defineConfig({
  plugins: [
    {
      name: 'local-librescore',
      configurePreviewServer(server) {
        server.middlewares.use('/api/convert', (req,res)=>{void convertLocal(req,res)})
        server.middlewares.use('/api/musescore', (req, res) => {
          void importMidi(req, res)
        })
      },
      configureServer(server) {
        server.middlewares.use('/api/convert', (req,res)=>{void convertLocal(req,res)})
        server.middlewares.use('/api/musescore', (req, res) => {
          void importMidi(req, res)
        })
        server.middlewares.use('/librescore', (req, res, next) => {
          const name = req.url?.slice(1).split('?')[0] || ''
          if (!runtime.includes(name)) return next()
          res.setHeader(
            'Content-Type',
            name.endsWith('.mjs')
              ? 'text/javascript'
              : name.endsWith('.wasm')
                ? 'application/wasm'
                : 'application/octet-stream',
          )
          res.end(readFileSync(file(name)))
        })
      },
      generateBundle() {
        for (const name of runtime)
          this.emitFile({ type: 'asset', fileName: 'librescore/' + name, source: readFileSync(file(name)) })
      },
    },
  ],
})
