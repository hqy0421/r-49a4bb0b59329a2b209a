import {readdir, mkdir, cp, rm} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "dist");
const directories = ["ir", "contract", "audit", "review", "press", "desk", "web", "samples"];
for (const folder of directories) {
  for (const name of await readdir(join(root, folder))) {
    if (!name.endsWith(".mjs")) continue;
    const run = spawnSync(process.execPath, ["--check", join(root, folder, name)], {stdio: "inherit"});
    if (run.status !== 0) process.exit(run.status ?? 1);
  }
}
await rm(output, {recursive: true, force: true});
await mkdir(output);
for (const folder of directories) {
  await cp(join(root, folder), join(output, folder), {recursive: true});
}
await cp(join(root, "index.html"), join(output, "index.html"));
console.log("Built static application:", output);
