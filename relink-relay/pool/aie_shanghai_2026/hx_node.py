"""The harness rerun's own event (11-03): aie-shanghai-2026-hx on the test environment, a copy of aie-shanghai-2026 with
its description, its programme and archive, and its speakers' and organizers' bots, but none of its attendees. The hx
personas join it, so matching (per node) never mixes them with the first run's people or anyone bound for a real test.
Usage: hx_node.py [--dry]"""
import json, os, subprocess, sys
import importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("load_agenda", os.path.join(HERE, "load_agenda.py"))
la = importlib.util.module_from_spec(spec); spec.loader.exec_module(la)
# the loader's calls go to the test environment, with its key
la.K = open(os.path.expanduser("~/.config/relink/ops_key_staging")).read().strip()
la.B = "https://relink-relay-staging.luckily-app.workers.dev"
SRC, DST = "aie-shanghai-2026", os.environ.get("HX_NODE", "aie-shanghai-2026-hx")
dry = "--dry" in sys.argv
src = json.loads(la.call("GET", f"/admin/node/{SRC}"))
desc = {k: v for k, v in src["desc"].items() if k not in ("id", "archive")}
keep = [{"handle": x["handle"], "role": x.get("role"), "status": x.get("status")} for x in src["members"] if x.get("role") not in (None, "attendee", "member")]
print(len(keep), "speakers and organizers:", ", ".join(x["handle"] for x in keep))
if dry:
    sys.exit(0)
print("node", la.call("PUT", f"/admin/node/{DST}", desc)[:200])
print("members", la.call("POST", f"/admin/node/{DST}/members", {"add": keep})[:200])
la.main(DST, False)
