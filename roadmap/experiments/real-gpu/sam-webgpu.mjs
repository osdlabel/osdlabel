// Repeated WebGPU timings for SAM. The PoC's bench hard-codes 0-1 WebGPU reps
// (it was written for a software GPU). Usage: node sam-webgpu.mjs <poc-sam dir> <out.json>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [app, out] = process.argv.slice(2);
const req = createRequire(path.join(app, 'package.json'));
const { createServer } = await import(
  pathToFileURL(path.join(app, 'node_modules/vite/dist/node/index.js'))
);
const { chromium } = req('playwright');
process.chdir(app);
const server = await createServer({
  configFile: path.join(app, 'vite.config.mjs'),
  server: { port: 5480, strictPort: true, hmr: false, watch: null },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  headless: false,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
  ],
});
const rows = [];
try {
  for (const model of ['mobile_sam', 'sam2_tiny_real'])
    for (const half of ['encoder', 'decoder']) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto('http://localhost:5480/bench-models.html');
      await page.waitForFunction(() => typeof window.__runModelBench === 'function', null, {
        timeout: 30000,
      });
      const cfg = {
        model,
        encoderEp: half === 'encoder' ? 'webgpu' : 'wasm',
        decoderEp: half === 'decoder' ? 'webgpu' : 'wasm',
        threads: 4,
        encoderReps: half === 'encoder' ? 10 : 0,
        decoderReps: half === 'decoder' ? 20 : 0,
        decoderWarmups: half === 'decoder' ? 3 : 0,
      };
      const r = await Promise.race([
        page
          .evaluate((c) => window.__runModelBench(c), cfg)
          .catch((e) => ({ config: cfg, error: String(e.message ?? e) })),
        new Promise((d) => setTimeout(() => d({ config: cfg, error: 'timeout 60 s' }), 60000)),
      ]);
      rows.push(r);
      const s = (x) => x && `${x.median} [${x.min}-${x.max}] n=${x.n}`;
      console.log(
        model,
        half,
        r.error ?? {
          first: r.firstEncode,
          encode: s(r.encode),
          decodeClick: s(r.decodeClick),
          box: s(r.decodeBoxPoints),
        },
      );
      await context.close();
    }
} finally {
  fs.writeFileSync(out, JSON.stringify(rows, null, 2));
  await browser.close();
  await server.close();
}
process.exit(0);
