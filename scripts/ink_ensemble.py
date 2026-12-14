"""Offline instrument rack for 墨刃. Only the rendered stereo files ship to the player.
Python 3, numpy, scipy and ffmpeg. No samples or sound fonts required.
"""
from functools import lru_cache
from pathlib import Path
import subprocess
import numpy as np
from scipy import signal, ndimage

SR = 44100
TAU = 2 * np.pi
rng = np.random.default_rng()
u = lambda a, b: rng.uniform(a, b)


def time(length):
    return np.arange(round(SR * length), dtype=np.float64) / SR


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def ramp(x):
    return np.clip(x, 0, 1)


def noise(t, lo, hi):
    sos = signal.butter(2, [lo, hi], 'bandpass', fs=SR, output='sos')
    return signal.sosfilt(sos, rng.standard_normal(len(t))) * np.sqrt(SR / (2 * (hi-lo)))


def wander(t, rate):
    knots = np.arange(int(t[-1] * rate) + 2)
    return np.interp(t * rate, knots, rng.normal(size=len(knots)))


def normalize(x, peak=1):
    return (x * (peak / np.max(abs(x)))).astype('f')


@lru_cache(256)
def silk(note, lute, bend, take):
    """Two-stage string decay, node at the plucking point and stretched upper modes."""
    f = hz(note + u(-.025, .025))
    length = (1.23 if lute else 3.95) * (305/f)**.18
    t = time(length)
    point = u(.075, .119) if lute else u(.14, .205)
    stiffness = u(2, 4) * 1e-5
    pitch = 1 + .006*np.exp(-t/.022)
    if bend:
        pitch += (2**(bend/12)-1)*np.interp(t, [0,.14,.21,.32,.45,.57,1.1],
                                             [0,0,.18,.95,1,.88,1])
    pitch += .0025*np.sin(t*TAU*5.3)*ramp((t-.19)/.3)
    p = np.cumsum(pitch) * (TAU*f/SR)
    y = np.zeros_like(t)
    for k in range(1, min(40, int(15700/f))):
        partial = k*f
        amp = np.sin(np.pi*k*point) / (k**(.78 if lute else 1.03))
        amp *= u(.7, 1.2) * np.interp(partial, [60,190,430,720,1080,1900,3100,6000,12000],
                                      [.54,1,.82,1.2,.74,.42,.6,.28,.07])
        decay = (4.85/length)*(1 + k*.16 + .038*k*k)
        n = min(len(t), int(8*SR/decay))
        a = p[:n]*k*np.sqrt(1 + stiffness*(k*k-1))
        wave = np.sin(a + u(-.6,.6))
        if k < 5:
            wave += .29*np.sin(a*1.0021 + .82)
        y[:n] += amp*wave*(.52*np.exp(-t[:n]*decay) + .48*np.exp(-t[:n]*decay*4.2))
    # Nail contact followed by a short, hollow soundboard knock.
    z = t[:4000]
    y[:len(z)] += (.116*noise(z,2100,8700)*np.exp(-z*210)
                  + .16*noise(z,290,810)*np.exp(-z*78))
    return normalize(y*ramp(t/.0016)*ramp((length-t)/.09))


def solo(note, length, reed, slide):
    """Bowed huqin or end-blown bamboo. Vary breath, scoop, vibrato onset and release."""
    tail = min(.21, length*.25)
    t = time(length + tail)
    f = hz(note)
    v = ramp((t-u(.07,.2))/.29) * np.sin(TAU*u(4.85,5.85)*t + .21*wander(t,6))
    scoop = min(length*.46, .165 if abs(slide) > .6 else .079)
    cents = 100*slide*(1-ramp(t/scoop))**1.65 + v*(15 if reed else 24)
    cents += wander(t, 17)*2.7 - 21*ramp((t-length)/tail)
    p = TAU*f/SR*np.cumsum(2**(cents/1200))
    air = noise(t, max(180, f*.9), min(7000, f*3.8))
    strength = np.interp(t/length, [0,.15,.49,.81,1], [.65,1,.87,1.02,.8])
    strength *= 1 + .034*wander(t,10) + .052*v
    if reed:
        y = np.sin(p) + (.24*np.sin(2*p+.6) + .105*np.sin(3*p) +
                        .063*np.sin(4*p) + .022*np.sin(6*p))*strength**2
        y += air*(.039 + .16*np.exp(-t*23)) + noise(t,3800,9400)*.013
    else:
        y = 0
        for k in range(1,min(30,int(11500/f))):
            body = np.interp(f*k,[80,310,690,1100,1650,2360,3100,5500,10200],
                             [.59,1,1.28,.72,1.07,.55,.78,.25,.09])
            y += np.sin(k*p + u(-1,1))*body/k**1.07*(strength if k > 2 else 1)
        y += .029*air + .023*noise(t,1700,4600)
    attack = min(length*.35, .067 if reed else .098)
    env = ramp(t/attack)**.74 * ramp((length+tail-t)/(tail*1.44))**1.45
    return (y * env * strength * (.52 if reed else .43)).astype('f')


