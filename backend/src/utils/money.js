'use strict';

/**
 * Every amount in the app is in whole rupees; a fraction goes to the next rupee.
 * Up to DUST is ignored: older bills carry a paisa or two left over from splitting
 * GST (a 5000 sale stored as 5000.01), and those must not become an extra rupee.
 * Keep in step with frontend/src/utils/money.js.
 */
const DUST = 0.05 + 1e-6;
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

/** Next whole rupee. */
const up = (v) => { const n = num(v); return Math.sign(n) * Math.max(0, Math.ceil(Math.abs(n) - DUST)) || 0; };
/** Whole rupees of a discount, so that what remains payable goes to the next rupee. */
const down = (v) => { const n = num(v); return Math.sign(n) * Math.floor(Math.abs(n) + DUST) || 0; };

/** Whole-rupee GST split; taxable + cgst + sgst + igst is always exactly the total. */
const splitGst = (amount, rate, isInclusive = false, isInterstate = false) => {
  const base = up(amount);
  const r = num(rate);
  const exact = isInclusive ? (base * r) / (100 + r) : (base * r) / 100;
  let cgst = 0; let igst = 0;
  if (isInterstate) igst = isInclusive ? Math.min(up(exact), base) : up(exact);
  else cgst = isInclusive ? Math.min(up(exact / 2), Math.floor(base / 2)) : up(exact / 2);
  const tax = cgst * 2 + igst;
  return { taxable: isInclusive ? base - tax : base, cgst, sgst: cgst, igst, tax, total: isInclusive ? base : base + tax };
};

/** Money columns are DECIMAL(12+, 2); rates are DECIMAL(5,2) and quantities DECIMAL(12,3). */
const moneyFields = (Model) => {
  if (!Object.prototype.hasOwnProperty.call(Model, '_moneyFields')) {
    Model._moneyFields = Object.entries(Model.rawAttributes)
      .filter(([, a]) => a.type && a.type.key === 'DECIMAL' && a.type._precision >= 12 && Number(a.type._scale) === 2)
      .map(([name]) => name);
  }
  return Model._moneyFields;
};

const roundInstance = (row) => {
  moneyFields(row.constructor).forEach((f) => {
    const v = row.get(f);
    // Only what is being written now: untouched amounts on older records stay as issued
    if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || !(row.isNewRecord || row.changed(f))) return;
    if (up(v) !== Number(v)) row.set(f, up(v));
  });
};

/** Whatever screen or import an amount comes from, it is saved in whole rupees. */
const saveWholeRupees = (sequelize) => {
  // MySQL returns "1250.00"; hand it on as "1250" so amount boxes open without decimals
  sequelize.addHook('afterDefine', (Model) => {
    moneyFields(Model).forEach((f) => {
      if (Model.rawAttributes[f].get) return;
      Model.rawAttributes[f].get = function get() {
        const v = this.getDataValue(f);
        return typeof v === 'string' ? v.replace(/\.0+$/, '') : v;
      };
    });
    Model.refreshAttributes();
  });
  sequelize.addHook('beforeSave', roundInstance);
  sequelize.addHook('beforeBulkCreate', (rows) => rows.forEach(roundInstance));
  sequelize.addHook('beforeBulkUpdate', (options) => {
    moneyFields(options.model).forEach((f) => {
      const v = options.attributes[f];
      if (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) options.attributes[f] = up(v);
    });
  });
};

module.exports = { up, down, splitGst, saveWholeRupees };
