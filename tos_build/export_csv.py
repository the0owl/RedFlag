#!/usr/bin/env python
"""Turn the crawl results into the deliverable CSVs.

Reads results*.jsonl plus qc_results.jsonl (the strict re-verification pass) and
emits Most_Popular_Websites_TOS_part<N>.csv in Tranco popularity order. Only
rows whose TOS URL survived re-verification are included.
"""
import csv
import json
import os
import re
import sys
import urllib.parse as up
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crawl_tos as C  # noqa: E402

OUTDIR = os.path.dirname(HERE)
QC = os.path.join(HERE, "qc_results.jsonl")

TARGET = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
CHUNK = int(sys.argv[2]) if len(sys.argv) > 2 else 500
HEADER = ["Website Name", "Website URL", "Website TOS URL"]

ORDER = {"A": 3, "B": 2, "C": 1}

# Titles that describe the page rather than name the site.
GENERIC_NAME = re.compile(
    r"^(simple\s+page|domain\s+information|invalid\s+dynamic\s+link|"
    r"home|homepage|home\s+page|index|main\s+page|start|startseite|"
    r"untitled|new\s+page|default|website|web\s+site|site|welcome|"
    r"loading|please\s+wait|just\s+a\s+moment|error|not\s+found|"
    r"access\s+denied|forbidden|attention\s+required|log\s*in|sign\s*in|"
    r"redirecting|document|page|null|none|test)\W*$", re.I)

# Trailing words that pad a title without naming the site.
TAIL_NOISE = re.compile(
    r"\s*[-–—|:·»/]?\s*(official\s+(web)?site|official\s+home\s*page|"
    r"official\s+page|home\s*page|homepage|home|welcome|web\s*site|website|"
    r"start\s*page)\W*$", re.I)

SEPS = re.compile(r"\s*[|·•»►│┃¦:–—，、｜]\s*|\s+-\s+|\s+::\s+")

# A bot wall or error page served in place of the homepage: its title is not
# the site's name.
ERROR_NAME = re.compile(
    r"\b403\b|\b404\b|forbidden|access\s+denied|error|not\s+reachable|"
    r"is\s+loading|just\s+a\s+moment|attention\s+required|"
    r"are\s+you\s+(a\s+)?human|captcha|blocked|unavailable|maintenance|"
    r"^_?wildcard_?$", re.I)

# Titles that captured markup or inline script instead of text.
HTML_RESIDUE = re.compile(r"[<>{}]|/>|function\s*\(|\bname=|\bdata-|=\"")

# A leading bracketed brand: 【SUUMO】..., [Brand] ..., (Brand) ...
BRACKET_LEAD = re.compile(r"^\s*[\[\(【（]\s*([^\]\)】）]{2,24})\s*[\]\)】）]")
TRADEMARK = re.compile(r"[™®©]")
# Decoration around a title: "## CONNECTING HEARTS! ##", "*** Foo ***"
DECOR = re.compile(r"^[\s#*=~<>_+.·•\-]+|[\s#*=~<>_+·•]+$")
# Marketing copy: an imperative sentence is a slogan, not a name.
TAGLINE_LEAD = re.compile(
    r"^(unlock|discover|find|get|buy|shop|learn|create|build|make|save|"
    r"join|start|grow|explore|meet|watch|read|download|book|compare|"
    r"everything|the\s+best|your\s+)\b", re.I)

# Not websites: DNS wildcard artifacts and repeated-character typosquats.
BAD_HOST = re.compile(r"[^a-z0-9.\-]|\.\.|(.)\1{4,}", re.I)


def strip_default_port(url):
    sp = up.urlsplit(url)
    host = re.sub(r":(443|80)$", "", sp.netloc)
    if host == sp.netloc:
        return url
    return up.urlunsplit((sp.scheme, host, sp.path, sp.query, sp.fragment))


def mostly_ascii(s):
    return sum(1 for ch in s if ord(ch) < 128) >= len(s) * 0.9

# Policy pages that thousands of unrelated sites link from an embedded consent
# or maps iframe. They are the right answer only for their owner's own sites.
THIRD_PARTY_POLICY = re.compile(
    r"^(policies\.google\.com|sites\.google\.com|www\.google\.com/policies|"
    r"policies\.google\.com\.\w+)", re.I)
OWNER_HINT = re.compile(r"goog|gmail|youtube|blogspot|blogger|appspot|"
                        r"g\.co|g\.page|web\.dev|adtrafficquality", re.I)


