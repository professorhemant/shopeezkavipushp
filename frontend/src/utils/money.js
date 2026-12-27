/**
 * Every amount in the app is in whole rupees; a fraction goes to the next rupee.
 * Up to DUST is ignored: older bills carry a paisa or two left over from splitting
 * GST (a 5000 sale stored as 5000.01), and those must not become an extra rupee.
 * Keep in step with backend/src/utils/money.js.
 */
const DUST = 0.05 + 1e-6
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }

/** Next whole rupee. */
export const up = (v) => { const n = num(v); return Math.sign(n) * Math.max(0, Math.ceil(Math.abs(n) - DUST)) || 0 }
/** Whole rupees of a discount, so that what remains payable goes to the next rupee. */
export const down = (v) => { const n = num(v); return Math.sign(n) * Math.floor(Math.abs(n) + DUST) || 0 }

/** Whole-rupee GST split; taxable + cgst + sgst + igst is always exactly the total. */
export const splitGst = (amount, rate, isInclusive = false, isInterstate = false) => {
  const base = up(amount)
  const r = num(rate)
  const exact = isInclusive ? (base * r) / (100 + r) : (base * r) / 100
  let cgst = 0, igst = 0
  if (isInterstate) igst = isInclusive ? Math.min(up(exact), base) : up(exact)
  else cgst = isInclusive ? Math.min(up(exact / 2), Math.floor(base / 2)) : up(exact / 2)
  const tax = cgst * 2 + igst
  return { taxable: isInclusive ? base - tax : base, cgst, sgst: cgst, igst, tax, total: isInclusive ? base : base + tax }
}

/** Leaving an amount box (marked data-money) with paise in it moves it to the next rupee. */
export const roundAmountBoxes = () => {
  document.addEventListener('focusout', ({ target: el }) => {
    if (!(el instanceof HTMLInputElement) || !('money' in el.dataset) || !el.value || Number.isInteger(Number(el.value))) return
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(up(el.value)))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, true)
}
