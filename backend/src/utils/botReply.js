'use strict';
// Conversation logic for the Instagram DM bot. Pure functions: no DB, no network.
// The wording for a topic comes from the Chatbot Learning rules; this file decides
// which topics a message is about, what has already been said, and what to ask next.

// Indian mobile: 10 digits starting 6-9, optionally written with +91 / 0 and spaces or dashes.
const PHONE_RE = /(?<!\d)(?:(?:\+|00)?91[\s-]*|0)?([6-9](?:[\s.-]?\d){9})(?![\s.-]?\d)/;

function extractPhone(text) {
  const m = String(text || '').match(PHONE_RE);
  return m ? m[1].replace(/\D/g, '') : null;
}

// A message that is only digits but is not a valid mobile number (a typo).
function looksLikeBadPhone(text) {
  const t = String(text || '').trim();
  if (!/^\+?[\d\s.-]+$/.test(t) || extractPhone(t)) return false;
  const n = t.replace(/\D/g, '').length;
  return n >= 8 && n <= 14;
}

// Order matters: when one message asks several things, the first two here are answered.
const TOPICS = [
  { id: 'custom', re: /\b(custom\w*|personali[sz]\w*|apne according|banw?a (sakte|doge|denge))\b/, keys: ['customisation', 'customise', 'custom'] },
  { id: 'rent', re: /\b(rent\w*|kira(ya|ye))\b/, keys: ['rent'] },
  { id: 'price', re: /\b(price\w*|pp|cost|rates?|how much|kitn[aei]|kitt[aei]|charges?|chrg\w*|budget)\b/, keys: ['price', 'how much', 'cost', 'rate'] },
  { id: 'address', re: /\b(address|location|where|kaha+n?|shop|store)\b/, keys: ['address'] },
  { id: 'visit', re: /\b(visit|appointment|pre ?book\w*)\b/, keys: ['appointment', 'visit'] },
  { id: 'delivery', re: /\b(deliver\w*|ship\w*|courier|parcel|cod|pin ?code)\b/, keys: ['delivery', 'ship', 'cod'] },
  { id: 'discount', re: /\b(discount|offers?|sasta|mehe?nga|mhnga+)\b/, keys: ['discount'] },
  { id: 'photos', re: /\b(photos?|pics?|pictures?|videos?|catalog\w*|designs?|show me|dikha\w*)\b/, keys: ['photos', 'pics', 'catalogue', 'design', 'video'] },
  { id: 'booking', re: /\b(book\w*|order|buy|purchase|kharid\w*)\b/, keys: ['booking'] },
  { id: 'item', re: /\b(nath|neckla\w+|neckles+|chokers?|earrings?|maang ?t(ee|i)ka|bridal|jewell?e?ry|jwell?\w*|kaleer\w*|ch(oo|u)da|haldi|set)\b/, keys: ['nath', 'necklace', 'earring', 'maang teeka', 'bridal set'] },
  { id: 'date', re: /\b(shadi|shaadi|wedding|marriage|function)\b|\b\d{1,2}(st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/, keys: ['wedding'] },
];

// Used only when no Chatbot Learning rule covers the topic.
const DEFAULTS = {
  custom: 'Yes, we do custom orders! Tell us what you have in mind.',
  rent: 'Yes, we offer bridal jewellery on rent.',
  price: 'The price depends on the design.',
  address: 'Our store is in Sikar, Rajasthan.',
  visit: 'We would love to have you visit us!',
  delivery: 'Yes, we can send your order by courier.',
  discount: 'Our team will tell you about the current offers.',
  photos: 'We would be happy to share photos.',
  booking: 'We would love to take your booking!',
  item: 'Lovely choice! We have beautiful options for that.',
  date: 'Congratulations on your wedding! 🎉',
};

// The one extra question that keeps the conversation going.
const QUESTIONS = {
  custom: 'What would you like changed or added: colour, size, name or design? A reference photo helps a lot.',
  rent: 'What is your function date, and which city are you in?',
  price: 'Which piece did you like? A screenshot will help us quote the right one.',
  address: 'When are you planning to come?',
  visit: 'Which day and time suit you?',
  delivery: 'Which city and pincode should it reach, and by what date?',
  discount: 'Which collection are you looking at?',
  photos: 'Which item should we show you: full set, nath, choker, kaleera or something else?',
  booking: 'Which piece would you like, and by what date do you need it?',
  item: 'Is it for rent or to buy, and when is your function?',
  date: 'Which jewellery are you looking for?',
};

const ASK_NUMBER = [
  'Please share your mobile number so our team can send details on WhatsApp. 😊',
  'May I have your WhatsApp number? We will send everything there.',
  'Share your 10-digit mobile number and our team will call you.',
];

// Messages that need a person, not an automatic answer.
const HUMAN_ONLY = /\b(collab\w*|influencer|barter|sell krna|sell karna|complain\w*|refund|issues?)\b/;

function normalise(text) {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Whole words only: the old substring match made "hi" fire on "this" and "chahiye".
function containsKeyword(norm, keyword) {
  const k = normalise(keyword);
  return !!k && new RegExp(`(^| )${escapeRe(k)}s?( |$)`).test(norm);
}

function ruleReply(rules, keys) {
  for (const key of keys) {
    const r = rules.find(x => normalise(x.keyword) === normalise(key));
    if (r) return r.reply.trim();
  }
  return null;
}

// Drop "share your number" sentences from a rule reply; the number is asked separately.
function withoutNumberAsk(reply) {
  const kept = reply.split(/(?<=[.!?])\s+/)
    .map(s => s.replace(/\s*(share|drop|send)\b[^.!?—]*\bnumber\b[^.!?]*[.!?]?/i, '').replace(/\s*[—-]\s*$/, '.').trim())
    .filter(s => s && !/\bnumber\b/i.test(s));
  return kept.join(' ').replace(/please\s*$/i, '').trim();
}

/**
 * @param {object} p
 * @param {string} p.text     the new inbound message
 * @param {Array}  p.history  earlier messages, oldest first: { text, direction }
 * @param {Array}  p.rules    active Chatbot Learning rules: { keyword, reply }
 * @param {string} [p.phone]  number already on file
 * @param {string} [p.newPhone] number found in this message
 * @returns {string|null} reply to send, or null to stay quiet
 */
function composeReply({ text, history = [], rules = [], phone = null, newPhone = null }) {
  const said = history.filter(m => m.direction === 'outbound').map(m => m.text);
  const alreadySaid = s => !!s && said.some(o => o.includes(s));
  const pick = list => list.find(s => !alreadySaid(s)) || list[said.length % list.length];

  if (newPhone) {
    const shown = `${newPhone.slice(0, 5)}-${newPhone.slice(5)}`;
    return `Thank you! 🙏 We have saved your number ${shown}. Reply CHANGE if this is wrong. Our team will contact you soon. Meanwhile, tell us your function date and the pieces you like.`;
  }
  if (/^\s*change\s*[.!]*\s*$/i.test(text)) {
    return 'No problem! Please send your correct 10-digit mobile number.';
  }
  if (looksLikeBadPhone(text)) {
    return 'That number does not look complete. Could you please send your 10-digit mobile number again?';
  }

  const norm = normalise(text);
  if (!norm || HUMAN_ONLY.test(norm)) return null;

  // A rule whose keyword is a whole sentence is an exact answer the owner wrote.
  const exact = rules.find(r => normalise(r.keyword).split(' ').length >= 3 && containsKeyword(norm, r.keyword));
  if (exact && !alreadySaid(exact.reply.trim())) return exact.reply.trim();

  let topics = TOPICS.filter(t => t.re.test(norm));
  // "item" and "date" only add something when nothing more specific was asked.
  const specific = topics.filter(t => t.id !== 'item' && t.id !== 'date');
  if (specific.length) topics = specific;
  topics = topics.slice(0, 2);

  const parts = [];
  let question = null;

  for (const t of topics) {
    // For items, only use the rule for the item actually named (not the nath reply for a chooda).
    const keys = t.id === 'item' ? t.keys.filter(k => containsKeyword(norm, k)) : t.keys;
    const rule = ruleReply(rules, keys);
    let answer = rule && withoutNumberAsk(rule);
    // A leftover like "Hi!" is not an answer.
    if (!answer || answer.split(/\s+/).length < 3) answer = DEFAULTS[t.id];
    answer = answer.charAt(0).toUpperCase() + answer.slice(1);
    if (!/[.!?\p{Extended_Pictographic}]$/u.test(answer)) answer += '.';
    if (!alreadySaid(answer)) parts.push(answer);
    if (!question && !alreadySaid(QUESTIONS[t.id])) question = QUESTIONS[t.id];
  }

  if (!topics.length) {
    const greeting = /(^| )(hi+|hii+|hello|hlo|hlw|hey|namaste|namaskar)( |$)/.test(norm);
    if (greeting && !said.length) {
      return `${ruleReply(rules, ['hello', 'hi']) || 'Welcome to Kavipushp Jewels!'} Are you looking to rent, buy or customise jewellery?`;
    }
    if (greeting) return alreadySaid('Hello again!') ? null : 'Hello again! 😊 What else can I help you with?';

    const other = rules.find(r => !['hi', 'hello'].includes(normalise(r.keyword)) && containsKeyword(norm, r.keyword));
    if (other) return alreadySaid(other.reply.trim()) ? null : other.reply.trim();

    // Short acknowledgements need no answer.
    if (/^(ok\w*|okh|sure|thanks?|thank you|thik\w*|haa*n?|han|yes|no|nice|wow\w*)( \w+)?$/.test(norm)) return null;
    // Anything else: say once that a person will answer, then stay out of the way.
    const handoff = 'Thank you for your message! Our team will reply to this shortly.';
    if (alreadySaid(handoff)) return null;
    parts.push(handoff);
  }

  // Same thing asked again and nothing new to add.
  if (!parts.length && !question) {
    const nudge = 'Our team will confirm this for you.';
    if (alreadySaid(nudge)) return null;
    parts.push(nudge);
  }

  if (question) parts.push(question);

  if (!phone) {
    // Do not ask in two replies running.
    const last = said[said.length - 1] || '';
    if (!ASK_NUMBER.some(a => last.includes(a))) parts.push(pick(ASK_NUMBER));
  }

  return parts.join('\n\n');
}

// A customer asking for a person. Meta policy needs a way to reach a human.
const HUMAN_REQUEST = /\b(help|support|human|agent|staff|real person)\b/i;
function wantsHuman(text) { return HUMAN_REQUEST.test(String(text || '')); }

const HUMAN_ACK = 'Sure! 🙏 Our team has been told and will reply here personally. Thank you for your patience.';

module.exports = { composeReply, extractPhone, looksLikeBadPhone, wantsHuman, HUMAN_ACK };
