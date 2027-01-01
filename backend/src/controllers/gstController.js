'use strict';

const { Sale } = require('../models');
const { reportPeriod, select } = require('../utils/reportQuery');
const { calculateGST, getGSTRates } = require('../utils/gstUtils');

// Static HSN code list (abbreviated)
const HSN_CODES = [
  { code: '1001', description: 'Wheat and meslin', rate: 0 },
  { code: '1006', description: 'Rice', rate: 0 },
  { code: '0401', description: 'Milk and cream', rate: 0 },
  { code: '0801', description: 'Coconuts, Brazil nuts, cashew nuts', rate: 5 },
  { code: '1701', description: 'Cane or beet sugar', rate: 5 },
  { code: '2201', description: 'Waters, mineral waters', rate: 12 },
  { code: '2202', description: 'Waters with sugar, flavoured', rate: 12 },
  { code: '6101', description: 'Overcoats, car-coats, men\'s', rate: 12 },
  { code: '6201', description: 'Men\'s or boys\' overcoats', rate: 12 },
  { code: '8471', description: 'Automatic data processing machines', rate: 18 },
  { code: '8517', description: 'Telephone sets, smartphones', rate: 18 },
  { code: '8703', description: 'Motor cars and other motor vehicles', rate: 28 },
  { code: '8711', description: 'Motorcycles', rate: 28 },
  { code: '9021', description: 'Orthopaedic appliances', rate: 12 },
  { code: '3004', description: 'Medicaments', rate: 12 },
  { code: '9403', description: 'Other furniture', rate: 18 },
  { code: '8415', description: 'Air conditioning machines', rate: 28 },
];

/**
 * POST /gst/calculate
 */
