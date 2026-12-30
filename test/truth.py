"""librosa 0.11.0 の正解を、設定を変えて作る。 truth.py 音の置き場(22050Hzのf32) 出力先 [件数]"""
import sys,glob,json,random,os,warnings,numpy as np,librosa
warnings.simplefilter('ignore');A,O,n=sys.argv[1],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 60;assert librosa.__version__=='0.11.0';r=random.Random(7);F=sorted(glob.glob(A+'/*.f32'));C=[]
for i in range(n):
    f=F[i%len(F)];y=np.fromfile(f,np.float32);sr=r.choice([8000,11025,16000,22050,44100,48000]);a=r.randrange(max(1,len(y)-22050*6));y=y[a:a+r.choice([1,700,5000,22050*2,22050*5])]
    if sr!=22050 and len(y)>2000:y=librosa.resample(y,orig_sr=22050,target_sr=sr).astype(np.float32)
    N=r.choice([512,1024,2048,4096]);h=r.choice([N//4,N//8,N//2,160,441,333]);nb=r.choice([40,64,80,128]);lo=r.choice([0,0,20,60]);hi=r.choice([sr/2,sr/2,sr/2*.8]);nm=r.choice([13,20,40]);db=r.choice([20,40,60])
    if librosa.filters.mel(sr=sr,n_fft=N,n_mels=nb,fmin=lo,fmax=hi).max(1).min()<=0:nb=20;nm=min(nm,20)
    if librosa.filters.mel(sr=sr,n_fft=N,n_mels=nb,fmin=lo,fmax=hi).max(1).min()<=0:N=4096;h=1024
    k=dict(y=y,sr=sr,n_fft=N,hop_length=h);c=dict(i=i,file=os.path.basename(f),sr=sr,N=N,h=h,nb=nb,lo=lo,hi=hi,nm=nm,db=db);y.tofile(f'{O}/{i}.y.f32');P=dict(mel=librosa.feature.melspectrogram(**k,n_mels=nb,fmin=lo,fmax=hi),mfcc=librosa.feature.mfcc(**k,n_mfcc=nm,n_mels=nb,fmin=lo,fmax=hi),chroma=librosa.feature.chroma_stft(**k),split=librosa.effects.split(y,top_db=db,frame_length=N,hop_length=h) if np.any(y) else np.zeros((0,2)))
    c['tuning']=float(librosa.estimate_tuning(S=np.abs(librosa.stft(y,n_fft=N,hop_length=h))**2,sr=sr,n_fft=N,bins_per_octave=12))
    t,b=librosa.beat.beat_track(y=y,sr=sr);P['beat']=np.r_[np.atleast_1d(t),b]
    if len(y)>2000:
        c['p0']=max(r.choice([65,80,150]),np.ceil(2*sr/N)+1);c['p1']=min(r.choice([500,1000,2093]),sr/2);
        if round(35.92*12*h/sr)*10+1>=int(120*np.log2(c['p1']/c['p0'])):del c['p0']  # librosa がエラーにする範囲
    if 'p0' in c:
        f0,v,p=librosa.pyin(y,sr=sr,fmin=c['p0'],fmax=c['p1'],frame_length=N,hop_length=h);P['f0'],P['vf'],P['vp']=f0,v,p
    for q,v in P.items():np.ascontiguousarray(v).astype(np.float64).tofile(f'{O}/{i}.{q}.f64')
    C.append(c)
json.dump(C,open(O+'/cases.json','w'));print(len(C))
