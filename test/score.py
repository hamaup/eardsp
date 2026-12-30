"""テンポ(4%以内)と拍(F値、±70ミリ秒、最初の5秒は除く)を採点。使い方: score.py 音の置き場 dev|test"""
import json,glob,sys,os,numpy as np
def split(m):
    w=m['who'];k=int(''.join(c for c in w if c.isdigit()));return 'test' if (k>=3 if m['set']=='guitar' else k%2==0) else 'dev'
def fm(e,r):
    e=[x for x in e if x>=5];r=[x for x in r if x>=5]
    if not e or not r:return 0.
    i=j=h=0
    while i<len(e) and j<len(r):
        if abs(e[i]-r[j])<=.07:h+=1;i+=1;j+=1
        elif e[i]<r[j]:i+=1
        else:j+=1
    return 2*h/(len(e)+len(r))
def load(O,part):
    seen=set()
    for d in ('groove','guitar','extra','slakh','band','slakh2','loopstest'):
        for f in sorted(glob.glob(f'{O}/{d}/[!_]*.json')):
            m=json.load(open(f));n=os.path.basename(f)[:-5]
            if n in seen or split(m)!=part:continue
            seen.add(n);yield d,n,m
def main(O,part,extra=()):
    P={}
    for f in glob.glob(O+'/*/_*.txt'):
        for n,r in json.load(open(f)).items():P.setdefault((f.split('/')[-2],n),{}).update(r)
    T={}
    for d,n,m in load(O,part):
        dur=os.path.getsize(f'{O}/{d}/{n}.f32')/4/22050
        ref=m.get('beats') or list(np.arange(0,dur,60/m['bpm']))
        for k,(b,bt) in P.get((d,n),{}).items():T.setdefault(k,{}).setdefault({'extra':'guitar','slakh':'band','slakh2':'band','loopstest':'loops'}.get(d,d),[]).append((abs(b/m['bpm']-1)<.04,any(abs(b/m['bpm']/q-1)<.04 for q in(.5,1,2,1/3,3)),fm(bt,ref)))
    print(part,{d:len(v) for d,v in next(iter(T.values())).items()},'種類別: テンポ正解% / 倍・半分も許す% / 拍F')
    for k,v in T.items():
        c=[[np.mean([x[i] for x in v[d]])*100 for i in range(3)] for d in v];print(f'{k:12}',*[f'{d}: {a:.0f}/{b:.0f}/{e:.0f}' for d,(a,b,e) in zip(v,c)],'| 種類の平均',*(f'{np.mean([q[i] for q in c]):.1f}' for i in range(3)))
if __name__=='__main__':main(sys.argv[1],sys.argv[2])
