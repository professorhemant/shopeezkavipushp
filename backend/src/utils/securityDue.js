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

/** Security of the sets due back between two dates (inclusive). */
const summariseDue = (matched, from, to) => {
  const rows = matched
    .filter((d) => d.return_date && d.return_date >= from && d.return_date <= to)
    .sort((a, b) => (a.return_date < b.return_date ? -1 : a.return_date > b.return_date ? 1 : 0));
  const pending = rows.filter((d) => !d.refunded_on);
  const done = rows.filter((d) => d.refunded_on);
  const sum = (l, k) => Math.round(l.reduce((s, d) => s + d[k], 0) * 100) / 100;
  return {
    from, to, rows,
    to_refund: sum(pending, 'security'), to_refund_count: pending.length,
    refunded: sum(done, 'refunded'), refunded_count: done.length,
  };
};

module.exports = { matchRefunds, summariseDue };
