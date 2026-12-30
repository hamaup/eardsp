"""鳴り始めの小さな網を学習する。演奏者・曲で分けて3回確かめ、最後に全部で学習。 train-onsets.py 音の置き場 特徴 [出力.ts]"""
import sys,json,numpy as np,torch;torch.set_num_threads(4);torch.manual_seed(0)
R,F=sys.argv[1:3];D=[d for d in json.load(open(R+'/_onsets.json')) if d['part']=='dev'];rate=22050/256;NF=int(sys.argv[4]) if len(sys.argv)>4 else 100;NH=12
X=[np.fromfile(f'{F}/{i}.f32',np.float32).reshape(-1,NF) for i in range(len(D))];S=np.array([d['set'] for d in D]);w=sorted({(d['set'],d['who']) for d in D});fold=np.array([w.index((d['set'],d['who']))%3 for d in D])
def lab(d,n):
    y=np.zeros(n,np.float32);u=np.ones(n,np.float32)
    for t in d['t']:
        k=(t+.5)*rate;c=int(round(k))
        for j in(c-1,c,c+1):
            if j<n:y[j]=max(y[j],max(0,1-abs(j-k)/1.6))
    return y
Y=[lab(d,len(x)) for d,x in zip(D,X)]
def fm(e,r,tol=.05):
    i=j=h=0
    while i<len(e) and j<len(r):
        if abs(e[i]-r[j])<=tol:h+=1;i+=1;j+=1
        elif e[i]<r[j]:i+=1
        else:j+=1
    return 2*h/max(1,len(e)+len(r))
def pick(p,th):
    q=np.pad(p,2);c=q[2:-2];k=np.flatnonzero((c>=th)&(c>=q[1:-3])&(c>q[3:-1])&(c>=q[:-4])&(c>=q[4:]));k=k[(k>0)&(k<len(p)-1)];a,b,z=p[k-1],p[k],p[k+1];q=a-2*b+z;return k+np.where(q<0,.5*(a-z)/np.minimum(q,-1e-12),0)
def fit(ix,ep=14):
    x=np.concatenate([X[i] for i in ix]);y=np.concatenate([Y[i] for i in ix]);n={s:sum(len(X[i]) for i in ix if S[i]==s) for s in set(S)};g=np.concatenate([np.full(len(X[i]),1/n[S[i]],np.float32) for i in ix]);g*=len(g)/g.sum()
    mu,sd=x.mean(0),x.std(0)+1e-3;x=torch.tensor((x-mu)/sd);y=torch.tensor(y);g=torch.tensor(g);m=torch.nn.Sequential(torch.nn.Linear(NF,NH),torch.nn.ReLU(),torch.nn.Linear(NH,1));o=torch.optim.AdamW(m.parameters(),2e-3,weight_decay=1e-3);B=1024;st=ep*(len(x)//B);sc=torch.optim.lr_scheduler.OneCycleLR(o,8e-3,total_steps=st+1)
    for e in range(ep):
        p=torch.randperm(len(x))
        for k in range(len(x)//B):
            i=p[k*B:k*B+B];l=(torch.nn.functional.binary_cross_entropy_with_logits(m(x[i])[:,0],y[i],reduction='none')*g[i]).mean();o.zero_grad();l.backward();o.step();sc.step()
    return m,mu,sd
def run(M,i):
    m,mu,sd=M
    with torch.no_grad():return torch.sigmoid(m(torch.tensor((X[i]-mu)/sd))[:,0]).numpy()
P=[None]*len(D)
for f in range(3):
    M=fit(np.flatnonzero(fold!=f))
    for i in np.flatnonzero(fold==f):P[i]=run(M,i)
best=None
for lat in(-.01,-.005,0,.005,.01):
    for th in(.1,.15,.2,.25,.3,.35,.4,.45,.5):
        r=[fm(pick(p,th)/rate-.5+lat,d['t']) for p,d in zip(P,D)];v={s:round(100*np.mean([a for a,q in zip(r,S) if q==s]),1) for s in sorted(set(S))};a=np.mean(list(v.values()))
        if best is None or a>best[0]:best=(a,lat,th,v)
print('調整用(分けて確認) F 平均 %.1f 遅れ %g しきい %g'%best[:3],best[3])
if len(sys.argv)>3:
    import base64
    m,mu,sd=fit(np.arange(len(D)),16);a,b=m[0].weight.detach().numpy()/sd,m[0].bias.detach().numpy();c=np.abs(a).max(0)/127+1e-12;c=np.array([float(f'{x:.3g}') for x in c]);q=np.clip(np.round(a/c),-127,127);b=b-(q*c)@mu
    g=lambda v:', '.join(f'{x:.4g}' for x in v);r=np.r_[b,m[2].weight.detach().numpy()[0],m[2].bias.detach().numpy(),best[1]]
    open(sys.argv[3],'w').write(f'/** Learned from recordings with known note times (test/train-onsets.py). Made by a script. */\n/** @internal */ export const threshold = {best[2]:g};\n/** @internal */ export const scales = [{g(c)}];\n/** @internal */ export const bytes = "{base64.b64encode((q.ravel()+128).astype(np.uint8).tobytes()).decode()}";\n/** @internal */ export const rest = [{g(r)}];\n')
