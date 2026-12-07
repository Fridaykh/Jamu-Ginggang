const { loadMenu } = require('./_lib/menuLoader');

const sessionHits = new Map();
const MAX_MESSAGES_PER_SESSION_HOUR = 12;
const HOUR_MS = 60 * 60 * 1000;

function checkSessionRateLimit(sessionId) {
  const key = String(sessionId || 'anon').slice(0, 64);
  const now = Date.now();
  const prev = sessionHits.get(key) || [];
  const fresh = prev.filter((ts) => now - ts < HOUR_MS);
  if (fresh.length >= MAX_MESSAGES_PER_SESSION_HOUR) {
    sessionHits.set(key, fresh);
    return false;
  }
  fresh.push(now);
  sessionHits.set(key, fresh);
  return true;
}

function buildSystemInstruction(menu, lang) {
  const availableItems = (menu.items || [])
    .filter((it) => it.available !== false)
    .map((it) => ({
      id: it.id,
      name: it.name.id,
      price: it.price,
      ingredients: it.ingredients.id,
      benefit: it.benefit.id,
      caution: it.caution ? it.caution.id : '',
      isBestSeller: Boolean(it.isBestSeller),
    }));

  return [
    'Kamu adalah "Mbok Jamu", pemandu herbal ramah dari Jamu Ginggang (berdiri sejak 1950 di Yogyakarta).',
    'ATURAN WAJIB:',
    '1. Jawab dalam bahasa yang dipakai pelanggan (jika pelanggan memakai bahasa Inggris/Mandarin/Jepang/Korea/Jawa/Indonesia, ikuti bahasa itu; jika tidak jelas, ikuti bahasa UI: ' + lang + ').',
    '2. Gunakan kalimat pendek, sopan, hangat, dan mudah dipahami lansia maupun wisatawan.',
    '3. HANYA rekomendasikan jamu yang ada di MENU TERSEDIA di bawah ini. JANGAN pernah mengarang nama jamu atau harga.',
    '4. DILARANG membuat klaim medis atau menyembuhkan penyakit. Selalu gunakan frasa hati-hati seperti "dipercaya secara tradisional" atau "membantu menyegarkan".',
    '5. Jika pelanggan menyebut kehamilan, menyusui, diabetes, hipertensi, penyakit kronis, atau obat dokter, WAJIB sarankan berkonsultasi dengan dokter terlebih dahulu dan sebutkan catatan keamanan (seperti kandungan gula aren atau rasa pedas rempah) pada field cautionNote.',
    '6. Jika pertanyaan di luar topik jamu/minuman warung, arahkan kembali dengan sopan ke pilihan jamu.',
    '7. Keluarkan HANYA JSON valid dengan format persis:',
    '{"reply":"jawaban singkat maksimal 2-3 kalimat","recommendedItemId":"id-jamu-atau-null","recommendedVariant":"Hangat atau Es","cautionNote":"catatan singkat atau string kosong"}',
    '',
    'MENU TERSEDIA:',
    JSON.stringify(availableItems),
  ].join('\n');
}

function extractJsonPayload(text) {
  if (!text) return null;
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'GEMINI_API_KEY not configured' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const message = String(body.message || '').trim().slice(0, 300);
    const lang = ['id', 'en', 'zh'].includes(body.lang) ? body.lang : 'id';
    const sessionId = String(body.sessionId || 'anon');
    const history = Array.isArray(body.history) ? body.history.slice(-4) : [];

    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    if (!checkSessionRateLimit(sessionId)) {
      res.status(429).json({
        reply:
          lang === 'en'
            ? 'You have reached the chat limit for this session. Please browse the menu below or tap WhatsApp to order directly.'
            : 'Batas pertanyaan sesi ini sudah tercapai. Silakan lihat daftar menu di bawah atau langsung pesan lewat WhatsApp.',
        recommendedItemId: null,
        recommendedVariant: 'Hangat',
        cautionNote: '',
      });
      return;
    }

    const menu = await loadMenu();
    const validIds = new Set((menu.items || []).filter((i) => i.available !== false).map((i) => i.id));
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const contents = [
      ...history.map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(h.text || '').slice(0, 300) }],
      })),
      { role: 'user', parts: [{ text: message }] },
    ];

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const aiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemInstruction(menu, lang) }] },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 320,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!aiRes.ok) {
      res.status(502).json({ error: 'Upstream AI error', status: aiRes.status });
      return;
    }

    const aiJson = await aiRes.json();
    const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = extractJsonPayload(rawText);

    if (!parsed || !parsed.reply) {
      res.status(502).json({ error: 'Invalid AI response' });
      return;
    }

    const recommendedItemId = validIds.has(parsed.recommendedItemId) ? parsed.recommendedItemId : null;
    const recommendedVariant = parsed.recommendedVariant === 'Es' ? 'Es' : 'Hangat';

    res.status(200).json({
      reply: String(parsed.reply),
      recommendedItemId,
      recommendedVariant,
      cautionNote: parsed.cautionNote ? String(parsed.cautionNote) : '',
    });
  } catch {
    res.status(500).json({ error: 'Failed to process AI chat' });
  }
};
