"""テンポを選ぶ重みを学習する。演奏者・曲で5組に分けて、外した組で採点。 train.py 音の置き場 特徴の置き場 [重みの書き出し先]"""
import sys,json,glob,os,numpy as np,scipy.optimize as so
R,F=sys.argv[1:3];G=np.exp(np.log(45)+.01*np.arange(163));D=[]
for f in sorted(glob.glob(F+'/*.f32')):
    d,n=os.path.basename(f)[:-4].split('__');m=json.load(open(f'{R}/{d}/{n}.json'));k={'slakh':'band'}.get(m['set'],m['set']);D.append((k,m['who'],d,n,m['bpm'],np.fromfile(f,np.float32).reshape(163,-1)))
X=np.array([d[5] for d in D]);assert np.isfinite(X).all();b=np.array([d[4] for d in D]);S=np.array([d[0] for d in D]);mu,sd=X.mean((0,1)),X.std((0,1))+1e-6;X=(X-mu)/sd
p=sorted({(d[0],d[1]) for d in D});fo=np.array([{w:i%5 for i,w in enumerate(p)}[(d[0],d[1])] for d in D]);ok=(b>47)&(b<225);Y=np.exp(-.5*(np.log(G/b[:,None])/.015)**2);Y=(Y/(Y.sum(1,keepdims=True)+1e-30)).astype(np.float32);W=np.array([1/(S==s).sum() for s in S],np.float32)
def fit(a,l2):
    x,y,w=X[a],Y[a],W[a]/W[a].sum()
    def f(v):
        s=x@v.astype(np.float32);s-=s.max(1,keepdims=True);q=np.exp(s);z=q.sum(1,keepdims=True);q/=z;return float(-(w*(y*(s-np.log(z))).sum(1)).sum()+l2*v@v),(-(((y-q)*w[:,None]).ravel()@x.reshape(-1,x.shape[2]))+2*l2*v).astype(float)
    return so.minimize(f,np.zeros(X.shape[2]),jac=True,method='L-BFGS-B',options=dict(maxiter=150)).x
for l2 in (.02,.05,.1):
    P=np.zeros(len(D))
    for k in range(5):v=fit((fo!=k)&ok,l2);P[fo==k]=G[np.argmax(X[fo==k]@v,1)]
    good=abs(P/b-1)<.04;o2=np.any([abs(P/b/q-1)<.04 for q in(.5,1,2,1/3,3)],0);print(l2,{str(s):[round(100*good[S==s].mean(),1),round(100*o2[S==s].mean(),1),int((S==s).sum())] for s in np.unique(S)},'平均',np.mean([good[S==s].mean() for s in np.unique(S)]).round(3))
if len(sys.argv)>3:
    v=fit(ok,.1)/sd;t=open(sys.argv[3]).read();i=t.index('/** Weights of the position')
    open(sys.argv[3],'w').write('// Learned by test/learn.sh from recordings with known tempo (Groove MIDI Dataset, GuitarSet, BabySlakh, Slakh2100; CC BY 4.0). No audio is included.\n/** Seconds added to every beat. */\nexport const latency = 0.015;\nexport const weights: number[] = ['+', '.join(f'{x:.3g}' for x in v)+'];\n'+t[i:])
