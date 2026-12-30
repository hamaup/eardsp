"""鳴り始めのF値(±50ミリ秒)。 score-onsets.py 音の置き場 dev|test"""
import sys,json,glob,os,numpy as np,librosa
from concurrent.futures import ProcessPoolExecutor as PE
R,part=sys.argv[1:3];D=[d for d in json.load(open(R+'/_onsets.json')) if d['part']==part]
def fm(e,r,tol=.05):
    i=j=h=0
    while i<len(e) and j<len(r):
        if abs(e[i]-r[j])<=tol:h+=1;i+=1;j+=1
        elif e[i]<r[j]:i+=1
        else:j+=1
    return 100*h/max(1,len(e)),100*h/max(1,len(r)),200*h/max(1,len(e)+len(r))
def li(d):return librosa.onset.onset_detect(y=np.fromfile(d['f']+'.f32',np.float32),sr=22050,units='time').tolist()
if __name__=='__main__':
    P={}
    for f in glob.glob(f'{R}/_on_{part}*.json'):
        for k,v in json.load(open(f)).items():P.setdefault(k,{}).update(v)
    with PE(4) as e:
        for d,o in zip(D,e.map(li,D)):P.setdefault(d['f'],{})['librosa']=o
    print(part,{s:sum(d['set']==s for d in D) for s in('groove','guitar','band')},'種類別 F(適合/再現)')
    for k in('ours','librosa','libsonare','audiojs','essentia'):
        if k not in next(iter(P.values())):continue
        L=[];T=[]
        for s in('groove','guitar','band'):
            v=[fm(P[d['f']][k],d['t']) for d in D if d['set']==s]
            if v:a=np.mean(v,0);L.append(f'{s} {a[2]:.1f} ({a[0]:.0f}/{a[1]:.0f})');T.append(a[2])
        print(f'{k:10}',*L,'平均 %.1f'%np.mean(T))
