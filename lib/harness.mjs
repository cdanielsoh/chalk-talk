// Bundles @excalidraw/excalidraw with esbuild (cached per Excalidraw version and entry file),
// serves the bundle and Excalidraw's fonts on 127.0.0.1 for the length of a run, and opens it in
// headless Chromium. Nothing is reachable from outside the machine.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { CACHE_DIR, dep, depVersion, NODE_MODULES, PLUGIN_ROOT } from "./home.mjs";

const ENTRY = path.join(PLUGIN_ROOT, "lib", "browser-entry.js");
const FONTS = path.join(NODE_MODULES, "@excalidraw", "excalidraw", "dist", "prod", "fonts");

async function bundle() {
  const key = crypto.createHash("sha1").update(fs.readFileSync(ENTRY)).update(depVersion("@excalidraw/excalidraw")).digest("hex").slice(0, 12);
  const outfile = path.join(CACHE_DIR, `excalidraw-${key}.js`);
  if (fs.existsSync(outfile)) return outfile;
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  await dep("esbuild").build({
    entryPoints: [ENTRY],
    bundle: true,
    format: "iife",
    platform: "browser",
    outfile: `${outfile}.tmp`,
    minify: true,
    nodePaths: [NODE_MODULES],
    conditions: ["production"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.IS_PREACT": '"false"' },
    logLevel: "error",
  });
  fs.renameSync(`${outfile}.tmp`, outfile);
  return outfile;
}

function serve(bundleFile) {
  const html =
    '<!doctype html><meta charset="utf-8">' +
    "<style>html,body{margin:0;background:transparent}#out{display:inline-block}</style>" +
    "<script>window.EXCALIDRAW_ASSET_PATH = location.origin + '/';</script>" +
    '<body><div id="out"></div><script src="/bundle.js"></script></body>';
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    if (url === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(html);
    }
    if (url === "/bundle.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      return res.end(fs.readFileSync(bundleFile));
    }
    if (url.startsWith("/fonts/")) {
      const file = path.resolve(FONTS, url.slice("/fonts/".length));
      if (file.startsWith(FONTS + path.sep) && fs.existsSync(file)) {
        res.writeHead(200, { "content-type": "font/woff2", "access-control-allow-origin": "*" });
        return res.end(fs.readFileSync(file));
      }
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// scale: device pixels per scene pixel in the screenshots.
export async function openExcalidraw({ scale = 1 } = {}) {
  const file = await bundle();
  const server = await serve(file);
  const browser = await dep("playwright-core").chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: scale });
  page.on("pageerror", (e) => console.error("[browser]", e.message));
  page.on("console", (m) => {
    // Font subsetting has no worker in the IIFE bundle and runs on the main thread instead.
    if (m.type() === "error" && !m.text().includes("workers for subsetting")) console.error("[browser]", m.text());
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__archReady === true, null, { timeout: 30000 });
  return {
    page,
    async close() {
      await browser.close();
      server.close();
    },
  };
}
