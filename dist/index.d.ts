import { type Sound } from "./base.js";
export { EarDSPError, type ErrorCode, type Sound, type AudioBufferLike } from "./base.js";
export interface SampleRate {
    sampleRate?: number;
}
export interface Framing extends SampleRate {
    frameLength?: number; /** Samples between frames. Default 512. */
    hopLength?: number;
}
export interface MelOptions extends Framing {
    bands?: number; /** Hz. Default 0. */
    minFrequency?: number; /** Hz. Default half the sample rate. */
    maxFrequency?: number;
}
export interface MfccOptions extends MelOptions {
    coefficients?: number;
}
export interface ChromaOptions extends Framing {
    tuning?: number;
}
export interface PitchOptions extends Framing {
    minFrequency?: number; /** Highest pitch searched, Hz. Default 2093. */
    maxFrequency?: number;
}
export interface SoundsOptions extends Framing {
    silenceBelow?: number;
}
export interface BeatOptions extends SampleRate {
    tempo?: number | "changing"; /** "accurate" (default) or "librosa" (same results as librosa 0.11). */
    method?: "accurate" | "librosa";
}
/** `rows` x `columns` numbers, row by row: `data[row * columns + frame]`. Column `i` is at `i * secondsPerFrame`. */
export interface Matrix {
    rows: number;
    columns: number;
    data: Float32Array;
    secondsPerFrame: number;
}
export interface Pitch {
    frequency: Float64Array; /** 1 where a pitch was heard. */
    voiced: Uint8Array; /** 0 to 1 for each frame. */
    probability: Float64Array;
    secondsPerFrame: number;
}
export interface Span {
    start: number; /** Seconds. */
    end: number;
}
export interface Beats {
    tempo: number; /** Seconds. */
    beats: number[]; /** The likeliest tempos, best first. Half or double the tempo often comes second. Empty with a given or "changing" tempo, or "librosa". */
    candidates: {
        tempo: number;
        probability: number;
    }[];
}
export interface OnsetOptions extends SampleRate {
    sensitivity?: number;
}
export interface Onset {
    time: number; /** 0 to 1: how clear the start is. */
    clarity: number;
}
/** Loudness in LUFS, peaks in dBTP. -Infinity when silent or shorter than the window. */
export interface Loudness {
    integrated: number; /** Difference between quiet and loud passages, in LU. */
    range: number; /** Highest point of the wave, also between samples. Above 0 it may distort. */
    truePeak: number;
    maxMomentary: number;
    maxShortTerm: number; /** Every 0.1 s, over 0.4 s. */
    momentary: Float64Array; /** Every 0.1 s, over 3 s. */
    shortTerm: Float64Array;
    secondsPerValue: number;
}
export interface EarDSP {
    /** Strength of each pitch band over time (128 mel bands). Same numbers as librosa.feature.melspectrogram. */
    melSpectrogram(sound: Sound, options?: MelOptions): Matrix;
    /** Shape of the timbre over time. Same numbers as librosa.feature.mfcc. */
    mfcc(sound: Sound, options?: MfccOptions): Matrix;
    /** Strength of the 12 note names (row 0 = C) over time, 0 to 1. Same numbers as librosa.feature.chroma_stft. */
    chroma(sound: Sound, options?: ChromaOptions): Matrix & {
        tuning: number;
    };
    /** Pitch of one voice or instrument over time. Same steps as librosa.pyin. */
    trackPitch(sound: Sound, options?: PitchOptions): Pitch;
    /** Parts that are not silent. Same parts as librosa.effects.split. */
    findSounds(sound: Sound, options?: SoundsOptions): Span[];
    /** Tempo and beat times of music. */
    detectBeats(sound: Sound, options?: BeatOptions): Beats;
    /** The moments a note, drum or other sound starts. */
    findOnsets(sound: Sound, options?: OnsetOptions): Onset[];
    /** How loud it sounds to people (LUFS, EBU R 128). Channels are kept apart, so pass stereo as an AudioBuffer. */
    measureLoudness(sound: Sound, options?: SampleRate): Loudness;
}
/** Loads the library once. Nothing needs to be freed. */
export declare const load: () => Promise<EarDSP>;
