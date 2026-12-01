"""Copy every bot (the directory's people and the unlisted ones) from production into the test environment, whole:
POST /admin/staging-copy on production, 20 at a time. Reads the ops key itself. Usage: staging-copy-bots.py [handle ...]"""
import json,os,subprocess,sys
K=open(os.path.expanduser('~/.config/relink/ops_key')).read().strip(); B='https://relay.and.bot'
# the key reaches curl from a 0600 file (-H @file), never on its command line (ps, timeouts' messages; 11-23, audit 3.4)
def _key_header(k):
    import tempfile, atexit
    fd, p = tempfile.mkstemp(prefix="rk-")
    os.write(fd, f"x-relay-key: {k}\n".encode()); os.close(fd)
    atexit.register(lambda: os.path.exists(p) and os.unlink(p))
    return p
_KH = _key_header(K)
def call(method,path,body=None):
    a=['curl','-s','-m','300','-X',method,'-H','@'+_KH,'-H','content-type: application/json',B+path]
    if body is not None: a+=['--data-binary','@-']
    r=subprocess.run(a,input=json.dumps(body).encode() if body is not None else None,capture_output=True,timeout=320)
    return r.stdout.decode('utf-8','replace')
def kv(*a):
    w=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../relink/node_modules/.bin/wrangler')
    return subprocess.run(['arch','-arm64',w,'kv',*a,'--namespace-id','17ecd0d6f90d44919d0036ce2a53e9c6','--remote'],capture_output=True,env={**os.environ,'CLOUDFLARE_ACCOUNT_ID':'9703892dd87aa43afd6c5ee96cf21c44'}).stdout.decode()
# each event's archive (archive-<node>, named in node:<id>): asked like a bot but never in the directory, so the first
# copy (11-01) left them out and the test environment answered every programme question "暂时连不上" (11-02)
def archives():
    out=[]
    for n in json.loads(kv('key','get','nodes') or '[]'):
        try: a=(json.loads(kv('key','get',f'node:{n}') or '{}').get('archive') or {}).get('handle')
        except Exception: a=None
        if a: out.append(a)
    return out
# the directory's people, the bots built before their owner's review (unlisted:<handle>) and the events' archives
hs=sys.argv[1:] or [x['handle'] for x in json.loads(kv('key','get','dir'))]+[x['name'][9:] for x in json.loads(kv('key','list','--prefix','unlisted:'))]+archives()
print(len(hs),'bots')
bad=[]
for i in range(0,len(hs),20):
    try: out=json.loads(call('POST','/admin/staging-copy',{'handles':hs[i:i+20]}))['out']
    except Exception as e: print('batch',i,'failed',e); bad+=hs[i:i+20]; continue
    for o in out:
        if o.get('status')!=200: bad.append(o['handle']); print('  ',o)
    print(min(i+20,len(hs)),'/',len(hs),flush=True)
print('not copied:',bad)
