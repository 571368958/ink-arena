"""Original score for 墨刃·异变. Run python scripts/render_score.py [title combat ...]."""
import sys
import re
from ink_ensemble import Ensemble, solo, u

# Pitch alphabet: lower case starts on D4, capital on D5; b = Bb, x = C#,
# h = Eb, i = F#, o = B natural. Each phrase cell counts in sixteenths.
NOTES = dict(zip('dhefigabocx', (62,63,64,65,66,67,69,70,71,72,73)))
NOTES.update({k.upper(): v+12 for k,v in NOTES.items()})

# Bass and open voicings. Keep a common tone ringing across harmonic changes.
CHORDS = {
    'd': (38,45,50,53,57,62,69,72),   # Dm
    's': (38,45,50,55,57,62,67,69),   # Dsus
    'b': (34,41,46,50,57,62,65,69),   # Bbmaj7
    'c': (36,43,48,52,55,62,64,67),   # Cadd9
    'g': (31,38,46,50,55,57,62,65),   # Gm9
    'f': (41,48,53,57,60,67,69,72),   # Fadd9
    'a': (33,40,45,50,55,57,62,64),   # A7sus
    'x': (33,40,45,49,55,57,61,64),   # A7
    'h': (39,46,51,55,58,63,67,70),   # Eb
    'p': (38,45,51,55,57,63,67,69),   # Eb over D
    'm': (33,40,48,52,57,60,64,69),   # Am
    'D': (38,45,50,54,57,62,66,69),   # D
    'G': (31,38,47,50,55,59,62,67),   # G
    'A': (33,40,45,49,52,57,61,64),   # A
}


def line(s, bar, cells, voice, level, shift=0, pan=.08):
    """^ marks a slide up, ! an accent, ~ a wheel stroke, - a rest."""
    for i, cell in enumerate(cells):
        cursor = 0
        for mark, pitch, ticks in re.findall(r'([!^~]?)([a-zA-Z-])(\d+)',cell):
            at = (bar+i)*4 + cursor/4
            cursor += int(ticks)
            if pitch == '-':
                continue
            n = NOTES[pitch]+shift
            length = int(ticks)/4
            v = level*(1.14 if mark=='!' else .85 if int(ticks)<3 else 1)
            if voice in ('xiao','hu'):
                slide = -1.88 if mark=='^' else u(-.38,.09)
                y = solo(n,length*s.beat*.96,voice=='xiao',slide)
                s.add(at,y,v,pan,.54 if voice=='xiao' else .42)
            elif mark == '~':
                count = round(length*s.beat*13)
                for k in range(count):
                    s.pick(at+length*k/count,n,v*(.78 if k==0 else u(.32,.62)),pan,True)
            else:
                bend = 2 if mark=='^' else 0
                s.pick(at,n-bend,v,pan,voice=='pipa',bend)
        assert cursor==16,(cell,cursor)


def bed(s, at, ch, level, choir=False, dur=4):
    for j in (1,2,3,4):
        s.desk(at,ch[j],dur,level*(.78 if j==1 else 1),
               'choir' if choir else 'string',(-.19,.22,.11,-.16)[j-1])


def rake(s, at, notes, v, pan, speed=.035, lute=False):
    for i,n in enumerate(notes):
        s.pick(at+speed*i,n,v*(.63+i*.36/len(notes)),pan,lute)


# The signature leap A–D and falling C–A–G recur as a sigh, a challenge and a lament.
SEAL = ['a3^D5c2a3g3', '!a6f2g3d5', '-2f2g2a2c3D3F2', 'E2D2c2a8-2']
ANSWER = ['!F5E1D2a3c2D3', '^G6F2D4c2a2', 'g3a1c2a2g2f2d4','-2e2f2g2a6-2']


def mountain():
    s = Ensemble('title','山门听枫',72,16,1)
    for i,key in enumerate('dsbc' 'gbax' 'bdcf' 'gbad'):
        t,ch = i*4,CHORDS[key]
        s.pick(t,ch[0]+12,.49,-.23)
        if i%4==0:
            s.hit(t,'leaf',.068,-.48)
            s.hit(t+3,'leaf',.046,.54)
        if i in (0,8,14):
            s.hit(t,'bell',.22,.19,50 if i!=8 else 53)
        if i not in (0,1,15):
            bed(s,t,ch,.109 if i<8 else .167)
        if i in (3,7,11,14):
            rake(s,t+3.38,ch[1:6],.22,-.4,.083)
        if i in (4,8,10,12):
            s.hit(t,'deep',.41)
        patterns = [
            [(1.45,1),(1.98,3),(2.32,4),(3,6)],
            [(.68,2),(1,4),(1.5,5),(2.53,3),(3,1)],
            [(.47,1),(.98,2),(1.32,4),(2.18,6),(3.53,4)],
            [(.45,1),(1.51,4),(2,3)]]
        if i!=15:
            for offset,index in patterns[i%4]:
                s.pick(t+offset,ch[index],u(.165,.31),-.42)
    line(s,0,SEAL,'zheng',.64,pan=.23)
    line(s,3,['-12a2c2','^D7c1a2g2f4','-2d2f2g2^a6g2',
              'e3g1a2c2D5E3','^E6x4a4-2'],'xiao',.43)
    line(s,8,ANSWER[:2]+['E3G1E2D2c3a3g2','^a9c3a2-2'],'hu',.48)
    line(s,8,['-8f2a2c2D2','-10g2a2c2','D4c2a2-8','-10F2E2D2'],'zheng',.36,pan=.35)
    line(s,12,SEAL[:2]+['e3g1a2c2^D6c2','d12-4'],'xiao',.41)
    rake(s,60.22,[45,50,57,62,69,74],.37,-.26,.11)
    s.hit(61,'bell',.1,.51,74)
    s.render(.135)


