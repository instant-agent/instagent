"""Each speaker's and organizer's own link (11-01): aie.and.bot/s/<code> for a speaker, aie.and.bot/o/<code> for an
organizer. One code per person, kept in KV code:<CODE> = {node, role, handle? | prep?}; a code already made is reused,
so running this again prints the same links.

Prepared context is not a bot: a speaker without a bot gets a standby record (KV prep:<handle>, from the official
programme plus ../prep_aie_sh/<handle>.json or ../agents_aie_sh/<handle>.json when researched), shown to them when they
open their link; their bot is made only once they save and confirm. A speaker whose bot already exists (a node member)
gets a code naming that bot, which their review builds onto.

--named-organizers h,h / --extra-speakers h,h: people whose standby record is prep:<h> (see --retire-bots).
--retire-bots h,h: copy each bot's material into prep:<h>, then remove the bot and its node membership (asks first).
After an interruption, check the reported handle and retry --retire-bots with outstanding handles only.
Each attempt requires a fresh copy from the live bot. If the bot cannot be read, its prior standby record is kept.
Usage: role_codes.py [--node aie-shanghai-2026] [--organizers N] [--named-organizers h,h] [--extra-speakers h,h]
                     [--retire-bots h,h] [--dry]        (writes role_codes.json beside this file)"""
import json,os,re,secrets,subprocess,sys
HERE=os.path.dirname(os.path.abspath(__file__)); POOL=os.path.dirname(HERE)
B='https://relink-relay.luckily-app.workers.dev'
CHARS='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
def key(): return open(os.path.expanduser('~/.config/relink/ops_key')).read().strip()
# the key reaches curl from a 0600 file (-H @file), never on its command line (ps, timeouts' messages; 11-23, audit 3.4)
def _key_header(k):
    import tempfile, atexit
    fd, p = tempfile.mkstemp(prefix="rk-")
    os.write(fd, f"x-relay-key: {k}\n".encode()); os.close(fd)
    atexit.register(lambda: os.path.exists(p) and os.unlink(p))
    return p
_KHP = []
def _kh():
    if not _KHP: _KHP.append(_key_header(key()))
    return _KHP[0]
# a reply counts only when curl exited 0, the status (-w, the last line) is 2xx and the body is JSON without an error
# (11-25, PR #74: --retire-bots deleted a bot whatever the copy and the membership removal had answered)
def call(method,path,body=None,*,allow_missing_prep=False):
    operation=f'{method} /admin/code' if path.startswith('/admin/code/') else f'{method} {path}'
    a=['curl','-q','-s','-m','60','-w','\n%{http_code}','-X',method,'-H','@'+_kh(),'-H','content-type: application/json',B+path]
    if body is not None: a+=['--data-binary','@-']
    try:
        r=subprocess.run(a,input=json.dumps(body,ensure_ascii=False).encode() if body is not None else None,capture_output=True,timeout=90)
    except (OSError,subprocess.TimeoutExpired):
        raise SystemExit(f'{operation}: transport failed') from None
    if r.returncode:
        raise SystemExit(f'{operation}: curl exited {r.returncode}')
    raw,_,status=r.stdout.rpartition(b'\n')
    if not re.fullmatch(b'2[0-9]{2}',status):
        raise SystemExit(f'{operation}: HTTP {status.decode() if status.isdigit() else "unknown"}')
    try:
        reply=json.loads(raw)
    except (UnicodeError,ValueError):
        raise SystemExit(f'{operation}: invalid JSON') from None
    if allow_missing_prep and reply=={'error':'not_found'}:
        return None
    if not isinstance(reply,dict) or 'error' in reply or ('ok' in reply and reply['ok'] is not True):
        raise SystemExit(f'{operation}: unexpected relay reply')
    return reply

def has_backup(h):
    prep=call('GET',f'/admin/prep/{h}',allow_missing_prep=True)
    if prep is None: return False
    if not isinstance(prep.get('name'),str) or not prep['name'] or type(prep.get('from_bot',False)) is not bool:
        raise SystemExit(f'{h}: unrecognized standby record')
    return prep.get('from_bot',False)
def code(prefix): return prefix+''.join(secrets.choice(CHARS) for _ in range(7))

def first_session(o,s):
    ses={x['id']:x for x in o['sessions']}
    for sid in s.get('sessions') or []:
        if sid in ses: return ses[sid]
    return {}

def when(x,lang='cn'):
    """the talk's day, time and room, as the node layer writes it: 11/05 10:00-10:30 Main stage"""
    if not x.get('start'): return ''
    d=x['start'][5:10].replace('-','/'); a=x['start'][11:16]; b=(x.get('end') or '')[11:16]
    rn=x.get('room_name') or {}; room=rn.get(lang) or rn.get('cn') or rn.get('en') or ''
    return f"{d} {a}{'-'+b if b else ''} {room}".strip()

