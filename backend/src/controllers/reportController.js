'use strict';

const { Op, fn, col, literal } = require('sequelize');
const { Sale, SaleItem, Product, Customer } = require('../models');

const { reportPeriod, select } = require('../utils/reportQuery');

// Money excluding GST, worked out the same way as the Profit & Loss report
const SALE_TAX = '(s.cgst + s.sgst + s.igst + s.cess)';

/**
 * GET /reports/sales?start_date=&end_date=&group_by=day|week|month
 * Confirmed invoices only, as in Profit & Loss. A week is shown by its Monday.
 */
const getSalesReport = async (req, res, next) => {
  try {
    const range = reportPeriod(req.query);
    if (range.error) return res.status(400).json({ success: false, message: range.error });

    const period = {
      month: "DATE_FORMAT(s.invoice_date, '%Y-%m')",
      week: "DATE_FORMAT(DATE_SUB(s.invoice_date, INTERVAL WEEKDAY(s.invoice_date) DAY), '%Y-%m-%d')",
    }[req.query.group_by] || "DATE_FORMAT(s.invoice_date, '%Y-%m-%d')";

    const data = await select(
      `SELECT ${period} AS period,
              COUNT(*) AS count,
              SUM(s.total) AS total,
              SUM(s.total - ${SALE_TAX}) AS taxable_amount,
              SUM(${SALE_TAX}) AS tax,
              SUM(s.discount_amount) AS discount,
              SUM(s.balance) AS outstanding
         FROM sales s
        WHERE s.firm_id = :firmId AND s.status = 'confirmed' AND s.invoice_date BETWEEN :from AND :to
          ${req.query.customer_id ? 'AND s.customer_id = :customerId' : ''}
        GROUP BY period ORDER BY period`,
      { firmId: req.firmId, from: range.from, to: range.to, customerId: req.query.customer_id || null });

    return res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/purchases?start_date=&end_date=
 */
const getPurchaseReport = async (req, res, next) => {
  try {
    const range = reportPeriod(req.query);
    if (range.error) return res.status(400).json({ success: false, message: range.error });

    const data = await select(
      `SELECT DATE_FORMAT(p.bill_date, '%Y-%m-%d') AS period,
              COUNT(*) AS count,
              SUM(p.total) AS total,
              SUM(p.cgst + p.sgst + p.igst) AS tax,
              SUM(p.paid_amount) AS paid,
              SUM(p.balance) AS balance
         FROM purchases p
        WHERE p.firm_id = :firmId AND p.status IN ('confirmed', 'received')
          AND p.purchase_type = 'purchase_invoice' AND p.bill_date BETWEEN :from AND :to
          ${req.query.supplier_id ? 'AND p.supplier_id = :supplierId' : ''}
        GROUP BY period ORDER BY period`,
      { firmId: req.firmId, from: range.from, to: range.to, supplierId: req.query.supplier_id || null });

    return res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/inventory?filter=all|active|low_stock|out_of_stock
 * The summary always covers the whole inventory; the filter narrows the list.
 * Sold-out products are archived automatically, so only `active` hides those.
 */
const getInventoryReport = async (req, res, next) => {
  try {
    const rows = await select(
      `SELECT p.id, p.name, p.sku, c.name AS category_name, p.is_active,
              p.stock AS current_stock, p.min_stock, p.purchase_price, p.sale_price,
              GREATEST(p.stock, 0) * p.purchase_price AS stock_value
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.firm_id = :firmId
        ORDER BY p.name`,
      { firmId: req.firmId });

    const items = rows.map((r) => ({
      ...r,
      is_active: !!r.is_active,
      is_low_stock: !!r.is_active && r.current_stock > 0 && r.current_stock <= r.min_stock,
    }));
    const keep = {
      active: (i) => i.is_active,
      low_stock: (i) => i.is_low_stock,
      out_of_stock: (i) => i.current_stock <= 0,
    }[req.query.filter] || (() => true);

    return res.status(200).json({
      success: true,
      data: items.filter(keep),
      summary: {
        total_items: items.length,
        total_value: items.reduce((s, i) => s + i.stock_value, 0),
        low_stock: items.filter((i) => i.is_low_stock).length,
        in_stock_without_cost: items.filter((i) => i.current_stock > 0 && !(i.purchase_price > 0)).length,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/gst
 * GSTR-1 style summary grouped by tax rate
 */
const getGSTReport = async (req, res, next) => {
  try {
    const { from_date, to_date } = req.query;
    if (!from_date || !to_date) return res.status(400).json({ success: false, message: 'from_date and to_date required.' });

    const where = {
      firm_id: req.firmId,
      status: { [Op.in]: ['confirmed', 'completed'] },
    };

    const items = await SaleItem.findAll({
      where: { firm_id: req.firmId },
      attributes: [
        'tax_rate',
        [fn('SUM', col('taxable_amount')), 'taxable_amount'],
        [fn('SUM', col('cgst')), 'cgst'],
        [fn('SUM', col('sgst')), 'sgst'],
        [fn('SUM', col('igst')), 'igst'],
        [fn('SUM', col('total')), 'total'],
      ],
      include: [{
        model: Sale,
        as: 'Sale',
        where: { ...where, invoice_date: { [Op.between]: [new Date(from_date), new Date(to_date)] } },
        attributes: [],
        required: true,
      }],
      group: ['tax_rate'],
      order: [['tax_rate', 'ASC']],
      raw: true,
    });

    const totals = items.reduce((acc, r) => {
      acc.taxable_amount += parseFloat(r.taxable_amount || 0);
      acc.cgst += parseFloat(r.cgst || 0);
      acc.sgst += parseFloat(r.sgst || 0);
      acc.igst += parseFloat(r.igst || 0);
      acc.total_tax += parseFloat(r.cgst || 0) + parseFloat(r.sgst || 0) + parseFloat(r.igst || 0);
      acc.total += parseFloat(r.total || 0);
      return acc;
    }, { taxable_amount: 0, cgst: 0, sgst: 0, igst: 0, total_tax: 0, total: 0 });

    return res.status(200).json({ success: true, data: items, totals });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/profit-loss
 */
const getProfitLossReport = async (req, res, next) => {
  try {
    const { from_date, to_date, group_by = 'bill' } = req.query;
    if (!from_date || !to_date) return res.status(400).json({ success: false, message: 'from_date and to_date required.' });

    const salesWhere = {
      firm_id: req.firmId,
      status: { [Op.in]: ['confirmed', 'completed'] },
      invoice_date: { [Op.between]: [new Date(from_date), new Date(to_date)] },
    };

    const sales = await Sale.findAll({
      where: salesWhere,
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'name'] },
        {
          model: SaleItem, as: 'items',
          attributes: ['product_id', 'product_name', 'quantity', 'rate', 'total',
            [literal('`items`.`rate` * `items`.`quantity`'), 'revenue'],
          ],
          include: [{
            model: Product, as: 'product',
            attributes: ['id', 'purchase_price'],
          }],
        },
      ],
      order: [['invoice_date', 'DESC']],
    });

    const report = sales.map((sale) => {
      let revenue = parseFloat(sale.grand_total || 0);
      let cogs = 0;
      (sale.items || []).forEach((item) => {
        const cost = parseFloat(item.product?.purchase_price || 0) * parseFloat(item.quantity);
        cogs += cost;
      });
      return {
        invoice_no: sale.invoice_no,
        date: sale.invoice_date,
        customer: sale.customer?.name || 'Walk-in',
        revenue,
        cogs: parseFloat(cogs.toFixed(2)),
        gross_profit: parseFloat((revenue - cogs).toFixed(2)),
        margin: revenue > 0 ? parseFloat((((revenue - cogs) / revenue) * 100).toFixed(2)) : 0,
      };
    });

    const totals = report.reduce((acc, r) => {
      acc.revenue += r.revenue;
      acc.cogs += r.cogs;
      acc.gross_profit += r.gross_profit;
      return acc;
    }, { revenue: 0, cogs: 0, gross_profit: 0 });

    return res.status(200).json({ success: true, data: report, totals });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/top-products?start_date=&end_date=&limit=
 */
const getTopProducts = async (req, res, next) => {
  try {
    const range = reportPeriod(req.query);
    if (range.error) return res.status(400).json({ success: false, message: range.error });

    const data = await select(
      `SELECT si.product_id AS id, si.product_name AS name,
              SUM(si.quantity) AS total_quantity,
              SUM(si.total) AS total_sales,
              COUNT(DISTINCT si.sale_id) AS invoice_count
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
        WHERE s.firm_id = :firmId AND s.status = 'confirmed' AND s.invoice_date BETWEEN :from AND :to
        GROUP BY si.product_id, si.product_name
        ORDER BY total_quantity DESC, total_sales DESC LIMIT :limit`,
      { firmId: req.firmId, from: range.from, to: range.to, limit: range.limit });

    return res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /reports/top-customers?start_date=&end_date=&limit=
 * Bills with no customer record are grouped by the name typed on them.
 */
const getTopCustomers = async (req, res, next) => {
  try {
    const range = reportPeriod(req.query);
    if (range.error) return res.status(400).json({ success: false, message: range.error });

    const data = await select(
      `SELECT s.customer_id AS id,
              MAX(COALESCE(c.name, s.customer_name, 'Walk-in')) AS name,
              MAX(COALESCE(c.phone, s.customer_phone)) AS phone,
              COUNT(*) AS invoice_count,
              SUM(s.total) AS total_sales
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
        WHERE s.firm_id = :firmId AND s.status = 'confirmed' AND s.invoice_date BETWEEN :from AND :to
        GROUP BY s.customer_id, CASE WHEN s.customer_id IS NULL THEN s.customer_name END
        ORDER BY total_sales DESC LIMIT :limit`,
      { firmId: req.firmId, from: range.from, to: range.to, limit: range.limit });

    return res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

module.exports = { getSalesReport, getPurchaseReport, getInventoryReport, getGSTReport, getProfitLossReport, getTopProducts, getTopCustomers };
