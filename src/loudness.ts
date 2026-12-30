// Loudness as broadcasters measure it: ITU-R BS.1770-5, EBU R 128, EBU Tech 3341 and 3342.
import type { Engine } from "./engine.js";
const TAPS = 32, db = (e: number) => e > 0 ? -.691 + 10 * Math.log10(e) : -Infinity;
/** The two filters for any sample rate. The second one has b = 1, -2, 1. */
function filters(sr: number): Float64Array {
  let K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = .7071752369554196; const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** .4996667741545416, a = 1 + K / Q + K * K;
  const c = [(Vh + Vb * K / Q + K * K) / a, 2 * (K * K - Vh) / a, (Vh - Vb * K / Q + K * K) / a, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a];
  K = Math.tan(Math.PI * 38.13547087602444 / sr); Q = .5003270373238773; const d = 1 + K / Q + K * K; return Float64Array.from([...c, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d]);
}
/** Mean of the energies above both gates. */
const gated = (e: Float64Array, rel: number) => { const a = e.filter(v => db(v) > -70), g = db(a.reduce((x, v) => x + v, 0) / a.length) + rel; return a.filter(v => db(v) > g); };
const max = (a: ArrayLike<number>) => { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i]! > m) m = a[i]!; return m; };
/** @internal */ export function loudness(E: Engine, ch: Float32Array[], sr: number) {
  const len = ch[0]!.length, n = Math.floor(len / sr * 10 + 1e-9), e = new Float64Array(n), at = (i: number) => Math.round(i * sr / 10), G = ch.length > 5 ? [1, 1, 1, 0, 1.41, 1.41] : ch.length === 5 ? [1, 1, 1, 1.41, 1.41] : ch.length === 4 ? [1, 1, 1.41, 1.41] : [1, 1, 1];
  E.begin(); const c = E.put(filters(sr)), big = at(1) + 8, a = E.alloc(4 * big), b = E.alloc(4 * big), st = E.alloc(64), s = E.alloc(16);
  for (let k = 0; k < ch.length; k += 2) { const p = ch[k]!, q = ch[k + 1], g = G[k] ?? 0, h = G[k + 1] ?? 0; if (!g && !h) continue; E.f64(st, 8).fill(0); for (let i = 0; i < n; i++) { const u = at(i), m = at(i + 1) - u; E.f32(a, m).set(p.subarray(u, u + m)); if (q) E.f32(b, m).set(q.subarray(u, u + m)); else if (!i) E.f32(b, big).fill(0); const o = E.f64(s, 2); o.fill(0); E.X.kweight!(a, b, m, c, st, s); e[i]! += (g * o[0]! + h * o[1]!) / m; } }
  const over = (w: number) => { const r = new Float64Array(Math.max(0, n - w + 1)); let t = 0; for (let i = 0; i < n; i++) { t = 0; if (i >= w - 1) { for (let k = i - w + 1; k <= i; k++) t += e[k]!; r[i - w + 1] = t / w; } } return r; };
  const M = over(4), S = over(30), I = gated(M, -10), R = gated(S, -20).map(db).sort(), pick = (f: number) => R[Math.round((R.length - 1) * f)]!;
  // True peak: values between the samples, 4 times as many up to 80 kHz, twice as many up to 160 kHz.
  const up = sr < 8e4 ? 4 : sr < 16e4 ? 2 : 1, H = E.memo("k" + up, () => { const h = new Float32Array((up - 1) * TAPS); for (let p = 1; p < up; p++) for (let i = 0; i < TAPS; i++) { const x = i - TAPS / 2 + 1 - p / up; h[(p - 1) * TAPS + i] = Math.sin(Math.PI * x) / (Math.PI * x) * Math.cos(Math.PI * x / (TAPS + 1)) ** 2; } for (let p = 0; p < up - 1; p++) { let t = 0; for (let i = 0; i < TAPS; i++) t += h[p * TAPS + i]!; for (let i = 0; i < TAPS; i++) h[p * TAPS + i]! /= t; } return h; });
  let gain = 1; for (let p = 0; p < up - 1; p++) { let t = 0; for (let i = 0; i < TAPS; i++) t += Math.abs(H[p * TAPS + i]!); gain = Math.max(gain, t); }
  E.begin(); const BL = 65536, hp = E.put(H), y = E.alloc(4 * (BL + 4 * TAPS + 16)); let top = 0; for (const d of ch) for (let i = 0; i < len; i += BL) { const v = E.f32(y, BL + 4 * TAPS + 16), f = Math.max(0, i - 2 * TAPS); v.fill(0); v.set(d.subarray(f, i + BL + 2 * TAPS), 2 * TAPS - i + f); top = E.X.between!(y + 8 * TAPS, Math.min(BL, len - i), hp, up - 1, TAPS, gain, top); }
  return { integrated: I.length ? db(I.reduce((x, v) => x + v, 0) / I.length) : -Infinity, range: R.length ? pick(.95) - pick(.1) : 0, truePeak: top ? 20 * Math.log10(top) : -Infinity, maxMomentary: max(M.map(db)), maxShortTerm: max(S.map(db)), momentary: M.map(db), shortTerm: S.map(db), secondsPerValue: .1 };
}
