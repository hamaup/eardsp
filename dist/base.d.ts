/** What can be analysed: mono samples (then `sampleRate` is required) or a Web Audio `AudioBuffer` (all channels are averaged). */
export type Sound = Float32Array | AudioBufferLike;
export interface AudioBufferLike {
    readonly sampleRate: number;
    readonly numberOfChannels: number;
    readonly length: number;
    getChannelData(channel: number): Float32Array;
}
export type ErrorCode = "BAD_SOUND" | "BAD_OPTION" | "NEEDS_SAMPLE_RATE" | "OUT_OF_MEMORY";
/** Every error thrown on purpose. Branch on `code`; `message` says what to change. */
export declare class EarDSPError extends Error {
    readonly code: ErrorCode;
    constructor(code: ErrorCode, message: string);
}
