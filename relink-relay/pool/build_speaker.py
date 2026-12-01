"""Build event speakers' bots: ingest into the event's node (not NeurIPS), catalogue, voice, character, avatar, node layer.
Usage: build_speaker.py [--node aie-2026] [--dir agents_aie] [--official aie_shanghai_2026/official.json] [--role speaker] handle ...
       build_speaker.py --photo handle ...   (avatar only)
Talks for the node layer come from the official file (Shanghai) or archive_aiewf2026/archive.json (World's Fair)."""
import json,os,subprocess,sys,time,io,urllib.request
K=open(os.path.expanduser('~/.config/relink/ops_key')).read().strip(); B='https://relink-relay.luckily-app.workers.dev'
# the key reaches curl from a 0600 file (-H @file), never on its command line (ps, timeouts' messages; 11-23, audit 3.4)
def _key_header(k):
    import tempfile, atexit
    fd, p = tempfile.mkstemp(prefix="rk-")
    os.write(fd, f"x-relay-key: {k}\n".encode()); os.close(fd)
    atexit.register(lambda: os.path.exists(p) and os.unlink(p))
    return p
_KH = _key_header(K)
POOL='/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/'
def call(method,path,raw=None,ctype='application/json',timeout=900):
    a=['curl','-s','-m',str(timeout),'-X',method,'-H','@'+_KH,'-H',f'content-type: {ctype}',B+path]
    if raw is not None: a+=['--data-binary','@-']
    r=subprocess.run(a,input=raw,capture_output=True,timeout=timeout+30); return r.stdout.decode('utf-8','replace')
def fetch(url):
    # curl: Python's own TLS store fails on this Mac (CERTIFICATE_VERIFY_FAILED)
    r=subprocess.run(['curl','-s','-L','-m','30','-A','Mozilla/5.0 and.bot-build',url],capture_output=True,timeout=40)
    if r.returncode or not r.stdout: raise RuntimeError('fetch failed')
    return r.stdout
def photo(h,d,first=None):
    from PIL import Image
    links=d.get('links') or {}; cands=[first] if first else []
    gh=links.get('github') or ''
    if 'github.com/' in gh: cands.append('https://github.com/'+gh.rstrip('/').split('github.com/')[1].split('/')[0]+'.png?size=460')
    x=links.get('x') or ''
    if 'x.com/' in x or 'twitter.com/' in x:
        u=x.rstrip('/').split('/')[-1]
        try:
            j=json.loads(fetch(f'https://api.fxtwitter.com/{u}')); av=(j.get('user') or {}).get('avatar_url')
            if av: cands.append(av.replace('_normal','_400x400'))
        except Exception as e: pass
    for c in cands:
        try:
            im=Image.open(io.BytesIO(fetch(c))).convert('RGB'); w,hh=im.size; s=min(w,hh)
            im=im.crop(((w-s)//2,(hh-s)//2,(w-s)//2+s,(hh-s)//2+s))
            b1=io.BytesIO(); im.resize((460,460)).save(b1,'JPEG',quality=88)
            b2=io.BytesIO(); im.resize((120,120)).save(b2,'JPEG',quality=88)
            r1=call('POST',f'/admin/avatar/{h}',b2.getvalue(),'image/jpeg'); r2=call('POST',f'/admin/photo/{h}',b1.getvalue(),'image/jpeg')
            return c.split('?')[0][:60]
        except Exception as e: continue
    return None
OPT={'node':'aie-2026','dir':'agents_aie','official':None,'role':'speaker'}
def build(h,talk):
    d=json.load(open(POOL+f"{OPT['dir']}/{h}.json")); t0=time.time(); out={'h':h}
    out['ingest']=json.loads(call('PUT',f"/admin/agent/{h}?node={OPT['node']}&role={OPT['role']}",json.dumps(d,ensure_ascii=False).encode())).get('chunks')
    c=call('POST',f'/admin/catalog/{h}')
    try: out['catalog']=len(json.loads(c).get('items',[]))
    except Exception: out['catalog']=c[:80]
    try: out['voice']=bool(json.loads(call('POST',f'/admin/style/{h}')).get('card'))
    except Exception: out['voice']='err'
    for r in ('pcard','personal','generic'): call('POST',f'/admin/{r}/{h}')
    if talk:
        lay={h:{'focus':talk['title'] if talk['title'].startswith(('organizer','speaker (')) else f"talk: {talk['title']}",'presence':', '.join(x for x in [talk.get('date'),talk.get('track')] if x)}}
        call('PUT',f"/admin/node/{OPT['node']}/layers",json.dumps(lay).encode())
    out['photo']=photo(h,d,(talk or {}).get('headshot')); out['s']=int(time.time()-t0)
    return out
def photo_only(h):
    return {'h':h,'photo':photo(h,json.load(open(POOL+f"{OPT['dir']}/{h}.json")))}
if __name__=='__main__':
    args=sys.argv[1:]
    while args and args[0].startswith('--') and args[0]!='--photo':
        OPT[args[0][2:]]=args[1]; args=args[2:]
    if args and args[0]=='--photo':
        for h in args[1:]: print(json.dumps(photo_only(h)),flush=True)
        raise SystemExit
    import re,unicodedata
    key=lambda n: re.sub(r'[^a-z]','',unicodedata.normalize('NFKD',n).encode('ascii','ignore').decode().lower())
    talk_of={}
    if OPT['official']:
        o=json.load(open(POOL+OPT['official']))
        for x in o.get('speakers',[]):
            talk_of[key(x['slug'])]={'title':(x.get('sessionTitle') or {}).get('en') or 'speaker (session title not yet published)','track':', '.join(t['en'] for t in x.get('tags',[])[:3]),'date':None,'headshot':'https://ai.engineer'+x['headshot'] if x.get('headshot') else None}
        for x in o.get('organizers',[]): talk_of[key(x['slug'])]={'title':f"organizer: {x['role']['en']}",'track':None,'date':None}
    else:
        for t in json.load(open(POOL+'archive_aiewf2026/archive.json'))['talks']: talk_of[key(t['speakers'][0]['name'])]=t
    import concurrent.futures as cf
    with cf.ThreadPoolExecutor(3) as ex:
        for r in ex.map(lambda h: build(h,talk_of.get(h)), args): print(json.dumps(r,ensure_ascii=False),flush=True)
