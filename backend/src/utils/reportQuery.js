'use strict';

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TEXT = new Set(['id', 'name', 'phone', 'sku', 'period']);

/** Dates of a report: start_date/end_date, from_date/to_date, or month + year. */
const reportPeriod = (q) => {
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || 10));
  let from = q.start_date || q.from_date;
  let to = q.end_date || q.to_date;
  const month = parseInt(q.month, 10);
  const year = parseInt(q.year, 10);
  if (!from && !to && month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
    const mm = String(month).padStart(2, '0');
    from = `${year}-${mm}-01`;
    to = `${year}-${mm}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
  }
  if (!DAY.test(from || '') || !DAY.test(to || '')) return { error: 'A start date and an end date are required.' };
  if (from > to) return { error: 'The start date must be before the end date.' };
  return { from, to, limit };
};

/** Read-only query; MySQL hands sums back as text, so figures are made numbers. */
const select = async (sql, replacements) => {
  const rows = await sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [
    k, typeof v === 'string' && !TEXT.has(k) && !/_(name|no|date|gstin)$/.test(k) && v !== '' && Number.isFinite(Number(v)) ? Number(v) : v,
  ])));
};

module.exports = { reportPeriod, select };
