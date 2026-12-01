"""The official programme's session pictures (11-02). Run after program_capture.mjs has written <cap>/en and <cap>/zh:
each session's picture as JPEG under relink-onepager/aie-site/site/program/<en|zh>/<id>.jpg, and the session list the
relay matches answers against (relink-relay/live/program.js). Commit both; a push deploys them.

  # headless Chrome on port 9333, then:
  node program_capture.mjs <cap>/en en && node program_capture.mjs <cap>/zh zh
  python3 program_build.py <cap>"""
import json, os, re, sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SRC = sys.argv[1]
SITE = os.path.join(ROOT, 'relink-onepager/aie-site/site/program'); REL = os.path.join(ROOT, 'relink-relay/live/program.js')
en = json.load(open(f'{SRC}/en/sessions.json')); zh = {x['id']: x for x in json.load(open(f'{SRC}/zh/sessions.json'))}
for lang in ('en', 'zh'):
    os.makedirs(f'{SITE}/{lang}', exist_ok=True)
    for x in en:
        Image.open(f'{SRC}/{lang}/{x["id"]}.png').convert('RGB').save(f'{SITE}/{lang}/{x["id"][8:]}.jpg', quality=82, optimize=True, progressive=True)
def names(byline):
    # the speakers are the byline's first part ("David Li & Alex Triplett"); the rest is company and length
    return [n.strip() for n in re.split(r'\s*(?:&|、|,|，| and )\s*', byline.split(' · ')[0]) if n.strip()]
sessions = [{'id': x['id'][8:], 'start': x['start'], 'end': x['end'],
             'en': {'title': x['title'], 'day': x['day'], 'room': x['room']},
             'zh': {'title': zh[x['id']]['title'], 'day': zh[x['id']]['day'], 'room': zh[x['id']]['room']},
             'names': sorted(set(names(x['byline']) + names(zh[x['id']]['byline'])))} for x in en]
open(REL, 'w', encoding='utf-8').write(
    '// The official programme of AI Engineer Shanghai 2026 (ai.engineer/shanghai/2026/program, as of its Nov 1 update),\n'
    '// one entry per session: its picture at aie.and.bot/program/<en|zh>/<id>.jpg (a phone-width capture, abstract open,\n'
    '// the day and room above it) and its anchor on the official page. Made by a capture script; rerun when the programme changes.\n'
    'export const PROGRAM = ' + json.dumps({'node': 'aie-shanghai-2026', 'url': 'https://ai.engineer/shanghai/2026/program', 'pics': 'https://aie.and.bot/program', 'sessions': sessions}, ensure_ascii=False, indent=1) + ';\n')
print(len(sessions), 'sessions')
