"""第2まとまりの最後の試験用に、第1まとまりで使っていない録音を集める。 fresh.py 音の置き場 → fresh/"""
import sys,os,io,csv,json,random,zipfile,urllib.request,concurrent.futures as cf;sys.path.insert(0,os.path.dirname(__file__))
from fetch import Z,sf_save
O=sys.argv[1];os.makedirs(O+'/fresh',exist_ok=True);used={f.rsplit('.',1)[0] for d in('groove','extra','guitar') for f in os.listdir(f'{O}/{d}')}
def groove(n=60):
    u='https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0.zip';R=[r for r in csv.DictReader(open(O+'/groove/info.csv')) if r['beat_type']=='beat' and float(r['duration'])>=12 and r['audio_filename'] and r['time_signature']=='4-4' and int(r['drummer'][7:])%2==0]
    N=lambda r:r['drummer']+'_'+r['id'].replace('/','-');R=[r for r in R if N(r) not in used];random.Random(9).shuffle(R);P=R[:n]
    def job(k):
        z=Z(u,1<<18)
        for r in P[k::6]:
            f=f'{O}/fresh/{N(r)}';sf_save(z.read('groove/'+r['audio_filename']),f+'.f32');open(f+'.mid','wb').write(z.read('groove/'+r['midi_filename']));json.dump(dict(set='groove',who=r['drummer'],bpm=float(r['bpm']),style=r['style']),open(f+'.json','w'))
    with cf.ThreadPoolExecutor(6) as e:list(e.map(job,range(6)))
def guitar(n=60):
    B='https://zenodo.org/api/records/3371780/files/';an=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(B+'annotation.zip/content',timeout=100).read()));A=sorted(x for x in an.namelist() if x.endswith('.jams') and '__MACOSX' not in x and x.split('/')[-1][:2] in('03','04','05') and x.split('/')[-1][:-5] not in used);random.Random(9).shuffle(A)
    def job(k):
        z=Z(B+'audio_mono-mic.zip/content',1<<18);ix={x.split('/')[-1]:x for x in z.namelist()}
        for a in A[:n][k::4]:
            nm=a.split('/')[-1][:-5];j=json.loads(an.read(a));g=lambda s:[o for q in j['annotations'] if q['namespace']==s for o in q['data']];tp=g('tempo')
            sf_save(z.read(ix[nm+'_mic.wav']),f'{O}/fresh/{nm}.f32');json.dump(dict(set='guitar',who=nm[:2],bpm=float(tp[0]['value'] if tp else nm.split('-')[1]),beats=[o['time'] for o in g('beat_position')],style=nm.split('_')[1],notes=sorted([o['time'],o['duration'],o['value']] for o in g('note_midi'))),open(f'{O}/fresh/{nm}.json','w'))
    with cf.ThreadPoolExecutor(4) as e:list(e.map(job,range(4)))
with cf.ThreadPoolExecutor(2) as e:[f.result() for f in (e.submit(groove),e.submit(guitar))]
