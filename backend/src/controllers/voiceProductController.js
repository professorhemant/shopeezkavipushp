'use strict';
// Voice → product form fields. Audio → Groq Whisper (text) → Groq LLM (JSON fields).
// Nothing is saved here; the frontend pre-fills the form for the user to review.
const axios = require('axios');
const { Category, Brand, Unit } = require('../models');

const GROQ = 'https://api.groq.com/openai/v1';
const key = () => process.env.GROQ_API_KEY;

const transcribe = async (file) => {
  const form = new FormData();
  form.append('file', new Blob([file.buffer], { type: file.mimetype || 'audio/webm' }), file.originalname || 'voice.webm');
  form.append('model', 'whisper-large-v3');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  form.append('prompt', 'Jewellery inventory. Hinglish. Words: lehenga, necklace set, jhumka, kundan, polki, rent, price, quantity, SKU, rupees, hazaar, sau.');
  const res = await fetch(`${GROQ}/audio/transcriptions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key()}` }, body: form,
  });
  if (!res.ok) throw new Error(`transcribe ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return ((await res.json()).text || '').trim();
};

const parse = async (text, lists) => {
  const system = `You extract jewellery/clothing inventory product fields from a Hinglish voice transcript.
Return ONLY a JSON object with these keys (omit any the speaker did not say, never guess):
name (string, English, title case), sku (string, uppercase, no spaces; keep a hyphen between the letters and the number, e.g. "KP 104" becomes KP-104), description (string),
category (one of: ${JSON.stringify(lists.categories)} or omit), brand (one of: ${JSON.stringify(lists.brands)} or omit),
unit (one of: ${JSON.stringify(lists.units)} or omit),
purchase_price, sale_price, mrp, wholesale_price (numbers in rupees), stock (number), tax_rate (number), weight (number).
Hindi numbers: hazaar=1000, sau=100, lakh=100000, "dedh"=1.5, "dhai"=2.5, "saadhe X"=X.5. "kimat/price/rate/bhav" = sale_price unless it says kharid/purchase/cost. "quantity/piece/pcs/nag/maal" = stock.
The transcript may contain mishearings: "too/to/do" after quantity = 2, "with/is/at" between a price word and a number is just filler. Stock is a small count (usually under 100); a big number (hundreds or thousands) after "price/rate/kimat/mrp" is money, never stock. If a number follows a price word, put it in that price field.`;
  const res = await axios.post(`${GROQ}/chat/completions`, {
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: text }],
  }, { headers: { Authorization: `Bearer ${key()}` }, timeout: 30000 });
  return JSON.parse(res.data.choices[0].message.content || '{}');
};

const pick = (rows, name) => {
  if (!name) return null;
  const n = String(name).toLowerCase().trim();
  return rows.find((r) => r.name.toLowerCase().trim() === n) || null;
};
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? undefined : Number(v));

exports.voiceParse = async (req, res, next) => {
  try {
    if (!key()) return res.status(503).json({ success: false, message: 'Voice entry is not configured.' });
    let text = String(req.body.text || '').trim();
    if (!text) {
      if (!req.file || !req.file.size) return res.status(400).json({ success: false, message: 'No audio received.' });
      text = await transcribe(req.file);
    }
    if (!text) return res.status(422).json({ success: false, message: "Couldn't hear anything. Please try again." });

    const where = { firm_id: req.firmId };
    const [cats, brands, units] = await Promise.all([
      Category.findAll({ where, attributes: ['id', 'name'] }),
      Brand.findAll({ where, attributes: ['id', 'name'] }),
      Unit.findAll({ where, attributes: ['id', 'name'] }),
    ]);
    const p = await parse(text, {
      categories: cats.map((c) => c.name), brands: brands.map((b) => b.name), units: units.map((u) => u.name),
    });

    const fields = {};
    if (p.name) fields.name = String(p.name).slice(0, 255);
    if (p.sku) fields.sku = String(p.sku).replace(/\s+/g, '').toUpperCase().slice(0, 100);
    if (p.description) fields.description = String(p.description);
    ['purchase_price', 'sale_price', 'mrp', 'wholesale_price', 'stock', 'tax_rate', 'weight'].forEach((k) => {
      const v = num(p[k]); if (v !== undefined) fields[k] = v;
    });
    const c = pick(cats, p.category); if (c) fields.category_id = c.id;
    const b = pick(brands, p.brand); if (b) fields.brand_id = b.id;
    const u = pick(units, p.unit); if (u) fields.unit_id = u.id;
    if (fields.stock !== undefined) fields.opening_stock = fields.stock;

    return res.json({ success: true, transcript: text, fields });
  } catch (err) {
    console.error('[voice-parse]', err.response?.data || err.message);
    return res.status(502).json({ success: false, message: 'Voice entry failed. Please try again.' });
  }
};
