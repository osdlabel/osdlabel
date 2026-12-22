# Usage: aggregate.py <results.json>...  WebGL/canvas frame-time ratios (geometric means), slow frames, overlay cost.
import json,math,statistics as st,sys
g=lambda L: round(math.exp(st.mean(L)),2)
for n in sys.argv[1:]:
    d=json.load(open(n)); P={}
    for r in d['runs']:
        for p in r['phases']: P[(r['rep'],r['cells'],r['overlay'],p['gesture'],p['cold'],r['drawer'])]=p
    print('##',n,len(d['runs']),'runs, errors',d['errors'],d['meta']['browser']['renderer'],'load',round(d['meta']['host']['loadAtStart'],2))
    pair=lambda k: k[:5]+('canvas',) in P and k[:5]+('webgl',) in P  # a failed run leaves its pair out
    cells=sorted({k[1] for k in P})
    for cold in (False,True):
        for c in (*cells,None):
            K=[k for k in P if k[4]==cold and k[5]=='webgl' and c in (None,k[1]) and pair(k)]
            if not K: continue
            f=lambda m,K=K:g([math.log(P[k][m]/P[k[:5]+('canvas',)][m]) for k in K])
            s={w:[sum(P[k[:5]+(w,)][m] for k in K) for m in('over16_7','over33','frames')] for w in('canvas','webgl')}
            med={w:round(st.median(P[k[:5]+(w,)]['frameMedian'] for k in K),2) for w in('canvas','webgl')}
            print('loading' if cold else 'cached ',c or 'all','median',f('frameMedian'),'p95',f('frameP95'),s,'typical ms',med)
    for w in('canvas','webgl','both'): print('overlay on/off',w,{c:g([math.log(p['frameMedian']/P[k[:2]+(False,)+k[3:]]['frameMedian']) for k,p in P.items() if k[2] and not k[4] and k[1]==c and w in(k[5],'both') and k[:2]+(False,)+k[3:] in P] or [0]) for c in cells})
