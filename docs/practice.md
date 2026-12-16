# Practicing with Voluta

[Open the studio](https://luker2dw.github.io/voluta/) · [Import a score](importing.md) · [Project overview](../README.md)

This guide uses the English interface with letter names. Select **EN** in the top bar to follow along or see the [Brazilian Portuguese guide](../README.pt-BR.md).

Start with a short phrase you can sing. Listen once, find the notes on the violin and play them slowly. When you can repeat the phrase comfortably, test it at a steady tempo.

## Read the score and fingerboard

Select a title in **Library** or click the current piece's name. In **Study**, click a note on the staff to hear it. The gold marker shows the target pitch. The panel above the score shows the string, finger, current markings and hand position.

- **Study** follows the active measure and shows nearby music. **Printed** shows a page layout. Use the expand icon and zoom controls for a closer look.
- **Markings** can show tempo words, dynamics and crescendo or diminuendo markings from the score. Their availability depends on the source file.
- **Preferences → Note names** switches between solfège and letter names. The strings read **G3, D4, A4, E5** from left to right in the front view, or **Sol3, Ré4, Lá4, Mi5**.
- **0** means an open string. Fingers **1–4** are index, middle, ring and little finger. Click the finger name to see the estimated distance from the nut and hear a reference pitch.
- The camera menu starts at **2D front view**. Choose **3D violin** and drag to rotate, **Whole violin** for the full instrument or **Violin body** to inspect the bridge and fine tuners. **Finger markings** toggles the guides.

### What the four tapes mean

The horizontal tapes stay fixed as your hand moves. The numbered fingers change with the selected pitch and position. These are the notes at each tape in standard tuning, counting from the nut.

| Tape | Semitones above open string | G string | D string | A string | E string |
| --- | --- | --- | --- | --- | --- |
| 1 | 2 | A | E | B | F♯ |
| 2 | 4 | B | F♯ | C♯ | G♯ |
| 3 | 6 | C♯ | G♯ | D♯ | A♯ |
| 4 | 9 | E | B | F♯ | C♯ |

A correct note can fall between tapes. For example, G4 is five semitones above the open D string, between tapes 2 and 3.

Set **Preferences → String length** to the closest available vibrating string length, measured from nut to bridge. The estimate uses equal temperament. For a length `L` and an interval of `n` semitones, the distance from the nut is `L × (1 − 2^(−n/12))`. The illustration uses 328 mm proportions. Check placement by ear and with the tuner.

## Play the same A with two fingers

Open **Position shifts** in the library or [import the two-bar MusicXML exercise](importing.md). Both start with F♯5, G5 and A5. Pause on the **third note**, A5, on the E string.

| First position · **1st** | Third position · **3rd** |
| --- | --- |
| <img src="first-position.png" width="280" alt="A5 on the E string with the third finger in first position"> | <img src="third-position.png" width="280" alt="The same A5 on the E string with the first finger in third position"> |
| Finger 3 plays A5. Finger 1 is on F♯5. | Finger 1 plays A5. Finger 3 is on C♯6. |

1. Open **Position**, select **1st** and play A5 with your third finger. Listen to the reference.
2. Keep the same note selected. Switch to **3rd** and play A5 with your first finger. The gold dot stays in place while the other fingers move.
3. In the two-bar exercise, play measure 1 in first position and land on the repeated A5 in measure 2 with your first finger. Listen for a change in pitch across the barline. Try again with the guides hidden.

**Position** sets a preference for the whole part. It does not save a separate fingering on each note. Choose **Auto** for automatic suggestions. When a pitch is out of reach, Voluta shows a nearby playable position. A teacher can help you choose fingerings that fit a longer phrase.

## Choose a metronome

Open **Metronome** to the right of the playback controls. Enable **Visual**, **Sound** or both. The volume slider controls the click. **Play metronome only** runs the pulse without playing the violin track.

| Mode | What you hear and see | Try it when… |
| --- | --- | --- |
| **Follow the piece** | A regular pulse follows the score's meter and tempo changes, with an accented downbeat. | You want to keep time through rests or long notes. |
| **Follow the notes** | One click per note attack. Wider blocks mean longer notes. Rests are silent and tied notes continue without another attack. | You need to hear exactly where a dotted rhythm or a repeated note begins. |
| **Independent** | A separate tempo and meter, including 2/2, 3/4, 5/4, 6/8, 7/8 and 12/8. | You want a steady pulse for scales or bow exercises. |

The tempo controls accept **30–220 BPM** in quarter notes. In a regular beat pattern the denominator determines the click length. At 60 BPM, 4/4 gives four clicks one second apart. In 6/8 you hear six eighth-note clicks half a second apart.

For a rhythm exercise, open **Ode to Joy**, loop measure 4 with **Loop measures** and set 60 BPM. First tap along with **Follow the notes**. Then switch to **Follow the piece** and play the dotted quarter, eighth and half note against four even beats.

## Tune and listen

Open **Tuner**, grant microphone access with **Enable microphone** and play one sustained note. **Auto** finds the nearest pitch. Select an open string to compare against a fixed target, or use **Hear** to hear a reference.

- Negative cents mean flat. Positive cents mean sharp. The tuner shows **In tune** within ±5 cents. A semitone is 100 cents.
- **Reference A** sets A4. The default is 440 Hz. Other choices are 415, 432, 438, 439, 441, 442, 443 and 444 Hz. Changing this reference shifts the tuning standard for all four strings.
- Use headphones to keep playback out of the microphone. If access fails, check browser and system permissions, use HTTPS or localhost and keep the studio tab visible.

## Follow a phrase or assess a take

**Follow** listens for the expected pitch and octave. Play one note at a time and articulate repeated notes separately. The metronome gives a reference while the score waits for your playing. If recognition is too strict or too loose, set **Preferences → Listening tolerance** to 30, 50 (default) or 75 cents.

**Assess** counts in for a measure and keeps time even if you stop. Your guide part is muted. After the take, the score combines **65% intonation** and **35% rhythm**. Missed notes earn no credit. The results also count notes within ±25 cents. Noise, latency and unclear attacks can affect the estimate. The app cannot assess posture, bow technique or expression.

Open **Progress** to revisit up to 100 recent assessments. **Practice measure … more slowly** loops the most difficult measure at 75% of the assessed tempo, with a 30 BPM minimum.

## Listen to your recording

1. In **Follow** or **Assess**, leave **Record** checked and grant microphone access. The red dot shows when recording is active. In **Assess**, recording starts just before your first beat. Headphones keep the metronome and backing parts out of your microphone.
2. Finish the passage or press **Stop**. In a continuous **Follow** loop, press **Stop** when you have played enough repetitions. A completed assessment shows the player beside your results.
3. Press ▶ to listen. Drag the playhead to repeat a shift or check the timing of an entrance. Close the panel and choose **Listen back** to reopen the latest recording.
4. Choose **Download audio** to keep a copy. The browser determines the file format. **Delete** removes the audio and leaves the score and assessment intact.

Voluta keeps only the latest recording in this tab. Recording again, reloading or closing the page clears it. The app never uploads your audio or saves it in the assessment history. You can uncheck **Record** to practice with pitch detection alone. Listening also works in browsers without recording support. **Study** and **Tuner** never record.

## Studio shortcuts

| Key | Action |
| --- | --- |
| Space | Start, pause or stop the selected mode |
| ← / → | Move to the previous or next note |
| M | Toggle the metronome |
| ? | Open the study guide |
| Esc | Close a panel or leave the expanded view |
