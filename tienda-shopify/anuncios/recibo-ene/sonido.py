import json,sys,wave,numpy as np
o=sys.argv[1];m=json.load(open(o+'/t.json'));sr=44100;n=int(m['DUR']*sr);a=np.zeros(n);r=np.random.default_rng(3)
def put(t,s):
    i=int(t*sr);s=s[:max(0,n-i)];a[i:i+len(s)]+=s
for t in m['T']:
    if t<0: continue
    k=int(.34*sr);x=np.arange(k)/sr;z=np.diff(r.normal(size=k+1))
    s=z*.16*(.45+.55*(np.sin(2*np.pi*62*x)>0))+.10*np.sign(np.sin(2*np.pi*124*x))*.35
    put(t,s*np.minimum(1,x/.01)*np.minimum(1,(.34-x)/.03))
k=int(.38*sr);x=np.arange(k)/sr;put(m['CUT']-.36,np.diff(r.normal(size=k+1))*.34*(x/.38)**.6*np.minimum(1,(.38-x)/.02)*(.7+.3*r.random(k)))
k=int(.9*sr);x=np.arange(k)/sr;put(m['CUT']+.08,.22*np.exp(-x*6)*(np.sin(2*np.pi*1318*x)+.5*np.sin(2*np.pi*2637*x)))
a=np.tanh(a*1.3);w=wave.open(o+'/a.wav','wb');w.setparams((1,2,sr,0,'NONE',''));w.writeframes((a*32000).astype('<i2').tobytes())
