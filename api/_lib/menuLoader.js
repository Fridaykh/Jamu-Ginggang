const fs = require('fs');
const path = require('path');

let cachedMenu = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000;

function readLocalMenu() {
  const filePath = path.join(process.cwd(), 'public', 'data', 'menu.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

function parseBool(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  const s = String(val).trim().toLowerCase();
  if (['true', '1', 'ya', 'yes', 'ada'].includes(s)) return true;
  if (['false', '0', 'tidak', 'no', 'habis'].includes(s)) return false;
  return fallback;
}

function splitPipeList(val) {
  if (!val) return null;
  return String(val)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function mergeSheetCsv(baseMenu, csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return baseMenu;

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const byId = new Map(baseMenu.items.map((item) => [item.id, item]));
  const nextItems = [];

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (!cols || cols.every((c) => !c)) continue;

    const record = {};
    headers.forEach((h, idx) => {
      record[h] = cols[idx] !== undefined ? cols[idx] : '';
    });

    const id = (record.id || '').trim();
    if (!id) continue;

    const existing = byId.get(id) || {
      id,
      name: { id: id, en: id, zh: id },
      price: 12000,
      isBestSeller: false,
      available: true,
      variants: ['Hangat', 'Es'],
      image: `images/${id.replace(/-/g, '_')}.svg`,
      ingredients: { id: [], en: [], zh: [] },
      benefit: { id: '', en: '', zh: '' },
      caution: { id: '', en: '', zh: '' },
      tags: [],
    };

    const parsedPrice = Number(String(record.price || '').replace(/[^0-9]/g, ''));

    nextItems.push({
      ...existing,
      name: {
        id: record.name_id || existing.name.id,
        en: record.name_en || existing.name.en,
        zh: record.name_zh || existing.name.zh,
      },
      price: parsedPrice > 0 ? parsedPrice : existing.price,
      available: parseBool(record.available, existing.available),
      isBestSeller: parseBool(record.is_best_seller, existing.isBestSeller),
      image: record.image || existing.image,
      ingredients: {
        id: splitPipeList(record.ingredients_id) || existing.ingredients.id,
        en: splitPipeList(record.ingredients_en) || existing.ingredients.en,
        zh: splitPipeList(record.ingredients_zh) || existing.ingredients.zh,
      },
      benefit: {
        id: record.benefit_id || existing.benefit.id,
        en: record.benefit_en || existing.benefit.en,
        zh: record.benefit_zh || existing.benefit.zh,
      },
      caution: {
        id: record.caution_id !== undefined && record.caution_id !== '' ? record.caution_id : existing.caution.id,
        en: record.caution_en !== undefined && record.caution_en !== '' ? record.caution_en : existing.caution.en,
        zh: record.caution_zh !== undefined && record.caution_zh !== '' ? record.caution_zh : existing.caution.zh,
      },
    });
  }

  return nextItems.length > 0 ? { ...baseMenu, items: nextItems } : baseMenu;
}

async function loadMenu() {
  const now = Date.now();
  if (cachedMenu && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedMenu;
  }

  const baseMenu = readLocalMenu();

  // Allow overriding branch WhatsApp/address via Vercel env vars without editing code
  if (process.env.WA_JOGJA) baseMenu.branches.jogja.whatsapp = process.env.WA_JOGJA;
  if (process.env.WA_JKT1) baseMenu.branches.jkt1.whatsapp = process.env.WA_JKT1;
  if (process.env.ADDR_JOGJA) baseMenu.branches.jogja.address = process.env.ADDR_JOGJA;
  if (process.env.ADDR_JKT1) baseMenu.branches.jkt1.address = process.env.ADDR_JKT1;

  const sheetUrl = process.env.MENU_SHEET_CSV_URL;
  if (!sheetUrl) {
    cachedMenu = baseMenu;
    cacheTimestamp = now;
    return baseMenu;
  }

  try {
    const res = await fetch(sheetUrl, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error('Sheet HTTP ' + res.status);
    const csv = await res.text();
    cachedMenu = mergeSheetCsv(baseMenu, csv);
    cacheTimestamp = now;
    return cachedMenu;
  } catch {
    return baseMenu;
  }
}

module.exports = { loadMenu, parseCsvRows, mergeSheetCsv };