def is_foreign_policy(site_host, domain, tos_url):
    """True if this TOS URL belongs to a third party, not to this site."""
    sp = up.urlsplit(tos_url)
    target = (sp.netloc + sp.path).lower()
    if not THIRD_PARTY_POLICY.match(target):
        return False
    return not OWNER_HINT.search(domain + " " + site_host)


def load():
    """Best record per domain, preferring the QC verdict when there is one."""
    best, from_fix = {}, set()
    for fn in sorted(os.listdir(HERE)):
        if not (fn.startswith("results") and fn.endswith(".jsonl")):
            continue
        fix = fn.startswith("results_fix")
        for line in open(os.path.join(HERE, fn), encoding="utf-8"):
            try:
                r = json.loads(line)
            except Exception:
                continue
            if not r.get("domain") or not r.get("tos_url"):
                continue
            d = r["domain"]
            p = best.get(d)
            # A re-crawl ran under the strict verifier, so it always wins over
            # a first-pass record for the same domain.
            if p and not (fix and d not in from_fix):
                if ORDER.get(p.get("tier"), 0) >= ORDER.get(r.get("tier"), 0):
                    continue
            best[d] = r
            if fix:
                from_fix.add(d)

    verdicts = {}
    if os.path.exists(QC):
        for line in open(QC, encoding="utf-8"):
            try:
                r = json.loads(line)
            except Exception:
                continue
            d = r.get("domain")
            if not d:
                continue
            prev = verdicts.get(d)
            if prev and prev.get("qc") == "keep" and r.get("qc") != "keep":
                continue
            verdicts[d] = r

    rows, dropped = [], 0
    for d, r in best.items():
        v = None if d in from_fix else verdicts.get(d)
        if v is None:
            rows.append(r)          # re-crawled, or never checked
            continue
        if v.get("qc") != "keep":
            dropped += 1
            continue
        r = dict(r)
        r["tos_url"] = v.get("tos_url") or r["tos_url"]
        r["tier"] = v.get("new_tier") or r.get("tier")
        r["qc_reason"] = v.get("qc_reason")
        rows.append(r)
    rows.sort(key=lambda r: r.get("rank") or 10 ** 9)
    return rows, dropped


def tidy_site_url(r):
    """Homepage of the ranked domain -- never wherever a redirect landed."""
    domain = r["domain"].lower()
    final = up.urlsplit(r.get("site_url") or "")
    fhost = re.sub(r":\d+$", "", (final.netloc or "").split("@")[-1]).lower()
    # Only the domain itself or its www alias may stand in for the homepage;
    # a login or regional host is where a redirect went, not the site's URL.
    host = fhost if fhost in (domain, "www." + domain) else domain
    scheme = final.scheme if final.scheme in ("http", "https") else "https"
    return "%s://%s" % (scheme, host)


def base_label(domain):
    parts = [p for p in domain.split(".") if p not in ("www",)]
    # registrable label: skip the public suffix pieces
    label = parts[0] if len(parts) < 3 else parts[-3] if parts[-2] in (
        "co", "com", "net", "org", "gov", "edu", "ac") else parts[-2]
    return label.replace("-", " ").strip().title()


