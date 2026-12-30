// 学習用: 正しいテンポを与えたときの「拍の中の位置ごとの特徴」。引数は features.mjs と同じ
import fs from 'fs';const [,,R,DEV,O,q]=process.argv,[k,n]=q.split('/').map(Number);const {Engine}=await import(DEV+'/engine.js'),{envelopes,positions,running,row}=await import(DEV+'/rhythm.js');const E=await Engine.load();
const dev=m=>{const v=+m.who.replace(/\D/g,'');return m.set==='guitar'?v<3:v%2===1};let i=0;const X=[],M=[];
for(const d of ['groove','extra','guitar','slakh','band','slakh2','loops'])for(const f of fs.readdirSync(`${R}/${d}`).filter(f=>f.endsWith('.json')).sort()){const m=JSON.parse(fs.readFileSync(`${R}/${d}/${f}`));if(!dev(m)||i++%n!==k||m.bpm>250)continue;const y=new Float32Array(new Uint8Array(fs.readFileSync(`${R}/${d}/${f.replace('json','f32')}`)).buffer),v=envelopes(E,y,22050),P=60*v.rate/m.bpm,ref=m.beats??Array.from({length:400},(_,i)=>i*60/m.bpm);
 for(const w of positions(running(v.env,v.T),v.rate,v.T,m.bpm)){// 窓の真ん中に近い拍から、正しい位置(0〜16)
  const c=(w.at+P*4)/v.rate,b=ref.reduce((a,x)=>Math.abs(x-c)<Math.abs(a-c)?x:a,1e9);if(Math.abs(b-c)>P/v.rate)continue;const ph=(((b*v.rate-w.at)/P*16)%16+16)%16;M.push([m.set,m.who,ph]);for(let h=0;h<16;h++)X.push(...row(w.heard,h))}}
fs.writeFileSync(`${O}/pos${k}.bin`,Float32Array.from(X));fs.writeFileSync(`${O}/pos${k}.json`,JSON.stringify(M));
