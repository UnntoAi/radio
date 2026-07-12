// Cloudflare Pages Function — 替代 Vercel / 本地的 CORS 代理
// 文件路径: functions/api/proxy.js
// 访问路径: /api/proxy?url=<编码后的流地址>

export const onRequestGet = async (context) => {
  const url = new URL(context.request.url);
  const u = url.searchParams.get('url');

  if (!u) {
    return new Response('missing url', { status: 400 });
  }

  let target;
  try {
    target = new URL(u);
  } catch (e) {
    return new Response('bad url', { status: 400 });
  }

  try {
    const r = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': target.origin + '/',
        'Accept': '*/*',
      },
    });

    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const headers = new Headers();
    headers.set('Access-Control-Allow-Origin', '*');

    // 对 m3u8 播放列表：改写分片地址，让 hls.js 也走代理
    const looksPlaylist = ct.includes('mpegurl') || u.toLowerCase().endsWith('.m3u8');
    if (looksPlaylist) {
      const text = await r.text();
      if (text.replace(/^\uFEFF/, '').trimStart().startsWith('#EXTM3U')) {
        const lines = text.split(/\r?\n/).map((line) => {
          const t = line.trim();
          if (!t || t.startsWith('#')) return line;
          try {
            const abs = new URL(t, u).href;
            return '/api/proxy?url=' + encodeURIComponent(abs);
          } catch (e) {
            return line;
          }
        });
        headers.set('Content-Type', 'application/vnd.apple.mpegurl');
        headers.set('Cache-Control', 'no-cache');
        return new Response(lines.join('\n'), { status: r.status, headers });
      }
      headers.set('Content-Type', ct || 'text/plain; charset=utf-8');
      return new Response(text, { status: r.status, headers });
    }

    // 非 m3u8：直接透传
    headers.set('Content-Type', ct || 'application/octet-stream');
    const cd = r.headers.get('content-length');
    if (cd) headers.set('Content-Length', cd);
    return new Response(r.body, { status: r.status, headers });
  } catch (err) {
    return new Response('proxy error: ' + err.message, { status: 502 });
  }
};
