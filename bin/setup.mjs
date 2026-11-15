#!/usr/bin/env node
// One-time setup, into ~/.cache/excalidraw-aws-arch (or EXCALIDRAW_AWS_ARCH_HOME):
//   1. the npm packages in the plugin's package.json (Excalidraw, esbuild, Playwright)
//   2. Playwright's Chromium, in Playwright's usual cache (skipped when it is already there)
//   3. the full AWS Architecture Icons package from https://aws.amazon.com/architecture/icons/,
//      flattened to <home>/icons/<original name>.svg
//   4. python-pptx and its dependencies (lib/slides/requirements.txt) in <home>/venv, for bin/slides.mjs
// Re-running is cheap: each step is skipped when it is already done. --force redoes them all;
// --icons refreshes only the icon package (e.g. after AWS publishes a new release).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOME, PLUGIN_ROOT, PYTHON, VENV } from "../lib/home.mjs";

const args = new Set(process.argv.slice(2));
const force = args.has("--force");
const onlyIcons = args.has("--icons");
const ICONS_PAGE = "https://aws.amazon.com/architecture/icons/";
// The release the bundled icons come from; used if the page can't be read.
const FALLBACK_ZIP =
  "https://d1.awsstatic.com/onedam/marketing-channels/website/public/shared/architecture-icon-release/Icon-package_07312026.5846e92413caa21490223536cc97f1269e44fa92.zip";

const run = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, stdio: "inherit" });

// package.json and the lockfile are copied from the plugin; `npm ci` installs exactly the locked tree.
function installPackages() {
  const files = ["package.json", "package-lock.json"];
  const same = files.every((f) => {
    const have = path.join(HOME, f);
    return fs.existsSync(have) && fs.readFileSync(have, "utf8") === fs.readFileSync(path.join(PLUGIN_ROOT, f), "utf8");
  });
  if (!force && same && fs.existsSync(path.join(HOME, "node_modules"))) {
    console.log("npm packages: up to date");
    return;
  }
  fs.mkdirSync(HOME, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(PLUGIN_ROOT, f), path.join(HOME, f));
  console.log(`npm packages -> ${HOME}`);
  run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], HOME);
}

function installChromium() {
  const cli = path.join(HOME, "node_modules", "playwright-core", "cli.js");
  console.log("chromium: checking Playwright's browser cache");
  run(process.execPath, [cli, "install", "chromium-headless-shell"], HOME);
}

async function zipUrl() {
  try {
    const html = await (await fetch(ICONS_PAGE)).text();
    const m = html.match(/https:\/\/[^"'\s]*\/Icon-package_[^"'\s]*\.zip/);
    if (m) return m[0];
  } catch {}
  console.log("  could not read the icons page; using the 07312026 release");
  return FALLBACK_ZIP;
}

async function installIcons() {
  const dir = path.join(HOME, "icons");
  const stamp = path.join(dir, "PACKAGE.txt");
  const url = await zipUrl();
  const release = path.basename(url).replace(/\.[0-9a-f]{40}\.zip$|\.zip$/, "");
  if (!force && fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8").startsWith(release)) {
    console.log(`AWS icons: ${release} already installed`);
    return;
  }
  // The archive is untrusted data: unpack it into a fresh, empty directory and only copy SVGs out.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aws-icons-"));
  try {
    console.log(`AWS icons: downloading ${release}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const zip = path.join(tmp, "icons.zip");
    fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    run("unzip", ["-q", zip, "-d", path.join(tmp, "x")]);
    const next = `${dir}.new`;
    fs.rmSync(next, { recursive: true, force: true });
    fs.mkdirSync(next, { recursive: true });
    let n = 0;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isSymbolicLink() || e.name === "__MACOSX" || e.name.startsWith("._")) continue;
        if (e.isDirectory()) walk(p);
        else if (e.isFile() && /^[\w.+-]+\.svg$/.test(e.name)) {
          fs.copyFileSync(p, path.join(next, e.name));
          n += 1;
        }
      }
    };
    walk(path.join(tmp, "x"));
    fs.writeFileSync(path.join(next, "PACKAGE.txt"), `${release}\n${url}\n`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(next, dir);
    console.log(`AWS icons: ${n} files -> ${dir}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// A venv, so the pinned versions don't touch the system Python. PYTHON=/path/to/python3 picks the interpreter.
function installPython() {
  const req = path.join(PLUGIN_ROOT, "lib", "slides", "requirements.txt");
  const have = path.join(VENV, "requirements.txt");
  if (!force && fs.existsSync(PYTHON) && fs.existsSync(have) && fs.readFileSync(have, "utf8") === fs.readFileSync(req, "utf8")) {
    console.log("python-pptx: up to date");
    return;
  }
  console.log(`python-pptx -> ${VENV}`);
  // Only bin/slides.mjs needs Python: without it, drawing still works, so warn instead of failing.
  try {
    if (force) fs.rmSync(VENV, { recursive: true, force: true });
    if (!fs.existsSync(PYTHON)) run(process.env.PYTHON ?? "python3", ["-m", "venv", VENV]);
    run(PYTHON, ["-m", "pip", "install", "--quiet", "--disable-pip-version-check", "-r", req]);
    fs.copyFileSync(req, have);
  } catch (e) {
    console.log(`  skipped: ${e.message.split("\n")[0]}`);
    console.log("  slides need Python 3.10 or later (set PYTHON=/path/to/python3); drawing works without it");
  }
}

if (!onlyIcons) {
  installPackages();
  installChromium();
  installPython();
}
await installIcons();
console.log("ready");
