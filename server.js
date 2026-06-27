const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');
const cron = require('node-cron');

const app = express();
const PORT = process.env.PORT || 3000;
app.use(cors());
app.use(express.json());

let cachedItems = [];
let lastUpdated = null;

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 9; TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
};

const BD_PLATFORMS = [
  { id: 'chorki',   name: 'Chorki',      color: '#E63946', url: 'https://www.chorki.com/lists/hot-and-fresh',               deeplink: 'https://www.chorki.com' },
  { id: 'bioscope', name: 'Bioscope',    color: '#0077B6', url: 'https://www.bioscopeplus.com/lists/trending',               deeplink: 'https://www.bioscopeplus.com' },
  { id: 'bongo',    name: 'Bongo',       color: '#F77F00', url: 'https://bongobd.com/contents/new-on-bongo',                 deeplink: 'https://bongobd.com' },
  { id: 'utshob',   name: 'Utshob',      color: '#6A0572', url: 'https://www.utshob.live/lists/recently-added',              deeplink: 'https://www.utshob.live' },
  { id: 'deepto',   name: 'Deepto Play', color: '#1B7A2E', url: 'https://www.deeptoplay.com/lists/deepto-originals',         deeplink: 'https://www.deeptoplay.com' },
  { id: 'iscreen',  name: 'iScreen',     color: '#C9184A', url: 'https://iscreen.com.bd/content/category/hot-happening',    deeplink: 'https://iscreen.com.bd' },
];

const INT_PLATFORMS = [
  { id: 'hoichoi',  name: 'Hoichoi',      color: '#E50914', url: 'https://www.justwatch.com/bd/provider/hoichoi/new',            deeplink: 'https://www.hoichoi.tv' },
  { id: 'zee5',     name: 'Zee5',         color: '#5A0FBE', url: 'https://www.justwatch.com/bd/provider/zee5/new',               deeplink: 'https://www.zee5.com' },
  { id: 'netflix',  name: 'Netflix',      color: '#E50914', url: 'https://www.justwatch.com/bd/provider/netflix/new',            deeplink: 'https://www.netflix.com' },
  { id: 'amazon',   name: 'Prime Video',  color: '#00A8E1', url: 'https://www.justwatch.com/bd/provider/amazon-prime-video/new', deeplink: 'https://www.primevideo.com' },
  { id: 'disney',   name: 'Disney+',      color: '#1A35BD', url: 'https://www.justwatch.com/bd/provider/disney-plus/new',        deeplink: 'https://www.hotstar.com' },
  { id: 'hbo',      name: 'HBO Max',      color: '#6A0DAD', url: 'https://www.justwatch.com/bd/provider/hbo/new',                deeplink: 'https://www.max.com' },
];

const FALLBACKS = {
  chorki:   [{ title: 'Hashem Aar Tumi', type: 'Series' }, { title: 'Morichika', type: 'Movie' }, { title: 'Shukher Pakhir Desh', type: 'Movie' }],
  bioscope: [{ title: 'Mahanagar 2', type: 'Series' }, { title: 'Abar Bibaho', type: 'Movie' }, { title: 'Bioscope Original', type: 'Series' }],
  bongo:    [{ title: 'Bali', type: 'Series' }, { title: 'Poramon 3', type: 'Movie' }, { title: 'Bongo Exclusive', type: 'Series' }],
  utshob:   [{ title: 'Utshob Original', type: 'Series' }, { title: 'Shesh Bikel', type: 'Movie' }],
  deepto:   [{ title: 'Deepto Exclusive', type: 'Series' }, { title: 'Shomoy', type: 'Movie' }],
  iscreen:  [{ title: 'iScreen Feature', type: 'Movie' }, { title: 'Hot Happening', type: 'Series' }],
  hoichoi:  [{ title: 'Karnamati', type: 'Series' }, { title: 'Byomkesh', type: 'Series' }, { title: 'Teen Kanya', type: 'Movie' }],
  zee5:     [{ title: 'Scam 2010', type: 'Series' }, { title: 'Farrey 2', type: 'Movie' }],
  netflix:  [{ title: 'Squid Game S3', type: 'Series' }, { title: 'Extraction 3', type: 'Movie' }, { title: 'Wednesday S2', type: 'Series' }],
  amazon:   [{ title: 'The Boys S5', type: 'Series' }, { title: 'Road House 2', type: 'Movie' }],
  disney:   [{ title: 'Agni-5', type: 'Movie' }, { title: 'Daredevil Born Again S2', type: 'Series' }],
  hbo:      [{ title: 'House of the Dragon S3', type: 'Series' }, { title: 'The Last of Us S3', type: 'Series' }],
};

