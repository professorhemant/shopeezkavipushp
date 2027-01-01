import { up, splitGst } from '../../utils/money'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Search, Plus, Minus, Trash2, ShoppingCart, CreditCard,
  Smartphone, Banknote, Building2, CheckCircle, Printer, X, Package
} from 'lucide-react'
import toast from 'react-hot-toast'
import { productAPI, saleAPI, customerAPI, categoryAPI } from '../../api'
import { formatCurrency, localDate } from '../../utils/formatters'
import LoadingSpinner from '../../components/common/LoadingSpinner'

const PAYMENT_MODES = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'upi', label: 'UPI', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'netbanking', label: 'Bank', icon: Building2 },
]

const CASH_DENOMS = [100, 200, 500, 1000, 2000]

const PAGE_SIZE = 30

// Tag prices include GST, as on the invoice pages and the server: the customer pays the tag price
function calcCartItem(item) {
  const { taxable, tax, total } = splitGst(item.price * item.qty, item.tax_rate, true)
  return { ...item, total, taxable, tax_amount: tax }
}

export default function POS() {
  const [products, setProducts] = useState([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [categories, setCategories] = useState([])
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [cart, setCart] = useState([])
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const [paymentMode, setPaymentMode] = useState('cash')
  const [cashGiven, setCashGiven] = useState(0)
  const [processing, setProcessing] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  const [lastSale, setLastSale] = useState(null)
  const latestLoad = useRef(0)

  // The shop has more products than one request can carry, so the server does the searching
  const loadProducts = useCallback(async (pageNo) => {
    const mine = ++latestLoad.current
    try {
      const { data } = await productAPI.getAll({
        limit: PAGE_SIZE, page: pageNo, with_images: true,
        search: search.trim() || undefined, category_id: categoryFilter || undefined,
      })
      if (mine !== latestLoad.current) return // a newer search has started
      setProducts((prev) => (pageNo === 1 ? data.data : [...prev, ...data.data]))
      setPage(pageNo)
      setPages(data.pagination?.pages || 1)
    } catch {
      if (mine === latestLoad.current) toast.error('Failed to load products')
    } finally {
      setLoading(false)
    }
  }, [search, categoryFilter])

  useEffect(() => {
    const timer = setTimeout(() => loadProducts(1), 250)
    return () => clearTimeout(timer)
  }, [loadProducts])

  useEffect(() => {
    categoryAPI.getAll({ limit: 500 }).then(({ data }) => setCategories(data.data || [])).catch(() => {})
  }, [])

  useEffect(() => {
    const q = customerSearch.trim()
    if (!q) { setCustomers([]); return undefined }
    let current = true
    const timer = setTimeout(() => {
      customerAPI.getAll({ search: q, limit: 10 })
        .then(({ data }) => { if (current) setCustomers(data.data || []) })
        .catch(() => {})
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [customerSearch])

  const setQty = (productId, qty) => setCart((prev) => prev.map((i) => (i.product_id === productId ? calcCartItem({ ...i, qty }) : i)))

  const addToCart = (product) => {
    const stock = product.track_inventory === false ? Infinity : parseFloat(product.stock || 0)
    const inCart = cart.find((i) => i.product_id === product.id)
    if ((inCart?.qty || 0) + 1 > stock) {
      toast.error(stock > 0 ? `Only ${stock} of ${product.name} in stock` : `${product.name} is out of stock`)
      return
    }
    if (inCart) { setQty(product.id, inCart.qty + 1); return }
    setCart((prev) => [...prev, calcCartItem({
      product_id: product.id, product_name: product.name, stock,
      price: up(product.sale_price), qty: 1, tax_rate: parseFloat(product.tax_rate) || 0,
    })])
  }

  const updateQty = (item, delta) => {
    const qty = item.qty + delta
    if (qty < 1) return
    if (qty > item.stock) { toast.error(`Only ${item.stock} of ${item.product_name} in stock`); return }
    setQty(item.product_id, qty)
  }

  // A barcode scanner types the code and presses Enter
  const handleScan = async (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const code = e.currentTarget.value.trim()
    if (!code) return
    try {
      const { data } = await productAPI.getAll({ search: code, limit: 500 })
      const same = (v) => (v || '').toLowerCase() === code.toLowerCase()
      const found = data.data.find((p) => same(p.barcode)) || data.data.find((p) => same(p.sku))
      if (!found) { toast.error('No product in stock with this barcode or SKU'); return }
      addToCart(found)
      setSearch('')
    } catch {
      toast.error('Could not look up the barcode')
    }
  }

  const removeFromCart = (productId) => setCart((prev) => prev.filter((i) => i.product_id !== productId))

  const clearCart = () => { setCart([]); setSelectedCustomer(null); setCustomerSearch(''); setCashGiven(0) }

  const totals = cart.reduce((acc, item) => ({
    taxable: acc.taxable + item.taxable,
    tax: acc.tax + item.tax_amount,
    total: acc.total + item.total,
  }), { taxable: 0, tax: 0, total: 0 })

  const change = Math.max(0, cashGiven - totals.total)

  const handleCompleteSale = async () => {
    if (cart.length === 0) { toast.error('Cart is empty'); return }
    if (paymentMode === 'cash' && cashGiven > 0 && cashGiven < totals.total) {
      toast.error('Cash given is less than the total. For part payment use Create Invoice.')
      return
    }
    setProcessing(true)
    try {
      const { data } = await saleAPI.create({
        customer_id: selectedCustomer?.id || null,
        customer_name: selectedCustomer?.name || customerSearch.trim() || 'Walk-in',
        invoice_date: localDate(),
        items: cart.map((i) => ({
          product_id: i.product_id, product_name: i.product_name, quantity: i.qty, unit_price: i.price, tax_rate: i.tax_rate,
        })),
        // What the bill comes to, not the cash handed over: the rest goes back as change
        payments: [{ mode: paymentMode, amount: totals.total }],
      })
      setLastSale(data.data)
      setShowSuccess(true)
      clearCart()
      loadProducts(1)
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Sale failed')
    } finally {
      setProcessing(false)
    }
  }

  const printReceipt = async () => {
    const tab = window.open('', '_blank') // opened on the tap itself, or phones block it
    setPrinting(true)
    try {
      const { data } = await saleAPI.generatePDF(lastSale.id)
      const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
      if (tab) tab.location.href = url
      else window.location.href = url
    } catch {
      tab?.close()
      toast.error('Could not open the receipt. You can print it from All Invoices.')
    } finally {
      setPrinting(false)
    }
  }

  if (loading) return <LoadingSpinner fullscreen />

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-8rem)] gap-4 lg:overflow-hidden">
      {/* Left - Product Grid */}
      <div className="h-[55dvh] lg:h-auto lg:flex-1 flex flex-col overflow-hidden">
        <div className="mb-3 flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input type="text" placeholder="Search products or scan barcode..." value={search}
              onChange={(e) => setSearch(e.target.value)} onKeyDown={handleScan}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 bg-white" />
          </div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
            className="max-w-[40%] border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto">
          {products.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-gray-400">
              <Package className="h-8 w-8 mb-2 text-gray-300" />
              <p className="text-sm">No products found</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
              {products.map((p) => (
                <button key={p.id} onClick={() => addToCart(p)}
                  className="bg-white rounded-xl p-3 shadow-sm border border-slate-100 hover:border-amber-300 hover:shadow-md transition-all text-left active:scale-95">
                  {p.images?.[0] ? (
                    <img src={p.images[0]} alt={p.name} className="w-full h-20 object-cover rounded-lg mb-2" />
                  ) : (
                    <div className="w-full h-20 bg-gray-100 rounded-lg mb-2 flex items-center justify-center">
                      <Package className="h-6 w-6 text-gray-300" />
                    </div>
                  )}
                  <p className="text-xs font-medium text-slate-800 truncate">{p.name}</p>
                  <p className="text-sm font-bold text-amber-600 mt-0.5">{formatCurrency(p.sale_price)}</p>
                  {p.track_inventory !== false && (
                    <p className={`text-xs mt-0.5 ${p.stock <= 0 ? 'text-red-500' : 'text-gray-400'}`}>
                      Stock: {parseFloat(p.stock || 0)}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
          {page < pages && (
            <button onClick={() => loadProducts(page + 1)}
              className="w-full mt-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm text-slate-700">Show more products</button>
          )}
        </div>
      </div>

      {/* Right - Cart */}
      <div className="w-full lg:w-80 xl:w-96 shrink-0 flex flex-col bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
        {/* Customer */}
        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <input type="text"
              value={selectedCustomer ? selectedCustomer.name : customerSearch}
              onChange={(e) => { setCustomerSearch(e.target.value); setSelectedCustomer(null) }}
              placeholder="Customer (optional)"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
            {!selectedCustomer && customerSearch && customers.length > 0 && (
              <div className="absolute top-full left-0 right-0 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-32 overflow-y-auto mt-1">
                {customers.map((c) => (
                  <button key={c.id} onClick={() => { setSelectedCustomer(c); setCustomerSearch('') }}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-xs">
                    {c.name} · {c.phone}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-gray-400">
              <ShoppingCart className="h-8 w-8 mb-2 text-gray-300" />
              <p className="text-sm">Cart is empty</p>
              <p className="text-xs">Click products to add</p>
            </div>
          ) : cart.map((item) => (
            <div key={item.product_id} className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-800 truncate">{item.product_name}</p>
                <p className="text-xs text-gray-400">{formatCurrency(item.price)} × {item.qty}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => updateQty(item, -1)} className="w-6 h-6 rounded-full bg-gray-200 hover:bg-gray-300 flex items-center justify-center"><Minus className="h-3 w-3" /></button>
                <span className="text-xs font-bold w-5 text-center">{item.qty}</span>
                <button onClick={() => updateQty(item, 1)} className="w-6 h-6 rounded-full bg-gray-200 hover:bg-gray-300 flex items-center justify-center"><Plus className="h-3 w-3" /></button>
                <button onClick={() => removeFromCart(item.product_id)} className="w-6 h-6 rounded-full bg-red-100 hover:bg-red-200 flex items-center justify-center ml-1"><Trash2 className="h-3 w-3 text-red-500" /></button>
              </div>
              <p className="text-xs font-bold text-slate-800 w-16 text-right shrink-0">{formatCurrency(item.total)}</p>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="border-t border-slate-100 p-3 space-y-1 text-sm">
          <div className="flex justify-between text-slate-500"><span>Before GST</span><span>{formatCurrency(totals.taxable)}</span></div>
          <div className="flex justify-between text-slate-500"><span>GST (included)</span><span>{formatCurrency(totals.tax)}</span></div>
          <div className="flex justify-between font-bold text-lg border-t border-slate-100 pt-2 mt-2">
            <span>Total</span><span className="text-amber-600">{formatCurrency(totals.total)}</span>
          </div>
        </div>

        {/* Payment */}
        <div className="border-t border-slate-100 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {PAYMENT_MODES.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setPaymentMode(id)}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${paymentMode === id ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>

          {paymentMode === 'cash' && (
            <div>
              <p className="text-xs text-slate-500 mb-1.5">Quick Cash</p>
              <div className="flex flex-wrap gap-1 mb-2">
                {CASH_DENOMS.map((d) => (
                  <button key={d} onClick={() => setCashGiven((prev) => prev + d)}
                    className="text-xs bg-green-50 hover:bg-green-100 text-green-700 px-2 py-1 rounded font-medium">
                    +{d}
                  </button>
                ))}
                <button onClick={() => setCashGiven(totals.total)}
                  className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 px-2 py-1 rounded font-medium">Exact</button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-xs">₹</span>
                <input type="number" step="any" data-money value={cashGiven || ''} onChange={(e) => setCashGiven(parseFloat(e.target.value) || 0)}
                  placeholder="Cash given"
                  className="w-full pl-6 pr-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
              </div>
              {cashGiven > 0 && (
                <div className="mt-2 flex justify-between text-sm font-semibold">
                  <span className="text-slate-600">Change</span>
                  <span className="text-green-600">{formatCurrency(change)}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            {cart.length > 0 && (
              <button onClick={clearCart} className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-2 rounded-lg text-xs flex items-center gap-1">
                <X className="h-3.5 w-3.5" /> Clear
              </button>
            )}
            <button onClick={handleCompleteSale} disabled={processing || cart.length === 0}
              className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2">
              {processing ? <LoadingSpinner size="sm" /> : <CheckCircle className="h-4 w-4" />}
              Complete Sale
            </button>
          </div>
        </div>
      </div>

      {/* Success Modal */}
      {showSuccess && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 shadow-xl w-full max-w-sm mx-4 text-center">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="h-8 w-8 text-green-600" />
            </div>
            <h3 className="font-bold text-slate-800 text-lg mb-1">Sale Completed!</h3>
            <p className="text-slate-500 text-sm mb-1">Invoice #{lastSale?.invoice_no || lastSale?.id}</p>
            <p className="text-2xl font-bold text-amber-600 mb-4">{formatCurrency(lastSale?.total)}</p>
            <div className="flex gap-3">
              <button onClick={() => setShowSuccess(false)} className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm">New Sale</button>
              <button onClick={printReceipt} disabled={printing} className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2">
                <Printer className="h-4 w-4" /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
