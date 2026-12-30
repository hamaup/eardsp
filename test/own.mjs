// 自分の結果を _own.txt に書く。 own.mjs 音の置き場 種類…
import fs from 'fs';import {load} from '../dist/index.js';
const a=await load(),[R,...D]=process.argv.slice(2);
for(const d of D){const o={};for(const f of fs.readdirSync(`${R}/${d}`).filter(f=>f.endsWith('.json')&&!f.startsWith('_'))){const n=f.slice(0,-5),y=new Float32Array(new Uint8Array(fs.readFileSync(`${R}/${d}/${n}.f32`)).buffer);const r=a.detectBeats(y,{sampleRate:22050});o[n]={ours:[r.tempo,[...(r.beats??r.times)]]}}fs.writeFileSync(`${R}/${d}/_own.txt`,JSON.stringify(o))}
