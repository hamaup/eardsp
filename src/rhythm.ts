// Tempo and beats. "accurate": learned from recordings with known tempo (see docs). "librosa": the same steps and results as librosa 0.11 beat_track.
import type { Engine } from "./engine.js";
import { weights, latency, position } from "./weights.js";
const even = (x: number) => { const r = Math.round(x); return Math.abs(x % 1) === .5 && r % 2 ? r - 1 : r; };
/** @internal */ export interface Raw { tempo: number; beats: number[]; candidates: { tempo: number; probability: number }[] }

/** Strength of new sound in 4 pitch ranges, about 86 times a second. @internal */
export function envelopes(E: Engine, y: Float32Array, sr: number, window = 2048, low = 2.5e-8) {
  const len = 2 ** Math.round(Math.log2(window * sr / 22050)), hop = Math.round(256 * sr / 22050), T = 1 + Math.floor(y.length / hop), cap = 256, W = 20;
  E.begin(); const bp = E.alloc(4 * 4096); let top = 0; for (let i = 0; i < y.length; i += 4096) { const s = y.subarray(i, i + 4096); E.f32(bp, s.length).set(s); top = Math.max(top, E.X.energy!(bp, s.length) / s.length); }
  const env = Array.from({ length: 5 }, () => new Float32Array(T)); if (top < 1e-14) return { env, rate: sr / hop, T, quiet: true };
  E.begin(); const m = E.mel(sr, len, 128, 0, 11025), w = E.put(m.w), st = E.put(m.st), ln = E.put(m.ln), o = E.alloc(16 * 128), db = E.alloc(4 * 128 * (cap + 6)), ou = E.alloc(16 * (cap + 6)), ch = E.alloc(4 * (cap + 6)), floor = top * len * len * low; let have = 0, from = 0;
  const flush = () => { E.X.rise!(db, have, ou, cap + 6); const r = E.f32(ou, 4 * (cap + 6)); for (let g = 0; g < 4; g++) for (let t = 2; t < have && from + t < T; t++) env[g]![from + t] = r[g * (cap + 6) + t]!; E.X.change!(db, have, W, ch); const c = E.f32(ch, have); for (let t = W; t <= have - W && from + t < T; t++) env[4]![from + t] = c[t]!; const d = E.f32(db, 128 * have); d.copyWithin(0, 128 * (have - 2 * W), 128 * have); from += have - 2 * W; have = 2 * W; };
  E.spectra(y, len, hop, P => { E.X.bands!(P, w, st, ln, 128, o); E.X.todb!(o, 512, floor); const v = E.f32(o, 512), d = E.f32(db + 512 * have, 512); for (let b = 0; b < 128; b++) for (let j = 0; j < 4; j++) d[j * 128 + b] = v[4 * b + j]!; have += 4; if (have + 4 > cap + 6) flush(); });
  if (have > 2 * W) flush(); return { env, rate: sr / hop, T, quiet: false };
}
const LO = Math.log(45), STEP = .01, NC = 163; /** Tempos that are compared. @internal */ export const grid = Float64Array.from({ length: NC }, (_, i) => Math.exp(LO + STEP * i));
const RATIO = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2, 3, 4];
const at = (a: Float64Array, x: number) => { const i = Math.floor(x), f = x - i; return i < 0 ? a[0]! : i + 1 < a.length ? a[i]! * (1 - f) + a[i + 1]! * f : a[a.length - 1]!; };
/** How strongly each envelope repeats, by distance in frames. 0: 4 ranges, 4: all together. @internal */
export function repeats(E: Engine, env: Float32Array[], rate: number, T: number): Float64Array[] {
  const wl = Math.round(12 * rate) & ~3; let N = 64; while (N < 2 * wl) N *= 2; const all = new Float32Array(T); for (const e of env.slice(0, 4)) for (let i = 0; i < T; i++) all[i]! += e[i]!;
  return [...env, all].map(e => {
    const w = Math.round(rate / 2), cs = new Float64Array(T + 1); for (let i = 0; i < T; i++) cs[i + 1] = cs[i]! + e[i]!;
    // Up to 64 windows of 12 s, evenly spread.
    const n = Math.max(4, Math.min(64, 4 * Math.ceil(T / rate / 8))), step = T / n, buf = new Float32Array(4 * wl), s = new Float64Array(N / 2 + 1);
    E.begin(); const p = E.put(buf), wn = E.put(E.hann(wl)), t2 = E.put(E.twiddle(N)), x = E.alloc(16 * N), q = E.alloc(16 * N), P = E.alloc(16 * (N / 2 + 1)), acc = E.alloc(16 * (N / 2 + 1)), ac = E.f32(acc, 4 * (N / 2 + 1)); ac.fill(0);
    for (let k = 0; k < n; k += 4) { buf.fill(0); for (let j = 0; j < 4; j++) { const a = Math.round((k + j + .5) * step - wl / 2); for (let i = Math.max(0, -a); i < wl && a + i < T; i++) { const t = a + i, u = Math.max(0, t - w), v = Math.min(T, t + w + 1); buf[j * wl + i] = Math.max(0, e[t]! - (cs[v]! - cs[u]!) / (v - u)); } } E.f32(p, buf.length).set(buf); E.X.tempo4!(p, wl, wn, wl, N, t2, x, q, P, acc); }
    for (let k = 0; k <= N / 2; k++) s[k] = ac[4 * k]! + ac[4 * k + 1]! + ac[4 * k + 2]! + ac[4 * k + 3]!;
    E.begin(); const sym = new Float32Array(4 * N); for (let k = 0; k < N; k++) sym[4 * k] = s[k <= N / 2 ? k : N - k]!; const sp = E.put(sym), q2 = E.alloc(16 * N), o = E.alloc(16 * (N / 2 + 1)), tt = E.put(E.twiddle(N)); E.X.real4!(sp, q2, o, N, tt, wl); const r = E.f32(o, 4 * wl), z = r[0]! || 1; return Float64Array.from({ length: wl }, (_, l) => r[4 * l]! / z);
  });
}
/** What is known about each tempo: NC rows. @internal */
export function describe(rep: Float64Array[], env: Float32Array[], rate: number, T: number): Float32Array[] {
  const rows = Array.from({ length: NC }, () => [] as number[]);
  for (const r of rep) { let m = 0, v = 0; const n = r.length - 20; for (let i = 20; i < r.length; i++) m += r[i]! / n; for (let i = 20; i < r.length; i++) v += (r[i]! - m) ** 2 / n; const g = .5 / (Math.sqrt(v) + 1e-9); for (const h of RATIO) for (let c = 0; c < NC; c++) { const l = 60 * rate / grid[c]! * h; rows[c]!.push(g * Math.max(at(r, l), at(r, l * .98), at(r, l * 1.02))); } }
  for (let c = 0; c < NC; c++) { const x = Math.log2(grid[c]! / 110); rows[c]!.push(x, x * x, Math.max(0, x - .5) ** 2, Math.max(0, -x - .5) ** 2); }
  for (const r of rep) { let m = 0, top = 0; for (let i = 40; i < r.length; i++) m += r[i]! / (r.length - 40); const s = new Float64Array(NC); for (let c = 0; c < NC; c++) { const p = 60 * rate / grid[c]!; let v = 0; for (let k = 1; k < 5; k++) for (let b = 2 * (1 - k); b < 2 * k - 1; b++) v += (at(r, k * p + b) - m) / (4 * k - 3); const q = p / (.5 * rate); s[c] = Math.max(0, v) * q * Math.exp(-.5 * (q * q - 1)); top = Math.max(top, s[c]!); } for (let c = 0; c < NC; c++) { const v = s[c]! / (top + 1e-9); rows[c]!.push(v, Math.log(v + .05)); } }
  // Fold 6 s at a time over 2 beats: is the beat stronger than the off-beat, are beats 1 and 2 different?
  const PH = 16, win = Math.min(T, Math.round(6 * rate)), C = running(env, T), tot = C.map(c => c[T]! / T + 1e-9), n = Math.min(20, Math.max(1, Math.floor((T - win) / (win / 2)) + 1)), acc = rows.map(() => new Float64Array(25)), B = new Float64Array(5 * PH), S = new Float64Array(5 * PH);
  for (let q = 0; q < n; q++) { const a = n > 1 ? Math.round((T - win) * q / (n - 1)) : 0; for (let c = 0; c < NC; c++) { const p = 120 * rate / grid[c]! / PH, R = Math.max(1, Math.floor(win / (p * PH))); B.fill(0);
    for (let g = 0; g < 5; g++) { const cu = C[g]!; let last = cu[a]!, mean = 0; for (let k = 1; k <= R * PH; k++) { const v = at(cu, a + k * p); B[g * PH + (k - 1) % PH]! += v - last; mean += v - last; last = v; } mean = mean / PH + 1e-6 * tot[g]! + 1e-9; for (let k = 0; k < PH; k++) B[g * PH + k]! /= mean; for (let k = 0; k < PH; k++) S[g * PH + k] = (B[g * PH + k]! + B[g * PH + (k + PH - 1) % PH]!) / 2; }
    let ph = 0, best = -1; for (let k = 0; k < PH / 2; k++) { let v = 0; for (let g = 0; g < 4; g++) v += S[g * PH + k]! + S[g * PH + k + PH / 2]!; if (v > best) { best = v; ph = k; } }
    for (let g = 0; g < 5; g++) { const V = (i: number) => S[g * PH + (ph + 2 * i) % PH]!, o = acc[c]!; [V(0) + V(4), V(2) + V(6), V(1) + V(3) + V(5) + V(7), Math.abs(V(0) - V(4)), Math.abs(V(2) - V(6))].forEach((v, i) => o[g * 5 + i]! += Math.log1p(v) / n); } } }
  // Would the beats be easy to tell from the space between them at this tempo?
  return rows.map((r, c) => { let a = 0, b = 0, d = 0; const { v } = vote(C, rate, T, grid[c]!, 8); for (const s of v) { const m = Math.max(...s), k = s.indexOf(m), z = s.reduce((x, y) => x + Math.exp(y - m), 0); a += (m - s.reduce((x, y) => x + y) / PB) / v.length; b -= Math.log(z) / v.length; d += (m - s[(k + PB / 2) % PB]!) / v.length; } return Float32Array.from([...r, ...acc[c]!, a, b, d]); });
}
const PB = 16, PF = 20; /** Every 3 s (or `limit` times): what is heard at 16 positions within the beat. For each of the 5 envelopes: 16 strengths, 16 differences between neighbouring beats. @internal */
export function positions(C: Float64Array[], rate: number, T: number, bpm: number, limit = Infinity): { at: number; heard: Float64Array }[] {
  const p = 60 * rate / bpm / PB, beats = 2 * Math.max(2, Math.round(3.5 * bpm / 60)), len = beats * PB * p, n = Math.min(limit, Math.max(1, Math.ceil((T - len) / (3 * rate)) + 1)), out = [], h = new Float64Array(2 * PB);
  for (let q = 0; q < n; q++) { const a = n > 1 ? (T - len) * q / (n - 1) : 0, heard = new Float64Array(C.length * 2 * PB);
    for (let g = 0; g < C.length; g++) { const c = C[g]!; h.fill(0); let last = at(c, a), m = 1e-6 * c[T]! / T + 1e-9; for (let k = 1; k <= beats * PB; k++) { const v = at(c, Math.max(0, Math.min(T, a + k * p))); h[(k - 1) % (2 * PB)]! += v - last; m += (v - last) / (2 * PB); last = v; }
      for (let k = 0; k < PB; k++) { heard[g * 2 * PB + k] = Math.log1p((h[k]! + h[k + PB]!) / m); heard[(g * 2 + 1) * PB + k] = Math.log1p(Math.abs(h[k]! + h[(k + 2 * PB - 1) % (2 * PB)]! - h[k + PB]! - h[k + PB - 1]!) / m); } }
    out.push({ at: a, heard }); }
  return out;
}
/** The learned numbers for one position, in the order of the weights. @internal */
export const row = (heard: Float64Array, ph: number) => Float32Array.from({ length: heard.length / (2 * PB) * PF }, (_, i) => { const g = Math.floor(i / PF), k = i % PF; return k < PB ? heard[g * 2 * PB + (ph + k) % PB]! : heard[(g * 2 + 1) * PB + (ph + 4 * (k - PB)) % PB]!; });
/** Running sums. @internal */ export const running = (env: Float32Array[], T: number) => env.map(e => { const c = new Float64Array(T + 1); for (let i = 0; i < T; i++) c[i + 1] = c[i]! + e[i]!; return c; });
/** Places beats at a known period by dynamic programming (Ellis 2007). @internal */
export function place(env: ArrayLike<number>, period: number, smooth: number, tight: number): number[] {
  const T = env.length, w: number[] = [], h = Math.ceil(3 * smooth), ls = new Float64Array(T), cs = new Float64Array(T), bl = new Int32Array(T); for (let i = -h; i <= h; i++) w.push(Math.exp(-.5 * (i / smooth) ** 2)); let sq = 0, top = 0;
  for (let i = 0; i < T; i++) { let s = 0; for (let k = Math.max(-h, -i); k <= h && i + k < T; k++) s += w[k + h]! * env[i + k]!; ls[i] = s; sq += s * s / T; top = Math.max(top, s); } if (!top) return []; const g = 1 / Math.sqrt(sq);
  const lo = Math.max(1, Math.round(period / 2)), hi = Math.round(2 * period), pen = Float64Array.from({ length: hi + 1 }, (_, d) => d ? tight * Math.log(d / period) ** 2 : 0);
  for (let i = 0; i < T; i++) { let b = 0, k = -1; for (let d = lo; d <= hi && d <= i; d++) { const s = cs[i - d]! - pen[d]!; if (s > b) { b = s; k = i - d; } } cs[i] = ls[i]! * g + b; bl[i] = k; }
  let n = T - 1; for (let i = Math.max(0, T - Math.ceil(period)); i < T; i++) if (cs[i]! > cs[n]!) n = i; const out: number[] = [];
  while (n >= 0) { let f = 0; if (n > 0 && n < T - 1) { const a = ls[n - 1]!, b = ls[n]!, c = ls[n + 1]!, q = a - 2 * b + c; if (q < 0) f = Math.max(-.5, Math.min(.5, .5 * (a - c) / q)); } out.push(n + f); n = bl[n]!; } out.reverse();
  // No beats before the first or after the last clear sound.
  const strong = out.map(i => ls[Math.round(i)]!), th = .15 * Math.sqrt(strong.reduce((a, v) => a + v * v, 0) / strong.length); let a = 0, z = out.length; while (a < z && strong[a]! < th) a++; while (z > a && strong[z - 1]! < th) z--; return out.slice(a, z);
}
/** @internal */ export function accurate(E: Engine, y: Float32Array, sr: number, fixed?: number, changing = false): Raw {
  const { env, rate, T, quiet } = envelopes(E, y, sr), none = { tempo: 0, beats: [], candidates: [] }, time = (f: number[]) => f.map(i => Math.max(0, i / rate + latency)).filter(t => t < y.length / sr); if (quiet || T < 1.5 * rate || !env.some(e => e.some(v => v > 0))) return none;
  if (changing) { const beats = time(smooth(follow(E, env, rate, T), 2)), gap = beats.slice(1).map((t, i) => t - beats[i]!).sort((a, b) => a - b); return { tempo: gap.length ? 60 / gap[gap.length >> 1]! : 0, beats, candidates: [] }; }
  let bpm = fixed ?? 0; const candidates: Raw["candidates"] = [];
  const rep = repeats(E, env, rate, T);
  if (!fixed) { const s = describe(rep, env, rate, T).map(r => r.reduce((a, v, i) => a + v * weights[i]!, 0)), m = Math.max(...s), p = s.map(v => Math.exp(v - m)), sum = p.reduce((a, b) => a + b); const left = p.map(v => v / sum);
    for (let k = 0; k < 4; k++) { let b = 0; for (let i = 1; i < NC; i++) if (left[i]! > left[b]!) b = i; let pr = 0; for (let i = Math.max(0, b - 6); i <= Math.min(NC - 1, b + 6); i++) { pr += left[i]!; left[i] = 0; } if (pr > .02 || !k) candidates.push({ tempo: refine(rep[5]!, rate, grid[b]!), probability: pr }); } bpm = candidates[0]!.tempo; }
  return { tempo: bpm, beats: time(smooth(settle(env, rate, T, bpm, 200), 6)), candidates };
}
/** Evens out the small errors of single beats: each beat moves to the line through its neighbours, up to R on each side. */
function smooth(b: number[], R: number): number[] {
  return b.map((_, i) => { let w = 0, x = 0, y = 0, xx = 0, xy = 0; for (let k = -R; k <= R; k++) { const v = b[i + k]; if (v === undefined) continue; const g = 1 - Math.abs(k) / (R + 1); w += g; x += g * k; y += g * v; xx += g * k * k; xy += g * k * v; } const d = w * xx - x * x; return d ? (y * xx - x * xy) / d : b[i]!; });
}
/** Beats at a steady tempo, in frames. */
function settle(env: Float32Array[], rate: number, T: number, bpm: number, tight: number): number[] {
  const sum = new Float64Array(T); for (const e of env.slice(0, 4)) { let q = 0; for (const v of e) q += v * v; q = Math.sqrt(q / T); if (q > 0) for (let i = 0; i < T; i++) sum[i]! += e[i]! / q; }
  lean(sum, env, rate, T, bpm); return place(sum, 60 * rate / bpm, 1.5, tight);
}
/** Beats at a changing tempo: finds the tempo every second in windows of 5 s, stretches time until the tempo is steady, and places the beats there. */
const JUMP = .2;
function follow(E: Engine, env: Float32Array[], rate: number, T: number): number[] {
  const W = Math.min(T, Math.round(5 * rate)), n = Math.max(1, Math.ceil((T - W) / rate) + 1), back: Int32Array[] = []; let best = new Float64Array(NC);
  for (let q = 0; q < n; q++) { const a = n > 1 ? Math.round((T - W) * q / (n - 1)) : 0, e = env.map(x => x.subarray(a, a + W)), s = describe(repeats(E, e, rate, W), e, rate, W).map(r => r.reduce((x, v, i) => x + v * weights[i]!, 0)), m = Math.max(...s), z = Math.log(s.reduce((x, v) => x + Math.exp(v - m), 0)) + m, nx = new Float64Array(NC), bk = new Int32Array(NC);
    for (let i = 0; i < NC; i++) { let t = -Infinity; for (let j = 0; j < NC; j++) { const v = best[j]! - (q ? JUMP * Math.abs(i - j) : 0); if (v > t) { t = v; bk[i] = j; } } nx[i] = t + s[i]! - z; } best = nx; back.push(bk); }
  let c = best.indexOf(Math.max(...best)); const lt = new Float64Array(n); for (let q = n - 1; q >= 0; q--) { lt[q] = Math.log(grid[c]!); c = back[q]![c]!; }
  // pos[t]: where frame t goes when time is stretched to the steady tempo `base`. src: the way back.
  const base = Math.exp([...lt].sort((a, b) => a - b)[n >> 1]!), C = running(env, T), pos = new Float64Array(T + 1); for (let t = 0; t < T; t++) pos[t + 1] = pos[t]! + Math.exp(at(lt, n > 1 ? (t - W / 2) / (T - W) * (n - 1) : 0)) / base;
  const N = Math.floor(pos[T]!), src = new Float64Array(N + 1); for (let i = 0, t = 0; i <= N; i++) { while (t < T - 1 && pos[t + 1]! < i) t++; src[i] = Math.min(T, t + (i - pos[t]!) / (pos[t + 1]! - pos[t]!)); }
  const bent = C.map(c => Float32Array.from({ length: N }, (_, i) => (at(c, src[i + 1]!) - at(c, src[i]!)) / Math.max(1e-6, src[i + 1]! - src[i]!)));
  return settle(bent, rate, N, base, 100).map(i => at(src, i + .5) - .5);
}
/** Favours the moments that sound like a beat and not like the space between beats. */
/** Which position within the beat is the beat, for every window. Neighbouring windows vote together. */
function vote(C: Float64Array[], rate: number, T: number, bpm: number, limit?: number) {
  const w = positions(C, rate, T, bpm, limit).map(o => { const s = new Float64Array(PB), e = o.heard; for (let g = 0; g < C.length; g++) for (let ph = 0; ph < PB; ph++) { let v = 0; for (let k = 0; k < PB; k++) v += position[g * PF + k]! * e[g * 2 * PB + ((ph + k) & 15)]!; for (let k = 0; k < 4; k++) v += position[g * PF + PB + k]! * e[(g * 2 + 1) * PB + ((ph + 4 * k) & 15)]!; s[ph]! += v; } return { at: o.at, s }; }), P = 60 * rate / bpm, n = w.length;
  return { P, n, w, v: w.map((o, i) => o.s.map((_, k) => { let t = 0, g = 0; for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) { const q = 1 / (1 + Math.abs(i - j)), x = ((o.at - w[j]!.at) / P * PB + k) % PB, y = x < 0 ? x + PB : x, a = Math.floor(y), f = y - a; t += q * (w[j]!.s[a % PB]! * (1 - f) + w[j]!.s[(a + 1) % PB]! * f); g += q; } return t / g; })) };
}
function lean(sum: Float64Array, env: Float32Array[], rate: number, T: number, bpm: number) {
  const { P, n, w, v: raw } = vote(running(env, T), rate, T, bpm), v = raw.map(s => { const m = Math.max(...s), e = s.map(x => Math.exp(x - m)), z = e.reduce((a, b) => a + b); return e.map(x => x / z); });
  const mid = 3.5 * rate; let mean = 0; for (const x of sum) mean += x * x / T; mean = Math.sqrt(mean);
  for (let i = 0; i < T; i++) { let q = n > 1 ? Math.round((i - mid) / ((w[n - 1]!.at - w[0]!.at) / (n - 1))) : 0; q = Math.max(0, Math.min(n - 1, q)); const x = (((i - w[q]!.at) / P * PB) % PB + PB) % PB, a = Math.floor(x), f = x - a, pr = v[q]![a % PB]! * (1 - f) + v[q]![(a + 1) % PB]! * f; sum[i] = sum[i]! + mean * PB * pr / 4; }
}
/** Sharpens a tempo with repeats up to 8 beats apart. */
function refine(r: Float64Array, rate: number, bpm: number) { let b = bpm, top = -Infinity; for (let i = -30; i <= 30; i++) { const t = bpm * Math.exp(i * .001), p = 60 * rate / t; let s = 0; for (let k = 1; k <= 8 && k * p < r.length - 1; k++) s += at(r, k * p); if (s > top) { top = s; b = t; } } return b; }

