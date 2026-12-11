'use strict';
const axios = require('axios');
const crypto = require('crypto');
const { composeReply, extractPhone, wantsHuman, HUMAN_ACK } = require('../utils/botReply');
const { InstagramLead, InstagramMessage, ChatbotRule, Customer, Firm } = require('../models');

const { getToken, status: tokenStatus } = require('../utils/igToken');
const IG_USER_ID = process.env.IG_USER_ID;
const IG_VERIFY_TOKEN = process.env.IG_VERIFY_TOKEN;
const IG_APP_SECRET = process.env.IG_APP_SECRET;

// ── Webhook verification (Meta GET challenge) ─────────────────────
exports.verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === IG_VERIFY_TOKEN) {
    console.log('✅ Instagram webhook verified');
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
};

// ── Send a reply DM via Instagram Graph API ───────────────────────
async function sendReply(recipientId, text) {
  const res = await axios.post(
    `https://graph.instagram.com/v25.0/me/messages`,
    { recipient: { id: recipientId }, message: { text } },
    { headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' } }
  );
  console.log('[IG reply] sent to', recipientId, '— response:', JSON.stringify(res.data));
  return res.data;
}

// ── Fetch Instagram username from sender PSID ─────────────────────
async function fetchUsername(senderId) {
  try {
    const res = await axios.get(
      `https://graph.instagram.com/v21.0/${senderId}`,
      { params: { fields: 'username,name', access_token: getToken() } }
    );
    return res.data.username || res.data.name || null;
  } catch {
    return null;
  }
}

// ── Main webhook event handler (Meta POST) ────────────────────────
exports.handleWebhook = async (req, res) => {
  // Verify payload signature using raw body bytes (set by express.json verify callback)
  const sig = req.headers['x-hub-signature-256'];
  // IG_APP_SECRET may hold several comma-separated secrets (Meta signs with the
  // app secret, but an Instagram-login app also has a separate Instagram app secret).
  const secrets = String(IG_APP_SECRET || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (secrets.length && sig) {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body));
    const ok = secrets.some((sec) => 'sha256=' + crypto.createHmac('sha256', sec).update(rawBody).digest('hex') === sig);
    if (!ok) {
      const entryIds = (req.body?.entry || []).map((e) => e.id).join(',');
      console.warn('[IG webhook] signature mismatch — entry ids:', entryIds, '— secrets tried:', secrets.length, '— body bytes:', rawBody.length);
      return res.sendStatus(403);
    }
  }

  res.sendStatus(200); // Acknowledge immediately

  try {
    const body = req.body;
    if (body.object !== 'instagram') return;

    for (const entry of body.entry || []) {
      for (const event of entry.messaging || []) {
        const senderId = event.sender?.id;
        const messageText = event.message?.text || '';

        if (!senderId || senderId === IG_USER_ID) continue;
        // Our own replies come back as echo events: answering them would loop forever.
        if (event.message?.is_echo) continue;
        if (!messageText) continue;

        // Meta can deliver the same message twice: handle each message id once.
        const mid = event.message?.mid || null;
        if (mid && await InstagramMessage.findOne({ where: { mid } })) {
          console.log('[IG webhook] duplicate delivery skipped — mid:', mid);
          continue;
        }

        // Upsert the lead
        const [lead, created] = await InstagramLead.findOrCreate({
          where: { sender_id: senderId },
          defaults: { sender_id: senderId, last_message: messageText, last_message_at: new Date() },
        });
        console.log('[IG webhook] lead', created ? 'created' : 'updated', '— sender:', senderId);

        lead.last_message = messageText;
        lead.last_message_at = new Date();

        // Earlier turns, read before this message is saved
        const history = (await InstagramMessage.findAll({
          where: { lead_id: lead.id },
          order: [['sent_at', 'DESC']],
          limit: 20,
        })).reverse();

        // Save inbound message to history
        try {
          await InstagramMessage.create({ lead_id: lead.id, text: messageText, direction: 'inbound', mid, sent_at: new Date() });
        } catch (err) {
          if (err.name === 'SequelizeUniqueConstraintError') { console.log('[IG webhook] duplicate delivery skipped — mid:', mid); continue; }
          throw err;
        }

        if (!lead.username) {
          lead.username = await fetchUsername(senderId);
        }

        // Extract phone number from message (a newer number replaces the old one)
        const found = extractPhone(messageText);
        const newPhone = found && found !== lead.phone ? found : null;
        if (newPhone) {
          lead.phone = newPhone;
          if (lead.status === 'in_progress') lead.status = 'number_collected';

          // Auto-save to customers table
          try {
            const firm = await Firm.findOne();
            if (firm) {
              const customerName = lead.username ? `@${lead.username}` : `Instagram (${senderId})`;
              await Customer.findOrCreate({
                where: { phone: lead.phone, firm_id: firm.id },
                defaults: {
                  firm_id: firm.id,
                  name: customerName,
                  phone: lead.phone,
                  notes: 'Instagram lead via @kavipushp DM',
                },
              });
              console.log('[IG webhook] customer saved for phone:', lead.phone);
            }
          } catch (err) {
            console.error('[IG webhook] customer save failed:', err.message);
          }
        }

        // "help"/"support": tell the customer a person will answer, flag the thread, then stay quiet.
        let reply;
        if (lead.needs_human) {
          reply = null;
        } else if (wantsHuman(messageText)) {
          lead.needs_human = true;
          reply = HUMAN_ACK;
        } else {
          // Reply with the conversation so far in view
          const rules = await ChatbotRule.findAll({ where: { active: true }, order: [['created_at', 'ASC']] });
          reply = composeReply({ text: messageText, history, rules, phone: lead.phone, newPhone });
        }
        if (reply) {
          try {
            const sent = await sendReply(senderId, reply);
            lead.auto_replied = true;
            await InstagramMessage.create({ lead_id: lead.id, text: reply, direction: 'outbound', mid: sent?.message_id || null, sent_at: new Date() });
          } catch (err) {
            console.error('[IG webhook] auto-reply failed:', err.response?.data || err.message);
          }
        }

        await lead.save();
      }
    }
  } catch (err) {
    console.error('[IG webhook] error:', err.message);
  }
};

// ── Leads API ─────────────────────────────────────────────────────
exports.getLeads = async (req, res) => {
  try {
    const leads = await InstagramLead.findAll({ order: [['last_message_at', 'DESC']] });
    res.json({ success: true, leads });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const messages = await InstagramMessage.findAll({
      where: { lead_id: req.params.id },
      order: [['sent_at', 'ASC']],
    });
    res.json({ success: true, messages });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateLead = async (req, res) => {
  try {
    const lead = await InstagramLead.findByPk(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const { status, phone, intent, needs_human } = req.body;
    if (status) lead.status = status;
    if (phone) { lead.phone = phone; lead.status = 'number_collected'; }
    if (intent) lead.intent = intent;
    if (typeof needs_human === 'boolean') lead.needs_human = needs_human;
    await lead.save();
    res.json({ success: true, lead });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Health of the DM bot's access token (days left, last refresh, last error).
exports.getTokenStatus = async (req, res) => {
  try {
    res.json({ success: true, token: await tokenStatus() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
