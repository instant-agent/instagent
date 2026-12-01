#!/usr/bin/env python3
"""Phone numbers written in the CVs, for manager links only (11-26, the user: "把所有cv里的手机抽出来 manager账号可以直接搜出来展示").
Reads the text of every CV (relink-relay/pool/cvs/txt/<file>.txt, from the PDFs job seekers submitted) and keeps a number only when
it reads as a phone: an international number (+CC …, (+CC) …), a mainland China mobile (1[3-9] + 9 digits), or digits right after a
phone label (Phone / Tel / Mobile / Cell / WhatsApp / 电话 / 手机 / 联系方式 / ☎ / the CV icon font's "phone"). Years, date ranges,
ids, DOIs and numbers that are part of an e-mail address are not phones. Every number a CV gives is kept (11-26, the user: "每份最多收
2 个 不一定要限制。但国家码和手机号要完整带上"): each is parsed with the phonenumbers library and stored complete with its country
code — as written (+CC / 00CC), else +86 for a mainland mobile (1[3-9] + 9 digits), else the job seeker's country (jobseeker.country);
cc_from says which. A number that is no valid phone for the country it is placed in is dropped (cc_from says how the country was found).
The slow part (reading ~4,860 texts off the Desktop, ~25 min) is cached in phone_raw.json; --rescan reads them again.
Output: phone.sql -> RD table cv_phone(cv_id, jobseeker_id, phone, e164, country_code, region, cc_from, raw).
Private data: phone.sql and phone_raw.json are 0600, never committed, never in the public library.
  python3 build_phone.py && arch -arm64 npx wrangler@4 d1 execute neurip-search-rd --remote --yes --file phone.sql"""
import glob, hashlib, json, os, re, sys, subprocess, collections
import phonenumbers as PN

HERE = os.path.dirname(os.path.abspath(__file__))
CVS = "/Users/YI/Desktop/claude/public/Intercontext/relink-relay/pool/cvs"
q = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"

LABEL = re.compile(r"(phone|tel(?:ephone)?\b|tel[:.：]|mobile(?!\s+(?:computing|robot|app|device|edge|network|manipulat|agent|gui|platform|phone))|cell(?:phone)?\s*[:：]|whats\s?app|电话|手机|联系方式|联系电话|☎|📞|📱)", re.I)
INTL = re.compile(r"\(?\+\s?\d(?:\s?\d){0,2}\)?[\s\-.]?(?:\(\d{1,4}\)[\s\-.]?)?\d[\d\s\-.]{5,30}\d")   # letter-spaced digits too
CN = re.compile(r"(?<![\d@.])1[3-9]\d[\s\-]?\d{4}[\s\-]?\d{4}(?![\d@])")
RUN = re.compile(r"\(?\d[\d\s\-.()]{6,30}\d")


def digits(s):
    return re.sub(r"\D", "", s)


def plausible(s):
    d = digits(s)
    if not 8 <= len(d) <= 24:   # longer runs are trimmed to the longest valid number in full()
        return False
    if re.fullmatch(r"(19|20)\d{2}[\s\-–.]+(19|20)\d{2}", s.strip()):   # a year range
        return False
    if re.search(r"(19|20)\d{2}[./\-](0?[1-9]|1[0-2])([./\-]\d{1,2})?$", s.strip()) and not s.strip().startswith(("+", "(+")):
        return False    # a date
    if len(set(d)) <= 2:
        return False
    return True


def phones(text):
    head = text[:4000]   # contact details sit at the top of a CV
    found = []
    def add(m, s):
        s = re.sub(r"\s+", " ", s).strip(" .-")
        if not plausible(s):
            return
        tail = head[m.end():m.end() + 1]
        if tail == "@":
            return
        d = digits(s)
        if all(d[-9:] != digits(x)[-9:] for x in found):
            found.append(s)
    for m in INTL.finditer(head):
        add(m, m.group(0))
    for m in CN.finditer(head):
        add(m, m.group(0))
    for lab in LABEL.finditer(head):
        seg = head[lab.end():lab.end() + 40]
        m = RUN.search(seg)
        if m and m.start() <= 12:
            class M:   # position in head for the "@" check
                pass
            mm = M(); mm.end = lambda e=lab.end() + m.end(): e
            add(mm, m.group(0))
    return found


