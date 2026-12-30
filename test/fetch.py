"""試験用の本物の音を集める(すべて CC BY 4.0、公開物には入れない)。大きなzipから必要な分だけ取り出す。
Groove MIDI Dataset (Google Magenta) / GuitarSet (NYU, zenodo 3371780) / BabySlakh (zenodo 4603870)"""
import sys,io,zipfile,csv,json,random,urllib.request,concurrent.futures as cf,os
class H(io.RawIOBase):
    def __init__(s,u):
        s.u=u;s.p=0;r=urllib.request.urlopen(urllib.request.Request(u,headers={'Range':'bytes=0-0'}),timeout=60);s.n=int(r.headers['Content-Range'].split('/')[1])
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def readinto(s,b):
        e=min(s.p+len(b),s.n)-1
        if e<s.p:return 0
        for k in range(4):
            try:d=urllib.request.urlopen(urllib.request.Request(s.u,headers={'Range':f'bytes={s.p}-{e}'}),timeout=60).read();break
            except Exception:
                if k==3:raise
        b[:len(d)]=d;s.p+=len(d);return len(d)
Z=lambda u,b=1<<20:zipfile.ZipFile(io.BufferedReader(H(u),b))
def sf_save(b,out,sr=22050,sec=30):
    import soundfile as sf,librosa,numpy as np
    y,s=sf.read(io.BytesIO(b),dtype='float32',always_2d=True);y=y.mean(1)[:int(s*sec)]
    librosa.resample(y,orig_sr=s,target_sr=sr).astype(np.float32).tofile(out)
def groove(O,n=96):
    u='https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0.zip';R=[r for r in csv.DictReader(open(O+'/groove/info.csv')) if r['beat_type']=='beat' and float(r['duration'])>=12 and r['audio_filename'] and r['time_signature']=='4-4']
    rnd=random.Random(5);rnd.shuffle(R);by={}
    for r in R: by.setdefault(r['drummer'],[]).append(r)
    P=[];i=0
    while len(P)<n:
        for d in sorted(by,key=lambda s:int(s[7:])):
            if i<len(by[d]):P.append(by[d][i])
        i+=1
    def job(k):
        z=Z(u,1<<18)
        for r in P[k::8]:
            nm=r['drummer']+'_'+r['id'].replace('/','-');b=z.read('groove/'+r['audio_filename']);sf_save(b,f'{O}/groove/{nm}.f32');open(f'{O}/groove/{nm}.mid','wb').write(z.read('groove/'+r['midi_filename']))
            json.dump(dict(set='groove',who=r['drummer'],bpm=float(r['bpm']),style=r['style']),open(f'{O}/groove/{nm}.json','w'))
    with cf.ThreadPoolExecutor(8) as e:list(e.map(job,range(8)))
def guitar(O,n=120):
    B='https://zenodo.org/api/records/3371780/files/';an=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(B+'annotation.zip/content',timeout=100).read()));N=sorted(x for x in an.namelist() if x.endswith('.jams') and '__MACOSX' not in x)
    rnd=random.Random(5);rnd.shuffle(N);P=[]
    for p in range(6):P+=[x for x in N if x.split('/')[-1].startswith(f'0{p}_')][:n//6]
    def job(k):
        z=Z(B+'audio_mono-mic.zip/content',1<<18);idx={x.split('/')[-1]:x for x in z.namelist()}
        for a in P[k::4]:
            nm=a.split('/')[-1][:-5];j=json.loads(an.read(a));bt=[o['time'] for q in j['annotations'] if q['namespace']=='beat_position' for o in q['data']];tp=[o['value'] for q in j['annotations'] if q['namespace']=='tempo' for o in q['data']]
            sf_save(z.read(idx[nm+'_mic.wav']),f'{O}/guitar/{nm}.f32')
            notes=[[o['time'],o['duration'],o['value']] for q in j['annotations'] if q['namespace']=='note_midi' for o in q['data']]
            json.dump(dict(set='guitar',who=nm[:2],bpm=float(tp[0] if tp else nm.split('-')[1]),beats=bt,style=nm.split('_')[1],notes=sorted(notes)),open(f'{O}/guitar/{nm}.json','w'))
    with cf.ThreadPoolExecutor(4) as e:list(e.map(job,range(4)))
if __name__=='__main__':globals()[sys.argv[2]](sys.argv[1])