@lru_cache(160)
def section(note, length, voice, take):
    """String desk, short bows, basses and temple vowel choir."""
    short = voice == 'bow'
    choir = voice == 'choir'
    low = voice == 'bass'
    attack = .023 if short or low else min(.51, length*.29)
    tail = .13 if short or low else .56
    t = time(length+tail)
    f = hz(note)
    mix = np.zeros_like(t)
    count = 2 if low else 4 if short else 6
    for i in range(count):
        vib = np.sin(TAU*u(4,6.1)*t + i*2.7)
        cents = (i-(count-1)/2)*(2 if low else 4) + wander(t,6)*3 + vib*(3 if short else 8)
        p = TAU*f/SR * np.cumsum(2**(cents/1200)) + u(0,TAU)
        # Band-limited saw from the bowed string with a soft fundamental.
        if choir:
            wave = np.sin(p)*.33
            for k in range(2,min(38,int(4400/f))):
                freq = k*f
                amp = sum(a*np.exp(-((freq-c)/bw)**2) for c,bw,a in
                          [(580,115,1.7),(1010,146,1.25),(2570,230,.64)])
                wave += (amp+.22)*np.sin(p*k)/k
        else:
            s = (p / TAU) % 1
            wave = (np.sin(p) * (1.8 if low else .65) + (1-2*s))
        mix += wave * ramp((t-u(0,.53)*attack)/attack)
    sos = signal.butter(2, (310 if low else 2700 if short else 3000 if choir else 1580),
                        fs=SR, output='sos')
    mix = signal.sosfilt(sos, mix)/np.sqrt(count)
    env = ramp((length+tail-t)/(tail*1.26))**1.5
    if short:
        env *= np.exp(-t*1.15/length)
        mix += noise(t,460,2450)*.12*np.exp(-t*16)
    elif not low:
        env *= (.84 + .17*np.sin(t*np.pi/length) + .048*wander(t,4))
    else:
        mix += .9*np.sin(t*TAU*f)*ramp(t/.024)
    return normalize(mix*env)


@lru_cache(80)
def strike(kind, take, note):
    if kind in ('bell','gong'):
        gong = kind == 'gong'
        t = time(6.7)
        f = hz(note)
        ratios = ([1,1.08,1.43,1.68,1.96,2.74,3.15,3.21,4.23,5.43,7.49,8.03,11.21,14.89]
                  if gong else [1,1.004,2.01,2.69,3,4.14,5.56,6.73,8.94])
        y = 0
        for r in ratios:
            phase = TAU*f*r*(t + (.007 if gong else .00021)*np.exp(-t*6))
            y += np.sin(phase)*np.exp(-t*(.58+.16*r))/r**.61
        y += noise(t,290,2600)*.34*np.exp(-t*36)
        return normalize(y*ramp(t/(.03 if gong else .005))*ramp((6.7-t)/.5))
    if kind in ('wash','sand','leaf'):
        length = {'wash':3.8,'sand':.31,'leaf':5.4}[kind]
        t = time(length)
        if kind == 'leaf':
            y = noise(t,310,1700)*.21 + noise(t,2200,6900)*.072
            return normalize(y*np.sin(t*np.pi/length)**2*(1+.22*wander(t,7)))
        y = noise(t,4700,14300)+noise(t,1800,5600)*.47
        for f in rng.uniform(3680,13200,24):
            y += .087*np.sin(t*TAU*f+u(0,TAU))
        return normalize(y*ramp(t/.009)*np.exp(-t*6/length)*ramp((length-t)/.06))
    f = {'deep':56, 'skin':94, 'tom':142, 'wood':615, 'clack':1080}[kind]*u(.964,1.036)
    stick = f > 500
    length = 115/f if not stick else .24
    t = time(length)
    y = 0
    for r,a in zip([1,1.56,2.11,2.36,2.91,3.54,4.17,5.07,7.1,9.31],
                   [1,.54,.44,.32,.29,.27,.25,.22,.18,.13]):
        p = TAU*f*r*(t-(.0004 if stick else .009)*np.exp(-t*33)-.002*np.exp(-t*211))
        y += a*np.sin(p+u(0,TAU))*np.exp(-t*(3.6+2.24*r)/length)
    y += noise(t,f*1.55,f*4.3)*.64*np.exp(-t*28)
    y += noise(t,1400,6900)*(.85 if stick else .49)*np.exp(-t*94)
    return normalize(np.tanh(y*.89)*ramp(t/.0012)*ramp((length-t)/.03))


