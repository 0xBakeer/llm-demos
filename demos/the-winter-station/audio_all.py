# one 18.25 s soundtrack per scene, all synthesised. rv = how strongly the hidden side is in view
import numpy as np, wave
sr=48000; T=18.25; n=int(sr*T); t=np.arange(n)/sr
def env(p): x,y=zip(*p); return np.interp(t,x,y)
rv=env([(0,0),(4,0),(6.5,1),(9,1),(11.5,0),(14.2,0),(15.2,1),(T,1)])
def make(name,seed,chord,bed,notes,decay,extra):
    rng=np.random.default_rng(seed); out=np.zeros((2,n))
    def band(lo,hi):
        f=np.fft.rfft(rng.standard_normal(n)); q=np.fft.rfftfreq(n,1/sr); f*=np.exp(-(np.log(np.maximum(q,1)/np.sqrt(lo*hi))/np.log(hi/lo)*1.7)**2); x=np.fft.irfft(f,n); return x/np.abs(x).max()
    def add(x,v,p):
        i=int(x*sr); m=min(n-i,len(v)); 
        if m>0: out[0,i:i+m]+=v[:m]*(1-p); out[1,i:i+m]+=v[:m]*p
    for c in range(2):
        for lo,hi,a,rate,dep,duck in bed: out[c]+=band(lo,hi)*a*(1-dep/2+dep/2*np.sin(2*np.pi*rate*t+c*.6))*(1-duck*rv)
        for f,a in chord: out[c]+=a*np.sin(2*np.pi*f*(1+(c-.5)*.0016)*t+c)*(.75+.25*np.sin(2*np.pi*.07*t+f))*(.6+.55*rv)
    if notes:
        for s,e in [(4.8,11),(14.9,17.6)]:
            x=s
            while x<e:
                f=rng.choice(notes); L=int(3*sr); tt=np.arange(L)/sr
                add(x,sum(a*np.sin(2*np.pi*f*r*tt)*np.exp(-tt*k*decay) for r,a,k in [(1,1,1.6),(2.01,.35,2.8),(3.98,.12,4.5)])*np.minimum(1,tt/.006)*rng.uniform(.03,.065),rng.uniform(.2,.8)); x+=rng.uniform(.22,.6)
    extra(add,rng,band,out)
    L0=int(2.4*sr); ir=rng.standard_normal((2,L0))*np.exp(-np.arange(L0)/sr*2.6); L=2**int(np.ceil(np.log2(n+L0)))
    wet=np.array([np.fft.irfft(np.fft.rfft(out[c],L)*np.fft.rfft(ir[c],L),L)[:n] for c in range(2)]); wet*=np.abs(out).max()/np.abs(wet).max()
    m=out*.75+wet*.42; m*=env([(0,0),(1,1),(T-1.6,1),(T,0)]); m=np.tanh(m/np.abs(m).max()*1.25)*.62
    w=wave.open(f'audio_{name}.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((m.T*32767).astype('<i2').tobytes()); print(name,round(float(np.sqrt((m**2).mean())),3),round(float(np.abs(m).max()),3))
def burst(rng,L,k,lo): # filtered noise click
    m=int(L*sr); x=rng.standard_normal(m); w=max(1,int(sr/lo/2)); x=np.convolve(x,np.ones(w)/w,'same'); return x/np.abs(x).max()*np.exp(-np.arange(m)/sr*k)
def mesa(add,rng,band,out):
    for k in range(int(T*2)):
        x=.1+k*.5; g=.02+.13*np.interp(x*sr,np.arange(0,n,4800),rv[::4800]); tt=np.arange(int(.14*sr))/sr; f=1450 if k%2 else 1050
        add(x,g*(np.sin(2*np.pi*f*tt)*np.exp(-tt*60)+.6*burst(rng,.14,90,3000)),.42+.16*(k%2))
        if k%4==0: add(x,g*1.1*np.sin(2*np.pi*88*tt)*np.exp(-tt*22),.5)
    tt=np.arange(int(4*sr))/sr
    for x in (7.0,15.6): add(x,.13*sum(a*np.sin(2*np.pi*196*r*tt)*np.exp(-tt*k) for r,a,k in [(1,1,.9),(2.4,.5,1.5),(3.0,.35,1.9),(4.5,.2,2.8)])*np.minimum(1,tt/.004),.5)
def turtle(add,rng,band,out):
    for x,f0 in ((5.6,118),(8.3,96),(15.3,110)): # soft whale-like call
        tt=np.arange(int(2.8*sr))/sr; f=f0*(1+.35*np.sin(np.pi*tt/2.8)**2+.012*np.sin(2*np.pi*5*tt)); ph=2*np.pi*np.cumsum(f)/sr
        add(x,.17*np.sin(np.pi*tt/2.8)**1.5*(np.sin(ph)+.45*np.sin(2*ph)+.2*np.sin(3*ph)),.5)
    for x in np.sort(rng.uniform(5,11,34)).tolist()+np.sort(rng.uniform(15,17.6,16)).tolist():
        tt=np.arange(int(.09*sr))/sr; f=rng.uniform(500,1200); add(x,.03*np.sin(2*np.pi*(f*tt+f*4*tt**2))*np.sin(np.pi*tt/.09),rng.uniform(.2,.8))
def oak(add,rng,band,out):
    for x in np.sort(rng.uniform(5,11,46)).tolist()+np.sort(rng.uniform(15,17.8,20)).tolist(): add(x,rng.uniform(.01,.045)*burst(rng,.05,120,1500),rng.uniform(.3,.7)) # hearth crackle
    for x in (5.4,8.1,15.9): v=burst(rng,.5,1,2500); add(x,.035*v*np.sin(np.pi*np.arange(len(v))/len(v))**2,.4) # page turn
    for x in (.8,1.5,2.9,12.6,13.3): # birds by day
        for j in range(3): tt=np.arange(int(.11*sr))/sr; add(x+j*.15,.022*np.sin(2*np.pi*((2700+300*j)*tt+4200*tt**2))*np.sin(np.pi*tt/.11),.7)
def station(add,rng,band,out):
    def chuffs(a,b,slow0,slow1): 
        x=a
        while x<b:
            q=(x-a)/(b-a); add(x,.15*burst(rng,.26,15,700),.5); x+=slow0+(slow1-slow0)*q
    chuffs(3.9,7.0,.17,.42); chuffs(10.0,13.2,.42,.18)
    tt=np.arange(int(1.5*sr))/sr; e=np.minimum(1,tt/.08)*np.minimum(1,(1.5-tt)/.35)
    for x in (4.2,9.4): add(x,.05*e*sum(np.sin(2*np.pi*f*tt+.5*np.sin(2*np.pi*5.5*tt)) for f in (311.1,370,466.2,554.4)),.5)
    add(7.0,.09*burst(rng,1.5,2.4,2500),.5); add(14.9,.07*burst(rng,2.2,1.6,2500),.5)
    for x in np.arange(.3,3.4,.31).tolist()+np.arange(12.4,14.2,.31).tolist():
        tt=np.arange(int(.25*sr))/sr; add(x,.018*sum(np.sin(2*np.pi*f*tt) for f in (4200,5300,6700))*np.exp(-tt*18),rng.uniform(.3,.7))
make('mesa',4,[(65.41,.10),(98,.08),(130.8,.06),(196,.04),(246.9,.03)],[(150,700,.10,.13,.9,.6)],[392,493.9,587.3,784,987.8],1.4,mesa)
make('turtle',5,[(61.74,.10),(92.5,.09),(123.5,.07),(185,.05),(233.1,.03),(277.2,.025)],[(250,2200,.16,.16,1.2,.75),(60,240,.10,.09,.6,-.6)],[740,932.3,1108.7,1480],1.0,turtle)
make('oak',6,[(87.31,.09),(130.8,.08),(174.6,.06),(220,.05),(329.6,.028)],[(1200,6000,.09,.21,1.2,.7)],[698.5,880,1046.5,1318.5,1568],1.2,oak)
make('station',7,[(77.78,.09),(116.5,.08),(155.6,.06),(196,.045),(233.1,.035)],[(300,1500,.08,.12,1.1,.5)],[622.3,784,932.3,1244.5],1.1,station)
