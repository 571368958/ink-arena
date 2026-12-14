"""Battle cues: positions measured in quarter notes; 8-bar entry points for later waves."""
from ink_ensemble import Ensemble, u
from render_score import CHORDS, SEAL, line, bed, rake

# Each digit is one stroke. Uppercase = ensemble accents. Don't fill the rests.
GROOVES = [
    'D..s..S.D..s..T.', 'D..s..T...D.s.tT', 'D.s...S..tD...S.', 'D..t..S.D.t.sTt.',
    'D..D..S...s.S..t', 'D.s.T..tD..S..T.', 'D..s..S.D.s.S.t.', 'D.t.T.s.D..sTtSs',
    'D.....s.S....t..', 'D...t..sD.....S.', 'D..s....S..t..s.', 'D.....T...D.s.t.',
    'D..S..D.s.T.D..S', 'D.sS..D.t.S..tS.', 'D..T..D.s.S.D.S.', 'D..T..D.S.tTsSD.',
]


def drums(s,t,pattern,v):
    v *= .84
    for j,c in enumerate(pattern):
        if c=='.':
            continue
        at = t+j/4
        accent = c.isupper()
        kind = {'d':'deep','s':'skin','t':'tom'}[c.lower()]
        pan = (0 if kind=='deep' else -.24 if kind=='skin' else .38)
        s.hit(at,kind,v*(1 if accent else .5),pan)
        if accent:
            s.hit(at+.046,'tom' if kind!='tom' else 'skin',v*.47,-pan-.17)
            s.hit(at+.021,'skin' if kind=='deep' else 'deep',v*.55,.09)
    if v >= .6:
        for at in (.51,1.5,2.5,3.51):
            s.hit(t+at,'sand',v*u(.09,.18),.46)
        for at in (1,3):
            s.hit(t+at,'clack',v*.21,-.39)


def pulse(s,t,ch,v,drive):
    """Cellos push ahead; alternate open string fifths with the bass."""
    runs = [
        [(0,0),(.75,1),(1.5,0),(2,2),(2.75,1),(3.5,0)],
        [(0,0),(.5,0),(1,1),(1.5,2),(2,1),(2.5,0),(3,1),(3.75,1)],
        [(0,0),(1.5,1),(2.5,2),(3,1)],
        [(0,0),(.75,0),(1.5,1),(2,0),(2.5,1),(3,2),(3.5,1)]
    ]
    for at,k in runs[drive]:
        vel = v if at in (0,1.5,2.5,3) else v*.63
        s.desk(t+at,ch[k]+12,.46 if drive==2 else .34,vel,'bow',-.18)
        if at in (0,1.5,2.5,3):
            s.desk(t+at,ch[0],.78 if at==0 else .46,vel*.97,'bass')
            s.desk(t+at,ch[1]+12,.34,vel*.58,'bow',.29)


def strokes(s,t,ch,v,kind):
    patterns = [
        '2..3.42.5..4.32.', '2.4.5..76.5..4.3', '2.....43..2.1...',
        '2..2..4.2.3.4.32', '2.34.56.4.5.73.4', '2..34.5.7.6.5.43']
    for j,k in enumerate(patterns[kind]):
        if k=='.':
            continue
        amp = v*(1 if j in (0,3,6,10) else u(.52,.75))
        s.pick(t+j/4,ch[int(k)],amp,-.46,True)
        if j in (0,6) and kind!=2:
            s.pick(t+j/4+.038,ch[1],v*.6,.4,True)


def sweep(s,t,ch,up=True):
    notes = ch[1:]+(ch[5]+12,)
    rake(s,t-.66,notes if up else notes[::-1],.34,.53,.081)
    s.hit(t,'wash',.277,-.4,reverse=True)