async function scrapePage(platform, region) {
  try {
    const { data } = await axios.get(platform.url, { headers: HEADERS, timeout: 18000 });
    const $ = cheerio.load(data);
    const items = [];
    const seen = new Set();

    const cardSelectors = ['[class*="card"]','[class*="item"]','[class*="content"]','article','[class*="title-card"]','[class*="poster"]'];
    const titleSelectors = ['[class*="title"]','h3','h4','h2','.name','[class*="name"]'];

    $(cardSelectors.join(',')).each((i, el) => {
      if (i >= 20) return false;
      const $el = $(el);
      let title = '';
      for (const sel of titleSelectors) {
        title = $el.find(sel).first().text().trim();
        if (title && title.length > 1) break;
      }
      if (!title) title = $el.find('img').first().attr('alt') || '';
      title = title.replace(/\s+/g, ' ').trim();
      if (!title || title.length < 2 || seen.has(title)) return;
      seen.add(title);

      let poster = $el.find('img').first().attr('src') || $el.find('img').first().attr('data-src') || $el.find('img').first().attr('data-lazy-src') || null;
      if (poster && poster.startsWith('/')) {
        try { poster = new URL(poster, platform.url).href; } catch(e) {}
      }
      if (poster && (poster.startsWith('data:') || poster.length < 10)) poster = null;

      const typeHint = ($el.find('[class*="type"],[class*="badge"],[class*="tag"]').first().text() + $el.text()).toLowerCase();
      const type = typeHint.includes('series') || typeHint.includes('season') || typeHint.includes('episode') ? 'Series' : 'Movie';

      let link = $el.find('a').first().attr('href') || '';
      if (link && link.startsWith('/')) {
        try { link = new URL(link, platform.url).href; } catch(e) { link = ''; }
      }

      items.push({
        id: `${platform.id}_${Buffer.from(title).toString('base64').slice(0,12)}`,
        title, type, poster,
        platformId: platform.id,
        platformName: platform.name,
        platformColor: platform.color,
        deeplink: link || platform.deeplink,
        region,
        fetchedAt: new Date().toISOString(),
        isFallback: false,
      });
    });

    if (items.length > 0) {
      console.log(`[OK] ${platform.name}: ${items.length} items`);
      return items;
    }
    throw new Error('No items found');
  } catch (err) {
    console.warn(`[FALLBACK] ${platform.name}: ${err.message}`);
    return (FALLBACKS[platform.id] || []).map((f, i) => ({
      id: `${platform.id}_fb_${i}`,
      title: f.title, type: f.type, poster: null,
      platformId: platform.id, platformName: platform.name, platformColor: platform.color,
      deeplink: platform.deeplink, region,
      fetchedAt: new Date().toISOString(), isFallback: true,
    }));
  }
}

async function fetchAll() {
  console.log('\n[Scraper] Fetching all platforms...');
  const results = await Promise.allSettled([
    ...BD_PLATFORMS.map(p => scrapePage(p, 'BD')),
    ...INT_PLATFORMS.map(p => scrapePage(p, 'INT')),
  ]);
  cachedItems = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  lastUpdated = new Date().toISOString();
  console.log(`[Scraper] Done. ${cachedItems.length} total items.`);
}

app.get('/api/new-releases', async (req, res) => {
  if (!cachedItems.length) await fetchAll();
  let items = [...cachedItems];
  if (req.query.region) items = items.filter(i => i.region === req.query.region.toUpperCase());
  if (req.query.platform) items = items.filter(i => i.platformId === req.query.platform);
  if (req.query.type) items = items.filter(i => i.type === req.query.type);
  res.json({ success: true, total: items.length, lastUpdated, items: items.slice(0, parseInt(req.query.limit) || 200) });
});

app.get('/api/platforms', (req, res) => {
  res.json({
    bd: BD_PLATFORMS.map(p => ({ id: p.id, name: p.name, color: p.color })),
    international: INT_PLATFORMS.map(p => ({ id: p.id, name: p.name, color: p.color })),
  });
});

app.get('/api/status', (req, res) => res.json({ ok: true, lastUpdated, total: cachedItems.length }));
app.post('/api/refresh', async (req, res) => { await fetchAll(); res.json({ success: true, total: cachedItems.length }); });
app.get('/', (req, res) => res.send('StreamTV Scraper is running. Use /api/new-releases'));

cron.schedule('0 */3 * * *', fetchAll);

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`StreamTV Scraper on port ${PORT}`);
  await fetchAll();
});