def d1(sql):
    out = subprocess.run(["arch", "-arm64", "npx", "wrangler@4", "d1", "execute", "neurip-search-rd", "--remote", "--json", "--command", sql],
                         cwd=HERE, capture_output=True, text=True, check=True).stdout
    return json.loads(out[out.index("["):])[0]["results"]


def full(raw, region):
    """(international form, e164, country code, region, cc_from) or None. A run may carry digits that are not part of the
    number (a year or page number glued on after it): the longest leading part that is a valid number wins."""
    s = raw.strip()
    d = digits(s)
    tries = []
    if re.match(r"^\(?\+", s):
        tries.append(("+", None, "written"))
    elif d.startswith("00") and len(d) > 10:
        d = d[2:]
        tries.append(("+", None, "written"))
    if re.fullmatch(r"1[3-9]\d{9}", d[:11]) and not tries:
        tries.append(("", "CN", "mainland mobile"))
    if region and not tries:
        tries.append(("", region, "seeker country"))
    if re.match(r"^1?[\s\-.]*\(\d{3}\)\s?\d{3}[\s\-.]\d{4}", s) and not tries:
        tries.append(("", "US", "North American format"))   # (xxx) xxx-xxxx: +1, US or Canada
    for pre, reg, how in tries:
        for k in range(min(len(d), 17), 7, -1):
            try:
                n = PN.parse(pre + d[:k], reg)
            except PN.NumberParseException:
                continue
            if PN.is_valid_number(n):
                return (PN.format_number(n, PN.PhoneNumberFormat.INTERNATIONAL), PN.format_number(n, PN.PhoneNumberFormat.E164),
                        n.country_code, PN.region_code_for_number(n), how)
    return None


RAW = os.path.join(HERE, "phone_raw.json")
cvmap = json.load(open(f"{CVS}/map.json"))
stats = collections.Counter()
if os.path.exists(RAW) and "--rescan" not in sys.argv:
    raw = json.load(open(RAW))
else:
    raw = {}
    for fp in sorted(glob.glob(f"{CVS}/out/*.json")):
        fn = os.path.basename(fp)[:-5]
        tp = f"{CVS}/txt/{fn}.txt"
        if os.path.exists(tp):
            raw[fn] = phones(open(tp, errors="ignore").read())
    json.dump(raw, open(RAW, "w"), ensure_ascii=False)
    os.chmod(RAW, 0o600)
country = {r["cv_id"]: r["country"] for r in d1("SELECT c.cv_id, j.country FROM cv c LEFT JOIN jobseeker j ON j.id = c.jobseeker_id")}
rows = []
for fn, ps in raw.items():
    stats["cvs read"] += 1
    meta = cvmap.get(fn) or {}
    cid = hashlib.sha1(fn.encode()).hexdigest()[:12]
    jid = hashlib.sha1(meta["email"].strip().lower().encode()).hexdigest()[:12] if meta.get("email") else None
    seen, got = set(), 0
    for p in ps:
        f = full(p, country.get(cid))
        if f is None:   # not a valid number anywhere we could place it (or no country to place it in)
            stats["not a valid phone"] += 1
            continue
        if f[1] in seen:
            continue
        seen.add(f[1]); got += 1
        stats["cc " + f[4]] += 1
        rows.append((cid, jid, f[0], f[1], f[2], f[3], f[4], p))
    stats["cvs with phone"] += bool(got)

sql = ["DROP TABLE IF EXISTS cv_phone;", "CREATE TABLE cv_phone (cv_id TEXT, jobseeker_id TEXT, phone TEXT, e164 TEXT, country_code INTEGER, region TEXT, cc_from TEXT, raw TEXT);"]
for i in range(0, len(rows), 250):
    sql.append("INSERT INTO cv_phone VALUES " + ",".join("(" + ",".join(q(x) if not isinstance(x, int) else str(x) for x in t) + ")" for t in rows[i:i + 250]) + ";")
sql += ["CREATE INDEX cv_phone_cv ON cv_phone(cv_id);", "CREATE INDEX cv_phone_e164 ON cv_phone(e164);"]
open(os.path.join(HERE, "phone.sql"), "w").write("\n".join(sql))
os.chmod(os.path.join(HERE, "phone.sql"), 0o600)
print(len(rows), "numbers", dict(stats))
