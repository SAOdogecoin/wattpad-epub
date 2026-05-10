module.exports = async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'Missing url' });

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json',
  };

  try {
    // List URL: wattpad.com/list/123456789-title
    const listMatch = url.match(/wattpad\.com\/list\/(\d+)/);
    if (listMatch) {
      const id = listMatch[1];
      const r = await fetch(
        `https://www.wattpad.com/api/v3/lists/${id}?fields=stories(id,url,title)&limit=200`,
        { headers }
      );
      if (!r.ok) throw new Error(`List API ${r.status}`);
      const data = await r.json();
      const urls = (data.stories || []).map(s => s.url).filter(Boolean);
      return res.json({ urls, count: urls.length });
    }

    // User stories URL: wattpad.com/user/USERNAME/stories or wattpad.com/user/USERNAME
    const userMatch = url.match(/wattpad\.com\/(?:user\/)?([^\/\?\s]+)/);
    if (userMatch) {
      const username = userMatch[1];
      if (['story','list','browse','home','login'].includes(username)) {
        return res.status(400).json({ error: 'Not a list or user URL' });
      }
      const r = await fetch(
        `https://www.wattpad.com/api/v3/users/${username}/stories?fields=stories(id,url,title)&limit=200`,
        { headers }
      );
      if (!r.ok) throw new Error(`User API ${r.status}`);
      const data = await r.json();
      const urls = (data.stories || []).map(s => s.url).filter(Boolean);
      return res.json({ urls, count: urls.length });
    }

    return res.status(400).json({ error: 'Could not parse URL type' });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
