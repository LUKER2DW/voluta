# Arquitetura

Aplicação React 19 + Vite, sem backend próprio: tudo roda no navegador. O servidor do Vite só adiciona rotas locais opcionais para importar partituras.

## Pastas

| Caminho | Conteúdo |
| --- | --- |
| `src/main.tsx` | Estado do app, páginas (estúdio, biblioteca, progresso, preferências) e modais |
| `src/music.ts` | Modelo da música: notas, compassos (`bars`), andamentos, tonalidades e nomes das notas |
| `src/import.ts` | Importação de MIDI, MusicXML/MXL e MuseScore para o modelo interno |
| `src/printing.ts`, `src/engrave.ts` | Geração de MusicXML e leitura do SVG gravado pelo webmscore |
| `src/Engraved.tsx`, `src/Printed.tsx`, `src/Score.tsx` | Vistas Estudo (recorte por sistema) e Impressa, cache e prévias |
| `src/analysis.ts`, `src/audio.ts` | Detecção de altura (YIN), ataques, acompanhamento e avaliação |
| `src/usePractice.ts`, `src/metronome.ts` | Sessão de prática, relógio da música e metrônomo |
| `src/Stage.tsx`, `src/instrument.ts` | Violino em 2D (imagens em `public/still`) ou 3D (Three.js) |
| `src/LibraryPage.tsx`, `src/Parts.tsx`, `src/Panels.tsx` | Biblioteca, partes e mixer, preferências e importação |
| `src/theme.css` | Tema grafite com âmbar pastel (claro e escuro) |
| `server/` | Rotas do Vite: `/api/convert` (MuseScore Studio local) e `/api/musescore` (link do MuseScore) |
| `public/` | Logo, amostras de violino, imagens do violino 2D e o auxiliar do Tampermonkey |
| `tests/` | Testes com `node:test` via `tsx` |

## Dados

A biblioteca importada, o histórico e as preferências ficam no `localStorage` do navegador. As chaves continuam com o prefixo `arco.` (nome antigo do projeto) para não perder dados já salvos; pelo mesmo motivo o auxiliar se chama `arco-midi.user.js` e a variável de ambiente é `ARCO_MUSESCORE`.

## Logo

`public/voluta.svg` é a voluta vista de lado, traçada sobre o desenho técnico da cabeça do del Gesù “Ex-Hammig” (1735): espiral entalhada com o olho, garganta, caixa das cravelhas em "S" com as cravelhas (duas cabeças ovais e duas pontas) e o queixo.
