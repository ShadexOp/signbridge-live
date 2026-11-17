#!/usr/bin/env bash
# Builds the headless-browser render harness used to make the animated letter GIFs.
# Usage:  WORK=/tmp/asl-gifs bash tools/asl-gifs/setup.sh
# Needs: node 20+, git, internet access (npm + GitHub). The hand model and poses come from the MIT-licensed
# Sema project (https://github.com/lanixiligan/sema), whose rig builds on the WebXR generic hand model (MIT).
set -euo pipefail
WORK="${WORK:-/tmp/asl-gifs}"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$WORK" && cd "$WORK"
[ -d sema ] || git clone --depth 1 https://github.com/lanixiligan/sema.git
rm -rf harness && mkdir -p harness/letters
cp -r sema/src/hand-model harness/hand-model
cp sema/public/languages/asl/letters/[A-Z].json harness/letters/
cp harness/hand-model/models/hand-right.glb harness/
# The page is read back with toDataURL(), so the drawing buffer must survive between frames.
sed -i 's/new THREE.WebGLRenderer({ antialias: true, alpha: !background })/new THREE.WebGLRenderer({ antialias: true, alpha: !background, preserveDrawingBuffer: true })/' harness/hand-model/hand.js
grep -q "preserveDrawingBuffer: true" harness/hand-model/hand.js
cat > harness/main.js <<'JS'
import { createHand } from "./hand-model/hand.js";
const hand = createHand(document.getElementById("stage"), { mode: "light", numbers: false, controls: false, zoom: false, modelUrl: "/hand-right.glb" });
window.ready = hand.ready;
window.poses = {};
window.showStill = async (L) => { window.poses[L] ??= await (await fetch(`/letters/${L}.json`)).json(); hand.setPose(window.poses[L], { instant: true }); hand.resetView(); return !!window.poses[L].motion; };
window.playMotion = (L) => hand.playMotion(window.poses[L]);
window.spin = (a) => hand.spinBy(a);
JS
cat > harness/index.html <<'HTML'
<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#e6eaf0}#stage{width:360px;height:360px}</style></head>
<body><div id="stage"></div>
<script>
// Virtual clock: the page only advances when the driver says so, so every frame is deterministic.
let q = [], vt = 0;
window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
window.cancelAnimationFrame = () => {};
performance.now = () => vt;
window.__advance = (dt) => { vt += dt; const cbs = q; q = []; cbs.forEach((cb) => cb(vt)); };
window.__run = (n, dt) => { for (let i = 0; i < n; i++) window.__advance(dt); };
</script>
<script type="module" src="/bundle.js"></script></body></html>
HTML
[ -f package.json ] || npm init -y >/dev/null
npm i three@0.186.1 esbuild puppeteer-core @sparticuz/chromium 2>&1 | tail -1
cp "$HERE/gen.mjs" "$HERE/mkgif.py" .
npx esbuild harness/main.js --bundle --format=esm --outfile=harness/bundle.js --loader:.glb=file
echo "Harness ready in $WORK"
