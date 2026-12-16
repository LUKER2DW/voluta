# How Voluta works

[Project overview](../README.md) · [Practice guide](practice.md) · [Score import guide](importing.md)

Voluta is a React 19 and TypeScript application built with Vite. The browser handles score rendering, playback, fingering suggestions, microphone analysis and storage. Vite adds two optional import services when running on a local machine.

## From a file to a practice session

1. **Parse the score.** [import.ts](../src/import.ts) reads MIDI events or MusicXML and normalizes timing in quarter notes. A track can retain simultaneous events for playback while exposing a single line for practice. [music.ts](../src/music.ts) maps this timeline to measures, tempo and key changes, note names and playable fingerings.
2. **Render the music.** [printing.ts](../src/printing.ts) selects the original notation or reconstructs MusicXML when needed. [webmscore.ts](../src/webmscore.ts) loads the engraving engine. [engrave.ts](../src/engrave.ts) maps SVG elements back to score positions. [Score.tsx](../src/Score.tsx), [Engraved.tsx](../src/Engraved.tsx) and [Printed.tsx](../src/Printed.tsx) display the study and printed views.
3. **Place the fingers.** [Stage.tsx](../src/Stage.tsx) overlays the active note and nearby fingers on a pre-rendered front view. Selecting 3D loads [instrument.ts](../src/instrument.ts), which builds the instrument with Three.js. The 2D view also serves as the WebGL fallback.
4. **Run the session.** [usePractice.ts](../src/usePractice.ts) coordinates playback, loops, count-ins and listening. [metronome.ts](../src/metronome.ts) schedules beat or note clicks. [ensemble.ts](../src/ensemble.ts) selects the sounding tracks. [audio.ts](../src/audio.ts) and [accompaniment.ts](../src/accompaniment.ts) play the violin samples and backing instruments.
5. **Listen and assess.** [analysis.ts](../src/analysis.ts) uses YIN pitch detection, tracks attacks and matches them to notes. Follow mode can recover from a missed attack. Assessment compares a take with the score timeline and identifies measures to revisit.
6. **Record and replay.** In Follow and Assess, [recording.ts](../src/recording.ts) uses the browser's MediaRecorder on the same microphone stream as pitch detection. Voluta stops recording before releasing the microphone and waits for the final audio data. [RecordingPlayer.tsx](../src/RecordingPlayer.tsx) creates a temporary playback URL and revokes it when the player closes.

[main.tsx](../src/main.tsx) connects the studio, [library](../src/LibraryPage.tsx), [part mixer](../src/Parts.tsx), [metronome panel](../src/Metro.tsx) and [other controls](../src/Panels.tsx). The [tests](../tests/) run through Node's test runner with `tsx`.

## Language and note names

[i18n.ts](../src/i18n.ts) selects English or Brazilian Portuguese. A fresh browser profile uses English for English browser locales and Brazilian Portuguese otherwise. Existing profiles keep the Portuguese interface and their saved note convention. Switching languages applies that language’s default note names. A later manual selection changes only the notation.

[music.ts](../src/music.ts) formats pitches, finger labels and built-in repertoire while keeping MIDI pitches and the player's own titles intact. New assessment records include the measurements needed to regenerate feedback when the interface language changes. Older records retain the original advice text.

## Storage and privacy

| Data | Location |
| --- | --- |
| Imported practice lines, library folders, selected song, settings, part volumes, metronome and up to 100 results | Browser `localStorage` under `arco.*` |
| Score files for the original and printed views, including converted MusicXML | IndexedDB database `arco-score-files`, managed by [Original.tsx](../src/Original.tsx) |
| Microphone audio | The latest recording stays in memory until deletion, replacement or page unload. Only an explicit download creates a lasting copy. Voluta never uploads audio or includes it in stored assessment summaries. |

The `arco` names predate the Voluta name and keep existing browser data and local integrations working. Storage follows the browser profile and origin (scheme, host and port). Changing from localhost to GitHub Pages starts a separate library. Clearing site data can erase both the library and assessment history.

The hosted version loads its JavaScript, fonts, samples and WebAssembly from GitHub Pages. File import runs in the browser. Local link import contacts MuseScore. The Studio conversion route sends a score to the local Vite process.

## Local import services

