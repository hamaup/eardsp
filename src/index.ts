// Audio analysis in the browser and Node: spectra, pitch, tempo, beats and silence.
import { Engine } from "./engine.js";
import { channels, fail, int, num, pow2, show, sound, type Sound } from "./base.js";
import { onsets } from "./onsets.js";
import { threshold } from "./weights-onset.js";
import { loudness } from "./loudness.js";
import { accurate, librosaBeats } from "./rhythm.js";
export { EarDSPError, type ErrorCode, type Sound, type AudioBufferLike } from "./base.js";
export interface SampleRate { /** Samples per second. Required for a Float32Array; leave out for an AudioBuffer. */ sampleRate?: number }
export interface Framing extends SampleRate { /** Samples looked at at once: a power of two. Default 2048. */ frameLength?: number; /** Samples between frames. Default 512. */ hopLength?: number }
export interface MelOptions extends Framing { /** Number of mel bands. Default 128. */ bands?: number; /** Hz. Default 0. */ minFrequency?: number; /** Hz. Default half the sample rate. */ maxFrequency?: number }
export interface MfccOptions extends MelOptions { /** Numbers per frame. Default 20. */ coefficients?: number }
export interface ChromaOptions extends Framing { /** Offset from A = 440 Hz in semitones, -0.5 to 0.5. Default: measured from the sound. */ tuning?: number }
export interface PitchOptions extends Framing { /** Lowest pitch searched, Hz. Default 65. */ minFrequency?: number; /** Highest pitch searched, Hz. Default 2093. */ maxFrequency?: number }
export interface SoundsOptions extends Framing { /** How far below the loudest moment counts as silence, in dB. Default 60. */ silenceBelow?: number }
export interface BeatOptions extends SampleRate { /** Known tempo in BPM, 30 to 300, or "changing" for music that speeds up or slows down. Default: one tempo is measured for the whole sound. */ tempo?: number | "changing"; /** "accurate" (default) or "librosa" (same results as librosa 0.11). */ method?: "accurate" | "librosa" }
/** `rows` x `columns` numbers, row by row: `data[row * columns + frame]`. Column `i` is at `i * secondsPerFrame`. */
export interface Matrix { rows: number; columns: number; data: Float32Array; secondsPerFrame: number }
export interface Pitch { /** Hz for each frame; NaN where no pitch was heard. */ frequency: Float64Array; /** 1 where a pitch was heard. */ voiced: Uint8Array; /** 0 to 1 for each frame. */ probability: Float64Array; secondsPerFrame: number }
export interface Span { /** Seconds. */ start: number; /** Seconds. */ end: number }
export interface Beats { /** Beats per minute; 0 when no beat was found. With "changing", the middle value: the gaps between `beats` give the tempo at each moment. */ tempo: number; /** Seconds. */ beats: number[]; /** The likeliest tempos, best first. Half or double the tempo often comes second. Empty with a given or "changing" tempo, or "librosa". */ candidates: { tempo: number; probability: number }[] }
export interface OnsetOptions extends SampleRate { /** 0 to 1. Higher finds softer starts, and more false ones. Default 0.5. */ sensitivity?: number }
export interface Onset { /** Seconds. */ time: number; /** 0 to 1: how clear the start is. */ clarity: number }
/** Loudness in LUFS, peaks in dBTP. -Infinity when silent or shorter than the window. */
export interface Loudness { /** The whole sound, pauses left out. Video sites and broadcasters give their targets in this number. */ integrated: number; /** Difference between quiet and loud passages, in LU. */ range: number; /** Highest point of the wave, also between samples. Above 0 it may distort. */ truePeak: number; maxMomentary: number; maxShortTerm: number; /** Every 0.1 s, over 0.4 s. */ momentary: Float64Array; /** Every 0.1 s, over 3 s. */ shortTerm: Float64Array; secondsPerValue: number }
export interface EarDSP {
  /** Strength of each pitch band over time (128 mel bands). Same numbers as librosa.feature.melspectrogram. */
  melSpectrogram(sound: Sound, options?: MelOptions): Matrix;
  /** Shape of the timbre over time. Same numbers as librosa.feature.mfcc. */
  mfcc(sound: Sound, options?: MfccOptions): Matrix;
  /** Strength of the 12 note names (row 0 = C) over time, 0 to 1. Same numbers as librosa.feature.chroma_stft. */
  chroma(sound: Sound, options?: ChromaOptions): Matrix & { tuning: number };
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
const half = (x: number) => { const r = Math.round(x); return x % 1 === .5 && r % 2 ? r - 1 : r; };
let ready: Promise<EarDSP> | undefined;
/** Loads the library once. Nothing needs to be freed. */
export const load = (): Promise<EarDSP> => ready ??= Engine.load().then(make);
function make(E: Engine): EarDSP {
  const X = E.X, FR = ["frameLength", "hopLength"];
  const framing = (fn: string, y: Float32Array, o: Framing | undefined, max = 32768) => { const len = pow2(fn, "frameLength", o?.frameLength ?? 2048, 64, max), hop = int(fn, "hopLength", o?.hopLength ?? 512, 1, 1e6); return { len, hop, T: 1 + Math.floor(y.length / hop) }; };
  const melRun = (fn: string, s: Sound, o: MelOptions | undefined, db: boolean, more: string[] = []) => {
    const { y, sr } = sound(fn, s, o, [...FR, "bands", "minFrequency", "maxFrequency", ...more]), { len, hop, T } = framing(fn, y, o), n = int(fn, "bands", o?.bands ?? 128, 1, 512), lo = num(fn, "minFrequency", o?.minFrequency ?? 0, 0, sr / 2), hi = num(fn, "maxFrequency", o?.maxFrequency ?? sr / 2, 0, sr / 2);
    if (hi <= lo) fail("BAD_OPTION", `${fn}: maxFrequency (${hi}) must be above minFrequency (${lo}).`);
    const m = E.mel(sr, len, n, lo, hi); if (m.empty >= 0) fail("BAD_OPTION", `${fn}: band ${m.empty} of ${n} is too narrow to hold any sound. Use fewer bands or a longer frameLength (now ${len}).`);
    E.begin(); const w = E.put(m.w), st = E.put(m.st), ln = E.put(m.ln), out = new Float32Array(n * T), op = E.alloc(16 * n); let max = -Infinity;
    E.spectra(y, len, hop, (P, t) => { X.bands!(P, w, st, ln, n, op); const v = E.f32(op, 4 * n), c = Math.min(4, T - t); if (db) { if (c < 4) for (let b = 0; b < n; b++) for (let j = c; j < 4; j++) v[4 * b + j] = 0; max = Math.max(max, X.todb!(op, 4 * n, 1e-10)); } for (let b = 0, i = t, k = 0; b < n; b++, i += T, k += 4) for (let j = 0; j < c; j++) out[i + j] = v[k + j]!; });
    return { out, n, T, max, spf: hop / sr };
  };
  const tuningOf = (y: Float32Array, sr: number, len: number, hop: number): number => {
    const T = 1 + Math.floor(y.length / hop), NB = len / 2 + 1; E.begin(); const ps = E.alloc(16 * NB), mg = E.alloc(16 * NB), lo = Math.max(1, Math.ceil(150 * len / sr)), hi = Math.min(NB - 1, Math.ceil(Math.min(4000, sr / 2) * len / sr)); let cap = 1 << 14, pos = new Float32Array(cap), mag = new Float32Array(cap), n = 0;
    E.spectra(y, len, hop, (P, t) => { if (T - t < 4) { const p = E.f32(P, 4 * NB); for (let k = 0; k < NB; k++) for (let j = T - t; j < 4; j++) p[4 * k + j] = 0; } const c = X.peaks!(P, lo, hi, NB, ps, mg); while (n + c > cap) { cap *= 2; const a = new Float32Array(cap), b = new Float32Array(cap); a.set(pos); b.set(mag); pos = a; mag = b; } pos.set(E.f32(ps, c), n); mag.set(E.f32(mg, c), n); n += c; });
    if (!n) return 0; E.begin(); const thr = X.median!(E.put(mag.subarray(0, n)), n), cnt = new Int32Array(100), edge = Array.from({ length: 101 }, (_, i) => -.5 + i * .01);
    for (let i = 0; i < n; i++) if (mag[i]! >= thr) { let r = 12 * Math.log2(pos[i]! * sr / len / 27.5); r -= Math.floor(r); if (r >= .5) r -= 1; let b = Math.min(99, Math.floor((r + .5) * 100)); if (b > 0 && r < edge[b]!) b--; else if (b < 99 && r >= edge[b + 1]!) b++; cnt[b]!++; }
    let b = 0; for (let i = 1; i < 100; i++) if (cnt[i]! > cnt[b]!) b = i; return edge[b]!;
  };
  return {
    melSpectrogram(s, o) { const r = melRun("melSpectrogram", s, o, false); return { rows: r.n, columns: r.T, data: r.out, secondsPerFrame: r.spf }; },
    mfcc(s, o) {
      const nm = o?.coefficients ?? 20, r = melRun("mfcc", s, o, true, ["coefficients"]), T = r.T, n = r.n; int("mfcc", "coefficients", nm, 1, n);
      const D = E.memo(`d${nm},${n}`, () => { const d = new Float32Array(nm * n); for (let c = 0; c < nm; c++) for (let b = 0; b < n; b++) d[c * n + b] = Math.cos(Math.PI * c * (2 * b + 1) / (2 * n)) * Math.sqrt((c ? 2 : 1) / n); return d; });
      E.begin(); const d = E.put(D), ip = E.alloc(16 * n), op = E.alloc(16 * nm), a = E.f32(ip, 4 * n), q = E.f32(op, 4 * nm), out = new Float32Array(nm * T);
      for (let t = 0; t < T; t += 4) { const c = Math.min(4, T - t); for (let b = 0, i = t, k = 0; b < n; b++, i += T, k += 4) for (let j = 0; j < c; j++) a[k + j] = r.out[i + j]!; X.dct4!(ip, d, nm, n, r.max - 80, op); for (let b = 0; b < nm; b++) for (let j = 0; j < c; j++) out[b * T + t + j] = q[4 * b + j]!; }
      return { rows: nm, columns: T, data: out, secondsPerFrame: r.spf };
    },
    chroma(s, o) {
      const fn = "chroma", { y, sr } = sound(fn, s, o, [...FR, "tuning"]), { len, hop, T } = framing(fn, y, o), NB = len / 2 + 1, tn = o?.tuning === undefined ? tuningOf(y, sr, len, hop) : num(fn, "tuning", o.tuning, -.5, .5);
      const fb = E.memo(`c${sr},${len},${tn}`, () => {
        const a = 440 * 2 ** (tn / 12) / 16, fq = new Float64Array(len), w = new Float32Array(12 * NB); for (let i = 1; i < len; i++) fq[i] = 12 * Math.log2(i * sr / len / a); fq[0] = fq[1]! - 18;
        for (let k = 0; k < NB; k++) { const bw = Math.max(fq[k + 1]! - fq[k]!, 1), v: number[] = []; let q = 0; for (let c = 0; c < 12; c++) { let d = (fq[k]! - c + 126) % 12; if (d < 0) d += 12; d -= 6; v[c] = Math.exp(-.5 * (2 * d / bw) ** 2); q += v[c]! * v[c]!; } q = Math.sqrt(q); const g = Math.exp(-.5 * ((fq[k]! / 12 - 5) / 2) ** 2); for (let c = 0; c < 12; c++) w[((c + 9) % 12) * NB + k] = v[c]! / q * g; } return w; });
      E.begin(); const w = E.put(fb), st = E.put(new Int32Array(12)), ln = E.put(new Int32Array(12).fill(NB)), op = E.alloc(192), out = new Float32Array(12 * T);
      E.spectra(y, len, hop, (P, t) => { X.bands!(P, w, st, ln, 12, op); const v = E.f32(op, 48); for (let j = 0; j < 4 && t + j < T; j++) { let m = 0; for (let c = 0; c < 12; c++) m = Math.max(m, v[4 * c + j]!); if (m < 1.17549435e-38) m = 1; for (let c = 0; c < 12; c++) out[c * T + t + j] = v[4 * c + j]! / m; } });
      return { rows: 12, columns: T, data: out, secondsPerFrame: hop / sr, tuning: tn };
    },
    trackPitch(s, o) {
      const fn = "trackPitch", { y, sr } = sound(fn, s, o, [...FR, "minFrequency", "maxFrequency"]), { len, hop, T } = framing(fn, y, o, 8192), hi = num(fn, "maxFrequency", o?.maxFrequency ?? Math.min(2093, sr / 2), 1, sr / 2), lo = num(fn, "minFrequency", o?.minFrequency ?? 65, 1, sr / 2);
      if (hi < lo * 1.1) fail("BAD_OPTION", `${fn}: maxFrequency (${hi}) must be at least 1.1 times minFrequency (${lo}).`);
      const pmin = Math.floor(sr / hi), pmax = Math.min(Math.ceil(sr / lo), len - 1); if (sr / lo > len / 2) fail("BAD_OPTION", `${fn}: a ${lo} Hz pitch needs a frameLength of at least ${2 ** Math.ceil(Math.log2(2 * sr / lo))} at ${sr} samples per second (now ${len}).`);
      E.begin(); const n = Math.floor(120 * Math.log2(hi / lo)) + 1, h = 5 * half(35.92 * 12 * hop / sr), N = 2 * len, BL = 64;
      const beta = E.memo("b", () => { const c = (x: number) => 1 - (1 - x) ** 19 - 19 * x * (1 - x) ** 18; return Float64Array.from({ length: 100 }, (_, i) => c((i + 1) / 100) - c(i / 100)); }), bz = E.memo("z", () => Float64Array.from({ length: 2048 }, (_, i) => i < 1024 ? Math.exp(-2 * i) * (1 - Math.exp(-2)) : 1 / (1 - Math.exp(-2 * (i - 1024)))));
      const seg = E.alloc(4 * ((BL - 1) * hop + len)), t = E.put(E.twiddle(N)), x = E.alloc(16 * N), tm = E.alloc(16 * N), P = E.alloc(16 * N), be = E.put(beta), bp = E.put(bz), d = E.alloc(8 * (pmax + 2)), ob = E.alloc(32 * n + 64), vp = E.alloc(32);
      const tri = Float64Array.from({ length: h + 1 }, (_, i) => 1 - i / (h + 1)), rs = Float64Array.from({ length: n }, (_, i) => { let q = 0; for (let k = Math.max(0, i - h); k <= Math.min(n - 1, i + h); k++) q += tri[Math.abs(k - i)]!; return q; });
      const lt = E.put(tri.map(Math.log)), lsum = E.put(rs.map(Math.log)), pad = E.alloc(16 * (2 * n + 2 * h + 16)), prob = new Float64Array(T), ls = Math.log(.99), lw = Math.log(.01), trace = tracer(n, T, h, tri, rs, lo); let A = E.alloc(16 * n), B = E.alloc(16 * n);
      for (let t0 = 0; t0 < T; t0 += BL) { E.segment(y, t0, BL, hop, len, seg); for (let j = 0; j < BL && t0 + j < T; j += 4) { X.yin4!(seg + 4 * j * hop, hop, len, t, x, tm, P, pmin, pmax, sr, lo, n, be, bp, d, ob, vp);
        for (let k = 0; k < 4 && t0 + j + k < T; k++) { const f = t0 + j + k, v = E.f64(vp, 4)[k]!; prob[f] = v; if (!f) { const a = E.f64(A, 2 * n), q = E.f64(ob, n), p0 = -Math.log(2 * n), u = (1 - v) / n; for (let i = 0; i < n; i++) { a[i] = p0 + (q[i]! > 0 ? Math.log(q[i]!) : LT); a[n + i] = p0 + (u > 0 ? Math.log(u) : LT); } } else { X.vit!(A, B, ob + 8 * k * n, v, n, lsum, lt, h, pad, ls, lw); [A, B] = [B, A]; } trace.push(E.f64(A, 2 * n), f); } } }
      const [frequency, voiced] = trace.end(); return { frequency, voiced, probability: prob, secondsPerFrame: hop / sr };
    },
    findSounds(s, o) {
      const fn = "findSounds", { y, sr } = sound(fn, s, o, [...FR, "silenceBelow"]), { len, hop, T } = framing(fn, y, o), db = num(fn, "silenceBelow", o?.silenceBelow ?? 60, 1, 200);
      // Sums of squares per small block, then per frame. The block divides both the hop and half a frame.
      let g = hop, q = len / 2; while (q) [g, q] = [q, g % q]; const nb = Math.ceil(y.length / g), e = new Float64Array(nb + 1), per = Math.max(1, Math.floor(65536 / g)); E.begin(); const p = E.alloc(4 * per * g + 16);
      for (let i = 0; i < nb; i += per) { const z = y.subarray(i * g, (i + per) * g); E.f32(p, z.length).set(z); for (let j = 0; j * g < z.length; j++) e[i + j + 1] = X.energy!(p + 4 * j * g, Math.min(g, z.length - j * g)); }
      const hb = hop / g, lb = len / g / 2, r = new Float64Array(T); let m = 0;
      if (2 * lb <= 4 * hb * 8) for (let t = 0; t < T; t++) { let v = 0; for (let k = Math.max(0, t * hb - lb), n = Math.min(nb, t * hb + lb); k < n; k++) v += e[k + 1]!; r[t] = v / len; }
      else { const c = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) c[i + 1] = c[i]! + e[i + 1]!; for (let t = 0; t < T; t++) r[t] = Math.max(0, c[Math.min(nb, t * hb + lb)]! - c[Math.max(0, t * hb - lb)]!) / len; }
      for (let t = 0; t < T; t++) { r[t] = Math.max(1e-10, r[t]!); if (r[t]! > m) m = r[t]!; }
      if (m <= 1e-10 && !y.some(v => v !== 0)) return [];
      const th = m * 10 ** (-db / 10), out: Span[] = []; let on = -1; for (let t = 0; t <= T; t++) { const v = t < T && r[t]! > th; if (v && on < 0) on = t; if (!v && on >= 0) { out.push({ start: Math.min(on * hop, y.length) / sr, end: Math.min(t * hop, y.length) / sr }); on = -1; } } return out;
    },
    findOnsets(s, o) { const fn = "findOnsets", { y, sr } = sound(fn, s, o, ["sensitivity"]), q = num(fn, "sensitivity", o?.sensitivity ?? .5, 0, 1); return onsets(E, y, sr, threshold ** (2 * q)); },
    measureLoudness(s, o) { const { ch, sr } = channels("measureLoudness", s, o, []); return loudness(E, ch, sr); },
    detectBeats(s, o) {
      const fn = "detectBeats", { y, sr } = sound(fn, s, o, ["tempo", "method"]), change = o?.tempo === "changing", t = o?.tempo === undefined || change ? undefined : num(fn, "tempo", o!.tempo as number, 30, 300), m = o?.method ?? "accurate";
      if (m !== "accurate" && m !== "librosa") fail("BAD_OPTION", `${fn}: method must be "accurate" or "librosa", got ${show(m)}.`);
      if (change && m === "librosa") fail("BAD_OPTION", `${fn}: tempo "changing" works only with method "accurate".`);
      return m === "librosa" ? librosaBeats(E, y, sr, 2048, 512, t) : accurate(E, y, sr, t, change);
    },
  };
}
const LT = -708.3964185322641;
// Keeps only the part of the best path that is still open, so long sounds need little memory. The answer is the same as keeping everything.
function tracer(n: number, T: number, h: number, tri: Float64Array, rs: Float64Array, lo: number) {
  const f0 = new Float64Array(T), voiced = new Uint8Array(T), tiny = 2.2250738585072014e-308, w = 2 * h + 1; let W = Math.min(T, 1024), S = new Float64Array(2 * n * W), from = 0, to = 0;
  const LG = [.99, .01].map(q => { const t = new Float64Array(n * w); for (let c = 0; c < n; c++) for (let d = -h; d <= h; d++) if (c + d >= 0 && c + d < n) t[c * w + d + h] = Math.log(q * tri[Math.abs(d)]! / rs[c + d]! + tiny); return t; });
  const back = (s: number, f: number, mx: [number, number]) => { const c = s % n, V = s < n ? 0 : 1, o = 2 * n * (f - from); let m = mx[0] + LT, k = mx[1]; for (let v = 0; v < 2; v++) { const g = LG[v === V ? 0 : 1]!, b = c * w + h - c, p = o + v * n; for (let i = Math.max(0, c - h), e = Math.min(n - 1, c + h); i <= e; i++) { const q = S[p + i]! + g[b + i]!, j = v * n + i; if (q > m || (q === m && j < k)) { m = q; k = j; } } } return k; };
  const peak = (f: number): [number, number] => { const o = 2 * n * (f - from); let m = -Infinity, k = 0; for (let i = 0; i < 2 * n; i++) if (S[o + i]! > m) { m = S[o + i]!; k = i; } return [m, k]; };
  const set1 = (s: number, f: number) => { voiced[f] = s < n ? 1 : 0; f0[f] = s < n ? lo * 2 ** (s / 120) : NaN; }, walk = (s: number, f: number) => { set1(s, f); while (f > from) { s = back(s, f - 1, peak(f - 1)); set1(s, --f); } };
  return {
    push(v: Float64Array, f: number) {
      if (to - from === W) { let open = Array.from({ length: 2 * n }, (_, i) => i), g = to - 1;
        while (open.length > 1 && g > from) { const m = peak(g - 1); open = [...new Set(open.map(s => back(s, g - 1, m)))]; g--; }
        if (open.length === 1 && g > from) { walk(open[0]!, g); S.copyWithin(0, 2 * n * (g + 1 - from), 2 * n * (to - from)); from = g + 1; } else { W *= 2; const N = new Float64Array(2 * n * W); N.set(S); S = N; } }
      S.set(v, 2 * n * (f - from)); to = f + 1;
    },
    end(): [Float64Array, Uint8Array] { walk(peak(T - 1)[1], T - 1); return [f0, voiced]; },
  };
}
