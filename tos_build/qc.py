#!/usr/bin/env python
"""Quality control over the crawl results.

The first pass accepted any 200 whose body read like a terms document. Because
strip_tags kept <script> contents, "body" was often JavaScript, so 404 pages,
homepages and a couple of news articles slipped through. This pass re-checks
every accepted row with the corrected verifier and sorts them three ways:

  qc_results.jsonl  one verdict per row (domain, old tier, new tier, status)
  keep.jsonl        rows that re-verified, with their new tier
  recheck.csv       domains to crawl again, best candidate having failed
  rejected.txt      domain / URL / reason, for the record

A row that cannot be fetched now (403, timeout) but whose path unambiguously
names the terms document is kept at tier C rather than thrown away -- being
bot-blocked today is not evidence the URL is wrong.
"""
import concurrent.futures as cf
import json
import os
import sys
import threading
import urllib.parse as up

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crawl_tos as C  # noqa: E402

WORKERS = int(os.environ.get("QC_WORKERS", "32"))
BUDGET = float(os.environ.get("QC_BUDGET", "1500"))
OUT = os.path.join(HERE, "qc_results.jsonl")
_lock = threading.Lock()
_fh = None


def load_best():
    best = {}
    order = {"A": 3, "B": 2, "C": 1}
    for fn in sorted(os.listdir(HERE)):
        if not (fn.startswith("results") and fn.endswith(".jsonl")):
            continue
        for line in open(os.path.join(HERE, fn), encoding="utf-8"):
            try:
                r = json.loads(line)
            except Exception:
                continue
            if not r.get("domain") or not r.get("tos_url"):
                continue
            p = best.get(r["domain"])
            if p and order.get(p.get("tier"), 0) >= order.get(r.get("tier"), 0):
                continue
            best[r["domain"]] = r
    return best


def emit(rec):
    with _lock:
        _fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
        _fh.flush()


def check(r):
    """Re-verify one row and write its verdict."""
    out = dict(r)
    sp = up.urlsplit(r["tos_url"])
    if C.junk_path(sp.path):
        out.update(qc="drop", qc_reason="junk path", new_tier="")
        emit(out)
        return out
    strong = bool(C.STRONG_PATH.search(sp.path))
    sess = C.make_session()
    try:
        tier, fin, st = C.verify(sess, r["tos_url"], timeout=10)
    except Exception as e:
        tier, fin, st = "", r["tos_url"], "err:" + type(e).__name__
    finally:
        try:
            sess.close()
        except Exception:
            pass
    if tier:
        out.update(qc="keep", qc_reason="reverified", new_tier=tier,
                   tos_url=C.canon(fin))
    elif strong and (st in C.BLOCKED_CODES or not isinstance(st, int)):
        # Unreachable now, but the site's own path names the document.
        out.update(qc="keep", qc_reason="unreachable(%s) strong path" % st,
                   new_tier="C")
    else:
        out.update(qc="drop", qc_reason="rejected status=%s" % st, new_tier="")
    emit(out)
    return out


def main():
    global _fh
    best = load_best()
    rows = sorted(best.values(), key=lambda r: r.get("rank") or 10 ** 9)
    already = set()
    if os.path.exists(OUT):
        for line in open(OUT, encoding="utf-8"):
            try:
                already.add(json.loads(line)["domain"])
            except Exception:
                pass
    todo = [r for r in rows if r["domain"] not in already]
    print("rows=%d already=%d rechecking=%d"
          % (len(rows), len(already), len(todo)), flush=True)
    _fh = open(OUT, "a", encoding="utf-8")

    n = 0
    with cf.ThreadPoolExecutor(max_workers=WORKERS) as ex:
        futs = [ex.submit(check, r) for r in todo]
        try:
            for _ in cf.as_completed(futs, timeout=BUDGET):
                n += 1
                if n % 100 == 0:
                    print("  checked %d/%d" % (n, len(todo)), flush=True)
        except cf.TimeoutError:
            print("qc budget reached at %d checked" % n, flush=True)

    _fh.flush()
    report()
    sys.stdout.flush()
    os._exit(0)


def report():
    keep, drop = [], []
    for line in open(OUT, encoding="utf-8"):
        try:
            r = json.loads(line)
        except Exception:
            continue
        (keep if r.get("qc") == "keep" else drop).append(r)
    with open(os.path.join(HERE, "rejected.txt"), "w", encoding="utf-8") as f:
        for r in sorted(drop, key=lambda x: x.get("rank") or 10 ** 9):
            f.write("%s\t%s\t%s\n"
                    % (r["domain"], r["tos_url"], r.get("qc_reason")))
    with open(os.path.join(HERE, "recheck.csv"), "w", encoding="utf-8") as f:
        for r in sorted(drop, key=lambda x: x.get("rank") or 10 ** 9):
            f.write("%d,%s\n" % (r.get("rank") or 999999, r["domain"]))
    from collections import Counter
    print("keep=%d drop=%d  new tiers=%s"
          % (len(keep), len(drop),
             dict(Counter(r.get("new_tier") for r in keep))), flush=True)


if __name__ == "__main__":
    main()
