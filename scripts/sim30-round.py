#!/usr/bin/python3
"""Run one round of scripted turns for many personas at once (each persona's turns in order, personas in parallel).

  sim30-round.py <round.json> [max_parallel]

round.json: {"<persona id>": ["first message", "second", ...], ...}. A turn "@wait N" pauses N seconds.
Uses sim30.py's send(); output goes to <SIM30_DIR>/log.jsonl and a per-round summary <round>.out.txt.
"""
import json, os, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
spec = importlib.util.spec_from_file_location("sim30", os.path.join(os.path.dirname(os.path.abspath(__file__)), "sim30.py"))
sim = importlib.util.module_from_spec(spec); spec.loader.exec_module(sim)

plan = json.load(open(sys.argv[1]))
par = int(sys.argv[2]) if len(sys.argv) > 2 else 8
out = open(os.path.splitext(sys.argv[1])[0] + ".out.txt", "a")
lock = threading.Lock()


def run(pid):
    lang = "en" if pid.endswith("en") else "zh-Hans"
    for i, m in enumerate(plan[pid]):
        if m.startswith("@wait"):
            time.sleep(int(m.split()[1])); continue
        if i:
            time.sleep(5)
        try:
            r = sim.send(pid, m, lang)
            line = f"[{r['at']}] {pid} {r['contact']} ({r['first_s']}s/{r['total_s']}s)\n  << {m}\n  >> {r['reply']}\n"
        except Exception as e:
            line = f"[{time.strftime('%H:%M:%S', time.gmtime())}] {pid} ERROR on «{m}»: {e}\n"
        with lock:
            out.write(line); out.flush()


with ThreadPoolExecutor(par) as ex:
    list(ex.map(run, list(plan)))
print("done", len(plan))