def combat():
    s = Ensemble('combat','一笔横江',120,32,3)
    chords = 'dbca' 'gbad' 'bcdf' 'gbax' 'dmgc' 'bfgx' 'dbca' 'gbad'
    for i,key in enumerate(chords):
        t,ch = i*4,CHORDS[key]
        sec,j = divmod(i,8)
        drive = [0,1,2,3][sec]
        v = [.73,.81,.55,.89][sec]
        if j==7:
            sweep(s,t+4,ch,sec%2==0)
        if j==0:
            s.hit(t,'bell',.22,.32,62 if sec!=1 else 53)
            s.hit(t,'wash',.27,.44)
        if j==3:
            s.hit(t+3,'wood',.22,-.19)
            s.hit(t+3.25,'wood',.15,-.19)
        gap = i in (7,15,23,31)
        pattern = GROOVES[4*drive+j%4]
        if gap:
            pattern = ['D..s..S.D.......','D.S.D.T.SsTt....',
                       'D.......tTtSsS..','D.S...D.........'][sec]
        drums(s,t,pattern,v)
        if not gap:
            pulse(s,t,ch,v*.47,drive)
            strokes(s,t,ch,v*.37,[0,1,2,4][sec])
        else:
            s.desk(t,ch[0],2,.35,'bass')
            rake(s,t,ch[1:5],.29,-.36,.03,True)
        if sec in (1,3) or j in (4,5,6) or i==16:
            bed(s,t,ch,.143 if sec!=3 else .169)
    # Solo ricochets from right pipa to flute; converge in octaves on the last statement.
    cut = ['!a2D4c1a1-2g2a3g1','f2^a4f2d3f1g2a2',
           '!c3D1E2D2c2a2g3e1','a2~a6-2g2a2c2']
    line(s,0,cut,'pipa',.79,pan=.22)
    line(s,0,['a3^D5-8','-8d6-2','-8g6e2','a6-10'],'hu',.34)
    line(s,4,['^D6a2g3f1g4','-2a2c2D2^F5D1c2',
              'a3c1D4E4g2a2','^D9-7'],'xiao',.49)
    line(s,4,['-8D2a2g2f2','a4-8f2g2','~a6-6a2c2','D4d4-8'],'zheng',.38,pan=.33)
    flight = ['^F7D1c2a2D4','E3D1c2g2a2c2^D4','D5a1c2D2F2A3G1',
              'F6D2c4a2-2','g2a2^D6F2G4','F2D2c2a2^D6c2',
              'a4c2D2E3G1E4','^E5x3a4-4']
    line(s,8,flight,'hu',.521)
    line(s,10,flight[2:4],'zheng',.41,-12,.39)
    line(s,12,flight[4:],'xiao',.35,-12,-.25)
    line(s,16,['a3^D5c2a3g3','a6e2g2a2c4','d3f1g2a2^D6c2','~c8g4-4',
               '-2D2F2D2c3a1f2g2','a3c1D2F2~A6G2',
               'F2D1c1a2g2d2g2a2D2','E4x4~a4-4'],'pipa',.54,pan=.31)
    line(s,16,['-8a4g4','e8-8','-6g2a4g2f2','e6g2c6-2',
               'D8-8','c8-8','^D6-10','x8-8'],'xiao',.39,-12)
    reprise = SEAL[:2]+['g2a2c2D2E3D1c2g2','^a6c2D4E2-2',
                        'G3F1D2a2^D6F2','A4G2F2D4c2a2','^E4D2c2a2g2e2g2','^D9-7']
    line(s,24,reprise,'xiao',.48)
    line(s,24,reprise,'hu',.41,-12,-.17)
    line(s,28,['g2a2D4-8','-8D2a2f2g2','a4-4~a6g2','d8-8'],'pipa',.36,pan=.35)
    s.render(.168)


