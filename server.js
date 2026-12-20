const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');

const app = express();
const PORT = process.env.PORT || 3000;

function normalizeUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toProxyPath(attrValue, baseUrl) {
  if (!attrValue || attrValue.startsWith('data:') || attrValue.startsWith('mailto:') || attrValue.startsWith('#')) {
    return attrValue;
  }
  try {
    const resolved = new URL(attrValue, baseUrl).href;
    return `/proxy?url=${encodeURIComponent(resolved)}`;
  } catch {
    return attrValue;
  }
}

app.get('/', (req, res) => {
  res.send('Proxy server is live.');
});

app.get('/proxy', async (req, res) => {
  const target = normalizeUrl(req.query.url);
  if (!target) {
    return res.status(400).send('Please enter a valid public URL.');
  }

  try {
    const upstream = await axios.get(target.href, {
      responseType: 'arraybuffer',
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0' },
      validateStatus: () => true
    });

    const contentType = upstream.headers['content-type'] || 'application/octet-stream';
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.status(upstream.status).set('Content-Type', contentType);

    if (!contentType.includes('text/html')) {
      return res.send(upstream.data);
    }

    const $ = cheerio.load(upstream.data.toString('utf8'));

    $('a[href], link[href]').each((_, el) => {
      $(el).attr('href', toProxyPath($(el).attr('href'), target.href));
    });

    $('img[src], script[src], iframe[src], source[src]').each((_, el) => {
      $(el).attr('src', toProxyPath($(el).attr('src'), target.href));
    });

    $('form[action]').each((_, el) => {
      $(el).attr('action', toProxyPath($(el).attr('action'), target.href));
    });

    return res.send($.html());
  } catch {
    return res.status(502).send('Could not fetch the requested page.');
  }
});

app.listen(PORT, () => {
  console.log(`Proxy running on port ${PORT}`);
});
