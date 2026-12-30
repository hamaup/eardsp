// Types, errors and input checks.
/** What can be analysed: mono samples (then `sampleRate` is required) or a Web Audio `AudioBuffer` (all channels are averaged). */
export type Sound = Float32Array | AudioBufferLike;
export interface AudioBufferLike { readonly sampleRate: number; readonly numberOfChannels: number; readonly length: number; getChannelData(channel: number): Float32Array }
export type ErrorCode = "BAD_SOUND" | "BAD_OPTION" | "NEEDS_SAMPLE_RATE" | "OUT_OF_MEMORY";
/** Every error thrown on purpose. Branch on `code`; `message` says what to change. */
export class EarDSPError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) { super(message); this.name = "EarDSPError"; this.code = code; }
}
/** @internal */ export const fail = (code: ErrorCode, message: string): never => { throw new EarDSPError(code, message); };
/** @internal */ export const show = (v: unknown) => typeof v === "string" ? JSON.stringify(v) : Array.isArray(v) ? `[${v}]` : String(v);
/** @internal */ export function int(fn: string, name: string, v: number, min: number, max: number): number {
  if (!Number.isInteger(v) || v < min || v > max) fail("BAD_OPTION", `${fn}: ${name} must be an integer from ${min} to ${max}, got ${show(v)}.`); return v; }
/** @internal */ export function num(fn: string, name: string, v: number, min: number, max: number): number {
  if (typeof v !== "number" || !(v >= min && v <= max)) fail("BAD_OPTION", `${fn}: ${name} must be a number from ${min} to ${max}, got ${show(v)}.`); return v; }
/** @internal */ export function pow2(fn: string, name: string, v: number, min: number, max: number): number {
  if (!Number.isInteger(v) || v < min || v > max || (v & (v - 1))) fail("BAD_OPTION", `${fn}: ${name} must be a power of two from ${min} to ${max}, got ${show(v)}.`); return v; }
/** Checks the options and returns every channel. @internal */
export function channels(fn: string, s: Sound, o: { sampleRate?: number } | undefined, known: string[]): { ch: Float32Array[]; sr: number } {
  if (o !== undefined) {
    if (!o || typeof o !== "object") fail("BAD_OPTION", `${fn}: options must be an object like { sampleRate: 44100 }, got ${show(o)}.`);
    for (const k of Object.keys(o)) if (k !== "sampleRate" && !known.includes(k)) fail("BAD_OPTION", `${fn}: unknown option ${show(k)}. Known options: ${["sampleRate", ...known].join(", ")}.`);
  }
  let ch: Float32Array[], sr = o?.sampleRate;
  if (s instanceof Float32Array) {
    ch = [s]; if (sr === undefined) fail("NEEDS_SAMPLE_RATE", `${fn}: a Float32Array does not say its sample rate. Pass { sampleRate: audioBuffer.sampleRate }, or pass the AudioBuffer itself.`);
  } else if (s && typeof (s as AudioBufferLike).getChannelData === "function") {
    if (sr !== undefined && sr !== s.sampleRate) fail("BAD_OPTION", `${fn}: sampleRate ${show(sr)} differs from the AudioBuffer's ${s.sampleRate}. Leave it out.`);
    sr = s.sampleRate; ch = Array.from({ length: s.numberOfChannels }, (_, c) => s.getChannelData(c));
  } else return fail("BAD_SOUND", `${fn}: expected a Float32Array of mono samples or an AudioBuffer, got ${show(s)}.`);
  num(fn, "sampleRate", sr!, 4000, 384000);
  if (!ch[0]?.length) fail("BAD_SOUND", `${fn}: the sound is empty.`);
  for (const y of ch) { let z = 0; for (let i = 0; i < y.length; i++) z += y[i]! * 0; if (z !== 0) { const i = y.findIndex(v => !Number.isFinite(v)); fail("BAD_SOUND", `${fn}: sample ${i} is ${y[i]}. Every sample must be a finite number.`); } }
  return { ch, sr: sr! };
}
/** The same, averaged to one channel. @internal */
export function sound(fn: string, s: Sound, o: { sampleRate?: number } | undefined, known: string[]): { y: Float32Array; sr: number } {
  const { ch, sr } = channels(fn, s, o, known), n = ch.length; if (n === 1) return { y: ch[0]!, sr };
  const y = Float32Array.from(ch[0]!); for (let c = 1; c < n; c++) { const d = ch[c]!; for (let i = 0; i < y.length; i++) y[i]! += d[i]!; } for (let i = 0; i < y.length; i++) y[i]! /= n; return { y, sr };
}
