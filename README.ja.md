# EarDSP

音や曲から、テンポ、拍の位置、音の鳴り始め、聞こえる音量、声の高さ、無音の部分などを調べる部品です。ブラウザとNodeで動きます。圧縮後23KBのファイル1つで、ほかの部品は要りません。音は端末の外に出ません。

**[ブラウザーですぐ試す](https://hamaup.github.io/eardsp/examples/)**: 曲の拍で写真を切り替える、動画の音量をそろえる、声の高さを線で見る。どれも、コピーしてそのまま使えるコード付きです。[テンポと拍の見本](https://hamaup.github.io/eardsp/demo/)もあります。

**[BPM測定の無料ツール](https://converter.damaha-labo.site/ja/time/bpm-finder/)**: 曲のテンポを調べたいだけのときは、こちらをそのまま使えます。EarDSPで動いています。

```sh
npm install eardsp
```

AIに使わせるときは、[AI向けの手引き](skills/working-with-sound-files/SKILL.md)(英語)を渡してください。拍を見つける、音量をそろえるなどの手順、そのまま動くコード、確かめる所が書いてあります。

何も入れずに使うときは、配信サイトから直接読み込めます。ダブルクリックで開いたHTMLファイルでも動きます。

```html
<script type="module">
import { load } from "https://cdn.jsdelivr.net/npm/eardsp@0.1.0/dist/index.js";
const audio = await load();
</script>
```

`dist/index.js` を写して使うこともできます(`LICENSE` と `THIRD_PARTY_LICENSES` も一緒に置いてください)。まだ試作版なので、使い方は変わることがあります。

## 使い方

```js
import { load } from "eardsp";
const audio = await load();

const context = new AudioContext();
const file = await (await fetch("song.mp3")).arrayBuffer();
const song = await context.decodeAudioData(file);

const { tempo, beats, candidates } = audio.detectBeats(song);
console.log(tempo);      // 1分あたりの拍の数。拍が無ければ 0
console.log(beats);      // 拍の時刻(秒)
console.log(candidates); // ほかにありそうなテンポ。半分や倍が多い
```

Nodeで使うときや、波形の数値を直接渡すときは、1チャンネルの `Float32Array` と、1秒あたりの数(サンプルレート)を渡します。

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 22050;
const samples = Float32Array.from({ length: sampleRate * 2 }, (_, i) => Math.sin(2 * Math.PI * 220 * i / sampleRate));

const pitch = audio.trackPitch(samples, { sampleRate });
console.log(pitch.frequency[40]); // 約220Hz。高さが聞き取れない所は NaN

const parts = audio.findSounds(samples, { sampleRate, silenceBelow: 40 });
console.log(parts); // [{ start: 0, end: 2 }](秒)
```

| 機能 | 分かること |
| --- | --- |
| `detectBeats` | テンポ、拍の時刻、ほかにありそうなテンポ |
| `findOnsets` | 音符や太鼓などの音が鳴り始めた瞬間 |
| `measureLoudness` | 聞こえる音量(LUFS)、大小の幅、一番高い所(EBU R 128) |
| `trackPitch` | 1人の声や1つの楽器の、高さの移り変わり |
| `findSounds` | 音が鳴っている部分(無音でない部分) |
| `melSpectrogram` | 高さの帯ごとの強さの移り変わり |
| `mfcc` | 音色の特徴の移り変わり |
| `chroma` | ドレミなど12の音名ごとの強さの移り変わり |

数の表は `{ rows, columns, data, secondsPerFrame }` で返り、`data[行 * columns + 列]` で読めます。設定の説明は型定義にあります。

複数チャンネルの音は、平均して1つにします。`measureLoudness` だけはチャンネルを分けて測るので、ステレオは `AudioBuffer` で渡してください。渡した音は書き換えず、後片付けも要りません。1時間の音は数秒かかるので、画面を止めたくないときはWorkerから呼んでください。

放送と同じ方法で聞こえる音量を測り、目標の音量にそろえる倍率を出せます。

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 48000;
const samples = Float32Array.from({ length: sampleRate * 5 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * 1000 * i / sampleRate));

const { integrated, truePeak } = audio.measureLoudness(samples, { sampleRate });
console.log(integrated); // 約 -23 LUFS
const gain = 10 ** ((-16 - integrated) / 20); // 波形にこれを掛けると -16 LUFS になる
console.log(truePeak + 20 * Math.log10(gain)); // 変えた後の一番高い所(dBTP)。-1くらいより下に保つ
```

途中で速さが変わる曲の拍と、音が鳴り始めた瞬間も調べられます。

```js node
import { load } from "eardsp";
const audio = await load();
const sampleRate = 22050;
const samples = new Float32Array(sampleRate * 20);
for (let t = 0.5; t < 19; t += 60 / (100 + t)) // 100から119 BPMへ速くなる音
  for (let i = 0; i < 800; i++) samples[Math.round(t * sampleRate) + i] = Math.sin(i / 3) * Math.exp(-i / 150);

const { beats } = audio.detectBeats(samples, { sampleRate, tempo: "changing" });
const tempos = beats.slice(1).map((time, i) => 60 / (time - beats[i])); // 拍ごとの速さ
console.log(tempos[2], tempos[tempos.length - 3]);

const starts = audio.findOnsets(samples, { sampleRate });
console.log(starts[0]); // { time: 約0.5, clarity: 0から1 }
```

## エラー

渡し方を間違えると、`code` の付いた `EarDSPError` が出ます。種類は `BAD_SOUND`、`BAD_OPTION`、`NEEDS_SAMPLE_RATE`、`OUT_OF_MEMORY` です。直し方は英語のメッセージに出ます。

```js node
import { load, EarDSPError } from "eardsp";
const audio = await load();
try {
  audio.detectBeats(new Float32Array(1000));
} catch (error) {
  if (error instanceof EarDSPError) console.log(error.code); // NEEDS_SAMPLE_RATE
}
```

## どのくらい正しいか

作るときに使わなかった録音で確かめました(演奏者や曲を分けています)。

| 調べたこと | ドラム | ギター独奏 | バンド |
| --- | --- | --- | --- |
| テンポが本当の値の4%以内(38、60、98本) | 68% | 83% | 73% |
| 音の鳴り始め(26、60、80本) | 94点 | 81点 | 81点 |
| 途中で速さが変わる曲の拍(26、48、48本) | 80点 | 63点 | 81点 |

点は100点満点で、見落としても、余計に見つけても下がります(F値)。拍は0.07秒、鳴り始めは0.05秒以内のずれを正解とします。

テンポの間違いの多くは、本当の値の半分か倍です。それ(と3分の1、3倍)も正解に数えると平均95%で、`candidates` に候補として出ます。テンポが分かっているときは `tempo` で渡せます。

バンドの音は、本物の楽譜をソフトで鳴らしたもので、1曲から複数の部分を使った物もあります。速さが変わる曲は、録音を速めたり遅くしたりして作りました。歌の入った曲では確かめていません。

音量は、EBU Tech 3341と3342の条件で作った音の検査133件に合格し、録音48本でffmpegとの差が0.1 LU以内でした。

ほかの機能と `method: "librosa"` は、librosa 0.11.0と同じ計算です。設定を変えた298件の比較は、すべて `test/check.mjs` の許容範囲で一致しました。

選ぶときの参考に、ほかの部品と同じ録音で試した結果と、その条件を[別のページ](COMPARISON.ja.md)にまとめています。

## 苦手なこと

- テンポは4回に1回ほど間違えます。多くは半分か倍です。
- `findOnsets` は、小さな音や間隔の短い音を見落とします。バンドの演奏では4つに1つほどです。
- ギター独奏の拍の位置は弱く、100点満点で59点です(ドラム80点、バンド80点)。
- 途中でテンポが変わる曲には `tempo: "changing"` を指定します。時間は約10倍かかり、速さが一定の曲では少し正確さが下がります。
- `trackPitch` は1つの声や楽器用で、和音は調べられません。
- 自動の検査をしたのはChromeとNodeだけです。Safari、Firefox、スマホは未確認です。

## 組み立てと検査

`dist` が入っているので、組み立ては直したときだけ必要です。clangとwasm-ld(18以上)、tsc、esbuildを用意して `sh build.sh` を動かします。

```sh
node test/loudness.mjs                          # 音量の規格の試験音
python test/truth.py 音の置き場 正解の置き場       # librosa 0.11.0の答えを作る
node test/check.mjs 正解の置き場                  # それと比べる
node test/run.mjs                               # Node、Chrome、Worker(playwright-coreが必要)
```

録音を集める、重みを学習する、採点するための道具も `test` に入っています。

## 元にしたもの

[librosa](https://librosa.org)(ISCライセンス)の方法を元にしています。作者の方々に感謝します。拍の調整には、Groove MIDI Dataset、GuitarSet、BabySlakh、Slakh2100(すべてCC BY 4.0)の録音を使いました。録音そのものは入っていません。詳しくは `NOTICE` にあります。

## ライセンス

MITです。`LICENSE` と、ほかの方の部分については `THIRD_PARTY_LICENSES` をご覧ください。