const calculateGSTController = async (req, res, next) => {
  try {
    const { amount, rate, is_inclusive = false, is_interstate = false } = req.body;
    if (!amount || rate === undefined) {
      return res.status(400).json({ success: false, message: 'amount and rate are required.' });
    }
    const result = calculateGST(parseFloat(amount), parseFloat(rate), is_inclusive, is_interstate);
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

/**
 * Invoices with a GSTIN are listed one by one (b2b); the rest are added up by
 * tax rate (b2c). Amounts come from the item lines, where GST is worked out.
 */
const gstReturn = async (res, period, rows) => {
  const KEYS = ['taxable', 'cgst', 'sgst', 'igst', 'total'];
  const blank = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
  const addTo = (acc, r) => KEYS.forEach((k) => { acc[k] += r[k]; });
  const b2b = new Map();
  const b2c = new Map();
  const totals = blank();
  rows.forEach((r) => {
    addTo(totals, r);
    const [map, key, head] = r.party_gstin
      ? [b2b, r.doc_id, { invoice_no: r.invoice_no, date: r.invoice_date, party_name: r.party_name, party_gstin: r.party_gstin }]
      : [b2c, r.tax_rate, { tax_rate: r.tax_rate }];
    if (!map.has(key)) map.set(key, { ...head, ...blank() });
    addTo(map.get(key), r);
  });
  return res.status(200).json({
    success: true,
    data: {
      period: { from_date: period.from, to_date: period.to },
      b2b: [...b2b.values()],
      b2c: [...b2c.values()].sort((x, y) => x.tax_rate - y.tax_rate),
      summary: {
        taxable_value: totals.taxable, cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst,
        invoice_count: new Set(rows.map((r) => r.doc_id)).size,
      },
    },
  });
};

/**
 * GET /gst/gstr1?month=&year=  (or from_date=&to_date=) - sales
 */
const getGSTR1 = async (req, res, next) => {
  try {
    const period = reportPeriod(req.query);
    if (period.error) return res.status(400).json({ success: false, message: period.error });
    const rows = await select(
      `SELECT s.id AS doc_id, s.invoice_no, DATE_FORMAT(s.invoice_date, '%Y-%m-%d') AS invoice_date,
              COALESCE(s.customer_name, c.name) AS party_name,
              COALESCE(NULLIF(TRIM(s.customer_gstin), ''), NULLIF(TRIM(c.gstin), '')) AS party_gstin,
              i.tax_rate, SUM(i.taxable_amount) AS taxable, SUM(i.cgst) AS cgst, SUM(i.sgst) AS sgst,
              SUM(i.igst) AS igst, SUM(i.total) AS total
         FROM sales s
         JOIN sale_items i ON i.sale_id = s.id
         LEFT JOIN customers c ON c.id = s.customer_id
        WHERE s.firm_id = :firmId AND s.status = 'confirmed' AND s.invoice_date BETWEEN :from AND :to
        GROUP BY s.id, s.invoice_no, s.invoice_date, party_name, party_gstin, i.tax_rate
        ORDER BY s.invoice_date, s.invoice_no`,
      { firmId: req.firmId, from: period.from, to: period.to });
    return await gstReturn(res, period, rows);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /gst/gstr2?month=&year= - purchases
 */
const getGSTR2 = async (req, res, next) => {
  try {
    const period = reportPeriod(req.query);
    if (period.error) return res.status(400).json({ success: false, message: period.error });
    const rows = await select(
      `SELECT p.id AS doc_id, p.bill_no AS invoice_no, DATE_FORMAT(p.bill_date, '%Y-%m-%d') AS invoice_date,
              COALESCE(p.supplier_name, s.name) AS party_name,
              COALESCE(NULLIF(TRIM(p.supplier_gstin), ''), NULLIF(TRIM(s.gstin), '')) AS party_gstin,
              i.tax_rate, SUM(i.taxable_amount) AS taxable, SUM(i.cgst) AS cgst, SUM(i.sgst) AS sgst,
              SUM(i.igst) AS igst, SUM(i.total) AS total
         FROM purchases p
         JOIN purchase_items i ON i.purchase_id = p.id
         LEFT JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.firm_id = :firmId AND p.status IN ('confirmed', 'received')
          AND p.purchase_type = 'purchase_invoice' AND p.bill_date BETWEEN :from AND :to
        GROUP BY p.id, p.bill_no, p.bill_date, party_name, party_gstin, i.tax_rate
        ORDER BY p.bill_date, p.bill_no`,
      { firmId: req.firmId, from: period.from, to: period.to });
    return await gstReturn(res, period, rows);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /gst/e-invoice/generate
 * Mock IRN generation
 */
const generateEInvoice = async (req, res, next) => {
  try {
    const { sale_id } = req.body;
    if (!sale_id) return res.status(400).json({ success: false, message: 'sale_id is required.' });

    const sale = await Sale.findOne({ where: { id: sale_id, firm_id: req.firmId } });
    if (!sale) return res.status(404).json({ success: false, message: 'Sale not found.' });

    // Mock IRN (32 hex chars)
    const irn = require('crypto').randomBytes(16).toString('hex').toUpperCase();
    const ackNo = Date.now().toString();
    const ackDate = new Date().toISOString();

    await sale.update({ irn, ack_no: ackNo, ack_date: ackDate, e_invoice_status: 'generated' });

    return res.status(200).json({
      success: true,
      message: 'E-Invoice generated (mock).',
      data: { irn, ack_no: ackNo, ack_date: ackDate },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /gst/e-invoice/cancel
 */
const cancelEInvoice = async (req, res, next) => {
  try {
    const { sale_id, reason } = req.body;
    const sale = await Sale.findOne({ where: { id: sale_id, firm_id: req.firmId } });
    if (!sale) return res.status(404).json({ success: false, message: 'Sale not found.' });
    if (!sale.irn) return res.status(400).json({ success: false, message: 'No e-invoice found for this sale.' });

    await sale.update({ e_invoice_status: 'cancelled', irn_cancel_reason: reason || null });
    return res.status(200).json({ success: true, message: 'E-Invoice cancelled (mock).', data: { irn: sale.irn } });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /gst/eway-bill/generate
 * Mock EWB generation
 */
const generateEWayBill = async (req, res, next) => {
  try {
    const { sale_id, transporter_id, transport_mode, vehicle_no, distance } = req.body;
    if (!sale_id) return res.status(400).json({ success: false, message: 'sale_id is required.' });

    const sale = await Sale.findOne({ where: { id: sale_id, firm_id: req.firmId } });
    if (!sale) return res.status(404).json({ success: false, message: 'Sale not found.' });

    const ewbNo = `EWB${Date.now()}`;
    const validUpto = new Date();
    validUpto.setDate(validUpto.getDate() + Math.ceil((parseInt(distance) || 100) / 200));

    await sale.update({
      ewb_no: ewbNo,
      ewb_date: new Date(),
      ewb_valid_upto: validUpto,
      ewb_status: 'active',
    });

    return res.status(200).json({
      success: true,
      message: 'E-Way Bill generated (mock).',
      data: { ewb_no: ewbNo, valid_upto: validUpto },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /gst/eway-bill/cancel
 */
const cancelEWayBill = async (req, res, next) => {
  try {
    const { sale_id, reason } = req.body;
    const sale = await Sale.findOne({ where: { id: sale_id, firm_id: req.firmId } });
    if (!sale) return res.status(404).json({ success: false, message: 'Sale not found.' });
    if (!sale.ewb_no) return res.status(400).json({ success: false, message: 'No EWB found for this sale.' });

    await sale.update({ ewb_status: 'cancelled' });
    return res.status(200).json({ success: true, message: 'E-Way Bill cancelled (mock).', data: { ewb_no: sale.ewb_no } });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /gst/hsn-codes?search=
 */
const getHSNCodes = async (req, res, next) => {
  try {
    const { search, rate } = req.query;
    let codes = HSN_CODES;
    if (search) {
      const term = search.toLowerCase();
      codes = codes.filter((h) => h.code.includes(term) || h.description.toLowerCase().includes(term));
    }
    if (rate !== undefined) {
      codes = codes.filter((h) => h.rate === parseInt(rate));
    }
    return res.status(200).json({ success: true, data: codes, count: codes.length });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  calculateGST: calculateGSTController,
  getGSTR1,
  getGSTR2,
  generateEInvoice,
  cancelEInvoice,
  generateEWayBill,
  cancelEWayBill,
  getHSNCodes,
};
