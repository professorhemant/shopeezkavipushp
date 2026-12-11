'use strict';
// Keeps the Instagram access token alive: loads it at boot, tries a refresh a minute
// later, then checks every 12 hours. A refresh only happens when fewer than 20 days remain.
const { init, refreshIfDue } = require('../utils/igToken');

const TWELVE_HOURS = 12 * 60 * 60 * 1000;

function startInstagramTokenRefresh() {
  const run = async () => {
    try { await refreshIfDue(); } catch (e) { console.error('[IG token] job error:', e.message); }
  };
  init()
    .then(() => { setTimeout(run, 60 * 1000); setInterval(run, TWELVE_HOURS); })
    .catch((e) => console.error('[IG token] init failed, falling back to env token:', e.message));
}

module.exports = { startInstagramTokenRefresh };
