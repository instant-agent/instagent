"""The programme as aie.and.bot's chat draws it (11-02): site/program/agenda.json, one row per session (time, room,
title, speakers with their company and photo), and the speakers' photos at site/program/heads/<slug>.jpg (160px), so
the page shows a schedule people can tap instead of a list of text. Rerun after build_official.py; commit both."""
import io, json, os, re, subprocess
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SITE = os.path.join(ROOT, 'relink-onepager/aie-site/site/program')
o = json.load(open(os.path.join(HERE, 'official.json')))
pics = set(f[:-4] for f in os.listdir(os.path.join(SITE, 'zh')))
os.makedirs(os.path.join(SITE, 'heads'), exist_ok=True)
heads = {}
for sp in o['speakers']:
    if not sp.get('headshot'): continue
    out = os.path.join(SITE, 'heads', sp['slug'] + '.jpg')
    if not os.path.exists(out):
        try:
            raw = subprocess.run(['curl', '-sfL', '-m', '30', sp['headshot']], capture_output=True, check=True).stdout
            im = Image.open(io.BytesIO(raw)).convert('RGB'); w, h = im.size; s = min(w, h)
            im.crop(((w - s) // 2, 0, (w - s) // 2 + s, s)).resize((160, 160), Image.LANCZOS).save(out, quality=82, optimize=True)
        except Exception as e:
            print('no photo', sp['slug'], e); continue
    heads[sp['handle']] = sp['slug']
# people the data has no headshot for (panel guests, a joint talk): the official site's own photo, by slug, if it has one
slug_of = {sp['handle']: sp['slug'] for sp in o['speakers']}
def own_photo(handle, name):
    slug = slug_of.get(handle) or re.sub(r'[^a-z0-9]+', '-', (name if isinstance(name, str) else name['en']).lower()).strip('-')
    out = os.path.join(SITE, 'heads', slug + '.jpg')
    if os.path.exists(out): return slug
    for ext in ('webp', 'jpg', 'png'):
        try:
            raw = subprocess.run(['curl', '-sfL', '-m', '30', f'https://ai.engineer/shanghai/speakers/{slug}.{ext}'], capture_output=True, check=True).stdout
            im = Image.open(io.BytesIO(raw)).convert('RGB'); w, h = im.size; m = min(w, h)
            im.crop(((w - m) // 2, 0, (w - m) // 2 + m, m)).resize((160, 160), Image.LANCZOS).save(out, quality=82, optimize=True)
            return slug
        except Exception: pass
    return ''
for s in o['sessions']:
    for p in s.get('speakers', []):
        if p.get('handle') and p['handle'] not in heads:
            got = own_photo(p['handle'], p['name'])
            if got: heads[p['handle']] = got
# the official speakers page's topic rail (11-02): a session carries the topics of the people giving it
TOPICS = [('Agents', '智能体', '#e06060'), ('Infrastructure', '基础设施', '#7b8ff0'), ('LLMs', '大语言模型', '#d4a0e0'),
          ('Evaluation', '评测', '#50b880'), ('Open Source', '开源', '#f0a35e'), ('Physical AI', '物理 AI', '#60c8b8')]
tags = {sp['handle']: set(t['en'] for t in sp.get('tags') or []) for sp in o['speakers']}
topics = lambda s: [t[0] for t in TOPICS if any(t[0] in tags.get(p.get('handle'), ()) for p in s.get('speakers', []))]
nm = lambda x: x if isinstance(x, str) else {'en': x['en'], 'zh': x['cn']}
# the two panels are named the other way round on the programme page
PIC = {'community-panel': 'panel-community', 'vc-panel': 'panel-venture'}
rows = []
for s in o['sessions']:
    pid = s['id'].replace('aiesh26-', ''); pid = PIC.get(pid, pid)
    rows.append({'id': pid, 'code': s.get('code') or '', 'kind': s['kind'], 'start': s['start'], 'end': s['end'], 'room': s['room'],
                 'status': s.get('status', 'confirmed'), 'title': {'en': s['title']['en'], 'zh': s['title']['cn'] or s['title']['en']},
                 # what the session shares, as the official page writes it: a tapped row shows it instead of the picture (11-04)
                 'abstract': {'en': (s.get('abstract') or {}).get('en') or '', 'zh': (s.get('abstract') or {}).get('cn') or (s.get('abstract') or {}).get('en') or ''},
                 'pic': pid in pics, 'topics': topics(s),
                 'who': [{'name': nm(p['name']), 'org': nm(p.get('company') or ''), 'photo': heads.get(p.get('handle'), ''), 'role': p.get('role') or 'speaker'} for p in s.get('speakers', [])]})
rows.sort(key=lambda r: (r['start'], r['room']))
ev = o['event']
json.dump({'url': 'https://ai.engineer/shanghai/2026/program', 'rooms': {k: {'en': v['en'], 'zh': v['cn']} for k, v in ev['rooms'].items()}, 'topics': [{'en': e, 'zh': z, 'color': c} for e, z, c in TOPICS], 'sessions': rows},
          open(os.path.join(SITE, 'agenda.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'sessions,', len(heads), 'photos')
