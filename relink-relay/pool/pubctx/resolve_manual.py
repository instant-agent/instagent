import json,urllib.request,urllib.parse,time,unicodedata,re,sys
def n(s): return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip()
out={}; miss=[]
for line in open('pubctx/org_manual_src.txt'):
    key,name,pat=line.rstrip('\n').split('|',2)
    target=n(name); found=None
    for q in [name, re.sub(r'\s*\(.*\)','',name)]:
        u='https://api.ror.org/v2/organizations?query='+urllib.parse.quote('"%s"'%q)
        for attempt in range(3):
            try:
                d=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'pubctx'}),timeout=30)); break
            except Exception as e:
                print('err',key,repr(e)[:80],file=sys.stderr); d={}; time.sleep(2)
        for it in d.get('items',[]):
            names=[x['value'] for x in it['names']]
            disp=next((x['value'] for x in it['names'] if 'ror_display' in x.get('types',[])),names[0])
            if any(n(x)==target for x in names):
                loc=(it.get('locations') or [{}])[0].get('geonames_details',{})
                found={'ror':it['id'].rsplit('/',1)[-1],'name':disp,'country':loc.get('country_code'),'types':it.get('types'),'status':it.get('status')}
                break
        time.sleep(0.3)
        if found: break
    if found: out[key]=dict(found,patterns=pat)
    else: miss.append((key,name))
json.dump(out,open('pubctx/org_manual.json','w'),ensure_ascii=False,indent=1)
print(len(out),'found; missing:',miss)
for k,v in out.items(): print(k,v['ror'],v['name'],v['country'],v['status'])
