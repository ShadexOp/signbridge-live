// Renders frames of the 3D hand for each letter into $WORK/frames/<L>/NNN.png.
//   node gen.mjs A,B,C      (resumable: letters with a "done" marker are skipped)
// Static letters sway +-29 degrees so the shape can be seen from several angles. J and Z play their real
// movement. The page clock is virtual, so frames are exact no matter how slow software rendering is.
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const WORK = process.env.WORK ?? "/tmp/asl-gifs";
const letters = process.argv[2].split(",");
const root = `${WORK}/harness`;
const server = http.createServer((req, res) => {
  const f = path.join(root, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary" }[path.extname(f)] ?? "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(5599);
const browser = await puppeteer.launch({ args: [...chromium.args, "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], executablePath: await chromium.executablePath(), headless: "shell" });
const page = await browser.newPage(); await page.setViewport({ width: 360, height: 360 });
await page.goto("http://127.0.0.1:5599/", { waitUntil: "load" });
await page.evaluate(() => window.ready);
const N = 24, AMP = 0.5, FPS = 12, DT = 1000 / FPS;
for (const L of letters) {
  const dir = `${WORK}/frames/${L}`;
  if (fs.existsSync(`${dir}/done`)) { console.log(L, "already done"); continue; }
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const moves = await page.evaluate((l) => window.showStill(l), L);
  await page.evaluate(() => window.__run(30, 16)); // settle pose and view (easing is frame based)
  const save = (i, url) => fs.writeFileSync(`${dir}/${String(i).padStart(3, "0")}.png`, Buffer.from(url.split(",")[1], "base64"));
  const grab = async (i, dt, spin = 0) => save(i, await page.evaluate((dt, spin) => { if (spin) window.spin(spin); window.__advance(dt); return document.querySelector("#stage canvas").toDataURL("image/png"); }, dt, spin));
  if (!moves) {
    let prev = 0;
    for (let i = 0; i < N; i++) { const yaw = AMP * Math.sin((2 * Math.PI * i) / N); await grab(i, 16, yaw - prev); prev = yaw; }
  } else {
    const total = await page.evaluate((l) => window.poses[l].motion.reduce((t, s) => t + s.duration, 0), L);
    await page.evaluate((l) => { window.playMotion(l); }, L);
    let i = 0;
    for (let t = 0; t <= total + 500; t += DT) { const first = i === 0; await grab(i++, first ? 1 : DT); } // +500 ms hold on the last step
  }
  fs.writeFileSync(`${dir}/done`, "1");
  console.log(L, moves ? "motion" : "sway", fs.readdirSync(dir).filter((f) => f.endsWith(".png")).length, "frames");
}
await browser.close(); server.close();
