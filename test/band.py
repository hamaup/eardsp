"""BabySlakh の mix.wav と全体の MIDI から、30秒ずつの試験用の音と拍の正解を作る"""
import tarfile,sys,io,json,pretty_midi,collections
from fetch import sf_save
O=sys.argv[1];t=tarfile.open(O+'/slakh/b.tgz');M=collections.defaultdict(dict)
import soundfile as sf,librosa,numpy as np
def flush(k,d):
    y,s=sf.read(io.BytesIO(d['w']),dtype='float32');b=pretty_midi.PrettyMIDI(io.BytesIO(d['m'])).get_beats()
    for q,a in enumerate((60,100,140)):   # 同じ曲の別の場所
        if len(y)<(a+30)*s:continue
        bt=[float(x-a) for x in b if 0<=x-a<30]
        if len(bt)<8:continue
        z=y[a*s:(a+30)*s]
        if np.abs(z).max()<.01:continue
        librosa.resample(z,orig_sr=s,target_sr=22050).astype(np.float32).tofile(f'{O}/band/{k}_{q}.f32')
        json.dump(dict(set='band',who=k,bpm=60/float(np.median(np.diff(bt))),beats=bt,style='band'),open(f'{O}/band/{k}_{q}.json','w'))
for m in t:
    p=m.name.split('/')
    if p[-1] in('mix.wav','all_src.mid') and not p[-1].startswith('._'):
        k=p[-2];M[k]['w' if p[-1]=='mix.wav' else 'm']=t.extractfile(m).read()
        if len(M[k])==2:flush(k,M.pop(k));print(k,flush=True)

