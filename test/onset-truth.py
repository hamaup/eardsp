"""鳴り始めの正解を集める。30ミリ秒以内の音は1つに数える。 onset-truth.py 音の置き場 → _onsets.json"""
import sys,json,glob,os,io,tarfile,collections,numpy as np,pretty_midi
O=sys.argv[1];D=[];odd=lambda k:int(''.join(c for c in k if c.isdigit()))%2
def add(f,t,s,who,part):
    n=os.path.getsize(f+'.f32')/4/22050;t=sorted(x for x in t if 0<=x<n);r=[]
    for x in t:
        if not r or x-r[-1]>.03:r.append(round(float(x),4))
    if r:D.append(dict(f=f,t=r,set=s,who=who,part=part))
mid=lambda b:[n.start for i in pretty_midi.PrettyMIDI(b).instruments for n in i.notes]
for d in('groove','guitar','fresh'):
    for j in sorted(glob.glob(f'{O}/{d}/[!_]*.json')):
        m=json.load(open(j));f=j[:-5];s=m['set']
        p='test' if d=='fresh' else 'dev' if (int(m['who'])<3 if s=='guitar' else odd(m['who'])) else None
        if p:add(f,mid(f+'.mid') if s=='groove' else [n[0] for n in m['notes']],s,m['who'],p)
if os.path.exists(O+'/slakh/b.tgz'):
    t=tarfile.open(O+'/slakh/b.tgz')
    for m in t:
        p=m.name.split('/')
        if p[-1]=='all_src.mid' and odd(p[-2]):
            o=np.array(mid(io.BytesIO(t.extractfile(m).read())))
            for q,a in enumerate((60,100,140)):
                f=f'{O}/band/{p[-2]}_{q}'
                if os.path.exists(f+'.f32'):add(f,o-a,'band',p[-2],'dev')
for j in sorted(glob.glob(f'{O}/slakh3/*.json')):m=json.load(open(j));add(j[:-5],m['notes'],'band',m['who'],'test')
json.dump(D,open(O+'/_onsets.json','w'));print(collections.Counter((d['set'],d['part']) for d in D),{s:np.mean([len(d['t']) for d in D if d['set']==s]) for s in('groove','guitar','band')})
