'use strict';

// Shared money calculations for the dashboard and the Profit & Loss report.
// Everything here is read-only. Figures come from what the shop actually
// records: invoices + their payments, the Day Book (bridal bookings, dispatch,
// security refunds, routine expenses) and the Salary module.

const { Op, QueryTypes } = require('sequelize');
const {
  sequelize, Sale, Payment, Expense, ExpenseCategory, FixedAsset, PayrollEntry,
  DayBookBridalBooking, DayBookBridalDispatch, DayBookSecurityRefund, DayBookExpense,
} = require('../models');

const num = (v) => parseFloat(v || 0) || 0;
const r2 = (v) => Math.round(num(v) * 100) / 100;

// Today in India, as YYYY-MM-DD (the server clock is UTC)
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const addDays = (d, n) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().split('T')[0];
};

// cash | card | online (UPI, bank transfer, cheque, anything else)
const modeOf = (m) => {
  const v = String(m || '').toLowerCase();
  if (v === 'cash') return 'cash';
  if (v === 'card') return 'card';
  return 'online';
};

const blank = () => ({ cash: 0, card: 0, online: 0, total: 0 });
const add = (b, mode, amount) => { const a = num(amount); b[modeOf(mode)] += a; b.total += a; };
const round = (b) => ({ cash: r2(b.cash), card: r2(b.card), online: r2(b.online), total: r2(b.total) });

/**
 * Money received between two dates (inclusive), by source and payment mode.
 * Same sources as the Day Book "Total Received" page, so the numbers agree.
 */
const computeReceipts = async (firmId, from, to) => {
  const [salePayments, bookings, dispatches, refunds] = await Promise.all([
    Payment.findAll({
      where: { firm_id: firmId, reference_type: 'sale', payment_date: { [Op.between]: [from, to] } },
      attributes: ['amount', 'payment_mode', 'payment_date'], raw: true,
    }),
    DayBookBridalBooking.findAll({ where: { date: { [Op.between]: [from, to] } }, attributes: ['amount', 'payment_mode', 'date'], raw: true }),
    DayBookBridalDispatch.findAll({ where: { date: { [Op.between]: [from, to] } }, attributes: ['amount', 'payment_mode', 'date'], raw: true }),
    DayBookSecurityRefund.findAll({ where: { date: { [Op.between]: [from, to] } }, attributes: ['amount', 'payment_mode', 'date'], raw: true }),
  ]);

  const sources = { sales: blank(), bookings: blank(), dispatch: blank() };
  const total = blank();
  const refundTotal = blank();
  const daily = {};
  const day = (d) => (daily[d] ||= blank());

  const feed = (rows, key, dateKey) => rows.forEach((r) => {
    add(sources[key], r.payment_mode, r.amount);
    add(total, r.payment_mode, r.amount);
    add(day(String(r[dateKey]).slice(0, 10)), r.payment_mode, r.amount);
  });
  feed(salePayments, 'sales', 'payment_date');
  feed(bookings, 'bookings', 'date');
  feed(dispatches, 'dispatch', 'date');
  refunds.forEach((r) => add(refundTotal, r.payment_mode, r.amount));

  return {
    from, to,
    total: round(total),
    sources: { sales: round(sources.sales), bookings: round(sources.bookings), dispatch: round(sources.dispatch) },
    security_refunds: round(refundTotal),
    daily: Object.keys(daily).sort().map((d) => ({ date: d, ...round(daily[d]) })),
  };
};

/**
 * Profit & Loss for a period.
 *  - Retail revenue: confirmed invoices, GST removed.
 *  - Cost of goods: quantity sold x the product's purchase price. Items with no
 *    purchase price recorded are reported, never guessed, unless the caller
 *    passes assumedCostPct (a stated assumption, shown as an estimate).
 *  - Bridal rental income (cash basis): bookings + dispatch receipts less
 *    security refunds, because dispatch receipts include the refundable deposit.
 *  - Expenses: Day Book routine expenses, the Expenses page, staff pay from the
 *    Salary module (older Day Book salary rows count only before that module
 *    started, so nothing is counted twice), and depreciation.
 */
