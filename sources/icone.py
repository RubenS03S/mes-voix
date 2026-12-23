# Dessine l'icône provisoire (à remplacer par le vrai logo : mêmes noms, mêmes tailles)
import math, os
from playwright.sync_api import sync_playwright
LOGO='#2d5ed8 #4957d2 #5c50cb #6c48c3 #7940b9 #994ea9 #be5786 #da6457 #ee7420 #d68100 #b29000 #849c13 #4ea336'.split()
def lire(h): return [int(h[i:i+2],16) for i in (1,3,5)]
def teinte(f):
    f=max(0,min(1,f))*(len(LOGO)-1);i=min(len(LOGO)-2,int(f));a,b=lire(LOGO[i]),lire(LOGO[i+1]);return 'rgb(%d,%d,%d)'%tuple(round(u+(v-u)*(f-i)) for u,v in zip(a,b))
def svg(z, rayon=0, k=1):
    c=512;R=398*k;ep=62*k;trou=.17;n=150;a0=math.pi/2+trou;L=2*math.pi-2*trou
    pt=lambda a,r:(c+r*math.cos(a),c+r*math.sin(a))
    arcs=''.join('<path d="M%.2f %.2fA%.2f %.2f 0 0 1 %.2f %.2f" stroke="%s"/>'%(*pt(a0+L*i/n-(.02 if i else 0),R),R,R,*pt(a0+L*(i+1)/n,R),teinte((i+.5)/n)) for i in range(n))
    bouts=''.join('<circle cx="%.2f" cy="%.2f" r="%.2f" fill="%s"/>'%(*pt(a,R),ep/2,t) for a,t in ((a0,LOGO[0]),(a0+L,LOGO[-1])))
    d=318*k;m=15.6*k
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{z}" height="{z}" viewBox="0 0 1024 1024"><defs>
<clipPath id="c"><rect width="1024" height="1024" rx="{rayon}"/></clipPath>
<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#e9eef8"/></linearGradient>
<radialGradient id="b" cx=".52" cy=".3" r=".72"><stop stop-color="#5d9bff"/><stop offset=".42" stop-color="#2f6be8"/><stop offset=".76" stop-color="#2149b8"/><stop offset="1" stop-color="#14307e"/></radialGradient>
<radialGradient id="l"><stop stop-color="#fff" stop-opacity=".9"/><stop offset=".6" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="o" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="{16*k}" stdDeviation="{14*k}" flood-color="#0f1d3a" flood-opacity=".32"/></filter></defs>
<g clip-path="url(#c)"><rect width="1024" height="1024" fill="url(#f)"/>
<g fill="none" stroke-width="{ep}">{arcs}</g>{bouts}
<circle cx="{c}" cy="{c}" r="{d}" fill="url(#b)" filter="url(#o)"/><ellipse cx="{c-d*.1}" cy="{c-d*.7}" rx="{d*.5}" ry="{d*.22}" fill="url(#l)"/>
<g transform="translate({c-12*m} {c-12*m}) scale({m})"><rect x="9" y="3.2" width="6" height="11" rx="3" fill="#fff"/><path d="M5.6 11.6a6.4 6.4 0 0 0 12.8 0M12 18v2.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>
</g></svg>'''
if __name__=='__main__':
    D=os.path.normpath(os.environ.get('SORTIE',os.path.dirname(os.path.abspath(__file__))+'/..'))+'/icones/';os.makedirs(D,exist_ok=True)
    with sync_playwright() as p:
        b=p.chromium.launch()
        for n,z,r,k in (('icone-180',180,0,1),('icone-192',192,220,1),('icone-512',512,220,1),('icone-masque-512',512,0,.84)):
            g=b.new_page(viewport={'width':z,'height':z});g.set_content(f'<body style="margin:0;background:transparent">{svg(z,r,k)}');g.screenshot(path=D+n+'.png',omit_background=True);g.close()
        b.close()
