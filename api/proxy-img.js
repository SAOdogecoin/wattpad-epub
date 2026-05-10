module.exports = async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).end();
  // Only proxy Wattpad image domains
  let parsed;
  try { parsed = new URL(url); } catch { return res.status(400).end(); }
  const allowed = ['img.wattpad.com', 'a.wattpad.com', 'www.wattpad.com'];
  if (!allowed.some(d => parsed.hostname === d || parsed.hostname.endsWith('.' + d))) {
    return res.status(403).end();
  }
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://www.wattpad.com/',
        'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
      }
    });
    if (!r.ok) return res.status(r.status).end();
    const buf = await r.arrayBuffer();
    const type = r.headers.get('content-type') || 'image/jpeg';
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.send(Buffer.from(buf));
  } catch (e) {
    res.status(502).end();
  }
};
