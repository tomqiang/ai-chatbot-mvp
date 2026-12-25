from kit import *
import kit
def slab(): box((0,0,-.25),(5.7,5.5,.5),wdd,bev=.12)
H=2.75
def tunnelwall(x,full):
    # wall in the yz plane with an arch at y=-1.9
    h=H if full else .62; r=.36; y0=-1.9
    vs=[];fs=[]
    # polygon outline as strips
    n=16
    pts=[(y0+r*M.cos(a*M.pi/n),.26+r*M.sin(a*M.pi/n)*.9) for a in range(n+1)]
    strips=[(-2.7,y0-r)]
    def quad(a,b,c,d): i=len(vs); vs.extend([(x,)+a,(x,)+b,(x,)+c,(x,)+d]); fs.append((i,i+1,i+2,i+3))
    if y0-r>-2.62: quad((-2.62,0),(y0-r,0),(y0-r,h),(-2.62,h))
    quad((y0+r,0),(2.62,0),(2.62,h),(y0+r,h))
    for a,b in zip(pts,pts[1:]): quad((b[0],b[1]),(a[0],a[1]),(a[0],h),(b[0],h))
    m=teal if not full else wk
    mesh(vs,fs,m,solid=.16 if full else .16,smooth=False)
    curve([(x+(.02 if full else -.0),y0+r,0)]+[(x+.0,p,q) for p,q in pts]+[(x,y0-r,0)],.055,pk)
    if not full: box((x-.0,.55,h+.03),(.24,4.2,.07),wd,bev=.02); box((x,-2.44,h+.03),(.24,.4,.07),wd,bev=.02); box((x,-1.9,h+.03),(.24,.75,.07),wd,bev=.02)
def track(x0,x1,y=-1.9):
    for w in(-.1,.1): between((x0,y+w,.075),(x1,y+w,.075),.017,dk)
    k=x0+.08
    while k<x1: box((k,y,.045),(.07,.34,.035),wd,bev=.008); k+=.17
