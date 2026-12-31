# EarDSP

Finds the tempo, beats, note starts, loudness, pitch, silence and spectral features of a sound, in the browser or Node. One 23 KB file (gzip), no dependencies. The sound never leaves the device.

**[Try it in your browser](https://hamaup.github.io/eardsp/examples/en.html)**: switch photos on the beat, match the loudness of a video, see the pitch of a voice. Each example comes with a complete page to copy. There is also a [tempo and beat demo](https://hamaup.github.io/eardsp/demo/) (in Japanese).

**[Free tool: BPM finder](https://converter.damaha-labo.site/en/time/bpm-finder/)**: if you only want the tempo of a song, use this page. It runs on EarDSP.

```sh
npm install eardsp
```

With an AI assistant, give it [this guide](skills/working-with-sound-files/SKILL.md): how to find beats and match loudness, with a script to run and what to check. It is in the format of Agent Skills.

Without npm or a bundler, import from a CDN. This works even in an HTML file opened by double-clicking:

```html
<script type="module">
import { load } from "https://cdn.jsdelivr.net/npm/eardsp@0.1.0/dist/index.js";
const audio = await load();
</script>
```

Or copy `dist/index.js` and import it; keep `LICENSE` and `THIRD_PARTY_LICENSES` with it. This is an early preview: the API may still change.

## Use

```js
import { load } from "eardsp";
const audio = await load();

const context = new AudioContext();
const file = await (await fetch("song.mp3")).arrayBuffer();
const song = await context.decodeAudioData(file);

const { tempo, beats, candidates } = audio.detectBeats(song);
console.log(tempo);      // beats per minute, 0 if there is no beat
console.log(beats);      // beat times in seconds
console.log(candidates); // other likely tempos, often half or double
```

In Node, or with raw samples, pass a `Float32Array` (one channel) and its sample rate:

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 22050;
const samples = Float32Array.from({ length: sampleRate * 2 }, (_, i) => Math.sin(2 * Math.PI * 220 * i / sampleRate));

const pitch = audio.trackPitch(samples, { sampleRate });
console.log(pitch.frequency[40]); // about 220 Hz; NaN where no pitch is heard

const parts = audio.findSounds(samples, { sampleRate, silenceBelow: 40 });
console.log(parts); // [{ start: 0, end: 2 }] in seconds
```

| Function | Result |
| --- | --- |
| `detectBeats` | Tempo, beat times, other likely tempos |
| `findOnsets` | Moments a note, drum or other sound starts |
| `measureLoudness` | Loudness in LUFS, loudness range, true peak (EBU R 128) |
| `trackPitch` | Pitch of one voice or one instrument over time |
| `findSounds` | Parts that are not silent |
| `melSpectrogram` | Strength of each pitch band over time |
| `mfcc` | Shape of the timbre over time |
| `chroma` | Strength of the 12 note names over time |

A table of numbers comes as `{ rows, columns, data, secondsPerFrame }`; read it with `data[row * columns + column]`. Every option is described in the type definitions.

Sounds with several channels are averaged to one, except in `measureLoudness`, which needs them apart: pass stereo as an `AudioBuffer`. The sound you pass is not changed, and nothing needs to be freed. A one-hour sound takes seconds, so call it from a Worker to keep a page responsive.

Measure loudness the way broadcasters do, and work out the gain that brings a sound to a target:

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 48000;
const samples = Float32Array.from({ length: sampleRate * 5 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * 1000 * i / sampleRate));

const { integrated, truePeak } = audio.measureLoudness(samples, { sampleRate });
console.log(integrated); // about -23 LUFS
const gain = 10 ** ((-16 - integrated) / 20); // multiply the samples by this to reach -16 LUFS
console.log(truePeak + 20 * Math.log10(gain)); // peak after the change, in dBTP; keep it below about -1
```

Follow music that speeds up or slows down, and find the moments sounds start:

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 22050;
const samples = new Float32Array(sampleRate * 20);
for (let t = 0.5; t < 19; t += 60 / (100 + t)) // clicks that speed up from 100 to 119 BPM
  for (let i = 0; i < 800; i++) samples[Math.round(t * sampleRate) + i] = Math.sin(i / 3) * Math.exp(-i / 150);

const { beats } = audio.detectBeats(samples, { sampleRate, tempo: "changing" });
const tempos = beats.slice(1).map((time, i) => 60 / (time - beats[i])); // tempo at each beat
console.log(tempos[2], tempos[tempos.length - 3]);

const starts = audio.findOnsets(samples, { sampleRate });
console.log(starts[0]); // { time: about 0.5, clarity: 0 to 1 }
```

## Errors

Wrong input throws an `EarDSPError` with a `code`: `BAD_SOUND`, `BAD_OPTION`, `NEEDS_SAMPLE_RATE` or `OUT_OF_MEMORY`. The message says what to change.

```js node
import { load, EarDSPError } from "eardsp";
const audio = await load();
try {
  audio.detectBeats(new Float32Array(1000));
} catch (error) {
  if (error instanceof EarDSPError) console.log(error.code); // NEEDS_SAMPLE_RATE
}
```

## How accurate it is

Measured on recordings that were not used while building it (performers or songs kept apart):

| Test | Drums | Solo guitar | Bands |
| --- | --- | --- | --- |
| Tempo within 4% of the true value (38, 60, 98 recordings) | 68% | 83% | 73% |
| Sound starts, score (26, 60, 80) | 94 | 81 | 81 |
| Beats when the tempo changes, score (26, 48, 48) | 80 | 63 | 81 |

The score is F (0 to 100): it falls with every miss and every false hit. Beats count within 70 ms, starts within 50 ms.

Most tempo misses are a simple multiple of the true tempo, usually half or double: allowing those (and a third or triple), the average is 95%. `candidates` lists them. If you know the tempo, pass `tempo`.

The band sounds are played by software from real scores, with one or more excerpts per song. The changing tempos were made by speeding up and slowing down recordings. Songs with vocals are untested.

Loudness passes 133 checks on signals built from EBU Tech 3341 and 3342, and is within 0.1 LU of ffmpeg on 48 recordings.

The other functions, and `method: "librosa"`, follow librosa 0.11.0: 298 comparisons with varied settings all agreed within the limits in `test/check.mjs`.

To help you choose, [a separate page](COMPARISON.md) shows other libraries on the same recordings, with the conditions of the test.

## Limits

- One in four tempos is wrong, mostly by half or double.
- `findOnsets` misses some quiet or closely spaced sounds: about one in four in a full band.
- Beat times on solo guitar are weak: a score of 59 out of 100 (drums 80, bands 80).
- For songs that change tempo, pass `tempo: "changing"`. It takes about ten times as long, and on steady music it is slightly less accurate.
- `trackPitch` follows one voice, not chords.
- The automatic tests run in Chrome and Node only. Safari, Firefox and phones are untested.

## Build and test

`dist` is included, so building is only needed after a change. It takes clang and wasm-ld 18 or later, tsc and esbuild: `sh build.sh`.

```sh
node test/loudness.mjs                          # EBU loudness signals
python test/truth.py SOUNDS TRUTH               # makes the librosa answers (librosa 0.11.0)
node test/check.mjs TRUTH                       # compares with them
node test/run.mjs                               # Node, Chrome and a Worker (needs playwright-core)
```

The scripts that fetch the recordings, learn the weights and score the results are in `test` too, with comments in Japanese.

## Credits

Built with the methods of [librosa](https://librosa.org) (ISC licence), with thanks to its authors. The beat method was tuned on recordings from the Groove MIDI Dataset, GuitarSet, BabySlakh and Slakh2100 (all CC BY 4.0). No recordings are included. Details are in `NOTICE`.

## Licence

MIT. See `LICENSE`, and `THIRD_PARTY_LICENSES` for the parts from others.
