# Comparison with other libraries

This is not a ranking. Each library suits different uses, and all of them do many things that were not tested here. Use it only as one hint when choosing.

## Read this first

Some conditions of this test favour EarDSP:

- EarDSP was tuned on other performers and songs from the same collections as the test recordings. The other libraries were not tuned for them.
- The other libraries ran with their default settings. Settings chosen for the sound may do better.
- For music whose tempo changes, only EarDSP was told so (`tempo: "changing"`).
- The recordings are drums, solo guitar and bands played by software. Songs with vocals and other kinds of music may change the order.
- The number of recordings is small, so a difference of a few points may mean nothing.
- The author of EarDSP ran the test.

Some libraries offer several methods. For sound starts (@audio and Essentia.js) and changing tempo (@audio) more than one was tried, and the better one is shown. The methods used are listed below.

## Results

Libraries are in alphabetical order.

Tempo within 4% of the true value (38, 60, 98 recordings)

| Sounds | @audio | EarDSP | Essentia.js | librosa | libsonare |
| --- | --- | --- | --- | --- | --- |
| Drums | 58% | 68% | 66% | 58% | 45% |
| Solo guitar | 67% | 83% | 67% | 62% | 68% |
| Bands | 73% | 73% | 67% | 73% | 66% |

Sound starts, F score from 0 to 100 (26, 60, 80 recordings, within 50 ms)

| Sounds | @audio | EarDSP | Essentia.js | librosa | libsonare |
| --- | --- | --- | --- | --- | --- |
| Drums | 92 | 94 | 88 | 85 | 89 |
| Solo guitar | 52 | 81 | 75 | 74 | 68 |
| Bands | 73 | 81 | 76 | 64 | 82 |

Beats in music whose tempo changes, F score from 0 to 100 (122 recordings, average of the three kinds, within 70 ms, first 5 seconds left out)

| Test | @audio | EarDSP | Essentia.js | librosa | libsonare |
| --- | --- | --- | --- | --- | --- |
| Beats | 50 | 75 | 67 | 58 | 50 |

## Method

Run in December 2026 with these versions:

| Library | Version | Functions |
| --- | --- | --- |
| @audio | beat 3.2.0, onset 1.0.3 | `detect` (tempo), `beatTrack` (changing tempo), `spectralFlux` with `peakPick` (sound starts) |
| EarDSP | 0.1.0-alpha.0 | `detectBeats`, `findOnsets` |
| Essentia.js | 0.1.3 | `RhythmExtractor2013` (multifeature), `OnsetRate` |
| librosa | 0.11.0 | `beat_track`, `onset_detect` |
| libsonare | 2.1.0 | `detectBpm`, `detectBeats`, `detectOnsets` |

- @audio and Essentia.js were given sound at 44100 Hz, the others at 22050 Hz.
- librosa's beats and tempo were measured with a JavaScript rewrite of the same steps, checked to match librosa. Its sound starts come from librosa itself.
- The recordings come from the Groove MIDI Dataset, GuitarSet, BabySlakh and Slakh2100. Details are in `NOTICE`.

If you find a mistake or a better way to use a library, please open an issue and it will be corrected.

EarDSP is built with the methods of librosa, with thanks to its authors.
