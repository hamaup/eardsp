// The moments a sound starts. A small network, trained on recordings with known note times (test/train-onsets.py), looks at the rises of 4 pitch ranges, with a long and a short window.
import type { Engine } from "./engine.js";
import { envelopes } from "./rhythm.js";
import { scales, bytes, rest } from "./weights-onset.js";
const PAD = .5, NH = 12, H = 43; /** [envelope, frames before and after] @internal */ const A = [5, 5, 5, 5, 5, 4, 4, 4, 4]; /** @internal */ export const NF = A.reduce((n, r) => n + 2 * r + 2, 0);
/** What is known about each frame: NF numbers. @internal */
export function look(E: Engine, y: Float32Array, sr: number) {
  const pad = Math.round(PAD * sr), z = new Float32Array(y.length + 2 * pad); z.set(y, pad); const { env, rate, T, quiet } = envelopes(E, z, sr, 2048, 2.5e-10); if (quiet) return { x: new Float32Array(0), rate, T: 0 };
  const x = new Float32Array(T * NF), all = [...env, ...envelopes(E, z, sr, 512, 2.5e-10).env]; let c = 0;
  A.forEach((R, g) => { const l = all[g]!.map(Math.log1p); let s = 0; for (let t = 0; t < Math.min(H, T); t++) s += l[t]!; for (let t = 0; t < T; t++) { s += (l[t + H] ?? 0) - (l[t - H - 1] ?? 0); for (let k = -R; k <= R; k++) x[t * NF + c + k + R] = l[t + k] ?? 0; x[t * NF + c + 2 * R + 1] = s / (2 * H + 1); } c += 2 * R + 2; }); return { x, rate, T };
}
let W: Float64Array | undefined;
/** @internal */ export function onsets(E: Engine, y: Float32Array, sr: number, th: number): { time: number; clarity: number }[] {
  const { x, rate, T } = look(E, y, sr), p = new Float64Array(T), out: { time: number; clarity: number }[] = []; if (!T) return out;
  if (!W) { const b = atob(bytes); W = Float64Array.from({ length: NH * NF }, (_, i) => (b.charCodeAt(i) - 128) * scales[i % NF]!); }
  for (let t = 0; t < T; t++) { let i = 0, o = rest[2 * NH]!; for (let j = 0; j < NH; j++) { let s = rest[j]!; for (let k = 0, q = t * NF; k < NF; k++) s += W[i++]! * x[q++]!; if (s > 0) o += s * rest[NH + j]!; } p[t] = 1 / (1 + Math.exp(-o)); }
  for (let t = 2; t < T - 2; t++) { const a = p[t - 1]!, b = p[t]!, c = p[t + 1]!, q = a - 2 * b + c; if (b < th || b < a || b <= c || b < p[t - 2]! || b < p[t + 2]!) continue; const time = (t + (q < 0 ? .5 * (a - c) / q : 0)) / rate - PAD + rest[2 * NH + 1]!; if (time < y.length / sr) out.push({ time: Math.max(0, time), clarity: b }); } return out;
}
