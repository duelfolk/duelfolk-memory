// 把旧壳页面直接引用的 arena-md 样式从 src/styles 同步到 public/css（构建前执行）。
// how-to-play 是 public/ 下的原样拷贝页，不走 Vite 打包，只能引用 public 目录下可访问的副本。
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pairs = [
  ['src/styles/arena-md-shell.css', 'public/css/arena-md-shell.css'],
  ['src/styles/arena-md-lobby.css', 'public/css/arena-md-lobby.css'],
];
for (const [from, to] of pairs) {
  mkdirSync(dirname(resolve(root, to)), { recursive: true });
  copyFileSync(resolve(root, from), resolve(root, to));
}
console.log('[arena-css] synced src/styles/arena-md-{shell,lobby}.css → public/css/');
