"""Rebuild official.json (AI Engineer Shanghai 2026) from the live site: the program page's prerendered timetable
(times, rooms, speaker slugs, abstracts) plus the site's speaker data (zh/en names, roles, bios, talk titles and
abstracts). The JS is parsed as data, never run.
Usage: build_official.py [--out official.json]   (keeps talk ids and t-codes from the previous file stable)"""
import html,json,os,re,subprocess,sys
HERE=os.path.dirname(os.path.abspath(__file__)); SITE='https://ai.engineer'
def get(u):
    r=subprocess.run(['curl','-s','-L','-m','40','-A','Mozilla/5.0 and.bot-build',u],capture_output=True,timeout=60)
    if r.returncode or not r.stdout: raise RuntimeError('fetch failed '+u)
    return r.stdout.decode('utf-8')

class Lit:
    """JS object/array literal -> Python (strings, numbers, !0/!1, void 0; identifiers become {'$ref': name})."""
    def __init__(s,t,i): s.t,s.i=t,i
    def ws(s):
        while s.t[s.i] in ' \n\t\r': s.i+=1
    def val(s):
        s.ws(); c=s.t[s.i]
        if c=='{': return s.obj()
        if c=='[': return s.arr()
        if c in '"\'`': return s.str()
        for k,v in (('!0',True),('!1',False),('void 0',None),('null',None)):
            if s.t.startswith(k,s.i): s.i+=len(k); return v
        m=re.compile(r'-?\d+(\.\d+)?').match(s.t,s.i)
        if m: s.i=m.end(); return float(m.group()) if '.' in m.group() else int(m.group())
        m=re.compile(r'[\w$.]+').match(s.t,s.i); s.i=m.end(); return {'$ref':m.group()}
    def str(s):
        q=s.t[s.i]; s.i+=1; out=[]
        while s.t[s.i]!=q:
            c=s.t[s.i]
            if c=='\\':
                n=s.t[s.i+1]
                if n=='x': out.append(chr(int(s.t[s.i+2:s.i+4],16))); s.i+=4; continue
                if n=='u':
                    if s.t[s.i+2]=='{': j=s.t.index('}',s.i); out.append(chr(int(s.t[s.i+3:j],16))); s.i=j+1; continue
                    out.append(chr(int(s.t[s.i+2:s.i+6],16))); s.i+=6; continue
                out.append({'n':'\n','t':'\t','r':'\r'}.get(n,n)); s.i+=2; continue
            out.append(c); s.i+=1
        s.i+=1; return ''.join(out)
    def obj(s):
        s.i+=1; o={}
        while True:
            s.ws()
            if s.t[s.i]=='}': s.i+=1; return o
            if s.t[s.i] in '"\'': k=s.str()
            else: m=re.compile(r'[\w$]+').match(s.t,s.i); k=m.group(); s.i=m.end()
            s.ws()
            if s.t[s.i]==':': s.i+=1; o[k]=s.val()
            else: o[k]={'$ref':k}
            s.ws()
            if s.t[s.i]==',': s.i+=1
    def arr(s):
        s.i+=1; a=[]
        while True:
            s.ws()
            if s.t[s.i]==']': s.i+=1; return a
            a.append(s.val()); s.ws()
            if s.t[s.i]==',': s.i+=1
def lit(t,i): return Lit(t,i).val()
def var(seg,name):
    m=re.search(r'[ ,;{]'+re.escape(name)+r'=(?=[\[{])',seg); return lit(seg,m.end())

def txt(x): return html.unescape(re.sub(r'<[^>]+>','',x.replace('<!-- -->',''))).strip()
handle=lambda slug: slug.replace('-','')

