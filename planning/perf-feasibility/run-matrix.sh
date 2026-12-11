#!/usr/bin/env bash
# Re-runs every measurement in planning/TASK-122-FEASIBILITY.md sequentially (parallel runs would contend for CPU).
# usage: bash planning/perf-feasibility/run-matrix.sh   (from the repo root; ~30-40 min)
set -u
D=planning/perf-feasibility; F="node $D/feas.mjs"; R=${RUNS:-3}
cell() { name=$1; shift; [ -f $D/$name.json ] && { echo "skip $name (exists)"; return; }; echo "== $name"; $F "$@" --runs $R --out $D/$name.json > /dev/null 2> $D/$name.log || echo "FAILED $name"; }
[ -f $D/profile-main-signedin.json ] || node tools/perf/profile.mjs --runs 5 --idle-ms 65000 --out $D/profile-main-signedin.json > $D/profile-main-signedin.txt 2>/dev/null
[ -f $D/profile-main-hotspots.json ] || node tools/perf/profile.mjs --runs 1 --idle-ms 0 --hotspots --out $D/profile-main-hotspots.json > $D/profile-main-hotspots.txt 2>/dev/null
# (offline measured on desktop and mobile-9mbps only: it does not depend on link speed)
for auth in signedin signedout; do
  cell $auth-desktop-fast   --auth $auth --net fast   --cpu 1 --kinds cold,warm,offline
  cell $auth-mobile-9mbps   --auth $auth --net mobile --cpu 4 --kinds cold,warm,offline
  cell $auth-mobile-slow4g  --auth $auth --net slow4g --cpu 4 --kinds cold,warm
done
cell firstvisit-signedout-desktop-fast  --auth signedout --storage empty --net fast   --cpu 1 --kinds cold
cell firstvisit-signedout-mobile-9mbps  --auth signedout --storage empty --net mobile --cpu 4 --kinds cold
cell firstvisit-signedout-mobile-slow4g --auth signedout --storage empty --net slow4g --cpu 4 --kinds cold
cell firstvisit-signedin-mobile-9mbps   --auth signedin  --storage empty --net mobile --cpu 4 --kinds cold
cell firstvisit-signedin-mobile-slow4g  --auth signedin  --storage empty --net slow4g --cpu 4 --kinds cold
# sensitivity: where does warm signed-in time go?
cell sens-signedin-mobile-auth0    --auth signedin --net mobile --cpu 4 --kinds warm --auth-ms 0
cell sens-signedin-mobile-auth1500 --auth signedin --net mobile --cpu 4 --kinds warm --auth-ms 1500
cell sens-signedin-mobile-cpu6     --auth signedin --net mobile --cpu 6 --kinds warm
# decomposition: request/read timeline plus CPU self-time, warm and offline (--hotspots adds profiler overhead; use for attribution only)
cell decomp-signedin-desktop-fast  --auth signedin --net fast   --cpu 1 --kinds warm,offline --hotspots
cell decomp-signedin-mobile-9mbps  --auth signedin --net mobile --cpu 4 --kinds warm,offline --hotspots
cell decomp-signedin-mobile-slow4g --auth signedin --net slow4g --cpu 4 --kinds warm --hotspots
echo DONE2
