const JSZip = require('jszip');

function extractStoryId(url) {
  const m = url.match(/wattpad\.com\/(?:story\/)?(\d+)/);
  return m ? m[1] : null;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function sanitizeHtml(html) {
  return (html || '')
    .replace(/<br\s*>/gi,'<br/>').replace(/<hr\s*>/gi,'<hr/>')
    .replace(/<img([^>]*[^/])>/gi,'<img$1/>')
    .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/gi,'&amp;');
}

function chapterXhtml(title, content) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>${escapeXml(title)}</h1>
  ${content}
</body>
</html>`;
}

async function buildEpub(story, chapters, coverBuf, coverMime) {
  const zip = new JSZip();
  zip.file('mimetype','application/epub+zip',{compression:'STORE'});
  zip.file('META-INF/container.xml',`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
  zip.file('OEBPS/style.css',`body{font-family:Georgia,serif;margin:1em 2em;line-height:1.7}
h1{font-size:1.4em;margin-bottom:1em}
p{margin:0 0 .8em;text-indent:1.5em}
p:first-of-type{text-indent:0}`);

  const hasCover = !!coverBuf;
  const coverExt = coverMime === 'image/png' ? 'png' : 'jpg';
  const manifestItems = [], spineItems = [], navPoints = [];

  // Embed cover image + cover page (Kindle compatible)
  if (hasCover) {
    zip.file(`OEBPS/cover.${coverExt}`, coverBuf);
    zip.file('OEBPS/cover.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
  <title>Cover</title>
  <style type="text/css">body{margin:0;padding:0;text-align:center}img{max-width:100%;height:auto}</style>
</head>
<body><div><img src="cover.${coverExt}" alt="Cover"/></div></body>
</html>`);
    // cover-img must come before cover-page in manifest for Kindle
    manifestItems.push(`<item id="cover-img" href="cover.${coverExt}" media-type="${coverMime}" properties="cover-image"/>`);
    manifestItems.push(`<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="cover-page" linear="yes"/>`);
  }

  chapters.forEach((ch,i)=>{
    const id=`ch${String(i+1).padStart(4,'0')}`,fn=`${id}.xhtml`;
    zip.file(`OEBPS/${fn}`,chapterXhtml(ch.title,ch.content));
    manifestItems.push(`<item id="${id}" href="${fn}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${id}"/>`);
    navPoints.push(`<navPoint id="nav${i+1}" playOrder="${i+1}"><navLabel><text>${escapeXml(ch.title)}</text></navLabel><content src="${fn}"/></navPoint>`);
  });

  // <meta name="cover"> = EPUB2/Kindle legacy cover signal
  const coverMetaTag = hasCover ? `\n    <meta name="cover" content="cover-img"/>` : '';

  zip.file('OEBPS/content.opf',`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:title>${escapeXml(story.title)}</dc:title>
    <dc:creator>${escapeXml(typeof story.user==='object'?story.user?.name||'':'')}</dc:creator>
    <dc:description>${escapeXml(story.description||'')}</dc:description>
    <dc:language>en</dc:language>
    <dc:identifier id="uid">wattpad-${story.id}</dc:identifier>${coverMetaTag}
  </metadata>
  <manifest>
    <item id="style" href="style.css" media-type="text/css"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">${spineItems.join('')}</spine>
</package>`);

  zip.file('OEBPS/toc.ncx',`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD ncx 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="wattpad-${story.id}"/></head>
  <docTitle><text>${escapeXml(story.title)}</text></docTitle>
  <navMap>${navPoints.join('')}</navMap>
</ncx>`);

  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}

const BASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://www.wattpad.com/',
  'Origin': 'https://www.wattpad.com',
  'sec-ch-ua': '"Chromium";v="124","Google Chrome";v="124"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function safeFetch(url, extra={}, retries=3) {
  let lastErr;
  for (let i=0; i<=retries; i++) {
    try {
      const res = await fetch(url, { headers: { ...BASE_HEADERS, ...extra } });
      if (res.ok) return res;
      let body='';
      try { body = await res.text(); } catch {}
      console.error(`[fetch] ${res.status} ${url} →`, body.slice(0,300));

      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After')||'5');
        const wait = Math.max(retryAfter*1000, 5000) * (i+1);
        console.log(`[fetch] 429 rate-limit, waiting ${wait}ms`);
        await sleep(wait);
        lastErr = new Error(`Rate limited (429) — Wattpad is throttling requests`);
        continue;
      }
      lastErr = new Error(`HTTP ${res.status}: ${body.slice(0,120)||'(empty body)'}`);
      if (res.status !== 500) break;
    } catch(e) {
      lastErr = e;
      if (i < retries) await sleep(1000*(i+1));
    }
  }
  throw lastErr;
}

function partTextUrl(part) {
  if (part.text_url) {
    if (typeof part.text_url === 'string') return part.text_url;
    if (part.text_url.text) return part.text_url.text;
  }
  return `https://www.wattpad.com/apiv2/storytext?id=${part.id}`;
}

module.exports = async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'Missing url parameter' });

  const storyId = extractStoryId(url);
  if (!storyId) return res.status(400).json({ error: 'Cannot extract story ID from URL' });

  let story;
  try {
    const r = await safeFetch(
      `https://www.wattpad.com/api/v3/stories/${storyId}?fields=id,title,user,description,cover,parts`,
      { 'Accept': 'application/json, */*' }
    );
    story = await r.json();
    if (!story.id) throw new Error('Story not found or private');
    if (!story.parts?.length) throw new Error('No chapters found (story may be private or empty)');
  } catch(e) {
    console.error('[download] meta error:', e.message);
    return res.status(502).json({ error: `Story fetch failed: ${e.message}` });
  }

  // Fetch cover image (best-effort, don't fail download if cover fails)
  let coverBuf = null, coverMime = 'image/jpeg';
  if (story.cover) {
    try {
      const cr = await fetch(story.cover, {
        headers: { ...BASE_HEADERS, 'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8' }
      });
      if (cr.ok) {
        coverBuf = Buffer.from(await cr.arrayBuffer());
        const ct = (cr.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        coverMime = ct || 'image/jpeg';
      }
    } catch(e) { console.error('[download] cover fetch failed:', e.message); }
  }

  // Chapters — batch of 3 with 400ms between batches
  const BATCH = 3;
  const chapters = [];
  try {
    for (let i=0; i<story.parts.length; i+=BATCH) {
      const batch = story.parts.slice(i, i+BATCH);
      const results = await Promise.all(batch.map(async part => {
        const textUrl = partTextUrl(part);
        const r = await safeFetch(textUrl, { 'Accept': 'text/html, */*' });
        const html = await r.text();
        return { title: part.title||`Chapter ${i+1}`, content: sanitizeHtml(html) };
      }));
      chapters.push(...results);
      if (i+BATCH < story.parts.length) await sleep(400);
    }
  } catch(e) {
    console.error('[download] chapter error:', e.message);
    return res.status(502).json({ error: `Chapter fetch failed: ${e.message}` });
  }

  const epub = await buildEpub(story, chapters, coverBuf, coverMime);
  const authorName = typeof story.user==='object' ? (story.user?.name||'') : '';
  const filename = `${(story.title||'story').replace(/[^\w\s-]/g,'').replace(/\s+/g,'_').slice(0,80)}.epub`;

  res.setHeader('Content-Type','application/epub+zip');
  res.setHeader('Content-Disposition',`attachment; filename="${filename}"`);
  res.setHeader('Content-Length',epub.length);
  res.setHeader('X-Story-Title',encodeURIComponent(story.title||''));
  res.setHeader('X-Story-Author',encodeURIComponent(authorName));
  res.setHeader('X-Story-Cover',encodeURIComponent(story.cover||''));
  res.setHeader('X-Story-Filename',encodeURIComponent(filename));
  res.setHeader('Access-Control-Expose-Headers','X-Story-Title,X-Story-Author,X-Story-Cover,X-Story-Filename');
  res.send(epub);
};
