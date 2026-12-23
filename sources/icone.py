# Dessine l'icône provisoire (à remplacer par le vrai logo : mêmes noms, mêmes tailles)
import math, os
from playwright.sync_api import sync_playwright
def svg(z, rayon=0, k=1):
    p=[];c=512
    for n,R in enumerate((392,474,556,638,720)):
        R*=k;m=round(2*math.pi*R/(86*k));f=max(0,1-n*.165)
        for i in range(m):
            a=(i+(n%2)/2)/m*2*math.pi-math.pi/2;x=c+R*math.cos(a);y=c+R*math.sin(a);r=(21-n*1.7)*k
            col=(255,round(214-150*(1-f)),round(200-164*(1-f)))
            p.append(f'<circle cx="{x:.1f}" cy="{y+4*k:.1f}" r="{r:.1f}" fill="#fff" opacity=".08"/><circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="#03191f"/><circle cx="{x:.1f}" cy="{y:.1f}" r="{r*.92:.1f}" fill="rgb{col}" opacity="{.18+.82*f:.2f}"/>')
    d=286*k
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{z}" height="{z}" viewBox="0 0 1024 1024"><defs>
<clipPath id="c"><rect width="1024" height="1024" rx="{rayon}"/></clipPath>
<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0d5566"/><stop offset="1" stop-color="#062b34"/></linearGradient>
<radialGradient id="h"><stop stop-color="#ff5a34" stop-opacity=".75"/><stop offset=".62" stop-color="#ff5a34" stop-opacity=".28"/><stop offset="1" stop-color="#ff5a34" stop-opacity="0"/></radialGradient>
<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#021419"/><stop offset="1" stop-color="#1a6476"/></linearGradient>
<radialGradient id="b" cx=".5" cy=".32" r=".7"><stop stop-color="#ff8064"/><stop offset=".48" stop-color="#f5391b"/><stop offset=".8" stop-color="#d1290b"/><stop offset="1" stop-color="#9c1702"/></radialGradient>
<radialGradient id="l" cx=".5" cy=".5" r=".5"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".6" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="q" cx=".5" cy=".5" r=".5"><stop stop-color="#ffb8a0" stop-opacity=".6"/><stop offset="1" stop-color="#ffb8a0" stop-opacity="0"/></radialGradient></defs>
<g clip-path="url(#c)"><rect width="1024" height="1024" fill="url(#f)"/><circle cx="{c}" cy="{c}" r="{520*k}" fill="url(#h)"/>{''.join(p)}
<circle cx="{c}" cy="{c}" r="{d+30*k}" fill="url(#p)"/><circle cx="{c}" cy="{c}" r="{d+30*k}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="{4*k}"/>
<circle cx="{c}" cy="{c}" r="{d}" fill="url(#b)"/><circle cx="{c}" cy="{c}" r="{d-2*k}" fill="none" stroke="#5a0800" stroke-opacity=".5" stroke-width="{5*k}"/>
<ellipse cx="{c}" cy="{c+d*.8}" rx="{d*.62}" ry="{d*.2}" fill="url(#q)"/><ellipse cx="{c-d*.14}" cy="{c-d*.62}" rx="{d*.56}" ry="{d*.29}" fill="url(#l)"/></g></svg>'''
if __name__=='__main__':
    D=os.path.normpath(os.environ.get('SORTIE',os.path.dirname(os.path.abspath(__file__))+'/..'))+'/icones/';os.makedirs(D,exist_ok=True)
    with sync_playwright() as p:
        b=p.chromium.launch()
        for n,z,r,k in (('icone-180',180,0,1),('icone-192',192,220,1),('icone-512',512,220,1),('icone-masque-512',512,0,.86)):
            g=b.new_page(viewport={'width':z,'height':z});g.set_content(f'<body style="margin:0;background:transparent">{svg(z,r,k)}');g.screenshot(path=D+n+'.png',omit_background=True);g.close()
        b.close()
