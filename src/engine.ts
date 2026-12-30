// WebAssembly memory, tables and the short-time spectrum shared by every function.
import { wasmBase64 } from "./wasm.js";
import { fail } from "./base.js";
type Fn = (...a: number[]) => number;
/** @internal */ export class Engine {
  readonly X: Record<string, Fn>; private mem: WebAssembly.Memory; private base: number; private top = 0; private tables = new Map<string, unknown>();
  private constructor(e: WebAssembly.Exports) { this.X = e as unknown as Record<string, Fn>; this.mem = e.memory as WebAssembly.Memory; this.base = ((e.__heap_base as WebAssembly.Global).value + 63) & ~63; }
  static async load(): Promise<Engine> {
    const s = atob(wasmBase64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Engine((await WebAssembly.instantiate(b, { m: { log: Math.log, log2: Math.log2 } })).instance.exports);
  }
  begin() { this.top = this.base; }
  alloc(bytes: number): number {
    const p = this.top; this.top = (p + bytes + 63) & ~63; const need = this.top - this.mem.buffer.byteLength;
    if (need > 0) try { this.mem.grow(Math.ceil(need / 65536)); } catch { fail("OUT_OF_MEMORY", "Not enough memory for this sound. Analyse it in shorter pieces."); }
    return p;
  }
  f32(p: number, n: number) { return new Float32Array(this.mem.buffer, p, n); }
  f64(p: number, n: number) { return new Float64Array(this.mem.buffer, p, n); }
  put(a: Float32Array | Float64Array | Int32Array): number { const p = this.alloc(a.byteLength); new Uint8Array(this.mem.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return p; }
  /** Tables are kept for the last 24 settings. */
  memo<T>(key: string, make: () => T): T { let v = this.tables.get(key) as T | undefined; if (v === undefined) { v = make(); if (this.tables.size > 24) this.tables.delete(this.tables.keys().next().value!); } else this.tables.delete(key); this.tables.set(key, v); return v; }
  hann(n: number) { return this.memo("h" + n, () => Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n))); }
  twiddle(n: number) { return this.memo("t" + n, () => { const t = new Float32Array(2 * n); for (let i = 0; i < n; i++) { t[2 * i] = Math.cos(2 * Math.PI * i / n); t[2 * i + 1] = -Math.sin(2 * Math.PI * i / n); } return t; }); }
  /** Copies the frames t0..t0+n-1 to `dst`; outside the sound is silence. */
  segment(y: Float32Array, t0: number, n: number, hop: number, len: number, dst: number) { const a = t0 * hop - len / 2, m = (n - 1) * hop + len, d = this.f32(dst, m), s = Math.max(0, a), e = Math.min(y.length, a + m); d.fill(0); if (e > s) d.set(y.subarray(s, e), s - a); }
  /** Calls `each(power, t)` for every 4 frames. Power: (len/2+1) x 4. Long sounds are fed in pieces, so memory stays small. */
  spectra(y: Float32Array, len: number, hop: number, each: (P: number, t: number) => void): number {
    const T = 1 + Math.floor(y.length / hop), BL = 64, seg = this.alloc(4 * ((BL - 1) * hop + len)), w = this.put(this.hann(len)), t = this.put(this.twiddle(len)), x = this.alloc(16 * len), q = this.alloc(16 * len), P = this.alloc(16 * (len / 2 + 2));
    for (let t0 = 0; t0 < T; t0 += BL) { this.segment(y, t0, BL, hop, len, seg); for (let j = 0; j < BL && t0 + j < T; j += 4) { this.X.spec4!(seg + 4 * j * hop, hop, len, w, t, x, q, P); each(P, t0 + j); } }
    return T;
  }
  /** Mel bands (Slaney scale and area), as librosa makes them. */
  mel(sr: number, len: number, n: number, lo: number, hi: number) { return this.memo(`m${sr},${len},${n},${lo},${hi}`, () => {
    const sp = 200 / 3, ls = Math.log(6.4) / 27, h2m = (f: number) => f >= 1000 ? 15 + Math.log(f / 1000) / ls : f / sp, m2h = (m: number) => m >= 15 ? 1000 * Math.exp(ls * (m - 15)) : sp * m;
    const a = h2m(lo), z = h2m(hi), e = Array.from({ length: n + 2 }, (_, i) => m2h(a + (z - a) * i / (n + 1))), w: number[] = [], st = new Int32Array(n), ln = new Int32Array(n);
    for (let b = 0; b < n; b++) { let s = -1, c = 0; for (let k = 0; k <= len / 2; k++) { const f = k * sr / len, v = Math.min((f - e[b]!) / (e[b + 1]! - e[b]!), (e[b + 2]! - f) / (e[b + 2]! - e[b + 1]!)); if (v > 0) { if (s < 0) s = k; c++; w.push(v * 2 / (e[b + 2]! - e[b]!)); } } st[b] = Math.max(s, 0); ln[b] = c; }
    return { w: Float32Array.from(w), st, ln, empty: ln.indexOf(0) }; }); }
}
