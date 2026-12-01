"""Load official.json into the relay: the structured agenda (POST /admin/talks, push off, embeddings on), the event's
archive (PUT /admin/archive, one file per slot with its people, abstract and link) and each speaker's node layer
(what they give, when, where). Usage: load_agenda.py [--node aie-shanghai-2026] [--dry]"""
import json,os,subprocess,sys
HERE=os.path.dirname(os.path.abspath(__file__))
K=open(os.path.expanduser('~/.config/relink/ops_key')).read().strip(); B='https://relink-relay.luckily-app.workers.dev'
# the key reaches curl from a 0600 file (-H @file), never on its command line (ps, timeouts' messages; 11-23, audit 3.4)
def _key_header(k):
    import tempfile, atexit
    fd, p = tempfile.mkstemp(prefix="rk-")
    os.write(fd, f"x-relay-key: {k}\n".encode()); os.close(fd)
    atexit.register(lambda: os.path.exists(p) and os.unlink(p))
    return p
_KH = _key_header(K)
def call(method,path,body=None):
    a=['curl','-s','-m','600','-X',method,'-H','@'+_KH,'-H','content-type: application/json',B+path]
    if body is not None: a+=['--data-binary','@-']
    r=subprocess.run(a,input=json.dumps(body,ensure_ascii=False).encode() if body is not None else None,capture_output=True,timeout=660)
    return r.stdout.decode('utf-8','replace')
SVC={'break','lunch','welcome','closing'}

def main(node,dry):
    o=json.load(open(os.path.join(HERE,'official.json'))); sp={s['handle']:s for s in o['speakers']}
    links=lambda h: [l['url'] for l in (sp.get(h,{}).get('links') or [])]
    talks=[]
    for s in o['sessions']:
        ppl=[{**p,'links':links(p['handle'])} for p in s.get('speakers',[])]
        talks.append({'id':s['id'],'code':s.get('code'),'kind':s['kind'],'day':s['day'],'room_id':s['room'],'room':s['room_name']['cn'],
                      'title':s['title']['cn'] or s['title']['en'],'title_en':s['title']['en'],'status':s.get('status','confirmed'),
                      'series':(s.get('series') or {}).get('cn'),'start':s['start'],'end':s['end'],
                      'speaker':'、'.join(p['name']['cn'] if isinstance(p['name'],dict) else p['name'] for p in ppl),
                      'speakers':ppl,'abstract':s.get('abstract') or None,'summary':((s.get('abstract') or {}).get('cn') or '')[:300],'push':False})
    ev=o['event']
    files=[]
    for s in o['sessions']:
        if s['kind'] in SVC: continue
        a=s.get('abstract') or {}
        who=[{'name':f"{p['name']['cn']} ({p['name']['en']})" if isinstance(p['name'],dict) and p['name']['cn']!=p['name']['en'] else (p['name']['en'] if isinstance(p['name'],dict) else p['name']),
              'affiliation':(p.get('company') or {}).get('en','') + (f", {p['role']}" if p.get('role') not in (None,'speaker') else '')} for p in s.get('speakers',[])]
        slug=s['id'].replace('aiesh26-','')
        url=f"https://ai.engineer/shanghai/2026/speakers/{slug}" if s['kind']=='talk' else ev['url']+'/program'
        files.append({'id':s['id'],'title':f"[{s['code']}] {s['title']['cn']} / {s['title']['en']}",'date':f"{s['start'][:10]} {s['start'][11:16]}-{s['end'][11:16]}",
                      'track':s['room_name']['cn'],'kind':s['kind'],'url':url,'speakers':who,
                      'abstract':'\n\n'.join(x for x in [a.get('cn'),a.get('en')] if x),'transcript':''})
    event={'name':ev['name'],'dates':ev['dates'],'venue':ev['venue'],'url':ev['url'],
           'tracks':[ev['rooms'][r]['cn']+' / '+ev['rooms'][r]['en'] for r in ('main','applications')],
           'about':ev['about'].split(' Program preview')[0]+f" Program as of the site's {ev['updated']['en']}: 11/5 main stage 09:30-17:50 and AI applications breakout 13:45-16:50; 11/6 main stage 10:00-17:50 (Shanghai time). Full program PDF: {ev['program_pdf']['cn']}"}
    layers={}
    for s in o['sessions']:
        if s['kind'] in SVC: continue
        for p in s.get('speakers',[]):
            role='' if p.get('role') in (None,'speaker') else f" ({p['role']})"
            layers.setdefault(p['handle'],[]).append((f"{s['code']} {s['title']['cn']} / {s['title']['en']}{role}",f"{s['start'][5:10].replace('-','/')} {s['start'][11:16]}-{s['end'][11:16]} {s['room_name']['cn']}"))
    lay={h:{'focus':'talk: '+' | '.join(f for f,_ in v),'presence':' | '.join(p for _,p in v)} for h,v in layers.items()}
    print(json.dumps({'talks':len(talks),'files':len(files),'layers':len(lay)}))
    if dry: return
    print('talks', call('POST',f'/admin/talks/{node}',{'talks':talks}))
    print('archive', call('PUT',f'/admin/archive/{node}',{'event':event,'talks':files,'open':'*'})[:300])
    # which speakers have bots: the node's members
    nd=json.loads(call('GET',f'/admin/node/{node}'))
    have={m['handle'] for m in nd.get('members',[])}
    bots=[{'name':(sp[h]['name']['cn'] if sp[h]['name']['cn']!=sp[h]['name']['en'] else sp[h]['name']['en']),'handle':h,'talk':' | '.join(f for f,_ in layers.get(h,[]))} for h in sp if h in have]
    print('speakers', call('POST',f'/admin/archive/{node}/speakers',{'speakers':bots}))
    print('layers', call('PUT',f'/admin/node/{node}/layers',{h:v for h,v in lay.items() if h in have})[:200])

if __name__=='__main__':
    a=sys.argv[1:]
    main(a[a.index('--node')+1] if '--node' in a else 'aie-shanghai-2026','--dry' in a)
