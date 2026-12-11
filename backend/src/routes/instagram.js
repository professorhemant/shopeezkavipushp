'use strict';
const express = require('express');
const router = express.Router();
const { verifyWebhook, handleWebhook, getLeads, updateLead, getMessages, getTokenStatus } = require('../controllers/instagramController');
const { authenticate } = require('../middleware/auth');

// Public webhook routes (called by Meta)
router.get('/webhook', verifyWebhook);
router.post('/webhook', handleWebhook);

// Protected leads API
router.get('/leads', authenticate, getLeads);
router.patch('/leads/:id', authenticate, updateLead);
router.get('/leads/:id/messages', authenticate, getMessages);
router.get('/token-status', authenticate, getTokenStatus);

module.exports = router;
