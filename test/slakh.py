"""BabySlakh の mix.wav と全体の MIDI から、30秒ずつの試験用の音と拍の正解を作る"""
import tarfile,sys,io,json,pretty_midi,collections
from fetch import sf_save
O=sys.argv[1];t=tarfile.open(O+'/slakh/b.tgz');M=collections.defaultdict(dict)
import soundfile as sf,librosa,numpy as np
def flush(k,d):
    y,s=sf.read(io.BytesIO(d['w']),dtype='float32');pm=pretty_midi.PrettyMIDI(io.BytesIO(d['m']));b=pm.get_beats();c=pm.get_tempo_changes()
    a=int(20*s) if len(y)>55*s else 0;y=y[a:a+30*s];bt=[float(x-a/s) for x in b if 0<=x-a/s<30]
    librosa.resample(y,orig_sr=s,target_sr=22050).astype(np.float32).tofile(f'{O}/slakh/{k}.f32')
    json.dump(dict(set='slakh',who=k,bpm=60/float(np.median(np.diff(bt))),beats=bt,style='band'),open(f'{O}/slakh/{k}.json','w'))
for m in t:
    p=m.name.split('/')
    if p[-1] in('mix.wav','all_src.mid') and not p[-1].startswith('._'):
        k=p[-2];M[k]['w' if p[-1]=='mix.wav' else 'm']=t.extractfile(m).read()
        if len(M[k])==2:flush(k,M.pop(k));print(k,flush=True)
