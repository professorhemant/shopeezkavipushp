'use strict';

// Shared money calculations for the dashboard and the Profit & Loss report.
// Everything here is read-only. Figures come from what the shop actually
// records: invoices + their payments, the Day Book (bridal bookings, dispatch,
// security refunds, routine expenses) and the Salary module.

const { Op, QueryTypes } = require('sequelize');
const {
  sequelize, Sale, Payment, Expense, ExpenseCategory, FixedAsset, PayrollEntry, Settings, BridalBooking, DayBookSnapshot,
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

// ── Balance sheet ───────────────────────────────────────────────────
// Figures the software cannot know (bank balance, loans, owner's capital...) are
// typed in by the owner and kept in Settings. Nothing is invented: whatever is
// not entered shows as zero and is reported as "not yet explained".
const INPUT_KEY = 'balance_sheet_inputs';
const INPUT_FIELDS = ['bank_balance', 'other_assets', 'loans', 'other_liabilities', 'capital', 'drawings'];

const getInputs = async (firmId) => {
  const row = await Settings.findOne({ where: { firm_id: firmId, key: INPUT_KEY } });
  let saved = {};
  try { saved = row?.value ? JSON.parse(row.value) : {}; } catch { saved = {}; }
  const out = { books_start: saved.books_start || null };
  INPUT_FIELDS.forEach((f) => { out[f] = num(saved[f]); });
  return out;
};

const saveInputs = async (firmId, body) => {
  const clean = {};
  for (const f of INPUT_FIELDS) {
    const v = Number(body[f] ?? 0);
    if (!Number.isFinite(v) || v < 0 || v > 1e10) throw Object.assign(new Error(`Invalid amount for ${f}`), { status: 400 });
    clean[f] = r2(v);
  }
  if (body.books_start) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.books_start)) throw Object.assign(new Error('Invalid start date'), { status: 400 });
    clean.books_start = body.books_start;
  }
  const [row] = await Settings.findOrCreate({
    where: { firm_id: firmId, key: INPUT_KEY },
    defaults: { firm_id: firmId, key: INPUT_KEY, value: '{}', type: 'json', group: 'accounting' },
  });
  await row.update({ value: JSON.stringify(clean) });
  return getInputs(firmId);
};

