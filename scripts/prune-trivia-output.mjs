#!/usr/bin/env node
/**
 * prune-trivia-output.mjs — MEM-REBOOT Wave 3 产物级旧知识页清理
 * ════════════════════════════════════════════════════════════════════════
 * 决策 C 甲：约 697 个 /quiz/* 旧知识页由 Pages Function 返回 410 Gone，
 * 因此生产产物 dist/ 中绝不能残留这些静态 HTML，否则既浪费发布体积，
 * 又会让产物级门禁无法区分「真下线」与「只是加了 410 Function」。
 *
 * 本脚本在 vite build + gen-core-locales 之后、filter-sitemap --validate 之前运行：
 *   1. 删除 dist/quiz/ 与 dist/<lang>/quiz/ 全部目录
 *   2. 删除 dist/sitemap-quiz.xml
 *   3. 从 dist/sitemap.xml 中移除所有 /quiz/ <url> 块
 *   4. 从 dist/sitemap-daily.xml 中移除任何 /quiz/ <url> 块（防御性）
 *   5. 从 dist/robots.txt 移除 sitemap-quiz.xml 声明并 Disallow: /quiz/
 *
 * 幂等：重复执行结果一致；源码 public/ 不改动（历史单测仍可读源页）。
 */
import { readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dist = join(root, 'dist');
const LANGS = ['zh', 'ja', 'de', 'es', 'fr'];

/** 已下线的旧知识页路径（不含 /quiz/ —— 那是 410，独立统计） */
function isRetiredKnowledgePath(block) {
  const m = /<loc>([^<]+)<\/loc>/.exec(block);
  if (!m) return false;
  let p = '';
  try { p = new URL(m[1]).pathname; } catch { return false; }
  p = p.replace(/^\/(zh|ja|de|es|fr)(?=\/|$)/, '') || '/';
  if (p === '/train' || p === '/train.html') return true;
  if (p === '/play' || p === '/play/' || p === '/play.html') return true;
  if (p === '/games/knowledge-duel' || p.startsWith('/games/knowledge-duel/')) return true;
  if (p === '/how-to-play/memory-match' || p.startsWith('/how-to-play/memory-match/')) return true;
  return false;
}

async function stripQuizUrls(file) {
  if (!existsSync(file)) return 0;
  const src = await readFile(file, 'utf8');
  let removed = 0;
  const out = src.replace(/<url>[\s\S]*?<\/url>\s*/g, (block) => {
    if (/\/quiz\//.test(block) || isRetiredKnowledgePath(block)) { removed++; return ''; }
    return block;
  });
  if (removed) await writeFile(file, out, 'utf8');
  return removed;
}

async function main() {
  let dirs = 0;
  for (const rel of ['quiz', ...LANGS.map((l) => join(l, 'quiz'))]) {
    const p = join(dist, rel);
    if (existsSync(p)) { await rm(p, { recursive: true, force: true }); dirs++; }
  }

  const quizSitemap = join(dist, 'sitemap-quiz.xml');
  if (existsSync(quizSitemap)) await rm(quizSitemap, { force: true });

  const smRemoved = await stripQuizUrls(join(dist, 'sitemap.xml'));
  const dailyRemoved = await stripQuizUrls(join(dist, 'sitemap-daily.xml'));

  const robots = join(dist, 'robots.txt');
  if (existsSync(robots)) {
    let txt = await readFile(robots, 'utf8');
    txt = txt.replace(/^Sitemap:\s*https:\/\/www\.memoryduel\.com\/sitemap-quiz\.xml\r?\n/gm, '');
    txt = txt.replace(/^# \/quiz\/[^\r\n]*\r?\n/gm, '');
    if (!txt.includes('Disallow: /quiz/')) {
      txt = txt.replace('Disallow: /data/', 'Disallow: /data/\nDisallow: /quiz/');
    }
    await writeFile(robots, txt, 'utf8');
  }

  // 记录清理统计供门禁核对（不进产物）
  const entries = await readdir(dist).catch(() => []);
  console.log(`[prune-trivia] 已删除 ${dirs} 个 quiz 目录、sitemap-quiz.xml；` +
    `移除 sitemap.xml ${smRemoved} 条 /quiz/ URL、sitemap-daily.xml ${dailyRemoved} 条；dist 顶层 ${entries.length} 项`);
}

main().catch((e) => { console.error('[prune-trivia] 失败:', e); process.exit(1); });
