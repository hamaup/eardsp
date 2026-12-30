"""Slakh2100 (zenodo 4599666, CC BY 4.0) を先頭から流し読みし、mix の一部と、どれか1つの MIDI(テンポの情報)を取り出す。
中の順番はばらばらなので、両方そろった曲だけ使う。奇数番の曲=調整用、偶数番=最後の試験用。BabySlakh と同じ曲(1〜20番)は除く"""
import sys,io,os,json,time,tarfile,urllib.request,warnings,numpy as np,soundfile as sf,librosa,pretty_midi
warnings.simplefilter('ignore');O,sec=sys.argv[1],float(sys.argv[2]);D=sys.argv[3] if len(sys.argv)>3 else 'slakh2';SKIP={f.split('_')[0] for f in os.listdir(O+'/slakh2')} if D!='slakh2' else set();u='https://zenodo.org/api/records/4599666/files/slakh2100_flac_redux.tar.gz/content'
A,B={},{};t0=time.time();done=0
def make(k):
    global done
    Z=A.pop(k);b,nt=B[k]
    
    for a,z in Z.items():
        bt=[float(x-a) for x in b if 0<=x-a<30]
        if len(bt)<8:continue
        z.tofile(f'{O}/{D}/{k}_{a}.f32');json.dump(dict(set='band',who=k,bpm=60/float(np.median(np.diff(bt))),beats=bt,style='band',notes=[round(float(x-a),4) for x in nt if a<=x<a+30]),open(f'{O}/{D}/{k}_{a}.json','w'));done+=1
class Pipe:   # 4本並べて順に読む。切れたら同じ所からやり直す
    def __init__(s):
        import concurrent.futures as cf;s.e=cf.ThreadPoolExecutor(4);s.q=[s.e.submit(s.get,k) for k in range(4)];s.k=4;s.b=b'';s.p=0
    def get(s,k,C=1<<24):
        for r in range(8):
            try:return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':f'bytes={k*C}-{k*C+C-1}'}),timeout=60).read()
            except Exception as e:
                if r==7:raise
                time.sleep(2+3*r)
    def read(s,n):
        if s.p>=len(s.b):s.b=s.q.pop(0).result();s.p=0;s.q.append(s.e.submit(s.get,s.k));s.k+=1;print('MB',s.k*16,round(time.time()-t0),file=sys.stderr,flush=True)
        d=s.b[s.p:s.p+n];s.p+=n;return d
t=tarfile.open(fileobj=Pipe(),mode='r|gz',bufsize=1<<20)
for m in t:
    if time.time()-t0>sec:os._exit(0)
    p=m.name.split('/')
    if len(p)<4 or not p[2].startswith('Track') or int(p[2][5:])<=20 or p[1]=='omitted' or p[2] in SKIP:continue
    k=p[2]
    if p[-1]=='mix.flac':
        y,s=sf.read(io.BytesIO(t.extractfile(m).read()),dtype='float32');A[k]={a:librosa.resample(y[a*s:(a+30)*s],orig_sr=s,target_sr=22050).astype(np.float32) for a in (45,110) if len(y)>(a+30)*s and np.sqrt((y[a*s:(a+30)*s]**2).mean())>.003}
    elif p[-1].endswith('.mid') and k not in B:
        try:x=pretty_midi.PrettyMIDI(io.BytesIO(t.extractfile(m).read()));tc=x.get_tempo_changes();B[k]=(x.get_beats(),np.unique([n.start for i in x.instruments for n in i.notes])) if p[-1]=='all_src.mid' else None
        except Exception:continue
        if B[k] is None:del B[k];continue
    else:continue
    if k in A and k in B:make(k);print(done,round(time.time()-t0),flush=True)