/** @internal */ export function librosaBeats(E: Engine, y: Float32Array, sr: number, len: number, hop: number, fixed?: number): Raw {
  E.begin(); const m = E.mel(sr, len, 128, 0, sr / 2), w = E.put(m.w), st = E.put(m.st), ln = E.put(m.ln), o = E.alloc(16 * 128), T = 1 + Math.floor(y.length / hop), db = new Float32Array(128 * (T + 3)); let max = -Infinity;
  E.spectra(y, len, hop, (P, t) => { E.X.bands!(P, w, st, ln, 128, o); if (t + 4 > T) { const q = E.f32(o, 512); for (let b = 0; b < 128; b++) for (let j = T - t; j < 4; j++) q[4 * b + j] = 0; } max = Math.max(max, E.X.todb!(o, 512, 1e-10)); const v = E.f32(o, 512); for (let j = 0; j < 4; j++) { const q = (t + j) * 128; for (let b = 0; b < 128; b++) db[q + b] = v[4 * b + j]!; } });
  E.begin(); const CH = 256, D = E.alloc(512 * (CH + 1)), tp = E.alloc(512), F = E.alloc(4 * (CH + 1)), env = new Float32Array(T), pd = Math.floor(len / (2 * hop));
  for (let t = 0; t + 1 < T; t += CH) { const n = Math.min(CH + 1, T - t); E.f32(D, 128 * n).set(db.subarray(128 * t, 128 * (t + n))); E.X.flux!(D, 128, 128, n, max - 80, tp, F); const f = E.f32(F, n); for (let i = 1; i < n && t + i + pd < T; i++) env[t + i + pd] = f[i]!; }
  if (!env.some(v => v)) return { tempo: 0, beats: [], candidates: [] };
  let tempo = fixed ?? 0; if (!fixed) {
    const wl = Math.floor(8 * sr / hop), h = wl >> 1; let N = 64; while (N < 2 * wl) N *= 2;
    const W = (wl + 3) & ~3, pad = new Float32Array(T + 2 * h + W + 8); pad.set(env, h); for (let i = 0; i < h; i++) { pad[i] = env[0]! * i / h; pad[h + T + h - 1 - i] = env[T - 1]! * i / h; } const hw = new Float32Array(W); hw.set(E.hann(wl));
    E.begin(); const e = E.put(pad), wn = E.put(hw), t2 = E.put(E.twiddle(N)), x = E.alloc(16 * N), q = E.alloc(16 * N), P = E.alloc(16 * (N / 2 + 1)), acc = E.alloc(16 * (N / 2 + 1)), ac = E.f32(acc, 4 * (N / 2 + 1)), s = new Float64Array(N / 2 + 1); ac.fill(0);
    const flush = (n: number) => { for (let k = 0; k <= N / 2; k++) for (let j = 0; j < n; j++) s[k]! += ac[4 * k + j]!; ac.fill(0); };
    let t = 0; for (; t + 3 < T; t += 4) { E.X.tempo4!(e + 4 * t, 1, wn, W, N, t2, x, q, P, acc); if ((t & 255) === 252) flush(4); } flush(4); if (t < T) { E.X.tempo4!(e + 4 * t, 1, wn, W, N, t2, x, q, P, acc); flush(T - t); }
    let best = -Infinity, lag = 1; for (let l = 1; l < wl; l++) { const b = 60 * sr / hop / l; if (b >= 320) continue; let r = s[0]! + s[N / 2]! * (l % 2 ? -1 : 1); for (let k = 1; k < N / 2; k++) r += 2 * s[k]! * Math.cos(2 * Math.PI * ((k * l) % N) / N); const v = Math.log1p(1e6 * Math.max(0, r / N / T)) - .5 * Math.log2(b / 120) ** 2; if (v > best) { best = v; lag = l; } } tempo = 60 * sr / hop / lag; }
  const p = even(sr / hop * 60 / tempo); let mu = 0, va = 0; for (const v of env) mu += v; mu /= T; for (const v of env) va += (v - mu) ** 2; const sd = Math.sqrt(va / (T - 1)) || 1, en = env.map(v => v / sd), win = Float64Array.from({ length: 2 * p + 1 }, (_, i) => Math.exp(-.5 * ((i - p) * 32 / p) ** 2)), ls = new Float64Array(T); let lm = -Infinity;
  for (let i = 0; i < T; i++) { let s = 0; for (let k = Math.max(0, i + p - T + 1), z = Math.min(i + p, 2 * p + 1); k < z; k++) s += win[k]! * en[i + p - k]!; ls[i] = s; if (s > lm) lm = s; }
  const lo = even(p / 2), pen = Float64Array.from({ length: 2 * p + 1 }, (_, d) => d ? 100 * (Math.log(d) - Math.log(p)) ** 2 : 0), cs = new Float64Array(T), bl = new Int32Array(T); let first = true;
  for (let i = 0; i < T; i++) { let b = -Infinity, k = -1; for (let d = lo; d <= 2 * p && d <= i; d++) { const s = cs[i - d]! - pen[d]!; if (s > b) { b = s; k = i - d; } } cs[i] = k >= 0 ? ls[i]! + b : ls[i]!; if (first && ls[i]! < .01 * lm) bl[i] = -1; else { bl[i] = k; first = false; } }
  const pk: number[] = []; for (let i = 1; i < T; i++) if (cs[i]! > cs[i - 1]! && (i === T - 1 || cs[i]! >= cs[i + 1]!)) pk.push(i);
  const so = pk.map(i => cs[i]!).sort((a, b) => a - b), md = so.length ? (so[so.length >> 1]! + so[(so.length - 1) >> 1]!) / 2 : 0; let n = pk.filter(i => cs[i]! >= md / 2).pop() ?? T - 1; const bt: number[] = []; while (n >= 0) { bt.unshift(n); n = bl[n]!; }
  let q = 0; for (let i = 0; i < bt.length; i++) q += (ls[bt[i]!]! + .5 * ((ls[bt[i - 1]!] ?? 0) + (ls[bt[i + 1]!] ?? 0))) ** 2;
  const th = .5 * Math.sqrt(q / (bt.length + 2)); let a = 0, z = T - 1; while (a < T && ls[a]! <= th) a++; while (z >= 0 && ls[z]! <= th) z--; return { tempo, beats: bt.filter(i => i >= a && i <= z).map(i => i * hop / sr), candidates: [] };
}