[Vite configuration](../vite.config.ts) registers both routes during `npm run dev` and `npm run preview` for the standard build.

- [POST /api/convert](../server/convert.ts) converts MuseScore 4 files to MusicXML through an installed copy of [MuseScore Studio 4](https://musescore.org/). Use HTTP on localhost or 127.0.0.1. On Windows the default executable is `%ProgramFiles%\MuseScore 4\bin\MuseScore4.exe`. Elsewhere set `ARCO_MUSESCORE` to the absolute path of the executable before starting Vite. The server uses a temporary directory for the conversion.
- [POST /api/musescore](../server/musescore.ts) checks a community score URL and invokes the bundled LibreScore CLI for MIDI. With the [browser helper](../public/arco-midi.user.js) connected, [scoreLink.ts](../src/scoreLink.ts) requests MIDI through the browser session instead. See the [setup guide](importing.md#paste-a-link-into-the-local-app).

For example, on a system with the editor installed at `/usr/bin/mscore`, start the local server with the following command.

```sh
ARCO_MUSESCORE=/usr/bin/mscore npm run dev
```

## Publish to GitHub Pages

The public site is [luker2dw.github.io/voluta](https://luker2dw.github.io/voluta/). GitHub Pages serves the root of the **gh-pages** branch over HTTPS. The public repository uses the free Pages service, subject to [GitHub's usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). The site needs no paid server, hosted database or custom domain.

The **main** branch contains source and documentation. Publishing is manual. A push to main alone leaves the live build unchanged.

1. Start from the source checkout. Check that `git remote get-url origin` points to the intended repository. Publishing requires permission to push to that remote.
2. Run `npm ci` and `npm test`. For a local check, run `npm run build:pages`, then `npm run preview -- --base=/voluta/` and open <http://localhost:4173/voluta/>.
3. Run `npm run deploy`. This rebuilds the site, then publishes the contents of `dist/` and a `.nojekyll` file to `gh-pages`. Keep hand-written files on main.
4. For a new repository, choose **Settings → Pages → Deploy from a branch → gh-pages → / (root)**. If the repository name changes, update the base path in [package.json](../package.json) and the project URLs.
5. After publication, open the site, play a note, switch to the printed view and import the sample MusicXML. Check that the score, instrument images and audio all load under the project path.

The Pages build uses Vite's `pages` mode and `/voluta/` base path. [site.ts](../src/site.ts) supplies the base URL and build mode to the app. Keep the webmscore module, worker resources, WebAssembly and SoundFont together under `librescore/`. The Pages build hides the local link form and skips the local conversion request.

## Credits

- **Solo by string** uses 78 stereo samples of Leonid Iogansen playing a 1998 Nicolai Tambovsky violin, from Lawrence Fritts's [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS-Pitches-2012/MISViolin2012.html). F♯4 on D and B♭5 on A use neighboring samples on the same string. Playback applies per-sample tuning corrections.
- **Solo with vibrato** uses 30 edited, leveled and re-encoded stereo recordings from [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE) by Sam Gossner and Simon Dalzell, edited by Elan Hickler / Soundemote and released under CC0.
- **Accompaniment** uses FluidR3Mono GM by Frank Wen and Michael Cowgill, with contributions from Ethan Winer and Michael Schorsch. The build includes the [SoundFont license and notices](https://luker2dw.github.io/voluta/librescore/FluidR3Mono_License.md).
- **Notation and imports** use [webmscore](https://github.com/LibreScore/webmscore), [dl-librescore](https://github.com/LibreScore/dl-librescore), [midi-file](https://github.com/carter-thaxton/midi-file) and [fflate](https://github.com/101arrowz/fflate).
- **Visuals** include Joseph Karl Stieler's 1820 [portrait of Beethoven](https://commons.wikimedia.org/wiki/File:Beethoven.jpg), Alegreya, Hanken Grotesk and Bravura from [Fontsource](https://fontsource.org/), and [Lucide](https://lucide.dev/) icons. The [scroll logo](../public/voluta.svg) follows a technical drawing of the 1735 del Gesù “Ex-Hammig”.
- **Exercises** include simplified melodies, scales, a round and a shifting study. See [Violin Online](https://www.violinonline.com/fingeringchart.html) for fingering references.
