// Official AWS Architecture Icons, looked up by their original file names (without .svg):
// Arch_<Service>_64 for standalone services, Arch_<Service>_32 for service-group corners,
// Res_<Service>_<Resource>_48 for resources, <Group>_32 (Region_32, Virtual-private-cloud-VPC_32, ...)
// for group boxes.
import fs from "node:fs";
import path from "node:path";
import { ICON_DIR, SETUP } from "./home.mjs";

let index = null;

// name -> absolute path.
export function iconIndex() {
  if (index) return index;
  if (!fs.existsSync(ICON_DIR)) throw new Error(`the AWS icon package is not installed. Run once: ${SETUP}`);
  index = new Map();
  for (const f of fs.readdirSync(ICON_DIR)) {
    if (f.endsWith(".svg") && !f.startsWith("._")) index.set(f.slice(0, -4), path.join(ICON_DIR, f));
  }
  return index;
}

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Short names people type, to the words of the official file names.
const ALIASES = {
  s3: "simple storage service", sqs: "simple queue service", sns: "simple notification service",
  ses: "simple email service", ecs: "elastic container service", eks: "elastic kubernetes service",
  ecr: "elastic container registry", efs: "elastic file system", ebs: "elastic block store",
  elb: "elastic load balancing", alb: "application load balancer", nlb: "network load balancer",
  iam: "identity and access management", kms: "key management service", msk: "managed streaming for apache kafka",
  cdk: "cloud development kit", ddb: "dynamodb", apigw: "api gateway", sfn: "step functions",
  quicksight: "quick", vpc: "virtual private cloud",
};

// Rank: the sizes the conventions use first, then shorter names.
function rank(name) {
  if (/^Arch_.*_64$/.test(name)) return 0;
  if (/^Res_.*_48(_Light)?$/.test(name)) return 1;
  if (/^[A-Z][^_]*_32$/.test(name) || /^AWS-Cloud(-logo)?_32$/.test(name)) return 2;
  if (/^Arch_.*_32$/.test(name)) return 3;
  if (/^Arch-Category_.*_64$/.test(name)) return 4;
  return 5;
}

// Icons in which every query word starts a word of the name ("nat" finds NAT-Gateway, not
// "Alternate"); a short name like "s3" also matches its full name. all=false hides the 16/48 px
// service sizes and the dark-background variants, which the conventions never use.
export function searchIcons(query, { all = false, limit = 40 } = {}) {
  const q = norm(query).split(" ").filter(Boolean);
  const variants = [q, q.flatMap((w) => (ALIASES[w] ?? w).split(" "))];
  const hits = [];
  for (const name of iconIndex().keys()) {
    if (!all && (/^Arch_.*_(16|48)$/.test(name) || /_Dark$/.test(name) || /^Arch-Category_.*_(16|32|48)$/.test(name))) continue;
    const parts = norm(name).split(" ");
    if (variants.some((words) => words.every((w) => parts.some((p) => p.startsWith(w))))) hits.push(name);
  }
  hits.sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b));
  return hits.slice(0, limit);
}

export function resolveIcon(name) {
  const p = iconIndex().get(name.replace(/\.svg$/, ""));
  if (p) return p;
  // Suggestions: the same words, then each cut to three letters (catches typos like "Lamda").
  const words = norm(name.replace(/^(Arch|Res)_/, "").replace(/_(16|32|48|64)(_Light|_Dark)?$/, "")).split(" ");
  let near = searchIcons(words.join(" "), { limit: 6 });
  if (!near.length) near = searchIcons(words.map((w) => w.slice(0, 3)).join(" "), { limit: 6 });
  throw new Error(`unknown icon "${name}"${near.length ? `; did you mean: ${near.join(", ")}` : ""}`);
}

// Renderer `files` entry for one icon, embedded as a data URL.
export function iconFile(name) {
  const svg = fs.readFileSync(resolveIcon(name));
  return { id: name, mimeType: "image/svg+xml", dataURL: `data:image/svg+xml;base64,${svg.toString("base64")}`, created: 1 };
}

// The icon's category colour: the first solid fill, which is its background tile.
export function iconColor(name) {
  const m = fs.readFileSync(resolveIcon(name), "utf8").match(/fill="(#[0-9a-fA-F]{6})"/);
  return m ? m[1].toLowerCase() : null;
}
