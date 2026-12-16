<p align="center"><img src="docs/logo.svg" width="96" alt="Voluta"></p>

# Voluta

A violin practice studio that puts the score, fingerboard, metronome and tuner in one browser tab.

[Português (Brasil)](README.pt-BR.md) · **[Open Voluta](https://luker2dw.github.io/voluta/)** · [Practice guide](docs/practice.md) · [MuseScore and LibreScore](docs/importing.md) · [Architecture and hosting](docs/architecture.md)

## Why I built Voluta

I built Voluta to make studying the violin easier. When I stop at a difficult measure, I want to hear the note, see where my finger goes and try the shift slowly without losing my place in the score. I also want to know whether I missed the pitch or came in late.

That is why the score and the violin move together. I can play a passage with a steady beat, switch the metronome to the rhythm of the notes, then turn off the sound and follow the visual pulse. Once the fingering feels familiar, I can play on my own and check my intonation and timing.

[![Voluta showing G4 on the D string, the corresponding note in Ode to Joy and the rhythm of the current measure](docs/studio-en.png)](https://luker2dw.github.io/voluta/)

## Try a first session

Choose **EN** or **PT** in the top bar, or open **Preferences → Language**. English defaults to C, D, E and Brazilian Portuguese to Dó, Ré, Mi. After choosing a language, you can change **Preferences → Note names** independently. Voluta remembers both choices in this browser.

No account or microphone is needed to start.

1. Open **Library** and choose **D major scale** for a one-octave D major scale at 60 BPM.
2. In **Study**, press **Space** to play. Pause and use **←** and **→** to see the string, finger and position for each note.
3. Open **Metronome** beside the playback controls. Choose **Follow the notes** to see the length of each note. Press **M** to toggle the metronome.
4. Use **Loop measures** to loop the measures that need work. Try **Follow** when you want the score to follow your playing, or **Assess** when you want feedback at a set tempo.
5. Leave **Record** checked to [listen back](docs/practice.md#listen-to-your-recording) when you finish or press **Stop**. Use headphones to keep the click and accompaniment out of your recording.

## What you can practice

| Goal | Where to start |
| --- | --- |
| Read the score | Switch between study and printed views. Follow measure numbers, dynamics, tempo changes and the moving cursor. |
| Learn a shift | Compare the same pitch in positions 1–7. Toggle finger guides, inspect the 2D or 3D violin and [try a shift on the E string](docs/practice.md#play-the-same-a-with-two-fingers). |
| Keep time | [Follow the score, follow note attacks or set a separate pulse](docs/practice.md#choose-a-metronome). Use a visual beat, an audible click or both. |
| Check intonation | [Tune open strings](docs/practice.md#tune-and-listen), choose a reference A and compare detected pitches in cents. |
| Play with others | Open **Brother John**, choose a violin part and adjust the other two voices in the mixer. |
| Study your own music | [Download and import a score](docs/importing.md). MusicXML and MXL preserve written markings. MIDI and compatible MuseScore files also work. |

Voluta processes microphone audio on your device and never uploads it. Only the latest recording stays in the tab. Choose **Download audio** before recording again, reloading or closing the page. Your imported library, preferences and assessment history stay in that browser. Keep copies of your scores, especially before clearing site data or changing devices.

## Run locally

Use [Node.js 24 LTS](https://nodejs.org/) and npm. The app also builds with Node.js 22.24. Open it in a current browser with Web Audio support. Microphone features require HTTPS or a loopback address such as localhost.

```sh
git clone https://github.com/LUKER2DW/voluta.git
cd voluta
npm ci
npm run dev
```

Open <http://localhost:5173>. The local server adds [MuseScore link import via LibreScore](docs/importing.md#paste-a-link-into-the-local-app) and optional [MuseScore Studio 4 conversion](docs/architecture.md#local-import-services). On the hosted site, export MuseScore 4 projects to MusicXML and import the file directly.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the automated tests for imports, practice and music logic. |
| `npm run build` | Type-check and build the app in `dist/`. |
| `npm run preview` | Serve the standard production build at <http://localhost:4173>. |
| `npm run build:pages` | Build the static site for the `/voluta/` path. |
| `npm run deploy` | Build and publish to the `gh-pages` branch. Requires write access to the repository. |

See [architecture, deployment and credits](docs/architecture.md) for the code map, storage details, publishing instructions and sources of the instrument samples, fonts and artwork.
