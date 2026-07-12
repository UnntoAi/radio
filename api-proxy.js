// Vercel Serverless Function — 替代本地 server.js 的 CORS 代理
// 用法: /api/proxy?url=<编码后的流地址>
export default async function handler(req, res) {
  const u = req.query.url;
  if (!u) {
    res.status(400).send('missing url');
    return;
  }

  let target;
  try {
    target = new URL(u);
  } catch (e) {
    res.status(400).send('bad url');
    return;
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
    res.setHeader('Access-Control-Allow-Origin', '*');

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
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(r.status).send(lines.join('\n'));
        return;
      }
      res.setHeader('Content-Type', ct || 'text/plain; charset=utf-8');
      res.status(r.status).send(text);
      return;
    }

    // 非 m3u8：直接透传
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', ct || 'application/octet-stream');
    const cd = r.headers.get('content-length');
    if (cd) res.setHeader('Content-Length', cd);
    res.status(r.status).send(buf);
  } catch (err) {
    res.status(502).send('proxy error: ' + err.message);
  }
}
