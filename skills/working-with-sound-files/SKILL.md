---
name: working-with-sound-files
description: Find the beats and tempo of a song, measure or match loudness (LUFS), find pauses, or follow the pitch of a voice in a sound file. Use when cutting video or photos to music, evening out volume, removing silence, or answering a question about the tempo, loudness or pitch of an audio file.
---
# Working with sound files with EarDSP

You cannot hear a file. Do not guess its tempo or loudness from its name: measure it.

## Script

In an empty folder: `npm install eardsp audio-decode`, save this as `sound.mjs`, then run `node sound.mjs song.mp3`. It reads WAV, MP3, M4A, FLAC, OGG and others.

```js
import { readFile } from "node:fs/promises";
import decode from "audio-decode";
import { load } from "eardsp";

const [, , file, tempo] = process.argv; // tempo: a number when it is known, or "changing"
const { channelData, sampleRate } = await decode(await readFile(file));
const sound = { sampleRate, numberOfChannels: channelData.length, length: channelData[0].length, duration: channelData[0].length / sampleRate, getChannelData: (i) => channelData[i] };
const audio = await load();

const { tempo: bpm, beats, candidates } = audio.detectBeats(sound, tempo ? { tempo: tempo === "changing" ? tempo : +tempo } : {});
const { integrated, truePeak } = audio.measureLoudness(sound);
const parts = audio.findSounds(sound, { silenceBelow: 40 }); // 40 dB below the loudest moment counts as silence
console.log(JSON.stringify({ bpm, otherTempos: candidates.map((c) => c.tempo), beats, loudnessLUFS: integrated, truePeakdBTP: truePeak, parts }));
```

## Cutting to the beat

1. Run the script. For about one cut per bar, take every fourth beat.
2. **Check for half or double.** About 1 song in 4 comes out wrong, mostly at half or double the real tempo. Tell the user the tempo together with half and double of it, and let them pick. If they know it, run again with that number.
3. The first beat of a bar is not known. If cuts feel one beat off, start from the second, third or fourth beat.
4. For live playing that speeds up or slows down, run it with `changing`. No other tempos are listed then, so check yourself that the beats are not twice too fast or slow.

Weak spots: solo guitar without drums, sudden tempo changes. Songs with vocals have not been checked.

## Loudness

1. Pick the target: about -14 LUFS for video sites, -16 for podcasts, -23 for European TV.
2. The change in dB is `target - loudnessLUFS`. Before applying it, check that `truePeakdBTP + change` stays below about -1. If not, volume alone cannot reach the target without distortion: say so, and use a limiter such as ffmpeg `loudnorm`.
3. Apply it, for example with `ffmpeg -i in.mp3 -af volume=6.5dB -c:a pcm_s24le out.wav`, and measure the new file once.

Several files that should sound equally loud: use one target that every file can reach.

## Pauses and pitch

- `parts` lists where there is sound, not speech. For a noisy recording, try `silenceBelow` 25 to 30.
- `audio.trackPitch(sound)` follows one voice or one instrument. It is not for chords or full songs. Frames without a clear pitch are NaN.

All functions are described in the [README](https://github.com/hamaup/eardsp/blob/main/README.md).
