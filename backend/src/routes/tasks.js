'use strict';

const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/auth');
const c = require('../controllers/taskController');

router.use(authorize('super_admin', 'admin', 'manager'));

router.get('/employees', c.listEmployees);
router.get('/', c.list);
router.post('/', c.create);
router.post('/sent', c.markSent);
router.put('/:id', c.update);
router.delete('/:id', c.remove);

module.exports = router;
