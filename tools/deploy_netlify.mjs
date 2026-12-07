/**
 * Upload dist/ to Netlify without a cloud build (build minutes are limited).
 *
 * Digests every file, asks Netlify which of them it does not have yet, and
 * uploads only those. Unchanged audio is already on their CDN, so a normal
 * content change uploads a handful of small files.
 *
 *   NETLIFY_AUTH_TOKEN=... node tools/deploy_netlify.mjs
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SITE_ID = process.env.NETLIFY_SITE_ID || "49346abc-76cc-413d-9ff5-f1901db5481d";
const TOKEN = process.env.NETLIFY_AUTH_TOKEN;
const DIR = process.argv[2] || "dist";
const API = "https://api.netlify.com/api/v1";

if (!TOKEN) {
  console.error("缺少 NETLIFY_AUTH_TOKEN");
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(DIR);
const digests = {};
const body = {};
for (const file of files) {
  const rel = "/" + relative(DIR, file).split(sep).join("/");
  digests[rel] = file;
  body[rel] = createHash("sha1").update(readFileSync(file)).digest("hex");
}

console.log(`共 ${files.length} 个文件，创建部署…`);
const createRes = await fetch(`${API}/sites/${SITE_ID}/deploys`, {
  method: "POST",
  headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ files: body }),
});
if (!createRes.ok) {
  console.error("创建部署失败", createRes.status, (await createRes.text()).slice(0, 300));
  process.exit(1);
}
const deploy = await createRes.json();
const required = deploy.required || [];
console.log(`需要上传 ${required.length} 个文件（其余已在 Netlify）`);

let done = 0;
const queue = [...required];
async function worker() {
  while (queue.length) {
    const rel = queue.shift();
    const file = digests[rel];
    if (!file) {
      console.warn("清单里有未知文件", rel);
      continue;
    }
    const res = await fetch(`${API}/deploys/${deploy.id}/files${encodeURI(rel)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/octet-stream" },
      body: readFileSync(file),
    });
    if (!res.ok) {
      console.error("上传失败", rel, res.status);
      process.exit(1);
    }
    done += 1;
    if (done % 10 === 0 || done === required.length) {
      console.log(`  上传 ${done}/${required.length}`);
    }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);

const check = await fetch(`${API}/deploys/${deploy.id}`, {
  headers: { Authorization: `Bearer ${TOKEN}` },
});
const final = await check.json();
console.log("状态:", final.state, final.deploy_ssl_url || final.url);
