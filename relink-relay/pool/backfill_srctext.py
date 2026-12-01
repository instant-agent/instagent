"""Put the whole source texts back into bots built before 11-04 (the relay now keeps each source's text beside its
chunks; older bots have only the chunks, which drop nothing since 11-04 but cannot give a text back exactly).
The builder's own inputs are the originals: agents_aie_sh/<handle>.json (AIE Shanghai speakers, build_speaker.py
--dir agents_aie_sh) and the like. Each source goes to POST /admin/srctext/<handle> (srcTextFill: matched by id, else
label, else url; only where no text is kept yet). Nothing else of the bot changes.
Usage: backfill_srctext.py [--dir agents_aie_sh] [--base https://relink-relay-staging.luckily-app.workers.dev] [--key-file ~/.config/relink/ops_key_staging] [--send] [handle ...]
Without --send it only lists what it would send."""
import json,os,subprocess,sys
POOL=os.path.dirname(os.path.abspath(__file__))+'/'
OPT={'dir':'agents_aie_sh','base':'https://relink-relay-staging.luckily-app.workers.dev','key-file':'~/.config/relink/ops_key_staging','send':False}
args=sys.argv[1:]
while args and args[0].startswith('--'):
    if args[0]=='--send': OPT['send']=True; args=args[1:]
    else: OPT[args[0][2:]]=args[1]; args=args[2:]
d=POOL+OPT['dir']; handles=args or sorted(f[:-5] for f in os.listdir(d) if f.endswith('.json'))
key=open(os.path.expanduser(OPT['key-file'])).read().strip() if OPT['send'] else ''
for h in handles:
    doc=json.load(open(f'{d}/{h}.json')); src=[{'id':s.get('id'),'label':s.get('label',''),'url':s.get('url',''),'text':s.get('text','')} for s in doc.get('sources',[]) if s.get('text')]
    if not OPT['send']: print(h, len(src), 'sources', sum(len(s['text']) for s in src), 'chars'); continue
    r=subprocess.run(['curl','-s','-m','120','-X','POST','-H',f'x-relay-key: {key}','-H','content-type: application/json',f"{OPT['base']}/admin/srctext/{h}",'--data-binary','@-'],input=json.dumps({'sources':src},ensure_ascii=False).encode(),capture_output=True)
    print(h, r.stdout.decode('utf-8','replace')[:300])
