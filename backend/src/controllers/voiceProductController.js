'use strict';
// Voice → product form fields. Audio → Groq Whisper (text) → Groq LLM (JSON fields).
// Nothing is saved here; the frontend pre-fills the form for the user to review.
const axios = require('axios');
const { Category, Unit } = require('../models');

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
name (string, English, title case; keep the full product description the speaker gave, even if part of it also matches the category),
sku (string, uppercase, no spaces; keep a hyphen between the letters and the number, e.g. "KP 104" becomes KP-104),
barcode (string of digits only; spoken digits like "one two three" or "ek do teen" become 123),
category (one of: ${JSON.stringify(lists.categories)}; if the speaker named a category not in the list, put it in category_heard instead),
unit (one of: ${JSON.stringify(lists.units)}; if not in the list, put it in unit_heard instead),
purchase_price, sale_price (numbers in rupees),
stock (the quantity, number of pieces: "quantity 2", "2 piece", "do pieces", "unit 2", "2 nag", "2 unit" all mean stock = 2; never treat such a count as the unit name). Only set unit or unit_heard when the speaker names a measuring unit like pieces, set, pair, grams; the bare word "unit" followed by a number is a quantity.
Hindi numbers: hazaar=1000, sau=100, lakh=100000, "dedh"=1.5, "dhai"=2.5, "saadhe X"=X.5. "kharid/purchase/cost/buying" = purchase_price. "kimat/price/rate/bhav/sale/selling/becha" = sale_price.
The transcript may contain mishearings: "too/to/do" after quantity = 2, "with/is/at" between a price word and a number is just filler. Stock is a small count; a number that follows a price word is money: put it in that price field.`;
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
    const [cats, units] = await Promise.all([
      Category.findAll({ where, attributes: ['id', 'name'] }),
      Unit.findAll({ where, attributes: ['id', 'name'] }),
    ]);
    const p = await parse(text, {
      categories: cats.map((c) => c.name), units: units.map((u) => u.name),
    });

    const fields = {};
    if (p.name) fields.name = String(p.name).slice(0, 255);
    if (p.sku) fields.sku = String(p.sku).replace(/\s+/g, '').toUpperCase().slice(0, 100);
    if (p.description) fields.description = String(p.description);
    if (p.barcode) { const d = String(p.barcode).replace(/\D/g, ''); if (d) fields.barcode = d.slice(0, 100); }
    ['purchase_price', 'sale_price', 'stock'].forEach((k) => {
      const v = num(p[k]); if (v !== undefined) fields[k] = v;
    });
    if (fields.stock !== undefined) fields.opening_stock = fields.stock;
    const c = pick(cats, p.category); if (c) fields.category_id = c.id;
    const u = pick(units, p.unit); if (u) fields.unit_id = u.id;

    const unmatched = [];
    if (p.category_heard) unmatched.push(`category "${p.category_heard}"`);
    if (p.unit_heard) unmatched.push(`unit "${p.unit_heard}"`);
    return res.json({ success: true, transcript: text, fields, unmatched });
  } catch (err) {
    console.error('[voice-parse]', err.response?.data || err.message);
    return res.status(502).json({ success: false, message: 'Voice entry failed. Please try again.' });
  }
};