const computeBalanceSheet = async (firmId, asOf, { assumedCostPct = 0 } = {}) => {
  const inputs = await getInputs(firmId);
  const [recv, pay, inv, assets, snapshot, held, firstSale] = await Promise.all([
    sequelize.query(
      `SELECT COALESCE(SUM(balance),0) AS v FROM sales WHERE firm_id=:f AND status NOT IN ('cancelled','draft','returned') AND payment_status IN ('unpaid','partial')`,
      { replacements: { f: firmId }, type: QueryTypes.SELECT }),
    sequelize.query(
      `SELECT COALESCE(SUM(balance),0) AS v FROM purchases WHERE firm_id=:f AND status NOT IN ('cancelled','draft') AND payment_status IN ('unpaid','partial')`,
      { replacements: { f: firmId }, type: QueryTypes.SELECT }),
    sequelize.query(
      `SELECT COUNT(*) AS stocked,
              COALESCE(SUM(CASE WHEN purchase_price > 0 THEN 1 ELSE 0 END),0) AS with_cost,
              COALESCE(SUM(CASE WHEN purchase_price > 0 THEN stock * purchase_price ELSE 0 END),0) AS at_cost,
              COALESCE(SUM(CASE WHEN purchase_price > 0 THEN 0 ELSE stock * sale_price END),0) AS uncovered_at_sale
         FROM products WHERE firm_id=:f AND is_active=1 AND stock > 0`,
      { replacements: { f: firmId }, type: QueryTypes.SELECT }),
    FixedAsset.findAll({
      where: { firm_id: firmId, is_active: true },
      attributes: ['name', 'asset_type', 'purchase_price', 'depreciation_rate', 'purchase_date'], raw: true,
    }),
    DayBookSnapshot.findOne({ where: { date: { [Op.lte]: asOf } }, order: [['date', 'DESC']] }),
    BridalBooking.sum('booking_amount', {
      where: { firm_id: firmId, status: 'active', return_date: { [Op.gte]: asOf }, booking_amount: { [Op.gt]: 0 } },
    }),
    Sale.min('invoice_date', { where: { firm_id: firmId, status: 'confirmed' } }),
  ]);

  const asOfDate = new Date(`${asOf}T23:59:59Z`);
  const schedule = assets.map((a) => {
    const cost = num(a.purchase_price), rate = num(a.depreciation_rate);
    let dep = 0;
    if (cost > 0 && rate > 0 && a.purchase_date) {
      const years = Math.max(0, (asOfDate - new Date(a.purchase_date)) / (365.25 * 86400000));
      dep = Math.min(cost, cost * (rate / 100) * years);
    }
    return { name: a.name, category: a.asset_type || '', cost: r2(cost), accumulated_depreciation: r2(dep), net_value: r2(cost - dep) };
  });
  const fixed = schedule.reduce((s, a) => s + a.net_value, 0);

  const i = inv[0];
  const pct = Math.min(100, Math.max(0, num(assumedCostPct)));
  const stockKnown = num(i.at_cost);
  const stockEstimated = pct > 0 ? (num(i.uncovered_at_sale) * pct) / 100 : 0;
  const stocked = parseInt(i.stocked) || 0;
  const withCost = parseInt(i.with_cost) || 0;

  const cashInHand = num(snapshot?.data?.net_cash);
  const cashDate = snapshot ? String(snapshot.date).slice(0, 10) : null;
  const receivables = num(recv[0].v);
  const payables = num(pay[0].v);
  const securityHeld = num(held);

  const assetsList = [
    { key: 'cash', label: 'Cash in hand', value: r2(cashInHand), note: cashDate ? `Day Book closing of ${cashDate}` : 'No saved Day Book yet' },
    { key: 'bank', label: 'Bank balance', value: r2(inputs.bank_balance), note: inputs.bank_balance ? 'entered by you' : 'not entered', manual: true },
    { key: 'receivables', label: 'Customers owe you (invoice balances)', value: r2(receivables) },
    { key: 'stock', label: 'Stock at cost', value: r2(stockKnown + stockEstimated),
      note: `cost known for ${stocked ? Math.round((withCost / stocked) * 100) : 100}% of items in stock${stockEstimated ? ', rest estimated' : ''}` },
    { key: 'fixed', label: 'Fixed assets (after depreciation)', value: r2(fixed) },
    { key: 'other', label: 'Other assets', value: r2(inputs.other_assets), note: inputs.other_assets ? 'entered by you' : 'not entered', manual: true },
  ];
  const liabList = [
    { key: 'payables', label: 'Suppliers you owe (purchase balances)', value: r2(payables) },
    { key: 'security', label: 'Advance / security held for active bridal bookings', value: r2(securityHeld) },
    { key: 'loans', label: 'Loans', value: r2(inputs.loans), note: inputs.loans ? 'entered by you' : 'not entered', manual: true },
    { key: 'other', label: 'Other liabilities', value: r2(inputs.other_liabilities), note: inputs.other_liabilities ? 'entered by you' : 'not entered', manual: true },
  ];
  const totalAssets = assetsList.reduce((s, a) => s + a.value, 0);
  const totalLiabilities = liabList.reduce((s, a) => s + a.value, 0);

  const booksStart = inputs.books_start || (firstSale ? String(firstSale).slice(0, 10) : asOf);
  const pnl = await computePnL(firmId, booksStart <= asOf ? booksStart : asOf, asOf, { assumedCostPct });
  const profit = pnl.net_profit;
  const explained = inputs.capital + profit - inputs.drawings;
  const netWorth = totalAssets - totalLiabilities;
  const unexplained = netWorth - explained;

  return {
    as_of: asOf,
    assets: assetsList,
    total_assets: r2(totalAssets),
    liabilities: liabList,
    total_liabilities: r2(totalLiabilities),
    fixed_assets: { schedule },
    equity: {
      capital: r2(inputs.capital),
      profit_since_start: r2(profit),
      drawings: r2(inputs.drawings),
      unexplained: r2(unexplained),
      total: r2(netWorth),
      books_start: booksStart,
    },
    total_liabilities_equity: r2(totalLiabilities + netWorth),
    inputs,
    stock_cost_coverage_pct: stocked ? Math.round((withCost / stocked) * 100) : 100,
    assumed_cost_pct: pct,
  };
};

module.exports = { computeReceipts, computePnL, computeBalanceSheet, getInputs, saveInputs, monthRanges, istToday, addDays };