def prep_record(o,s):
    """the standby record for one official speaker: the programme's data, plus the research file when there is one"""
    h=s['handle']; r={}
    for d in ('prep_aie_sh','agents_aie_sh'):
        p=os.path.join(POOL,d,h+'.json')
        if os.path.exists(p): r=json.load(open(p)); break
    nm=s.get('name') or {}; en,cn=nm.get('en') or '',nm.get('cn') or ''
    title=', '.join(x for x in ((s.get('role') or {}).get('en'),(s.get('company') or {}).get('en')) if x)
    links={}
    off=s.get('links')
    if isinstance(off,dict): links.update({k:v for k,v in off.items() if isinstance(v,str) and v.startswith('http')})
    elif isinstance(off,list): links.update({f'official{i}':v for i,v in enumerate(off) if isinstance(v,str) and v.startswith('http')})
    links.update({k:v for k,v in (r.get('links') or {}).items() if isinstance(v,str) and v.startswith('http')})
    x=first_session(o,s); t=x.get('title') or {}
    about=r.get('affiliation') or (s.get('bio') or {}).get('en') or (s.get('bio') or {}).get('cn') or title
    return {'name':en or cn,'name_alt':(cn if cn!=en else '') or r.get('name_alt',''),'title':title,'affiliation':title,
            'focus':t.get('cn') or t.get('en') or r.get('focus',''),'when':when(x),'about':about,'links':links,
            # the English programme, for a speaker whose setup goes on in English (11-01 sim: a Chinese title there)
            'focus_en':t.get('en') or '','when_en':when(x,'en'),
            'sources':[{'label':y.get('label'),'url':y.get('url')} for y in r.get('sources',[]) if y.get('url')][:20],
            'researched':bool(r)}

def retire(node,hs):
    if not re.fullmatch(r'[a-z0-9-]{3,40}',node) or any(not re.fullmatch(r'[a-z0-9_-]{2,40}',h) for h in hs):
        sys.exit('Invalid retirement node or handle')
    print("This copies each bot's material into its standby record, then REMOVES the bot:",', '.join(hs))
    if input('Type yes to go on: ').strip()!='yes': sys.exit('stopped')
    for h in dict.fromkeys(hs):
        try:
            r=call('POST',f'/admin/prep/{h}/from-bot?node={node}')
            prep=r.get('prep')
            if r.get('ok') is not True or r.get('key')!=h or not isinstance(prep,dict) or prep.get('from_bot') is not True:
                sys.exit('backup unconfirmed')
            m=call('POST',f'/admin/node/{node}/members',{'add':[],'remove':[h]})
            if m.get('node')!=node or type(m.get('members')) is not int or m['members']<0:
                sys.exit('membership removal unconfirmed')
            d=call('DELETE',f'/admin/agent/{h}')
            if d.get('ok') is not True or d.get('removed')!=h:
                sys.exit('deletion unconfirmed')
        except SystemExit as e:
            sys.exit(f'{h}: {e}. Check backup, membership and bot before retrying with outstanding handles.')
        print(h,'standby record kept; bot removed')

def main(node,orgs,dry,named=(),extra=(),retiring=()):
    if retiring and not dry: retire(node,retiring)
    out=os.path.join(HERE,'role_codes.json')
    old=json.load(open(out)) if os.path.exists(out) else {'speakers':{},'organizers':[]}
    old.setdefault('named_organizers',{})
    o=json.load(open(os.path.join(HERE,'official.json'))); sp={s['handle']:s for s in o['speakers']}
    # speakers whose bot exists (the node's members) build onto it; the rest come in with prepared context only
    have={m['handle'] for m in call('GET',f'/admin/node/{node}')['members']} if not dry else set()
    if not dry: have.difference_update(retiring)
    rows=[]
    for h,s in sp.items():
        c=old['speakers'].get(h) or code('S'); old['speakers'][h]=c
        nm=(s.get('name') or {}).get('cn') or (s.get('name') or {}).get('en') or h
        if h in have: rows.append(('speaker',h,nm,c,{'node':node,'role':'speaker','handle':h},None))
        else: rows.append(('speaker',h,nm,c,{'node':node,'role':'speaker','prep':h},s))
    for h in extra:
        c=old['speakers'].get(h) or code('S'); old['speakers'][h]=c
        rows.append(('speaker',h,h,c,{'node':node,'role':'speaker','prep':h},None))
    for h in named:
        c=old['named_organizers'].get(h) or code('O'); old['named_organizers'][h]=c
        # an organizer whose bot exists builds onto it (11-01: their prep:<h> was never made)
        rows.append(('organizer',h,h,c,{'node':node,'role':'organizer',**({'handle':h} if h in have else {'prep':h})},None))
    while len(old['organizers'])<orgs: old['organizers'].append(code('O'))
    for c in old['organizers']: rows.append(('organizer','','',c,{'node':node,'role':'organizer'},None))
    for role,h,name,c,body,speaker in rows:
        # A completed retirement already confirmed the copy. On later runs check the
        # stored record immediately before replacing programme data for this handle.
        prep=None
        if speaker and (dry or (h not in retiring and not has_backup(h))):
            prep=prep_record(o,speaker)
        tag='bot' if body.get('handle') else ('prep' if body.get('prep') else '')
        if prep: tag+=' researched' if prep['researched'] else ' programme only'
        if not dry:
            if prep: call('PUT',f'/admin/prep/{h}',prep)
            call('PUT',f'/admin/code/{c}',body)
        print(f"{role:9} {name or '-':24} {tag:22} https://aie.and.bot/{'s' if role=='speaker' else 'o'}/{c}")
    if not dry: json.dump(old,open(out,'w'),ensure_ascii=False,indent=1)

if __name__=='__main__':
    a=sys.argv[1:]
    lst=lambda f: [x.strip().lower() for x in a[a.index(f)+1].split(',') if x.strip()] if f in a else []
    main(a[a.index('--node')+1] if '--node' in a else 'aie-shanghai-2026',int(a[a.index('--organizers')+1]) if '--organizers' in a else 0,
         '--dry' in a,lst('--named-organizers'),lst('--extra-speakers'),lst('--retire-bots'))
