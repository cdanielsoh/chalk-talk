// Where the plugin keeps what bin/setup.mjs installs: the npm packages, the full AWS icon package,
// the Python venv and the esbuild bundle cache. It lives outside the plugin directory, so a plugin update (which
// replaces that directory) doesn't wipe it. Override with EXCALIDRAW_AWS_ARCH_HOME.
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HOME = process.env.EXCALIDRAW_AWS_ARCH_HOME ?? path.join(os.homedir(), ".cache", "excalidraw-aws-arch");
export const NODE_MODULES = path.join(HOME, "node_modules");
export const CACHE_DIR = path.join(HOME, "cache");
// The official AWS icon package, downloaded by setup (the icons are not redistributed here).
export const ICON_DIR = path.join(HOME, "icons");
export const SETUP = `node ${path.join(PLUGIN_ROOT, "bin", "setup.mjs")}`;
// python-pptx for bin/slides.mjs, in its own venv.
export const VENV = path.join(HOME, "venv");
export const PYTHON = path.join(VENV, "bin", "python");

const req = createRequire(path.join(HOME, "package.json"));

function missing(name) {
  console.error(`error: ${name} is not installed. Run once: ${SETUP}`);
  process.exit(2);
}

// require() a dependency from HOME/node_modules, with a pointer to setup when it's missing.
export function dep(name) {
  try {
    return req(name);
  } catch (e) {
    if (e.code === "MODULE_NOT_FOUND" && String(e.message).includes(`'${name}'`)) missing(name);
    throw e;
  }
}

// Read from disk: some packages (Excalidraw) don't export their package.json.
export function depVersion(name) {
  const file = path.join(NODE_MODULES, name, "package.json");
  if (!fs.existsSync(file)) missing(name);
  return JSON.parse(fs.readFileSync(file, "utf8")).version;
}

// Top-level error handler for the CLIs: the message only, the stack with DEBUG=1.
export function fail(e) {
  console.error(process.env.DEBUG ? e : `error: ${e.message}`);
  process.exit(1);
}
