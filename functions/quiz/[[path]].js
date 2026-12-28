/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · /quiz/* 旧知识页 410 Gone（决策 C 甲）
   ───────────────────────────────────────────────────────────────
   · 约 697 个旧 trivia 知识页已下线，统一由 Pages Function 返回 410 Gone
     + 记忆游戏推荐 HTML，绝不使用 301/302，也不自动跳转任何域名。
   · 只接受 GET/HEAD，其余方法 405；不反射请求路径到 HTML（防 XSS）。
   · 本 Function 不读任何环境密钥、不做外部请求、不写存储。
   ═══════════════════════════════════════════════════════════════ */

const GAMES = [
  { slug: 'sequence-memory', title: 'Sequence Memory', desc: 'Repeat the flashing tile sequence, step by step.' },
  { slug: 'number-recall', title: 'Number Recall', desc: 'Hold a growing digit string in working memory.' },
  { slug: 'chimp-test', title: 'Chimp Test', desc: 'Tap numbers 1..N in ascending order on a 5×5 grid.' },
  { slug: 'emoji-ghost', title: 'Emoji Recall', desc: 'Spot the emoji you just saw from four lookalikes.' },
];

const HTML = `<!DOCTYPE html>
<html lang="en" data-site="memory">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, follow">
<title>Page retired — MemoryDuel memory games</title>
<link rel="icon" type="image/svg+xml" href="/assets/img/favicon.svg">
<style>
:root{color-scheme:light dark}
body{margin:0;background:#F4F5F9;color:#12131F;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif}
@media (prefers-color-scheme:dark){body{background:#12131F;color:#F4F5F9}}
.wrap{max-width:720px;margin:0 auto;padding:48px 20px 72px}
.badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#E6194B;color:#fff;font-size:12px;font-weight:700;letter-spacing:.06em}
h1{font-size:clamp(28px,5vw,40px);line-height:1.2;margin:16px 0 10px}
p.lead{opacity:.8;margin:0 0 28px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
a.card{display:block;padding:16px 18px;border:1px solid rgba(128,128,128,.28);border-radius:14px;color:inherit;text-decoration:none;background:rgba(128,128,128,.05)}
a.card:hover{border-color:#4363D8}
a.card strong{display:block;font-size:17px;margin-bottom:4px}
a.card span{font-size:13px;opacity:.75}
.cta{display:inline-block;margin:28px 12px 0 0;padding:12px 20px;border-radius:12px;background:#4363D8;color:#fff;font-weight:700;text-decoration:none}
.alt{display:inline-block;margin-top:28px;font-size:14px;opacity:.8}
</style>
</head>
<body>
<main class="wrap">
  <span class="badge">410 · Gone</span>
  <h1>This knowledge page has retired.</h1>
  <p class="lead">MemoryDuel is now a pure memory-game site. Pick a game below and start playing — no account needed.</p>
  <div class="grid">
    ${GAMES.map((g) => `<a class="card" href="/games/${g.slug}/"><strong>${g.title}</strong><span>${g.desc}</span></a>`).join('\n    ')}
  </div>
  <a class="cta" href="/">Play the Daily Mix →</a>
  <a class="alt" href="https://www.recallduel.com" rel="noopener noreferrer">Looking for 1v1 knowledge duels? Visit RecallDuel (opens in a new site)</a>
</main>
</body>
</html>`;

export function onRequest(context) {
  const method = (context && context.request && context.request.method) || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  return new Response(method === 'HEAD' ? null : HTML, {
    status: 410,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default { onRequest };
