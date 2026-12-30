"""拍の中の位置を選ぶ重みを学習。 train-positions.py 特徴の置き場 [重みの書き出し先]"""
import sys,json,numpy as np,scipy.optimize as so
F=sys.argv[1];X=[];M=[]
for k in range(4):M+=json.load(open(f'{F}/pos{k}.json'));X.append(np.fromfile(f'{F}/pos{k}.bin',np.float32))
X=np.concatenate(X).reshape(len(M),16,-1);S=np.array(['band' if m[0]=='slakh' else m[0] for m in M]);who=[(m[0],m[1]) for m in M];ph=np.array([m[2] for m in M]);p=sorted(set(who));fo=np.array([{w:i%5 for i,w in enumerate(p)}[w] for w in who])
mu,sd=X.mean((0,1)),X.std((0,1))+1e-6;X=(X-mu)/sd;d=(np.arange(16)-ph[:,None]+8)%16-8;Y=np.exp(-.5*(d/.8)**2);Y=(Y/Y.sum(1,keepdims=True)).astype(np.float32);W=np.array([1/(S==s).sum() for s in S],np.float32)
def fit(a,l2):
    x,y,w=X[a],Y[a],W[a]/W[a].sum()
    def f(v):
        s=x@v.astype(np.float32);s-=s.max(1,keepdims=True);q=np.exp(s);z=q.sum(1,keepdims=True);q/=z;return float(-(w*(y*(s-np.log(z))).sum(1)).sum()+l2*v@v),(-(((y-q)*w[:,None]).ravel()@x.reshape(-1,x.shape[2]))+2*l2*v).astype(float)
    return so.minimize(f,np.zeros(X.shape[2]),jac=True,method='L-BFGS-B',options=dict(maxiter=150)).x
for l2 in (.001,.01,.05):
    P=np.zeros(len(M),int)
    for k in range(5):v=fit(fo!=k,l2);P[fo==k]=np.argmax(X[fo==k]@v,1)
    e=np.abs((P-ph+8)%16-8);print(l2,{str(s):(round(100*(e[S==s]<=1.6).mean(),1),'裏拍',round(100*(e[S==s]>=6).mean(),1)) for s in np.unique(S)})
if len(sys.argv)>2:
    v=fit(np.ones(len(M),bool),.01)/sd;t=open(sys.argv[2]).read().split('/** Weights of the position')[0];open(sys.argv[2],'w').write(t+'/** Weights of the position within the beat (test/train-positions.py). */\nexport const position: number[] = ['+', '.join(f'{x:.3g}' for x in v)+'];\n')