def main(out):
    page=get(SITE+'/shanghai/2026/program')
    chunk=next(c for c in re.findall(r'/_next/static/chunks/[^"]+\.js',page) if 'chunks/2815-' in c or 'speakers' in c)
    js=get(SITE+chunk)
    # speakers: the array of {slug, name, role, company, ...}
    sp=lit(js,re.search(r'\[\{slug:"',js).start())
    data=js[js.index('75479:(e,n,a)=>{'):]
    community=var(data,'c'); vc=var(data,'u'); opening=var(data,'d'); side=var(data,'h'); labels=var(data,'g')
    overview=var(data,'l'); updated=var(data,'s')
    sched=js[js.index('77200:(e,n,a)=>{'):][:20000]
    gnames={**var(sched,'l'),**var(sched,'d')}
    rapid={(a,b,c):g for f,a,b,c,g in re.findall(r'\b([or])\("(\d\d:\d\d)","(\d\d:\d\d)","([\w-]+)",(?:[\w.]+\.)?"?(\w+)"?\)',sched)}
    rapid_meta={'o':var(data,'o'),'r':var(data,'r')}
    kind_of={a+'|'+b+'|'+c:f for f,a,b,c,g in re.findall(r'\b([or])\("(\d\d:\d\d)","(\d\d:\d\d)","([\w-]+)",(?:[\w.]+\.)?"?(\w+)"?\)',sched)}
    by_slug={x['slug']:x for x in sp}

    rooms={'main':{'en':'Main stage','cn':'主会场'},'applications':{'en':'AI applications breakout','cn':'AI应用分会场'}}
    rows=[]; day=None; room=None
    tok=re.compile(r'<section id="day-(\d{4}-\d\d-\d\d)"|<section class="sh-program-lane[^"]*"(?: data-stage="(\w+)")?[^>]*aria-label="([^"]+)"|<li ([^>]*class="sh-schedule-row[^"]*"[^>]*)>(.*?)</li>(?=<li|</ol>)',re.S)
    for m in tok.finditer(page):
        if m.group(1): day=m.group(1); continue
        if m.group(3): room=m.group(2) or ('main' if 'Main' in m.group(3) else 'applications'); continue
        a=dict(re.findall(r'([\w-]+)="([^"]*)"',m.group(4))); body=m.group(5)
        t=re.search(r'<time>(\d\d:\d\d)</time><span>(\d\d:\d\d)</span>',body)
        h3=re.search(r'<h3>(.*?)</h3>',body,re.S); ab=re.search(r'<details class="sh-schedule-abstract"><summary>.*?</summary>(.*?)</details>',body,re.S)
        rows.append(dict(day=day,room=room,start=t.group(1),end=t.group(2),kind=a.get('data-slot-kind'),slug=a.get('data-speaker'),
                         title_en=txt(h3.group(1)) if h3 else '',abstract_en=txt(ab.group(1)) if ab else ''))

    prev={}
    try:
        for x in json.load(open(out)).get('sessions',[]): prev[x['id']]=x.get('code')
    except Exception: pass
    sessions=[]
    for r in rows:
        d=r['day']; dn='d1' if d.endswith('05') else 'd2'; k=r['kind']; slug=r['slug']
        iso=lambda hm: f"{d}T{hm}:00+08:00"
        base=dict(day=d,room=r['room'],room_name=rooms[r['room']],start=iso(r['start']),end=iso(r['end']))
        if k in ('break','lunch','welcome','closing'):
            title={'en':r['title_en'],'cn':(labels.get(k) or {}).get('cn') or r['title_en']}
            if k=='closing': title['cn']={'Day 1 close':'首日结束','Breakout close':'专场结束','Closing ceremony':'闭幕式'}.get(r['title_en'],title['cn'])
            sessions.append(dict(id=f"aiesh26-{dn}-{r['room'][:4]}-{r['start'].replace(':','')}-{k}",kind=k,title=title,**base)); continue
        if k=='remote':
            sessions.append(dict(id='aiesh26-swyx-opening',kind='video',title=opening['title'],abstract=opening['description'],
                                 speakers=[{'name':'Shawn “swyx” Wang','handle':'swyx','role':'video message'}],**base)); continue
        if k=='panel':
            p=community if d.endswith('05') else vc
            ppl=[{'name':g['name'],'company':g['company'],'role':'panelist','slug':g['id']} for g in p['guests']] if d.endswith('05') else \
                [{'name':by_slug[g]['name'],'company':by_slug[g]['company'],'role':'panelist','slug':g} for g in p['guests']]
            mod=p['moderator']
            if isinstance(mod,str): ppl.append({'name':by_slug[mod]['name'],'company':by_slug[mod]['company'],'role':'moderator','slug':mod})
            else: ppl.append({'name':mod['name'],'company':mod['company'],'role':'moderator','slug':'yuzheng-sun'})
            for x in ppl: x['handle']=handle(x.pop('slug'))
            sessions.append(dict(id='aiesh26-community-panel' if d.endswith('05') else 'aiesh26-vc-panel',kind='panel',title=p['title'],
                                 abstract=p['description'],speakers=ppl,**base)); continue
        x=by_slug[slug]
        g=rapid.get((r['start'],r['end'],slug)); f=kind_of.get(f"{r['start']}|{r['end']}|{slug}")
        series=None
        if g:
            gm=gnames.get(g) or {}; meta=rapid_meta.get(f) or {}
            series={'en':f"{(meta.get('series') or {}).get('en','')} · {gm.get('en','')}".strip(' ·'),'cn':f"{(meta.get('series') or {}).get('cn','')} · {gm.get('cn','')}".strip(' ·')}
        names=x['name']; ppl=[]
        if slug=='david-li-alex-triplett':
            # one slot, two people: the site's own names split at its separators ("David Li & Alex Triplett", "李正楠、Alex Triplett")
            en_,cn_=re.split(r'\s*&\s*',names['en']),re.split(r'、',names['cn'])
            ppl=[{'name':{'en':e,'cn':c},'company':x['company'],'role':'speaker','handle':re.sub(r'[^a-z]','',e.lower())} for e,c in zip(en_,cn_)]
        else: ppl=[{'name':names,'company':x['company'],'role':'speaker','handle':handle(slug)}]
        # no title yet: the site's own placeholder (its program component), in both languages
        st=x.get('sessionTitle') or {'en':'Talk to be announced','cn':'讲题待公布'}
        sessions.append(dict(id=f'aiesh26-{slug}',kind='talk',title={'en':r['title_en'] or st['en'],'cn':st.get('cn') or r['title_en']},
                             abstract={'en':r['abstract_en'] or (x.get('sessionAbstract') or {}).get('en',''),'cn':(x.get('sessionAbstract') or {}).get('cn','')},
                             status='tba' if not x.get('sessionTitle') else 'proposed' if x.get('sessionKind')=='proposed' else 'confirmed',series=series,speakers=ppl,**base))
    # t-codes: the ones the previous file had, new sessions numbered after them (time order, main stage first)
    used={c for c in prev.values() if c}; n=max([int(c[1:]) for c in used] or [0])
    for x in sorted(sessions,key=lambda x:(x['start'],x['room']!='main')):
        if x['kind'] in ('break','lunch','welcome','closing'): continue
        x['code']=prev.get(x['id']) or None
        if not x['code']: n+=1; x['code']=f't{n:02d}'
    sessions.sort(key=lambda x:(x['day'],x['room']!='main',x['start']))
    for x in sessions:
        if x.get('series') is None: x.pop('series',None)

    speakers=[]
    for x in sp:
        speakers.append({**{k:x.get(k) for k in ('slug','name','role','company','tags','bio','links')},'handle':handle(x['slug']),
                         'headshot':SITE+x['headshot'] if x.get('headshot') else None,
                         'sessions':[s['id'] for s in sessions if any(p['handle']==handle(x['slug']) for p in s.get('speakers',[]))]})
    for g in community['guests']:
        speakers.append({'slug':g['id'],'name':g['name'],'role':g['role'],'company':g['company'],'handle':handle(g['id']),'panelist_only':True,
                         'sessions':['aiesh26-community-panel']})
    old={}
    try: old=json.load(open(out))
    except Exception: pass
    ev=old.get('event',{})
    ev.update({'updated':updated,'rooms':rooms,'timezone':'Asia/Shanghai (UTC+8)',
               'program_pdf':{'cn':SITE+'/shanghai/AIE-Shanghai-2026-Program-ZH.pdf','en':SITE+'/shanghai/AIE-Shanghai-2026-Program-EN.pdf'},
               'sources':[SITE+'/shanghai/2026/program',SITE+chunk]})
    res={'event':ev,'days':overview,'sessions':sessions,'speakers':speakers,'organizers':old.get('organizers',[]),
         'organizer_note':old.get('organizer_note'),'side_events':[side]}
    tmp=out+'.tmp'; json.dump(res,open(tmp,'w'),ensure_ascii=False,indent=1); os.replace(tmp,out)
    talks=[s for s in sessions if s['kind'] not in ('break','lunch','welcome','closing')]
    print(json.dumps({'sessions':len(sessions),'talks':len(talks),'speakers':len(speakers),'updated':updated},ensure_ascii=False))

if __name__=='__main__':
    a=sys.argv[1:]
    # the site's JS changed shape (or came back cut): one line and a non-zero exit; official.json is written only at
    # the end, so it stays as it was (11-23, security audit 4.6)
    try: main(a[a.index('--out')+1] if '--out' in a else os.path.join(HERE,'official.json'))
    except (IndexError,AttributeError,ValueError,KeyError,TypeError,StopIteration) as e:
        sys.exit('build_official: the site did not parse (%s: %s); official.json unchanged'%(type(e).__name__,e))
