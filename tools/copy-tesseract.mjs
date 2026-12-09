/**
 * 把 tesseract.js 的 worker / wasm core / 语言模型复制到 `public/tesseract/`。
 * 这些文件要跟着站点一起发布，所以不能靠 CDN，也不能留在 node_modules 里。
 *
 *   node tools/copy-tesseract.mjs
 *
 * 升级 tesseract.js 之后要重跑一次：core 的文件名带 ABI，版本对不上会 404。
 * 四个 core 变体都要放：新版浏览器先试 relaxed-simd，缺了才退回 simd / 普通版。
 */
import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules");
const to = join(root, "public", "tesseract");

const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm", "tesseract-core-lstm.wasm"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm", "tesseract-core-simd-lstm.wasm"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  [
    "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm",
    "tesseract-core-relaxedsimd-lstm.wasm",
  ],
  [
    "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
    "tesseract-core-relaxedsimd-lstm.wasm.js",
  ],
];

await mkdir(to, { recursive: true });
for (const [source, name] of files) {
  const target = join(to, name);
  await copyFile(join(from, source), target);
  const { size } = await stat(target);
  console.log(`${name}  ${(size / 1024 / 1024).toFixed(2)} MB`);
}

// 语言模型不在 npm 包里（tesseract.js 运行时才下载），发布时是仓库里的文件。
// 缺了就提示去哪拿：https://github.com/naptha/tessdata/tree/gh-pages/4.0.0_best（eng.traineddata）
const lang = join(to, "eng.traineddata");
try {
  const { size } = await stat(lang);
  console.log(`eng.traineddata  ${(size / 1024 / 1024).toFixed(2)} MB`);
} catch {
  console.warn("缺 eng.traineddata：从 naptha/tessdata 下载 4.0.0 的 eng.traineddata 放进来");
}
