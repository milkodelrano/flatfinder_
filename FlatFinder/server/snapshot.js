import { writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { fetchFromOlx } from './olx.js';
import { fetchFromOtodom } from './otodom.js';
import { fetchFromMorizon } from './morizon.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function generateSnapshot() {
  const configs = [
    { city: 'warszawa', type: 'apartment', priceMin: 0, priceMax: 4500 },
    { city: 'warszawa', type: 'studio',    priceMin: 0, priceMax: 3000 },
    { city: 'krakow',   type: 'apartment', priceMin: 0, priceMax: 4000 },
    { city: 'wroclaw',  type: 'apartment', priceMin: 0, priceMax: 4000 },
    { city: 'gdansk',   type: 'apartment', priceMin: 0, priceMax: 4500 },
  ];

  const results = {};
  for (const cfg of configs) {
    const key = `${cfg.city}:${cfg.type}:${cfg.priceMin || ''}-${cfg.priceMax || ''}`;
    try {
      const [morizon, otodom, olx] = await Promise.all([
        fetchFromMorizon(cfg).catch(() => []),
        fetchFromOtodom(cfg).catch(() => []),
        fetchFromOlx(cfg).catch(() => []),
      ]);
      const items = [...morizon, ...otodom, ...olx];

      // Deduplicate
      const seen = new Set();
      const dedup = [];
      for (const it of items) {
        const uid = it.url || `${it.title}-${it.pricePln}-${it.city}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        dedup.push(it);
      }

      // Sort by quality then price
      dedup.sort((a, b) => {
        let sa = 0, sb = 0;
        if (a.pricePln && a.pricePln > 0) sa += 10;
        if (b.pricePln && b.pricePln > 0) sb += 10;
        if (a.img && a.img.length > 10) sa += 5;
        if (b.img && b.img.length > 10) sb += 5;
        if (a.size || a.beds != null) sa += 3;
        if (b.size || b.beds != null) sb += 3;
        if (a.source === 'morizon') sa += 2;
        if (b.source === 'morizon') sb += 2;
        if (sa === sb) {
          const pa = a.pricePln || 999999;
          const pb = b.pricePln || 999999;
          return pa - pb;
        }
        return sb - sa;
      });

      results[key] = dedup.slice(0, 50);
    } catch {
      results[key] = [];
    }
  }

  const dataDir = join(__dirname, '..', 'data');
  await mkdir(dataDir, { recursive: true });
  const outFile = join(dataDir, 'latest.json');
  await writeFile(outFile, JSON.stringify({
    generatedAt: new Date().toISOString(),
    results,
  }, null, 2), 'utf-8');
  console.log('Snapshot written to', outFile);
}

generateSnapshot().catch((e) => {
  console.error('Snapshot generation failed:', e?.message || e);
  process.exit(1);
});


