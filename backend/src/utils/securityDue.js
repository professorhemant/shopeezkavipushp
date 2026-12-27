'use strict';

const key = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
const num = (v) => parseFloat(v) || 0;

/**
 * Match security refunds to the dispatches that took the security.
 * A refund belongs to the latest dispatch, on or before the refund date, with the
 * same slip number. The customer name is used only when one side has no slip number.
 * Any refund settles its dispatch: a smaller amount means part was held back for
 * damage or late return, so the rest is not still owed.
 */
const matchRefunds = (dispatches, refunds) => {
  const list = dispatches.map((d) => ({
    id: d.id, date: d.date, slip_no: d.slip_no, customer_name: d.customer_name, return_date: d.return_date,
    security: num(d.security_amount), refunded: 0, refunded_on: null,
  }));
  const newestFirst = [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  [...refunds].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach((r) => {
    const slip = key(r.slip_no);
    const name = key(r.customer_name);
    const earlier = newestFirst.filter((d) => d.date <= r.date);
    const found = (slip && earlier.find((d) => key(d.slip_no) === slip))
      || (name && earlier.find((d) => key(d.customer_name) === name && (!slip || !key(d.slip_no))
        && (!d.refunded_on || d.refunded_on === r.date)));
    if (!found) return;
    found.refunded += num(r.amount);
    found.refunded_on = r.date;
  });
  return list;
};

/**
 * For a period (inclusive): the refunds paid in it, by refund date, and the
 * security still to be refunded for sets due back in it, by return date.
 */
const summariseDue = (matched, refunds, from, to) => {
  const by = (k) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
  const rows = matched
    .filter((d) => !d.refunded_on && d.return_date && d.return_date >= from && d.return_date <= to)
    .sort(by('return_date'));
  const paid = refunds
    .filter((r) => r.date >= from && r.date <= to)
    .sort(by('date'))
    .map((r) => ({ id: r.id, date: r.date, slip_no: r.slip_no, customer_name: r.customer_name, amount: num(r.amount), payment_mode: r.payment_mode }));
  const sum = (l, k) => Math.round(l.reduce((s, d) => s + d[k], 0) * 100) / 100;
  return {
    from, to, rows,
    to_refund: sum(rows, 'security'), to_refund_count: rows.length,
    refund_rows: paid,
    refunded: sum(paid, 'amount'), refunded_count: paid.length,
    refunded_cash: sum(paid.filter((r) => r.payment_mode === 'cash'), 'amount'),
    refunded_online: sum(paid.filter((r) => r.payment_mode !== 'cash'), 'amount'),
  };
};

module.exports = { matchRefunds, summariseDue };