def shop():
    slab()
    for i in range(17):
        for j in range(17):
            box((-2.6+.16+i*.312,-2.6+.16+j*.312,.01),(.302,.302,.05),mint if (i+j)%2==0 else cr,bev=.012)
    box((0,2.68,H/2),(5.5,.16,H),teal,bev=.03); box((-2.7,0,H/2),(.16,5.5,H),teal,bev=.03)
    box((0,2.58,.14),(5.3,.05,.24),wh,bev=.015); box((0,2.58,H-.06),(5.3,.08,.1),wd,bev=.02); box((-2.6,0,.14),(.05,5.2,.24),wh,bev=.015); box((-2.6,0,H-.06),(.08,5.3,.1),wd,bev=.02)
    tunnelwall(2.66,False); track(.55,3.0)
    # door on left wall
    dy=-1.35
    box((-2.58,dy,1.05),(.1,1.2,2.1),wd,bev=.03); box((-2.53,dy,1.5),(.06,.8,.85),mat('dw',(.16,.25,.62),.2,emit=.9),bev=.02)
    box((-2.49,dy,1.5),(.04,.8,.04),wd,bev=.008); box((-2.49,dy,1.5),(.04,.04,.85),wd,bev=.008); sph((-2.47,dy+.47,.95),.06,gold)
    box((-2.44,dy,1.62),(.04,.52,.26),cr,(4,0,0),.02); text((-2.41,dy,1.62),'打烊',.17,pk,(90,0,90))
    for q in range(3): cyl((-2.5,dy-.32+q*.32,.93),.045,.1,steel,(0,90,0))
    # window
    box((-2.6,.85,1.6),(.08,1.6,1.25),wh,bev=.03); box((-2.56,.85,1.6),(.05,1.42,1.07),mat('ww',(.20,.28,.66),.25,emit=.9),bev=.02)
    for a in(-.24,.24): box((-2.52,.85+a,1.6),(.04,.04,1.07),wh,bev=.008)
    sph((-2.51,1.25,1.85),.12,mat('moon',(1,.9,.65),emit=3),(.3,1,1)); rnd=random.Random(4)
    for q in range(14): sph((-2.51,.2+rnd.random()*1.3,1.15+rnd.random()*.95),.016,wh)
    for q in range(6): box((-2.36,.2+q*.26,2.32),(.48,.25,.05),pk if q%2 else wh,(0,28,0),.02)
    # shelf: 3 rows x 6 cols, x -1.75..1.6
    for z in SHZ: box((SHX+.0,2.33,z-.03),(3.5,.44,.06),wd,bev=.02)
    box((SHX,2.33,SHZ[2]+.57),(3.5,.44,.06),wd,bev=.02)
    for x in(-1.75,1.75): box((SHX+x,2.33,1.33),(.06,.44,2.0),wd,bev=.02)
    box((SHX,2.55,1.33),(3.5,.03,1.9),wdd,bev=0)
    # counter + register
    box((-1.45,.30,.42),(.7,1.5,.78),mint,bev=.05); box((-1.45,.30,.84),(.84,1.65,.08),wd,bev=.03)
    for q in range(3): box((-1.09,-.18+q*.48,.44),(.04,.38,.5),wh,bev=.02)
    with G((-1.45,.05,.88),1,48):
        box((0,0,.14),(.5,.4,.28),pk,bev=.05); box((0,.1,.37),(.42,.12,.22),wh,(-15,0,0),.03)
        for q in range(8): cyl((-.15+(q%4)*.1,-.17,.1+(q//4)*.09),.03,.05,ye,(90,0,0))
    box((-1.42,.62,.89),(.3,.4,.03),cr,(0,0,12),.01); lathe((-1.45,.95,.88),[(0,0),(.09,0),(.09,.02),(.07,.1),(.02,.13),(0,.14)],gold)
    # cards on back wall right of shelf
    box((2.12,2.56,1.45),(.72,.05,.95),cork,bev=.02)
    for i,(a,b,r) in enumerate(((-.16,.24,6),(.16,.05,-7),(-.12,-.22,4))): box((2.12+a,2.52,1.45+b),(.28,.02,.26),[cr,wh,ye][i],(0,r,0),.006); sph((2.12+a,2.5,1.45+b+.1),.022,pk)
    # dollhouse on table
    hx,hy,hz=HO
    box((hx,hy,hz-.04),(1.5,1.0,.08),wd,bev=.03)
    for a in(-.62,.62):
        for b in(-.38,.38): between((hx+a,hy+b,hz-.06),(hx+a*1.05,hy+b*1.05,.03),.05,wd)
    box((hx,hy+.36,hz+.42),(1.2,.05,.84),wh,bev=.015); 
    for x in(-.6,.6): box((hx+x,hy,hz+.42),(.05,.74,.84),wh,bev=.015)
    box((hx,hy,hz+.02),(1.24,.76,.05),wd,bev=.015); box((hx,hy,hz+.84),(1.26,.78,.05),wh,bev=.015)
    for sg in(-1,1): box((hx+sg*.36,hy,hz+1.08),(.92,.86,.06),pk,(0,sg*36,0),.02)
    mesh([(-.6,0,0),(.6,0,0),(0,0,.44)],[(0,1,2)],wh,(hx,hy+.3,hz+.86),solid=.04,smooth=False); mesh([(-.6,0,0),(.6,0,0),(0,0,.44)],[(0,1,2)],wh,(hx,hy-.3,hz+.86),solid=.04,smooth=False); cyl((hx,hy-.34,hz+1.03),.09,.05,glow,(90,0,0))
    light('POINT',(hx,hy-.1,hz+.7),5,(1,.7,.35),.05); stool((hx-.34,hy+.05,hz+.05),.5); crate((hx+.05,hy-.12,hz+.05),.5); chest((hx+.36,hy+.12,hz+.05),.5)
    # rug, lamp
    cyl((.35,-.95,.045),.0001,.0001,lil) 
    between((-.3,.2,3.4),(-.3,.2,2.72),.012,dk) if False else None
    for p,e in(((-1.2,-.6,2.5),45),((.9,.9,2.6),38)): light('POINT',p,e,(1,.70,.38),.25)
HO=(.25,-.62,.50); SHX=-.05; SHZ=(.45,1.08,1.71); SHC=[SHX-1.45+i*.58 for i in range(6)]
GX,GY,CELL=-1.05,-1.18,.62   # floor grid origin (corner), 5 x 4
def cell(c,r): return (GX+(c+.5)*CELL,GY+(r+.5)*CELL,.045)
def gridfloor(z=.035,a=None,b=None,labels=True):
    a=a or cr; b=b or ye
    for c in range(5):
        for r in range(4): box((GX+(c+.5)*CELL,GY+(r+.5)*CELL,z),(CELL*.965,CELL*.965,.05),a if (c+r)%2 else b,bev=.015)
    if labels:
        for c in range(5): text((GX+(c+.5)*CELL,GY-.17,z+.03),str(c+1),.24,wh,(0,0,0),.006)
        for r in range(4): text((GX-.17,GY+(r+.5)*CELL,z+.03),'ABCD'[r],.24,wh,(0,0,0),.006)
def work(bare=False):
    slab()
    for i in range(17): box((0,-2.6+.16+i*.312,.0),(5.3,.304,.05),wd,bev=.012)
    box((0,2.68,H/2),(5.5,.16,H),wk,bev=.03); tunnelwall(-2.7,True); track(-3.0,-.35)
    box((0,2.58,.14),(5.3,.05,.24),wh,bev=.015); box((0,2.58,H-.06),(5.3,.08,.1),wd,bev=.02); box((-2.6,.6,.14),(.05,4.0,.24),wh,bev=.015); box((-2.6,0,H-.06),(.08,5.3,.1),wd,bev=.02)
    gridfloor(a=mat('ga',(.80,.62,.42),.7,bump=.1,scale=9),b=lil)
    # bench
    box((.85,2.12,.84),(3.0,.78,.1),wd,bev=.03)
    for a in(-.55,2.2): box((a,2.12,.41),(.12,.62,.8),wdd,bev=.03)
    # tool cabinet with colour buttons, left back
    box((-2.02,2.2,.62),(.86,.72,1.2),teal,bev=.04); box((-2.02,2.2,1.24),(.94,.8,.05),wd,bev=.02)
    box((-2.02,1.83,.95),(.72,.04,.3),cr,bev=.02)
    for q,m in enumerate((pk,ye,gr,bl,lil)): cyl((-2.02-.26+q*.13,1.80,.95),.045,.05,m,(90,0,0),bev=.012)
    for q in range(2): box((-2.02,1.83,.24+q*.33),(.72,.04,.28),cr,bev=.02); sph((-2.02,1.79,.24+q*.33),.035,gold)
    # board with tools; ticket; manual
    box((.95,2.57,1.95),(1.25,.05,.95),cork,bev=.02)
    for q in range(5): x=.5+q*.22; between((x,2.5,2.2),(x,2.5,2.0),.026,[pk,ye,gr,bl,orr][q]); between((x,2.5,2.0),(x,2.5,1.68),.017 if q%2 else .024,steel)
    with G((-.35,2.55,1.85),1,0): box((0,0,0),(.62,.04,.8),wh,(0,-3,0),.01); [box((0,-.025,.24-q*.13),(.42 if q else .3,.012,.03),grey if q else pk,(0,-3,0),0) for q in range(5)]; sph((0,-.04,.36),.03,pk)
    with G((2.1,2.55,1.8),1,0): 
        box((0,0,0),(.72,.04,.95),ye,(0,2,0),.01); box((0,-.02,.12),(.3,.02,.24),bl,(0,2,0),.03); box((0,-.02,.32),(.2,.02,.13),wh,(0,2,0),.03)
        for q in range(3): box((0,-.02,-.12-q*.1),(.5,.012,.03),wdd,(0,2,0),0)
    # music box
    with G((.35,2.05,.89),1.15,0):
        box((0,0,.13),(.62,.44,.26),pk,bev=.03); box((0,.2,.42),(.62,.05,.4),pk,(-12,0,0),.03); duck((.0,.15,.36),.38,-62)
        cyl((-.08,0,.27),.08,.34,gold,(0,90,0)); cyl((.2,0,.27),.1,.04,gold,(0,90,0),v=10)
    # lamp
    lathe((2.0,2.2,.89),[(0,0),(.13,0),(.13,.03),(.02,.05),(.02,.42),(0,.42)],dk); lathe((1.94,2.12,1.26),[(.04,.13),(.17,0),(.165,-.005),(0,.1)],ye); sph((1.94,2.1,1.25),.05,glow); light('POINT',(1.9,2.0,1.12),16,(1,.66,.32),.08)
    # packing box on bench right/front floor
    with G((2.42,.95,.04),1,90): packbox()
    with G((-.95,1.72,.03),1,8):
        box((0,0,.3),(.62,.03,.5),ye,(0,0,0),.02); box((0,.12,.28),(.6,.03,.5),wd,(12,0,0),.02); text((0,-.06,.40),'油漆',.2,wdd,(90,0,0)); text((0,-.06,.19),'未干',.2,wdd,(90,0,0))
    for (y,z,r,m) in((1.55,2.2,.2,gold),(1.86,2.4,.13,pk),(1.2,1.95,.14,bl)): cyl((-2.57,y,z),r,.06,m,(0,90,0),v=14,bev=.01); cyl((-2.53,y,z),r*.3,.05,wh,(0,90,0))
    box((-2.59,.1,1.5),(.05,1.0,.75),cr,bev=.02); text((-2.55,.1,1.62),'修理间',.2,pk,(90,0,90)); text((-2.55,.1,1.33),'坏了不丢',.15,wdd,(90,0,90))
    for p,e in(((-.2,.4,2.6),55),((1.6,-.6,2.5),30)): light('POINT',p,e,(1,.72,.40),.25)
def packbox(n=5,w=1.7,d=.42,h=.3):
    box((0,0,.03),(w,d,.05),cr,bev=.01)
    for s in(-1,1): box((0,s*d/2,h/2),(w,.03,h),wk,bev=.01); box((s*w/2,0,h/2),(.03,d,h),wk,bev=.01)
    for q in range(1,n): box((-w/2+q*w/n,0,h*.42),(.02,d,h*.8),wk,bev=.006)
if __name__=='__main__':
    which=sys.argv[1]
    s=begin(); film(); isolights()
    if which=='shop':
        shop(); isocam((.0,.1,.88),8.15,res(1800,1530)); 
        d=dict(basis=basis(),shelf=dict(x=SHC,y=2.3,z=SHZ),stop=[1.35,-1.9],exit=[3.0,-1.9],spots=dict(door=bbox((-2.5,-1.35,1.05),(.2,1.2,2.1)),shelf=bbox((SHX,2.3,1.3),(3.5,.4,2.0)),register=bbox((-1.45,.05,1.12),(.6,.6,.55)),cards=bbox((2.12,2.55,1.45),(.72,.05,.95)),house=bbox((HO[0],HO[1],1.05),(1.3,.9,1.3)),train=bbox((1.35,-1.9,.25),(1.3,.4,.5))),
            locks=[[-2.42,-1.35-.32+q*.32,.80] for q in range(3)])
        catcher(40,-.5); save('shop',d)
    if which=='work':
        work(); isocam((.0,.1,.88),8.15,res(1800,1530))
        d=dict(basis=basis(),grid=dict(x=GX,y=GY,c=CELL,z=.06),stop=[-1.15,-1.9],exit=[-3.0,-1.9],pack=dict(x=2.42,y=.95,w=1.7,z=.09),spots=dict(cabinet=bbox((-2.02,1.9,.75),(.86,.2,1.0)),ticket=bbox((-.35,2.55,1.85),(.62,.05,.8)),manual=bbox((2.1,2.55,1.8),(.72,.05,.95)),music=bbox((.35,2.05,1.2),(.75,.5,.7)),floor=bbox((GX+2.5*CELL,GY+2*CELL,.1),(5*CELL,4*CELL,.1)),pack=bbox((2.42,.95,.25),(.5,1.75,.5)),train=bbox((-1.15,-1.9,.25),(1.3,.4,.5))))
        catcher(40,-.5); save('work',d)
