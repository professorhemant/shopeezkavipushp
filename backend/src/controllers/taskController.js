'use strict';

const { Op } = require('sequelize');
const { Task, Employee } = require('../models');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PRIORITIES = ['low', 'normal', 'high'];
const STATUSES = ['pending', 'done', 'cancelled'];

class Bad extends Error { constructor(m) { super(m); this.status = 400; } }

// Validate and clean a task body. `partial` = update (only fields present are checked).
const clean = async (firmId, body, partial) => {
  const out = {};
  if (!partial || body.title !== undefined) {
    const t = String(body.title || '').trim();
    if (!t) throw new Bad('Task title is required');
    if (t.length > 200) throw new Bad('Task title is too long');
    out.title = t;
  }
  if (body.description !== undefined) {
    const d = String(body.description || '').trim();
    if (d.length > 2000) throw new Bad('Description is too long');
    out.description = d || null;
  }
  if (body.due_date !== undefined) {
    if (body.due_date && !DATE.test(body.due_date)) throw new Bad('Invalid due date');
    out.due_date = body.due_date || null;
  }
  if (body.due_time !== undefined) {
    if (body.due_time && !TIME.test(body.due_time)) throw new Bad('Invalid due time');
    out.due_time = body.due_time || null;
  }
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) throw new Bad('Invalid priority');
    out.priority = body.priority;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw new Bad('Invalid status');
    out.status = body.status;
    out.completed_at = body.status === 'done' ? new Date() : null;
  }
  if (!partial || body.employee_id !== undefined) {
    const emp = body.employee_id
      ? await Employee.findOne({ where: { id: String(body.employee_id), firm_id: firmId, is_active: true } })
      : null;
    if (!emp) throw new Bad('Choose an active employee');
    out.employee_id = emp.id;
  }
  return out;
};

const fail = (err, res, next) => (err.status === 400 ? res.status(400).json({ success: false, message: err.message }) : next(err));

// Employees as tasks need them: name and phone only (no salary data)
const listEmployees = async (req, res, next) => {
  try {
    const rows = await Employee.findAll({
      where: { firm_id: req.firmId, is_active: true },
      attributes: ['id', 'name', 'phone', 'designation'],
      order: [['name', 'ASC']],
    });
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const list = async (req, res, next) => {
  try {
    const where = { firm_id: req.firmId };
    if (req.query.employee_id) where.employee_id = String(req.query.employee_id);
    if (req.query.status === 'open') where.status = 'pending';
    else if (STATUSES.includes(req.query.status)) where.status = req.query.status;
    const rows = await Task.findAll({
      where,
      order: [['due_date', 'ASC'], ['createdAt', 'DESC']],
      limit: 1000,
    });
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

const create = async (req, res, next) => {
  try {
    const data = await clean(req.firmId, req.body || {}, false);
    const row = await Task.create({ ...data, firm_id: req.firmId, created_by: req.userId });
    res.status(201).json({ success: true, data: row });
  } catch (err) { fail(err, res, next); }
};

const findMine = (req) => Task.findOne({ where: { id: String(req.params.id), firm_id: req.firmId } });

const update = async (req, res, next) => {
  try {
    const row = await findMine(req);
    if (!row) return res.status(404).json({ success: false, message: 'Task not found' });
    await row.update(await clean(req.firmId, req.body || {}, true));
    res.json({ success: true, data: row });
  } catch (err) { fail(err, res, next); }
};

const remove = async (req, res, next) => {
  try {
    const row = await findMine(req);
    if (!row) return res.status(404).json({ success: false, message: 'Task not found' });
    await row.destroy();
    res.json({ success: true });
  } catch (err) { next(err); }
};

// Record that the owner pressed "Send on WhatsApp" for these tasks
const markSent = async (req, res, next) => {
  try {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).slice(0, 200);
    if (!ids.length) return res.status(400).json({ success: false, message: 'No tasks given' });
    const [n] = await Task.update({ last_sent_at: new Date() }, { where: { id: { [Op.in]: ids }, firm_id: req.firmId } });
    res.json({ success: true, updated: n });
  } catch (err) { next(err); }
};

module.exports = { listEmployees, list, create, update, remove, markSent };
