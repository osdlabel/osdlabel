# Usage: caching-table.py <results.json>...  Object cache on against off: mean, median and p95 frame ms, ratio (range), and frames over 16.7 / over 33 / all.
import json,sys,math,statistics as st
G=['pan-fast','pan-slow','zoom','pan-deep','pan-magnified']
gm=lambda L:math.exp(st.mean(map(math.log,L)))
for f in sys.argv[1:]:
    d=json.load(open(f)); ms=d['meta']['options'].get('duration',2000); ms=float(ms); P={}
    for r in d['runs']:
        for p in r['phases']:
            if p['cold']: continue
            p['mean']=ms/p['frames']; P[(r['annotations'],r['polygonPoints'],r['objectCaching'] if r['overlay'] else 'none',p['gesture'],r['rep'])]=p
    print('##',f,'tiles loaded in timed passes:',sum(p['tilesLoaded'] for p in P.values()))
    for a,q in sorted({k[:2] for k in P},key=str):
        for g in G:
            R=sorted({k[4] for k in P if k[:2]==(a,q)}); row=[]
            if (a,q,'on',g,R[0]) not in P:
                print('no overlay',g,'mean',round(st.mean(P[k]['mean'] for k in P if k[:2]==(a,q) and k[3]==g),2)); continue
            for m in('mean','frameMedian','frameP95'):
                v={c:st.median(P[(a,q,c,g,r)][m] for r in R) for c in('on','off')}
                L=[P[(a,q,'off',g,r)][m]/P[(a,q,'on',g,r)][m] for r in R]
                row.append(f"{m} {v['on']:.2f}->{v['off']:.2f} x{gm(L):.2f} ({min(L):.2f}-{max(L):.2f})")
            o={c:[sum(P[(a,q,c,g,r)][m] for r in R) for m in('over16_7','over33','frames')] for c in('on','off')}
            print(a,q or '',g,'|',' | '.join(row),'| slow',o['on'],o['off'])
