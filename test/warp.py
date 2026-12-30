"""本物の録音の速さを途中で変え、拍の位置が正確に分かる「速さが変わる曲」を作る(高さも一緒に変わる)。 warp.py 音の置き場 dev|test"""
import sys,os,json,glob,zlib,numpy as np
from score import split
R,part=sys.argv[1:3];O=f'{R}/warp-{part}';os.makedirs(O,exist_ok=True)
F=[f for d in(('groove','guitar','band','slakh2') if part=='dev' else('fresh','slakh3')) for f in sorted(glob.glob(f'{R}/{d}/[!_]*.json'))]
by={};G=[]
for f in F:
    m=json.load(open(f))
    if split(m)==part or (part=='test' and '/slakh3/' in f):by.setdefault(m['set'],[]).append((f,m))
for s,L in sorted(by.items()):
    g=np.random.default_rng(3);L=[L[i] for i in g.permutation(len(L))][:48]
    for q,(f,m) in enumerate(L):
        y=np.fromfile(f[:-5]+'.f32',np.float32);n=len(y);dur=n/22050;b=np.array(m.get('beats') or np.arange(0,dur,60/m['bpm']));g=np.random.default_rng(zlib.crc32(os.path.basename(f).encode()));k=('ramp','step','wave','drift')[q%4];u=np.linspace(0,1,2001)
        e=dict(ramp=lambda:g.choice([-1,1])*g.uniform(.2,.35)*(u-.5),step=lambda:g.choice([-1,1])*g.uniform(.12,.25)*((u>g.uniform(.35,.65))-.5),wave=lambda:g.uniform(.05,.1)*np.sin(2*np.pi*(u*dur/g.uniform(8,14)+g.random())),drift=lambda:np.convolve(np.pad(np.cumsum(g.normal(0,1,2001))*.0025,200,mode='edge'),np.hanning(401)/np.hanning(401).sum(),'valid'))[k]();v=np.exp(e)
        # u = 元の音の時刻、T(u) = 新しい時刻
        T=np.r_[0,np.cumsum(2/(v[1:]+v[:-1]))]*dur/2000;s0=np.interp(np.arange(int(T[-1]*22050))/22050,T,u*dur)*22050;i=np.floor(s0).astype(int);w=s0-i;P=np.pad(y,(1,3));a,bb,c,d=(P[i+j] for j in range(4));z=bb+.5*w*(c-a+w*(2*a-5*bb+4*c-d+w*(3*(bb-c)+d-a)))
        nb=np.interp(b[(b>=0)&(b<dur)],u*dur,T);nm=os.path.basename(f)[:-5];z.astype(np.float32).tofile(f'{O}/{nm}.f32');json.dump(dict(set=s,who=m['who'],kind=k,bpm=60/float(np.median(np.diff(nb))),beats=[round(float(x),4) for x in nb]),open(f'{O}/{nm}.json','w'));G.append((s,k))
import collections;print(collections.Counter(G))
