#!/usr/bin/env node
// Find AWS icon names for a spec.
//   icons.mjs lambda                 -> Arch_AWS-Lambda_64, Res_AWS-Lambda_Lambda-Function_48, ...
//   icons.mjs "load balancer" nat    -> one result list per query
//   icons.mjs --all bedrock          -> also the 16/48 px service sizes and dark variants
// Names are the official file names without .svg. Use Arch_*_64 for standalone services,
// Arch_*_32 or <Group>_32 for group corners, Res_*_48 for resources.
import { fail } from "../lib/home.mjs";
import { searchIcons } from "../lib/icons.mjs";

const argv = process.argv.slice(2);
const all = argv.includes("--all");
const queries = argv.filter((a) => a !== "--all");
if (queries.length === 0) {
  console.error("usage: icons.mjs [--all] <query> [<query> ...]");
  process.exit(1);
}
try {
  for (const q of queries) {
    const hits = searchIcons(q, { all });
    console.log(`${q}: ${hits.length ? "" : "no match"}`);
    for (const h of hits) console.log(`  ${h}`);
  }
} catch (e) {
  fail(e);
}
