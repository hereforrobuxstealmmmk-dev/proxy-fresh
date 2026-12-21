const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const http = require('http');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;

const client = axios.create({
  timeout: 8000,
  maxRedirects: 5,
  httpAgent: new http.Agent({ keepAlive: true, maxSockets: 50 }),
  httpsAgent: new https.Agent({ keepAlive: true, maxSockets: 50 }),
  headers: {
    'User-Agent': 'Mozilla/5.0',
    'Accept-Encoding': 'gzip, deflate, br'
  },
  validateStatus: () => true
});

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
    const upstream = await client.get(target.href, { responseType: 'stream' });
    const contentType = upstream.headers['content-type'] || 'application/octet-stream';

    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.status(upstream.status).set('Content-Type', contentType);

    if (!contentType.includes('text/html')) {
      res.set('Cache-Control', 'public, max-age=3600');
      upstream.data.pipe(res);
      return;
    }

    const chunks = [];
    for await (const chunk of upstream.data) {
      chunks.push(chunk);
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const $ = cheerio.load(html);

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
    return res.status(502).send('Timed out or could not fetch the requested page.');
  }
});

app.listen(PORT, () => {
  console.log(`Proxy running on port ${PORT}`);
});

  console.log(`Proxy running on port ${PORT}`);
});