def ritual(final=False):
    if final:
        s = Ensemble('boss','千墨开眼',144,36,5)
        chords = 'dphx' 'dpdh' 'gbax' 'dhbd' 'ghax' 'bgdf' 'hgbx' 'dpdh' 'gbxd'
    else:
        s = Ensemble('elite','血契',132,24,4)
        chords = 'dhdx' 'gbax' 'bgdm' 'ghax' 'dhdx' 'gbad'
    for i,key in enumerate(chords):
        t,ch = i*4,CHORDS[key]
        block,j = divmod(i-(4 if final else 0),8)
        if block==-1:
            # A processional, in half time, before the orchestra lunges forward.
            s.hit(t,'deep',1)
            s.hit(t+.08,'skin',.62,-.4)
            bed(s,t,ch,.27,True)
            s.desk(t,ch[0],3.4,.49,'bass')
            if i==0:
                s.hit(t,'gong',.51,0,38)
            if i==3:
                sweep(s,t+4,ch)
                drums(s,t,'....S..s..TtsS..',.87)
            continue
        hush = block==(1 if not final else 2)
        last = block==(2 if not final else 3)
        v = .69 if hush else .96 if last or final else .8
        if j==0:
            s.hit(t,'gong',.38,.16,ch[0])
            s.hit(t,'wash',.29,-.5)
        if j in (3,7):
            sweep(s,t+4,ch,j==7)
        beat = 2 if hush else 1 if block==1 or last else 3
        pattern = GROOVES[beat*4+j%4]
        if j==7:
            pattern = 'D..S..D.........' if last else 'D...D...TsTtSs..'
        if not final and block==0:
            # A dry wooden double on the back of each 3+3+2 group.
            pattern = ['D..s..T...s.S...', 'D..s....T.t..s..',
                       'S.....D..s..T..s','D..T..S...sTt...'][j%4]
            for off in (.75,1,2.5,2.75,3.5):
                s.hit(t+off,'wood',.22 if off in (.75,2.5) else .13,-.38)
        drums(s,t,pattern,v)
        if j!=7:
            pulse(s,t,ch,v*.465,beat)
            strokes(s,t,ch,.305,2 if hush else 5 if last else 3)
        else:
            s.desk(t,ch[0],3,.43,'bass')
        if last or hush or j>=4:
            bed(s,t,ch,.16 if last else .148)
        if final and (not hush or j>4):
            bed(s,t,ch,.194,True)
        if j in (0,2,4,6) and not hush:
            rake(s,t,ch[2:7],.33,.29,.025,True)
            s.hit(t+1.5,'wood',.24,-.54)
            s.hit(t+1.75,'wood',.16,-.54)
        if final and last:
            for off in (0,.75,1.5,2.5,3):
                s.desk(t+off,ch[4]+12,.37,.174,'bow',.34)
    if final:
        line(s,0,['!a6^D10','H6D2a6-2','b4g4^H6D2','x8a4-4'],'hu',.58,-12)
        line(s,0,['-12d2a2','H4-4H2D2a2g2','-12g2b2','~x8-8'],'zheng',.414,pan=.38)
    head = 4 if final else 0
    dark = ['!a3D3H2D3a1-2f2','g3h1d2h2~g6h2','!a3D3H2D2a2c2D2',
            'H4g2h2b2g2h4' if final else 'E4x2a2~a6-2']
    if final:
        line(s,head,dark,'pipa',.82,pan=.26)
        line(s,head,['d6a4-6','h6d6-4','a4d8-4','h6g6-4'],'hu',.49,-12)
    else:
        line(s,0,['!D2a1g1a2D2F3D1a2f2','h2g2b2H2~G6H2',
                  'D2a1g1a2D2!F2E2D2a2','~x6a2e4-4'],'pipa',.8,pan=.23)
        line(s,0,['^D6-2a6-2','H6D2b4-4','^D6-2F4E2D2','x6a2e4-4'],'xiao',.47)
    answer = ['^D6a2b2a2g4','F4D2c2a2g2f2d2','e3g1a2c2^D4E4','x8a4-4']
    line(s,head+4,answer,'hu',.58)
    line(s,head+4,['d4g4-4g2a2','b4a2f2-4d2f2','~e6a2-4e2g2','a4x4-8'],'pipa',.45,pan=.28)
    if final:
        line(s,12,['^D6F2A4G2F2','H5D1H2G4H4','^F6D2a2b2a2g2','a6D4F4-2',
                   'G3F1D4b2a2g4','h2g2b2H2G4H2D2','E4G2E2D4a4','x6a2~a4-4'],'hu',.58)
        line(s,12,['a2D2~D6-2a2D2','H4-4g4h4','-8f2b2a2f2','d4-4a2D2F2A2',
                   'G4-4~D8','H4-4b4g4','e2a2c2D2E4G4','E4x4a4-4'],'pipa',.46,pan=.31)
    bridge = 20 if final else 8
    middle = ['^F6D2c3a1f4','g2a2b4^D6c2','a3D5F2E2D4',
              'c6a2g2a2c2-2',
              'H3D1b2g2h4g4' if final else 'D3c1b2g2d4g4',
              'g4a2b2D6b2' if final else 'h4g2b2H6b2',
              'a4f2a2^D4F4' if final else 'a4g2a2^D4E4','E6x2a4-4']
    line(s,bridge,middle,'xiao',.51)
    line(s,bridge,['-8a4D4','-4g2a2b4a2g2','a6-4D2c2a2','~c6a2-8',
                   '-4g2b2~g6-2','g4b2g2-8','a4-4~a6g2','a4x4-8'],'pipa',.48,pan=.27)
    climax = ['a3^D5H2D2a2g2','H4D2b2g4h4','^D6F2A4G2F2',
              'G4H4b4g4' if final else 'E4x4a4e2-2',
              '^G4F2D2b2a2g2a2','F4D2c2a2c2D4',
              'E3G1E2x2a2g2e2x2' if final else 'E3G1E2D2c2a2g2e2','!D10-6']
    if not final:
        climax[:4] = ['!D4a2D2F3E1D2a2','G6H2b2g2h4','F3E1D4a3D1F2A2','G4E4x4a4']
    line(s,bridge+8,climax,'hu',.58)
    line(s,bridge+8,climax,'xiao',.44,-12,-.19)
    line(s,bridge+8,dark,'pipa',.37,-12,.35)
    s.render(.177 if final else .17)


if __name__ == '__main__':
    import sys
    for name in sys.argv[1:] or ['combat','elite','boss']:
        {'combat':combat,'elite':ritual,'boss':lambda:ritual(True)}[name]()