def flat(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def tidy_name(r):
    n = (r.get("name") or "").strip().strip("-–—|·:")
    n = DECOR.sub("", n)
    n = re.sub(r"^www\.", "", n, flags=re.I)
    n = re.sub(r"^welcome\s+to\s+", "", n, flags=re.I)
    prev = None
    while prev != n:                              # "Foo - Official Website"
        prev = n
        n = TAIL_NOISE.sub("", n).strip()
    # A bot wall's title, or markup the title regex over-captured, tells us
    # nothing about the site.
    if ERROR_NAME.search(n) or HTML_RESIDUE.search(n):
        n = ""
    if n and not GENERIC_NAME.match(n):
        base = flat(base_label(r["domain"]))
        # 【SUUMO】不動産売買... -- the bracket holds the brand, the rest is a tagline.
        m = BRACKET_LEAD.match(n)
        if m and len(m.group(1)) < len(n) - 2:
            n = m.group(1).strip()
        # A slogan that never names the site is not the site's name. The
        # word-count test is Latin-only: a Russian or Persian name is
        # legitimately long and will never contain its ASCII domain label.
        elif base not in flat(n) and (
                TAGLINE_LEAD.match(n)
                or (len(n.split()) > 4 and mostly_ascii(n))):
            n = ""
        else:
            parts = [p.strip() for p in SEPS.split(n) if p.strip()]
            # CJK titles pack brand and tagline together with no spaces, joined
            # by _ or -, which SEPS deliberately leaves alone in Latin names.
            stuffed = False
            if len(parts) == 1 and " " not in n and len(n) > 16:
                parts = [p.strip() for p in re.split(r"[_\-]", n) if p.strip()]
                stuffed = len(parts) >= 3
            if len(parts) > 1:
                hit = [p for p in parts if base and base in flat(p)]
                # A keyword-stuffed SEO title whose brand is not among the
                # keywords: its first phrase is a category, not a name.
                n = "" if (stuffed and not hit) else (hit or parts)[0]
            n = n.strip().strip("-–—|·:,")
            # "Braze Customer Engagement Platform" -> "Braze";
            # "Сайт своими руками с uCoz" -> "uCoz".
            words = n.split()
            # "D I G I M E D I A" -- a title spaced out letter by letter.
            if len(words) > 3 and all(len(w) == 1 for w in words):
                n = "".join(words)
            elif len(words) >= 3:
                hit = [w for w in words if base and base in flat(w)]
                if hit:
                    n = hit[0].strip(".,()")
    if not n or GENERIC_NAME.match(n) or len(n) > 45:
        n = base_label(r["domain"])
    n = TRADEMARK.sub("", n).strip()
    # "prezi.com" as a name is just the domain: title-case the brand instead.
    if re.fullmatch(r"[a-z0-9.\-]+\.[a-z]{2,}", n):
        n = base_label(r["domain"])
    return n or base_label(r["domain"])


def main():
    rows, dropped = load()
    print("verified rows available: %d (qc dropped %d)" % (len(rows), dropped))
    print("verification tiers: %s"
          % dict(Counter(r.get("tier") for r in rows)))

    out, seen, filtered = [], set(), Counter()
    kept_rows = []
    for r in rows:
        name, site = tidy_name(r), tidy_site_url(r)
        tos = strip_default_port(r["tos_url"])
        # A DNS wildcard artifact or a repeated-character typosquat is not a
        # website, whatever the ranking list says.
        if BAD_HOST.search(r["domain"]):
            filtered["not a website"] += 1
            continue
        # Late safety net: a junk path can still reach here through the
        # bot-blocked (C) route, which never fetches the page.
        if C.junk_path(up.urlsplit(tos).path):
            filtered["junk path"] += 1
            continue
        if is_foreign_policy(up.urlsplit(site).netloc, r["domain"], tos):
            filtered["third-party policy page"] += 1
            continue
        key = (site.lower(), tos.lower())
        if key in seen:
            filtered["duplicate"] += 1
            continue
        seen.add(key)
        out.append([name, site, tos])
        kept_rows.append(r)
        if len(out) >= TARGET:
            break
    print("rows written: %d  (filtered: %s)" % (len(out), dict(filtered)))
    rows = kept_rows

    combined = os.path.join(OUTDIR, "Most_Popular_Websites_TOS_ALL.csv")
    with open(combined, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, quoting=csv.QUOTE_MINIMAL)
        w.writerow(HEADER)
        w.writerows(out)
    print("wrote %s (%d rows)" % (os.path.basename(combined), len(out)))

    for i in range(0, len(out), CHUNK):
        part = i // CHUNK + 1
        path = os.path.join(
            OUTDIR, "Most_Popular_Websites_TOS_part%d.csv" % part)
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, quoting=csv.QUOTE_MINIMAL)
            w.writerow(HEADER)
            w.writerows(out[i:i + CHUNK])
        print("wrote %s (rows %d-%d)"
              % (os.path.basename(path), i + 1, min(i + CHUNK, len(out))))

    # ---- review report: rows worth a human glance
    sus = []
    for r, o in zip(rows, out):
        why = []
        if r.get("tier") == "C":
            why.append("not fetchable (site blocks bots)")
        elif r.get("tier") == "B":
            why.append("path confirmed, text not readable")
        th = up.urlsplit(o[2]).netloc.lower().split(".")[-2:]
        sh = up.urlsplit(o[1]).netloc.lower().split(".")[-2:]
        if th != sh:
            why.append("terms hosted on another domain")
        if why:
            sus.append((r.get("rank"), r["domain"], o[2], "; ".join(why)))
    rep = os.path.join(HERE, "review.txt")
    with open(rep, "w", encoding="utf-8") as f:
        for x in sus:
            f.write("%s\t%s\t%s\t%s\n" % x)
    print("review rows flagged: %d -> tos_build/review.txt" % len(sus))

    dup = Counter(o[2] for o in out)
    many = [(u, c) for u, c in dup.items() if c >= 5]
    if many:
        print("TOS URLs shared by 5+ sites (one company, many domains):")
        for u, c in sorted(many, key=lambda x: -x[1])[:10]:
            print("   %3d  %s" % (c, u))


if __name__ == "__main__":
    main()