def market():
    s = Ensemble('shop','檐下小集',90,16,2)
    for i,key in enumerate('fbcd' 'gbcf' 'dgbm' 'gbcf'):
        t,ch = 4*i,CHORDS[key]
        s.pick(t,ch[0]+12,.43,-.37)
        s.pick(t+2,ch[1]+12,.31,-.34)
        if i%4!=3:
            for off in (.52,1.52,3.5):
                rake(s,t+off,ch[3:6],.137 if off!=1.52 else .092,-.45,.036,True)
        else:
            rake(s,t+2.46,ch[2:7],.22,-.28,.14)
        if i in (0,4,12):
            s.hit(t,'bell',.093,.49,77)
        if 3<i<15:
            s.hit(t+1,'wood',.107,-.22)
            s.hit(t+3,'clack',.089,.29)
            s.hit(t+3.52,'sand',.076,.31)
        if 7<i<14:
            bed(s,t,ch,.075)
    line(s,0,['-2a2c3a1g2f2a4','^D4-2c2a2g2f4','g3a1c2D2E3D1c2a2','~a6g2f4-4',
              'd2f1g1a2g2f4d4','-2D2c3a1g4a2f2','g4c4D2c2a2g2','f10-6'],
         'pipa',.52,pan=.27)
    line(s,8,['a3^D5c2a3g3','a4g2f2d6-2','f2g2a4D3c1a4','^c7a1g4-4',
              'g2a2c2D2^F6D2','c2a2g4f4-4','g3a1c2D2c4a2g2','f9-7'],'xiao',.372)
    line(s,8,['-8D2c2a4','-10d2g2a2','D4-8c2a2','-8e2g2a2c2',
              'D6-6a2c2','D4-4D4c2a2','g2a2c4-8','a4g1f1d2f4-4'],'zheng',.27,pan=.26)
    s.render(.123)


def ending(win):
    if win:
        s = Ensemble('victory','朱印破晓',80,8,6)
        for i,key in enumerate('DGA' 'DGAD'):
            t,ch = 4*i,CHORDS[key]
            bed(s,t,ch,.209,dur=6 if i==6 else 4)
            s.desk(t,ch[0],4,.33,'bass')
            rake(s,t,ch[2:],.33,-.36,.057)
            if i in (0,3,6):
                s.hit(t,'deep',.62)
                s.hit(t,'wash',.21,.36)
                s.hit(t,'bell',.3,.11,62)
        line(s,0,['a3^D5E2I4E2','D6o2a3g3e2','^a6x2E4G4','I8E2D6',
                  'o3D1E2D2o4a4','^E6D2x2a2x4','D16'],'xiao',.46)
        line(s,3,['a4i4e4d4','g6e2d4g4','a8g4e4','i6a2D8'],'hu',.39)
        s.render(.158,False)
    else:
        s = Ensemble('gameover','余墨',60,6,7)
        s.hit(0,'gong',.28,0,38)
        s.hit(1,'leaf',.072,.43)
        for i,key in enumerate('bgad'):
            ch = CHORDS[key]
            bed(s,i*4,ch,.105,dur=5 if i==3 else 4)
            s.pick(i*4,ch[0]+12,.44,-.31)
        line(s,0,['-4a3^D7c2','a6g3f5-2','e4g2e2d6-2','d10-6'],'hu',.44,-12)
        line(s,0,['-6a2D6c2','-8a2g2f4','e4-4d6-2','-6a2d6-2'],'zheng',.371,pan=.29)
        s.hit(12,'bell',.23,.36,50)
        s.render(.098,False)


if __name__ == '__main__':
    tracks = dict(title=mountain,shop=market,victory=lambda:ending(True),gameover=lambda:ending(False))
    for name in sys.argv[1:] or tracks:
        tracks[name]()
