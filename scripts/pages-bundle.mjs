// After `vite build`, makes the output deployable on Cloudflare Pages too (advanced mode), whatever the
// project's output directory is set to (`dist/client` or `dist`):
//   <out>/_worker.js/   the server bundle (Pages runs it for every request not excluded below)
//   <out>/_routes.json  static files served directly by Pages, without invoking the worker
// Workers (`wrangler deploy`) keeps using dist/client as its assets directory; .assetsignore keeps the server
// bundle out of the public assets there.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../dist/", import.meta.url).pathname;
const client = join(root, "client");
const server = join(root, "server");
if (!existsSync(join(server, "index.js"))) {
  console.error("pages-bundle: dist/server/index.js manquant (lancez vite build d'abord)");
  process.exit(1);
}

const skip = (name) => name.endsWith(".map") || name === "wrangler.json" || name === ".vite";

// Source maps are not shipped with the Pages bundle, so their references are removed too.
function stripSourceMaps(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) stripSourceMaps(path);
    else if (entry.endsWith(".js")) writeFileSync(path, readFileSync(path, "utf8").replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, "\n"));
  }
}

function copyServer(target) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(server)) {
    if (skip(entry)) continue;
    cpSync(join(server, entry), join(target, entry), { recursive: true, filter: (src) => !src.endsWith(".map") });
  }
  stripSourceMaps(target);
}

// Static entries at the top of the client output: folders become "/name/*", files "/name".
const staticEntries = readdirSync(client).filter((name) => !name.startsWith("_") && !name.startsWith("."));
const exclude = staticEntries.map((name) => (statSync(join(client, name)).isDirectory() ? `/${name}/*` : `/${name}`));
const routes = JSON.stringify({ version: 1, include: ["/*"], exclude: exclude.slice(0, 99) }, null, 2);

// 1. Output directory = dist/client
copyServer(join(client, "_worker.js"));
writeFileSync(join(client, "_routes.json"), routes);
writeFileSync(join(client, ".assetsignore"), "_worker.js\n_routes.json\n.assetsignore\n");

// 2. Output directory = dist
copyServer(join(root, "_worker.js"));
writeFileSync(join(root, "_routes.json"), routes);
for (const name of staticEntries) cpSync(join(client, name), join(root, name), { recursive: true });
// Cache and content-type rules for static files (Cloudflare Pages _headers).
if (existsSync(join(client, "_headers"))) cpSync(join(client, "_headers"), join(root, "_headers"));

// In a Cloudflare Pages build (CF_PAGES=1) the Workers deploy redirect is not used and would make wrangler
// read the Workers configuration instead of the Pages output: remove it there only.
if (process.env.CF_PAGES === "1") {
  rmSync(new URL("../.wrangler/deploy/config.json", import.meta.url).pathname, { force: true });
}

console.log(`pages-bundle: _worker.js prêt (${exclude.length} chemins statiques servis directement).`);
