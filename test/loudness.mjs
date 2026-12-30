// EBU Tech 3341/3342 の条件で作った音と、ffmpeg(ebur128)との照合。 loudness.mjs 音の置き場
import fs from 'node:fs';import {spawnSync} from 'node:child_process';import {load} from '../dist/index.js';const A=await load();let bad=0,n=0;const ok=(c,m)=>{n++;if(!c){bad++;console.log('×',m)}};
const B=(ch,sr)=>({sampleRate:sr,numberOfChannels:ch.length,length:ch[0].length,getChannelData:c=>ch[c]});
const tone=(L,sr=48000,f=1000,k=2)=>{const N=L.reduce((a,[,s])=>a+Math.round(s*sr),0),y=new Float32Array(N);let i=0;for(const [d,s] of L){const e=i+Math.round(s*sr),g=10**(d/20);for(;i<e;i++)y[i]=g*Math.sin(2*Math.PI*f*i/sr)}return B(Array(k).fill(y),sr)};
const near=(a,b,t,m)=>ok(Math.abs(a-b)<=t,`${m}: ${a} 期待 ${b}±${t}`);
for(const sr of [44100,48000,96000,22050]){const f=A.measureLoudness;let r=f(tone([[-23,20]],sr));near(r.integrated,-23,.1,'3341-1 I '+sr);near(r.maxMomentary,-23,.1,'M');near(r.maxShortTerm,-23,.1,'S');r=f(tone([[-33,20]],sr));near(r.integrated,-33,.1,'3341-2');
 near(f(tone([[-36,10],[-23,60],[-36,10]],sr)).integrated,-23,.1,'3341-3');near(f(tone([[-72,10],[-36,10],[-23,60],[-36,10],[-72,10]],sr)).integrated,-23,.1,'3341-4');near(f(tone([[-26,20],[-20,20.1],[-26,20]],sr)).integrated,-23,.1,'3341-5');
 {const y=[-28,-28,-24,-99,-30,-30].map(d=>tone([[d,20]],sr,1000,1).getChannelData(0));near(f(B(y,sr)).integrated,-23,.1,'3341-6 5.1ch')}
 for(const [L,w] of [[[[-20,20],[-30,20]],10],[[[-20,20],[-15,20]],5],[[[-40,20],[-20,20]],20],[[[-50,20],[-35,20],[-20,20],[-35,20],[-50,20]],15]])near(f(tone(L,sr)).range,w,1,'3342 '+w)}
{const S=[];for(let i=0;i<5;i++)S.push([-20,1.34],[-30,1.66]);const r=A.measureLoudness(tone(S));for(let i=20;i<100;i++)near(r.shortTerm[i],-23,.1,'3341-9 S')}
for(const [d,ph,a,w] of [[4,0,.5,-6],[4,45,.5,-6],[6,60,.5,-6],[8,67.5,.5,-6],[4,45,1.41,3]]){const y=Float32Array.from({length:48000},(_,i)=>a*Math.sin(2*Math.PI*i/d+ph*Math.PI/180)*Math.min(1,i/4800,(47999-i)/4800)),t=A.measureLoudness(y,{sampleRate:48000}).truePeak;ok(t<=w+.2&&t>=w-.4,`3341 トゥルーピーク fs/${d} ${ph}度: ${t} 期待 ${w}`)}
console.log('規格の試験音',n,'件、不合格',bad);
const R=process.argv[2],dif={I:[],LRA:[],TP:[]};let q=7;if(R){const F=['groove','guitar','slakh2'].flatMap(d=>fs.readdirSync(`${R}/${d}`).filter(f=>f.endsWith('.f32')&&!f.includes('.44')).sort().slice(0,16).map(f=>`${R}/${d}/${f}`));
 for(const [i,f] of F.entries()){const m=new Float32Array(new Uint8Array(fs.readFileSync(f)).buffer),sr=[22050,44100,48000,32000][i%4],k=1+i%2,g=k>1?Float32Array.from(m,(v,j)=>.6*v+.4*(m[j-300]??0)):null,ch=g?[m,g]:[m];const w=Buffer.alloc(4*k*m.length);for(let j=0;j<m.length;j++)for(let c=0;c<k;c++)w.writeFloatLE(ch[c][j],4*(j*k+c));
  const o=spawnSync('ffmpeg',['-hide_banner','-f','f32le','-ar',sr,'-ac',k,'-i','-','-af','ebur128=peak=true','-f','null','-'],{input:w,maxBuffer:1e9}).stderr.toString().split('Summary:')[1],v=(k)=>+o.match(new RegExp(k+':\\s+(-?[\\d.]+|-inf)'))[1],r=A.measureLoudness(B(ch,sr));dif.I.push(r.integrated-v('I'));dif.LRA.push(r.range-v('LRA'));dif.TP.push(r.truePeak-v('Peak'))}
 for(const [k,t] of [['I',.1],['LRA',.3],['TP',.3]]){const m=Math.max(...dif[k].map(Math.abs));ok(m<=t+.05,`ffmpegとの差 ${k} ${m}`);console.log('ffmpegとの差の最大',k,m.toFixed(3),dif[k].length+'件(ffmpegの表示は0.1刻み)')}}
console.log('合計',n,'不合格',bad);process.exit(bad?1:0);
