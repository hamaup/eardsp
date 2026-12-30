"""打ち込みのリズムを作る(正解のテンポと拍つき)。きれいすぎる電子音でも間違えないように、学習と最後の試験に使う。 loops.py 出力先 本数 種"""
import sys,json,numpy as np
O,n,seed=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);g=np.random.default_rng(seed);sr=22050
# 16分音符16個: 低い太鼓 / 高い太鼓。テンポの幅
P=dict(four=("x...x...x...x...","....x.......x...",(110,150)),rock=("x.......x.......","....x.......x...",(70,160)),rock2=("x.....x.x.......","....x.......x...",(80,150)),hiphop=("x......x..x.....","....x.......x...",(65,105)),funk=("x..x..x...x..x..","....x..x.x..x...",(85,125)),pop=("x.....x...x.....","....x.......x...",(80,130)),dnb=("x.........x.....","....x.......x...",(160,180)),reggae=("........x.......","........x.......",(60,95)),latin=("x..x..x...x.x...","..x..x..x.x..x..",(85,125)),half=("x.......x.x.....","........x.......",(65,90)),noise4=("x...x...x...x...","",(100,175)),chords=("","",(60,140)))
def env(m,d):return np.exp(-np.arange(m)/sr*d)
for q in range(n):
    k=list(P)[g.integers(len(P))];K,Sn,(a,b)=P[k];bpm=float(np.round(np.exp(g.uniform(np.log(a),np.log(b))),g.integers(0,2)));dur=30;y=np.zeros(sr*dur+sr);st=60/bpm/4;off=g.uniform(0,1.5);sw=g.choice([0,0,0,.15,.3]);hat=g.choice([0,1,2,2,4]) if k!='chords' else 0;kf=g.uniform(45,75);kd=g.uniform(8,30);sd=g.uniform(12,35);hl=g.uniform(.03,.2);bass=g.random()<.6 or k=='chords';ch=g.random()<.5 or k=='chords';root=g.integers(40,52);jit=g.choice([0,0,.004]);prog=g.choice([0,3,5,7,8,10],4);cut=g.choice([1,2,4]);wav=g.integers(3)
    def add(t,s):
        i=int((t+g.normal(0,1)*jit)*sr)
        if 0<=i<len(y):s=s[:len(y)-i];y[i:i+len(s)]+=s
    def tone(f,d,dec,h):
        t=np.arange(int(d*sr))/sr;return sum(np.sin(2*np.pi*f*j*t)/j**(1.2) for j in range(1,h+1) if f*j<10000)*np.exp(-t*dec)*np.minimum(1,t/.004)*np.minimum(1,(d-t)/.01)
    i=0;beats=[]
    while True:
        t=off+i*st+(sw*st if i%2 else 0)
        if t>dur:break
        s=i%16;bar=i//16
        if i%4==0:beats.append(off+i*st)
        if K and K[s]=='x':m=int(.3*sr);f=kf*(1+2*env(m,40));add(t,g.uniform(.6,.8)*np.sin(2*np.pi*np.cumsum(f)/sr)*env(m,kd))
        if Sn and Sn[s]=='x':m=int(.25*sr);add(t,g.uniform(.25,.45)*(g.normal(0,.5,m)+np.sin(2*np.pi*190*np.arange(m)/sr))*env(m,sd))
        if hat and i%(4//hat if hat<4 else 1)==(2 if hat==1 and k=='four' else 0):m=int(.08*sr);z=g.normal(0,1,m);add(t,hl*np.diff(z,prepend=0)*env(m,60)*(1 if s%4==0 else g.uniform(.5,1)))
        r=root+prog[bar%4]
        if bass and (s in(0,8) if cut==1 else s%4==0 if cut==2 else s%2==0):add(t,.25*tone(440*2**((r-81)/12)*2,st*(16//cut/2 if cut==1 else 4 if cut==2 else 2)*.9,2,4))
        if ch and (s==0 or (cut>1 and s%4==0 and k=='chords') or (cut==4 and s%8==0)):
            for x in(0,4 if wav else 3,7,12):add(t,.07*tone(440*2**((r+12+x-69)/12),st*4*(1 if cut>1 else 3.8),1+wav*2,3+wav*3))
        i+=1
    y=y[:sr*dur];y=y/np.abs(y).max()*g.uniform(.2,.95)+g.choice([0,0,1e-4,1e-3,5e-3])*g.normal(0,1,sr*dur);y.astype(np.float32).tofile(f'{O}/{k}_{seed}_{q:03}.f32')
    json.dump(dict(set='loops',who=f'{k}{2*q+1}',bpm=bpm,beats=[float(b) for b in beats],style=k),open(f'{O}/{k}_{seed}_{q:03}.json','w'))
