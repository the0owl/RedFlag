#!/usr/bin/env python
"""Pre-filter: keep only domains that resolve quickly.

getaddrinfo is a blocking OS call that ignores socket timeouts, so a domain
with broken DNS pins a crawler thread for up to a minute. Doing the DNS pass
first -- in a wide pool where a stuck thread costs nothing -- keeps those
domains out of the crawl entirely.

Writes resolvable.csv (rank,domain).
"""
import concurrent.futures as cf
import os
import socket
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
IN = os.path.join(HERE, "tranco_full.csv")
OUT = os.path.join(HERE, "resolvable.csv")

sys.path.insert(0, HERE)
from crawl_tos import is_infra  # noqa: E402


def resolves(domain):
    for host in (domain, "www." + domain):
        try:
            socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
            return True
        except Exception:
            continue
    return False


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 6000
    budget = float(sys.argv[2]) if len(sys.argv) > 2 else 240.0

    rows = []
    with open(IN, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if "," not in line:
                continue
            r, d = line.split(",", 1)
            d = d.strip().lower()
            if not r.isdigit() or "." not in d or is_infra(d):
                continue
            rows.append((int(r), d))
            if len(rows) >= limit:
                break

    ok, lock = [], threading.Lock()
    t0 = time.monotonic()
    with cf.ThreadPoolExecutor(max_workers=120) as ex:
        futs = {ex.submit(resolves, d): (r, d) for r, d in rows}
        try:
            for fut in cf.as_completed(futs, timeout=budget):
                r, d = futs[fut]
                try:
                    good = fut.result()
                except Exception:
                    good = False
                if good:
                    with lock:
                        ok.append((r, d))
        except cf.TimeoutError:
            print("dns budget reached; unresolved stragglers dropped", flush=True)

    ok.sort()
    with open(OUT, "w", encoding="utf-8") as f:
        for r, d in ok:
            f.write("%d,%s\n" % (r, d))
    print("checked=%d resolvable=%d dropped=%d elapsed=%ds"
          % (len(rows), len(ok), len(rows) - len(ok), time.monotonic() - t0))
    os._exit(0)


if __name__ == "__main__":
    main()
