# From MuseScore to Voluta

[Open Voluta](https://luker2dw.github.io/voluta/) · [Practice guide](practice.md) · [Run locally](../README.md#run-locally)

**Choose MusicXML when you can.** It carries written notes, rests, ties, key signatures and other markings that help you read a part. MIDI works well for learning a melody by ear, but Voluta has to reconstruct the notation.

To try the complete process without a MuseScore account, open **Importar** in Voluta and click **Baixar exemplo MusicXML**. Save the two-bar [First shift on the E string](../public/first-shift.musicxml) exercise, then drag it back into the import window. Choose **Adicionar à biblioteca**. You should see two measures in 4/4 at 60 BPM. Try the [shift exercise](practice.md#play-the-same-a-with-two-fingers).

## Download a score from MuseScore.com

1. Open the arrangement on [MuseScore.com](https://musescore.com/). Check the arranger, instrumentation and license. Download only your own work or an edition you have permission to use. A public-domain composition can have a copyrighted arrangement.
2. Choose **Download** if available. The available formats and account requirements vary by edition. Choose **MusicXML** or **compressed MusicXML** if offered.
3. If you receive a MuseScore file, open it in MuseScore Studio and export it as described below. If you receive MIDI, you can [import the file directly](#import-the-file).
4. If the publisher has restricted downloads, request an authorized copy or choose another arrangement. Voluta's local link importer excludes official editions.

The **website** hosts arrangements. [MuseScore Studio](https://musescore.org/) is the desktop notation editor. You only need the editor for steps such as converting a native file or separating a difficult score into parts.

## Export from MuseScore Studio

1. Open the score and choose **File → Export** (**Arquivo → Exportar**).
2. Set **Format** to **MusicXML**. Choose uncompressed MusicXML (`.musicxml`) or compressed MusicXML (`.mxl`). Keep the original MuseScore project for editing.
3. Select the violin part for a smaller practice file. To hear other instruments in Voluta, export the full score as one file with the parts you need.
4. Click **Export**, choose a folder and save. For a long piece, exporting one movement at a time can help.

See the [MuseScore Studio export handbook](https://handbook.musescore.org/file-management/file-export) for the current export dialog.

## Choose a format

| File | GitHub Pages | Local Voluta | What to expect |
| --- | --- | --- | --- |
| MusicXML (`.musicxml`, `.xml`) | Yes | Yes | Best starting point for printed notation. The XML must be a MusicXML `score-partwise` document. |
| Compressed MusicXML (`.mxl`) | Yes | Yes | Same notation in a smaller package. Import it directly without extracting it. |
| MIDI (`.mid`, `.midi`) | Yes | Yes | Uses melodic tracks and channels. Page layout, slurs and exact spelling may be lost. Use ticks per quarter note for timing. |
| MuseScore (`.mscz`, `.mscx`) from older versions | If compatible | If compatible | Voluta uses webmscore in the browser. Re-export as MusicXML if conversion fails. |
| MuseScore 4 (`.mscz`, `.mscx`) | If compatible | Requires MuseScore Studio 4 | The hosted site can read some early 4.0 files. For newer releases, export MusicXML first. Local Voluta calls the installed editor. |
| MuseScore.com score URL | Import a downloaded file | MIDI via LibreScore | The link option retrieves a MIDI arrangement. For written markings, use a MusicXML file. |

PDFs, photos, scans, SVGs and audio files such as MP3 or WAV cannot be imported as scores. Renaming a file does not convert its contents.

## Import the file

1. Open **Importar** and choose **Escolha ou arraste um arquivo**. Drop one file or select it from your device.
2. Check **Nome da música** (title) and **Pauta para estudar** (practice part). Voluta suggests a playable violin part when possible.
3. Leave **Transposição** at **Altura original** to keep the written pitch. If necessary, shift by one or two octaves in either direction. This changes all parts together.
4. Choose **Adicionar à biblioteca**. In a multi-part score, select your line under **Você toca** and enable backing parts under **Ouço**. Use the sliders to balance them.
5. Compare **Estudo** with **Impressa**. For an untransposed multi-part notation file with a saved source, **Grade completa** shows the full score. The study line follows the highest note of simultaneous attacks. Check complex chords, repeats and ornaments against the original edition.

The file limit is **8 MB**. The selected line must fit **G3–B6** and contain at most **12,000 notes**. Compressed imports have a 32 MB expanded-size limit. Keep your own copy of each file. Browser storage can be cleared or run out of space.

## Use LibreScore

[LibreScore](https://github.com/LibreScore/dl-librescore) is an independent project. Its userscript can provide MIDI for eligible community arrangements. The script is optional for file imports. Review third-party scripts and their permissions before installing them.

### Download MIDI for the hosted app

1. In a supported desktop browser, install [Tampermonkey](https://www.tampermonkey.net/) and follow [LibreScore's userscript instructions](https://github.com/LibreScore/dl-librescore#userscript). The official [userscript release](https://github.com/LibreScore/dl-librescore/releases/latest/download/dl-librescore.user.js) opens an installation prompt in Tampermonkey.
2. Reload the authorized community score on MuseScore.com. If **Download MIDI** is available and permitted, save the file.
3. Open [Voluta](https://luker2dw.github.io/voluta/) and import the saved `.mid` or `.midi` file. The Voluta helper is unnecessary for this route.

### Paste a link into the local app

1. [Run Voluta locally](../README.md#run-locally) and open it at <http://localhost:5173>. The local development and preview servers include the LibreScore command-line tool.
2. In **Importar**, paste the HTTPS URL of a community score into **Link do MuseScore** and choose **Importar por link**. Without the helper, the local server checks the page and requests MIDI through LibreScore. Verification prompts or site changes can prevent retrieval.
3. To use your browser session, install the LibreScore userscript as described above. In the same browser profile, open **Importar → Instale o auxiliar do Voluta**. Review the [Voluta helper](../public/arco-midi.user.js), install it in Tampermonkey and reload Voluta.
4. Check for **Auxiliar conectado**, then submit the link. Leave the temporary score tab open while the helper requests MIDI. A single playable track may open immediately. For multiple tracks, choose the line to study.

The helper recognizes HTTP on `localhost` or `127.0.0.1` at ports **5173** and **4173**. GitHub Pages supports direct file import only. If the helper cannot find MIDI, check that both scripts are enabled in the same profile and that the score permits the download. You can always return to an authorized local file.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| MuseScore 4 conversion fails | Export MusicXML in Studio. For local automatic conversion, [configure the Studio executable](architecture.md#local-import-services) and restart Vite. |
| The melody jumps between voices | Export just the desired violin part or isolate a single voice in the editor. |
| The part is out of range | Check that you selected the violin line. Try octave transposition or export a shorter passage. |
| The notes look different from the edition | Use MusicXML at original pitch and compare the printed view. MIDI contains performance events, so exact engraving cannot be recovered. |
| A score is missing on another device | Reimport the saved file. The hosted site, localhost and other browser profiles each have separate storage. |