const computePnL = async (firmId, from, to, { assumedCostPct = 0 } = {}) => {
  const range = { [Op.between]: [from, to] };

  const [saleRow, itemRow, bookings, dispatches, refunds, dbExpenses, expenses, payroll, firstPayroll, assets] = await Promise.all([
    sequelize.query(
      `SELECT COUNT(*) AS invoices,
              COALESCE(SUM(total - cgst - sgst - igst - cess), 0) AS revenue,
              COALESCE(SUM(cgst + sgst + igst + cess), 0) AS gst
         FROM sales WHERE firm_id = :f AND status = 'confirmed' AND invoice_date BETWEEN :from AND :to`,
      { replacements: { f: firmId, from, to }, type: QueryTypes.SELECT }),
    sequelize.query(
      `SELECT COUNT(*) AS items,
              COALESCE(SUM(CASE WHEN p.purchase_price > 0 THEN 1 ELSE 0 END), 0) AS items_with_cost,
              COALESCE(SUM(CASE WHEN p.purchase_price > 0 THEN si.quantity * p.purchase_price ELSE 0 END), 0) AS cogs,
              COALESCE(SUM(CASE WHEN p.purchase_price > 0 THEN si.taxable_amount ELSE 0 END), 0) AS covered_sales,
              COALESCE(SUM(CASE WHEN p.purchase_price > 0 THEN 0 ELSE si.taxable_amount END), 0) AS uncovered_sales
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         LEFT JOIN products p ON p.id = si.product_id
        WHERE s.firm_id = :f AND s.status = 'confirmed' AND s.invoice_date BETWEEN :from AND :to`,
      { replacements: { f: firmId, from, to }, type: QueryTypes.SELECT }),
    DayBookBridalBooking.sum('amount', { where: { date: range } }),
    DayBookBridalDispatch.sum('amount', { where: { date: range } }),
    DayBookSecurityRefund.sum('amount', { where: { date: range } }),
    DayBookExpense.findAll({ where: { date: range }, attributes: ['expense_type', 'category', 'amount', 'date'], raw: true }),
    Expense.findAll({
      where: { firm_id: firmId, expense_date: range },
      include: [{ model: ExpenseCategory, attributes: ['name'], required: false }],
    }),
    PayrollEntry.findAll({ where: { firm_id: firmId, payment_date: range, entry_type: { [Op.in]: ['salary', 'advance', 'incentive'] } }, attributes: ['entry_type', 'amount'], raw: true }),
    PayrollEntry.min('payment_date', { where: { firm_id: firmId } }),
    FixedAsset.findAll({
      where: { firm_id: firmId, is_active: true, depreciation_rate: { [Op.gt]: 0 } },
      attributes: ['purchase_price', 'current_value', 'depreciation_rate'], raw: true,
    }),
  ]);

  // ── Revenue
  const retail = num(saleRow[0].revenue);
  const rentalIn = num(bookings) + num(dispatches);
  const rentalOut = num(refunds);
  const rentalNet = rentalIn - rentalOut;
  const revenue = retail + rentalNet;

  // ── Cost of goods
  const it = itemRow[0];
  const knownCogs = num(it.cogs);
  const uncoveredSales = num(it.uncovered_sales);
  const pct = Math.min(100, Math.max(0, num(assumedCostPct)));
  const estimatedCogs = pct > 0 ? (uncoveredSales * pct) / 100 : 0;
  const cogs = knownCogs + estimatedCogs;
  const itemCount = parseInt(it.items) || 0;
  const withCost = parseInt(it.items_with_cost) || 0;
  const costCoveragePct = itemCount ? Math.round((withCost / itemCount) * 100) : 100;

  // ── Expenses
  const byCat = {};
  const bump = (k, v) => { byCat[k] = (byCat[k] || 0) + num(v); };
  dbExpenses.filter((e) => e.expense_type === 'routine').forEach((e) => bump(e.category || 'Other', e.amount));
  expenses.forEach((e) => bump(e.ExpenseCategory?.name || e.title || 'Other', e.amount));
  const shopExpenses = Object.values(byCat).reduce((s, v) => s + v, 0);

  // Staff pay: Salary module, plus legacy Day Book rows from before it began
  let staffPay = payroll.reduce((s, p) => s + num(p.amount), 0);
  const cutoff = firstPayroll ? String(firstPayroll).slice(0, 10) : null;
  dbExpenses
    .filter((e) => ['salary', 'advance_salary', 'incentive'].includes(e.expense_type))
    .filter((e) => !cutoff || String(e.date).slice(0, 10) < cutoff)
    .forEach((e) => { staffPay += num(e.amount); });

  const days = (new Date(to) - new Date(from)) / 86400000 + 1;
  const depreciation = assets.reduce((s, a) => {
    const price = num(a.purchase_price), rate = num(a.depreciation_rate), cur = num(a.current_value ?? price);
    if (price <= 0 || rate <= 0 || cur <= 0) return s;
    return s + Math.min(price * (rate / 100) * (days / 365), cur);
  }, 0);

  const grossProfit = revenue - cogs;
  const totalExpenses = shopExpenses + staffPay + depreciation;
  const netProfit = grossProfit - totalExpenses;

  return {
    period: { from_date: from, to_date: to },
    revenue: r2(revenue),
    revenue_detail: {
      retail_sales: r2(retail),
      retail_invoices: parseInt(saleRow[0].invoices) || 0,
      gst_collected: r2(saleRow[0].gst),
      rental_received: r2(rentalIn),
      rental_bookings: r2(bookings),
      rental_dispatch: r2(dispatches),
      security_refunded: r2(rentalOut),
      rental_net: r2(rentalNet),
    },
    cogs: r2(cogs),
    cogs_detail: {
      known: r2(knownCogs),
      estimated: r2(estimatedCogs),
      assumed_cost_pct: pct,
      items_sold: itemCount,
      items_with_cost: withCost,
      cost_coverage_pct: costCoveragePct,
      sales_without_cost: r2(uncoveredSales),
    },
    gross_profit: r2(grossProfit),
    expenses_detail: {
      shop_expenses: r2(shopExpenses),
      by_category: Object.entries(byCat).map(([name, amount]) => ({ name, amount: r2(amount) })).sort((a, b) => b.amount - a.amount),
      staff_pay: r2(staffPay),
      depreciation: r2(depreciation),
    },
    expenses: r2(totalExpenses - depreciation),
    depreciation: r2(depreciation),
    total_expenses: r2(totalExpenses),
    net_profit: r2(netProfit),
    profit_margin: revenue > 0 ? r2((netProfit / revenue) * 100) : 0,
  };
};

// First/last day strings of every month touched by [from, to] (max 14 months)
const monthRanges = (from, to) => {
  const out = [];
  let y = +from.slice(0, 4), m = +from.slice(5, 7);
  while (out.length < 14) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1);
    if (first > to) break;
    out.push({ month: first.slice(0, 7), from: first < from ? from : first, to: last > to ? to : last });
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

module.exports = { computeReceipts, computePnL, monthRanges, istToday, addDays };