class Ensemble:
    def __init__(self, name, title, bpm, bars, seed):
        global rng
        rng = np.random.default_rng(seed)
        for bank in (section, strike, silk):
            bank.cache_clear()
        self.name, self.title, self.beat = name, title, 60/bpm
        self.bars = bars
        self.size = round(bars*4*self.beat*SR)
        self.dry = np.zeros((self.size+SR*10,2),dtype='f')
        self.send = np.zeros_like(self.dry)

    def add(self, at, y, level, pan, room=.32, loose=.011):
        n = round(SR*(at*self.beat + .022 + u(-loose,loose)))
        if n < 0:
            n += self.size
        amp = level * u(.928,1.072) * np.sqrt([1-pan,1+pan])
        for ch in (0,1):
            line = slice(n,n+len(y))
            self.dry[line,ch] += y*amp[ch]
            self.send[line,ch] += y*(amp[ch]*room)

    def pick(self, at, note, level, pan=-.32, lute=False, bend=0):
        self.add(at,silk(note,lute,bend,int(u(0,3))),level,pan,.31 if lute else .49)

    def desk(self, at, note, beats, level, voice='string', pan=0):
        length = round(beats*self.beat,3)
        if voice in ('bass','bow'):
            self.add(at,section(note,length,voice,int(u(0,3))),level,pan,
                     .065 if voice=='bass' else .22)
        else:
            for i,side in enumerate([-.49,.49]):
                self.add(at,section(note,length,voice,i),level*.72,pan+side,.48,.019)

    def hit(self, at, kind, level, pan=0, note=50, reverse=False):
        y = strike(kind,int(u(0,4)),note)
        if reverse:
            at -= len(y)/SR/self.beat
            y = y[::-1]
        room = {'deep':.18,'skin':.28,'bell':.62,'gong':.43,'leaf':.65}.get(kind,.34)
        self.add(at,y,level,pan,room,.006)

    def render(self, target, loop=True):
        # Two independent reflection fields. Tuck the reverb below the dry bass.
        t = time(3.25)
        for c in range(2):
            ir = noise(t,235,6150)*np.exp(-t*2.49)*ramp((t-.029)/.09)
            ir /= np.linalg.norm(ir)
            for dt in (.027,.041,.059,.083,.118):
                ir[int(SR*dt*u(.9,1.1))] += u(.16,.37)
            send = self.send[:,c]*.8 + self.send[:,1-c]*.34
            self.dry[:,c] += signal.oaconvolve(send,ir.astype('f'))[:len(send)]*.78
        x = self.dry[:self.size]
        if loop:
            x[:SR*10] += self.dry[self.size:]
        else:
            x[-SR*3:] *= np.linspace(1,0,SR*3)[:,None]**1.6
        pad = SR
        x = np.pad(x,((pad,pad),(0,0)),mode='wrap' if loop else 'constant')
        x = signal.sosfilt(signal.butter(2,32,'highpass',fs=SR,output='sos'),x,axis=0)
        # Mild bus compression and a stereo-linked look-ahead peak controller.
        power = ndimage.uniform_filter1d(np.mean(x*x,axis=1),int(.28*SR))
        gain = np.sqrt(np.mean(power))
        x *= (target/gain * np.maximum(1,power/gain**2)**(-.18))[:,None]
        peak = ndimage.maximum_filter1d(np.max(abs(x),axis=1),int(.095*SR))
        trim = ndimage.uniform_filter1d(np.minimum(1,.84/(peak+.00001)),int(.077*SR))
        x = (x * trim[:,None])[pad:-pad].astype('<f')
        print(self.name, 'sec',round(len(x)/SR,2), 'peak / RMS dB',
              np.round(20*np.log10([np.max(abs(x)),np.mean(x*x)**.5]),2),flush=True)
        # Keep codec padding outside the playable loop on all browsers.
        if loop:
            x = np.pad(x,((4410,4410),(0,0)),mode='wrap')
        root = Path(__file__).resolve().parents[1]/'assets'/'music'
        root.mkdir(exist_ok=True, parents=True)
        subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2',
                        '-i','pipe:0','-c:a','libmp3lame','-q:a','2','-metadata','title='+self.title,
                        '-metadata','album=墨刃·异变',str(root/(self.name+'.mp3'))],
                       input=x.tobytes(),check=True)
