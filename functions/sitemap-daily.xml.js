/* 2026-12-31：知识日挑战归档 sitemap 已退役。
   public/sitemap-daily.xml 已删除，但 CF 边缘曾缓存旧副本；用 Pages Function 强制 410，
   与其他退役知识页一致（不跳转、不返回旧内容）。仅 GET/HEAD；不读任何密钥。 */
export function onRequest(context) {
  const method = context.request.method;
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  return new Response('410 Gone: the knowledge-daily archive sitemap has been retired.\n', {
    status: 410,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
export default { onRequest };
