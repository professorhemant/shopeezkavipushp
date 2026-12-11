'use strict';
// Instagram long-lived tokens last 60 days and can be refreshed (once they are at
// least 24 h old and not yet expired). We keep the live token in the database and
// refresh it well before it runs out, so the bot never goes silent from expiry.
const axios = require('axios');
const crypto = require('crypto');

const ROW_ID = 'main';
const REFRESH_WHEN_DAYS_LEFT = 20;
const DAY = 24 * 60 * 60 * 1000;

let cached = process.env.IG_ACCESS_TOKEN || null;
const hash = (t) => crypto.createHash('sha256').update(String(t || '')).digest('hex');

// Lazy require: models load after this module is first required.
const Token = () => require('../models').InstagramToken;

const getToken = () => cached;

async function init() {
  const envToken = process.env.IG_ACCESS_TOKEN;
  const row = await Token().findByPk(ROW_ID);
  if (!envToken && !row) { console.warn('[IG token] no IG_ACCESS_TOKEN configured'); return; }

  // A different token pasted into the env var wins over whatever is stored.
  if (envToken && (!row || row.env_hash !== hash(envToken))) {
    await Token().upsert({ id: ROW_ID, access_token: envToken, env_hash: hash(envToken), expires_at: null, refreshed_at: null, last_error: null });
    cached = envToken;
    console.log('[IG token] using IG_ACCESS_TOKEN from the environment');
    return;
  }
  cached = row.access_token;
  console.log('[IG token] loaded from database, expires', row.expires_at ? row.expires_at.toISOString() : 'unknown');
}

async function refreshIfDue(force = false) {
  const row = await Token().findByPk(ROW_ID);
  if (!row) return { skipped: 'no token' };
  const daysLeft = row.expires_at ? (row.expires_at.getTime() - Date.now()) / DAY : null;
  if (!force && daysLeft !== null && daysLeft > REFRESH_WHEN_DAYS_LEFT) return { skipped: `${Math.floor(daysLeft)} days left` };

  try {
    const { data } = await axios.get('https://graph.instagram.com/refresh_access_token', {
      params: { grant_type: 'ig_refresh_token', access_token: row.access_token },
    });
    const expires = new Date(Date.now() + (Number(data.expires_in) || 60 * 24 * 3600) * 1000);
    await row.update({ access_token: data.access_token, expires_at: expires, refreshed_at: new Date(), last_error: null });
    cached = data.access_token;
    console.log('[IG token] refreshed, now expires', expires.toISOString());
    return { refreshed: true, expires_at: expires };
  } catch (err) {
    const msg = JSON.stringify(err.response?.data?.error || err.message).slice(0, 480);
    await row.update({ last_error: msg }).catch(() => {});
    // A token under 24 h old cannot be refreshed yet; that is retried on the next run.
    console.error('[IG token] REFRESH FAILED — if this keeps happening, paste a new IG_ACCESS_TOKEN into Railway:', msg);
    return { error: msg };
  }
}

// Is the token accepted by Instagram right now? (A revoked token looks fine by its expiry date.)
let liveCache = { at: 0, valid: null, detail: null };
async function checkLive() {
  if (Date.now() - liveCache.at < 5 * 60 * 1000) return liveCache;
  try {
    await axios.get('https://graph.instagram.com/v25.0/me', { params: { fields: 'user_id', access_token: cached }, timeout: 5000 });
    liveCache = { at: Date.now(), valid: true, detail: null };
  } catch (err) {
    const e = err.response?.data?.error;
    // Only a rejected token counts as invalid; a network blip leaves it unknown.
    liveCache = { at: Date.now(), valid: e && (e.code === 190 || e.type === 'OAuthException') ? false : null, detail: e?.message || err.message };
  }
  return liveCache;
}

async function status() {
  const row = await Token().findByPk(ROW_ID);
  if (!row) return { configured: false };
  const daysLeft = row.expires_at ? Math.floor((row.expires_at.getTime() - Date.now()) / DAY) : null;
  const live = await checkLive();
  return {
    configured: true, expires_at: row.expires_at, days_left: daysLeft, refreshed_at: row.refreshed_at,
    last_error: row.last_error, valid: live.valid, invalid_reason: live.valid === false ? live.detail : null,
  };
}

module.exports = { getToken, init, refreshIfDue, status };
