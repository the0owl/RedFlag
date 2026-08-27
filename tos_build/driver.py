#!/usr/bin/env python
"""Driver: crawl in short-lived subprocesses so a hung socket can never stall.

Some sites accept a TCP connection and then never send a byte in a way that
survives socket timeouts, pinning a worker thread. Rather than fight that in
process, each batch runs as its own subprocess with an external kill. Records
are flushed one per line as they complete, so a killed batch loses only the
domains still in flight -- and those get recorded in skip.txt so the next round
does not retry them forever.
"""
import json
import os
import subprocess
import sys
import time
import concurrent.futures as cf

HERE = os.path.dirname(os.path.abspath(__file__))
RESOLVABLE = os.environ.get("LIST") or os.path.join(HERE, "resolvable.csv")
SKIP = os.path.join(HERE, os.environ.get("SKIP_FILE", "skip.txt"))
# Result filename prefix. A re-crawl writes results_fix_l<n>.jsonl so the
# exporter can tell corrected rows from the originals they replace.
PREFIX = os.environ.get("PREFIX", "results_l")
# A re-crawl deliberately revisits domains that were already processed.
IGNORE_DONE = os.environ.get("IGNORE_DONE", "0") == "1"

TARGET = int(os.environ.get("TARGET", "2100"))
BATCH = int(os.environ.get("BATCH", "120"))
LANES = int(os.environ.get("LANES", "3"))
LANE_BASE = int(os.environ.get("LANE_BASE", "0"))
TODO_OFFSET = int(os.environ.get("TODO_OFFSET", "0"))
WORKERS = os.environ.get("WORKERS", "40")
BUDGET = int(os.environ.get("BUDGET", "75"))
MAX_ATTEMPTS = 2


def load_state():
    done, found = set(), 0
    for fn in os.listdir(HERE):
        if not (fn.startswith("results") and fn.endswith(".jsonl")):
            continue
        # On a re-crawl only this run's own output counts as done, so the
        # earlier (rejected) records do not mask the domains being retried.
        if IGNORE_DONE and not fn.startswith(PREFIX):
            continue
        with open(os.path.join(HERE, fn), encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                except Exception:
                    continue
                done.add(r.get("domain"))
                if r.get("tos_url"):
                    found += 1
    attempts = {}
    if os.path.exists(SKIP):
        with open(SKIP, encoding="utf-8") as f:
            for line in f:
                d = line.strip()
                if d:
                    attempts[d] = attempts.get(d, 0) + 1
    return done, found, attempts


def run_lane(lane, domains):
    bf = os.path.join(HERE, "batch_%s%d.csv" % (PREFIX, lane))
    with open(bf, "w", encoding="utf-8") as f:
        for r, d in domains:
            f.write("%d,%s\n" % (r, d))
    env = dict(os.environ)
    env.update(PYTHONIOENCODING="utf-8", INPUT=bf, START="0", END="100000",
               OUT_FILE=os.path.join(HERE, "%s%d.jsonl" % (PREFIX, lane)),
               RUN_BUDGET=str(BUDGET), DOMAIN_BUDGET="26")
    if IGNORE_DONE:
        env["RESUME_PREFIX"] = PREFIX
    env.pop("DUMP_AFTER", None)
    try:
        subprocess.run([sys.executable, os.path.join(HERE, "crawl_tos.py"),
                        "100000", WORKERS],
                       cwd=HERE, env=env, timeout=BUDGET + 30,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        pass
    return lane


def main():
    rows = []
    with open(RESOLVABLE, encoding="utf-8") as f:
        for line in f:
            if "," in line:
                r, d = line.strip().split(",", 1)
                rows.append((int(r), d))

    t0 = time.monotonic()
    rnd = 0
    while True:
        done, found, attempts = load_state()
        if found >= TARGET:
            print("target reached: found=%d" % found, flush=True)
            break
        todo = [(r, d) for r, d in rows
                if d not in done and attempts.get(d, 0) < MAX_ATTEMPTS]
        if not todo:
            print("no domains left: found=%d" % found, flush=True)
            break
        # A second driver instance works further down the list so two instances
        # never dispatch the same batch.
        if TODO_OFFSET and len(todo) > TODO_OFFSET:
            todo = todo[TODO_OFFSET:]
        rnd += 1
        lanes = [todo[i * BATCH:(i + 1) * BATCH] for i in range(LANES)]
        lanes = [l for l in lanes if l]
        print("round %d: found=%d todo=%d dispatching %d lanes x %d "
              "(elapsed %ds)"
              % (rnd, found, len(todo), len(lanes), BATCH, time.monotonic() - t0),
              flush=True)

        with cf.ThreadPoolExecutor(max_workers=len(lanes)) as ex:
            list(ex.map(lambda a: run_lane(LANE_BASE + a[0], a[1]), list(enumerate(lanes))))

        # Anything dispatched but not recorded got killed mid-flight: count it
        # as an attempt so we stop retrying the same stalling sites.
        done2, _, _ = load_state()
        with open(SKIP, "a", encoding="utf-8") as f:
            for batch in lanes:
                for r, d in batch:
                    if d not in done2:
                        f.write(d + "\n")


if __name__ == "__main__":
    main()
