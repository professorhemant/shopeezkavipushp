import { useState, useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { CalendarCheck,
  LayoutDashboard, Package, ShoppingCart, Users, Truck,
  UserCog, BarChart3, Settings, Building2, ChevronDown,
  ChevronRight, X, FileText, AlertTriangle, TrendingUp,
  Clipboard, Tag, Layers, Boxes, Receipt, CreditCard,
  PieChart, Wallet, Shield, Send, QrCode,
  Calculator, FileSpreadsheet, Zap, User, DollarSign,
  Landmark, Wrench, Store, Hammer, Warehouse, BookOpen,
  ClipboardList, Factory, MessageSquare, Calendar,
  BarChart2, Bookmark, Plus, LayoutGrid, Upload, PenLine, Megaphone, Bell, BadgeIndianRupee, CalendarClock,
  Shirt, ShoppingBag, Bot, Instagram, GraduationCap, Gift, Share2
} from 'lucide-react'
import useAuthStore from '../../store/authStore'
import { bridalAPI } from '../../api'

const MENU = [
  { id: 'dashboard', label: 'Dashboard',         icon: LayoutDashboard, path: '/dashboard' },
  {
    id: 'daybook', label: 'Day Book', icon: BookOpen,
    children: [
      { label: 'Sales',             path: '/daybook/sales',             icon: TrendingUp },
      { label: 'Expenses',          path: '/daybook/expenses',          icon: Wallet },
      { label: 'Total Received',    path: '/daybook/total-received',    icon: DollarSign },
      { label: 'Saved Day Book',    path: '/daybook/saved',             icon: Bookmark },
    ],
  },
  { id: 'tasks', label: 'Employee Tasks', icon: ClipboardList, path: '/tasks', allowedRoles: ['super_admin', 'admin', 'manager'] },
  { id: 'salary', label: 'Salary', icon: BadgeIndianRupee, path: '/salary', allowedRoles: ['super_admin', 'admin'] },
  { id: 'customers', label: 'Customers',          icon: Users,           path: '/customers' },
  {
    id: 'invoices', label: 'Invoices', icon: Receipt,
    children: [
      { label: 'Create Invoice',        path: '/billing/invoices/create',        icon: Plus },
      { label: 'POS (Quick Billing)',   path: '/billing/pos',                    icon: ShoppingCart },
      { label: 'Create Manual Invoice', path: '/billing/invoices/create-manual', icon: PenLine },
      { label: 'All Invoices',          path: '/billing/invoices',               icon: FileText },
      { label: 'Saved Invoices', path: '/billing/saved-invoices',  icon: Bookmark },
    ],
  },
  {
    id: 'inventory', label: 'Inventory', icon: Package,
    children: [
      { label: 'Products',            path: '/inventory/products',         icon: Boxes },
      { label: 'Products with Image', path: '/inventory/products-gallery', icon: LayoutGrid },
      { label: 'Image Upload',        path: '/inventory/image-editor',     icon: Upload },
      { label: 'Categories',          path: '/inventory/categories',        icon: Tag },
      { label: 'Units',               path: '/inventory/units',             icon: Clipboard },
      { label: 'Stock Audits',        path: '/inventory/alerts',            icon: ClipboardList },
    ],
  },
  { id: 'inventory-manual', label: 'Inventory Manually', icon: Hammer, path: '/inventory/add-manual' },
  {
    id: 'purchase', label: 'Purchase', icon: ShoppingCart,
    allowedRoles: ['super_admin', 'admin'],
    children: [
      { label: 'Purchase Invoices', path: '/purchases',        icon: FileText },
      { label: 'Purchase Orders',   path: '/purchases/orders', icon: Clipboard },
    ],
  },
  {
    id: 'accounting', label: 'Bank & Cash Account', icon: Landmark,
    children: [
      { label: 'Receivables',   path: '/accounting/receivables',   icon: TrendingUp },
      { label: 'Payables',      path: '/accounting/payables',      icon: DollarSign },
      { label: 'Expenses',      path: '/accounting/expenses',      icon: Wallet },
      { label: 'Profit & Loss', path: '/accounting/profit-loss',   icon: PieChart },
      { label: 'Balance Sheet', path: '/accounting/balance-sheet', icon: BarChart2 },
      { label: 'Fixed Assets',  path: '/accounting/fixed-assets',  icon: Building2 },
    ],
  },
  {
    id: 'rental', label: 'Bridal Module', icon: Store,
    children: [
      { label: 'Bridal Bookings',     path: '/daybook/bridal-bookings', icon: Calendar },
      { label: 'Upcoming Bookings',   path: '/bridal/upcoming',         icon: CalendarClock },
      { label: 'Set Availability',    path: '/bridal/availability',     icon: CalendarCheck },
      { label: 'Booked Sets',         path: '/bridal/booked-sets',      icon: ClipboardList },
      { label: 'Saved Booking',       path: '/bridal/saved',            icon: Bookmark },
      { label: 'Bridal Invoices',     path: '/bridal/invoices',         icon: Receipt },
      { label: 'Bridal Dispatch',     path: '/daybook/bridal-dispatch', icon: Truck },
      { label: 'Bridal Inventory',    path: '/bridal/inventory',        icon: Boxes },
      { label: 'Appointments',        path: '/appointments',       icon: Calendar },
      { label: 'Sent for Promotions', path: '/promotions',         icon: Megaphone },
      { label: 'WhatsApp',            path: '/whatsapp/campaigns', icon: MessageSquare },
    ],
  },
  {
    id: 'lehenga', label: 'Bridal Lehenga', icon: Shirt,
    children: [
      // "New …" vs "Saved …" — the form and its list must not differ by one letter
      { label: 'New Lehenga Rental',    path: '/lehenga/rental',           icon: Shirt },
      { label: 'Saved Rentals',         path: '/lehenga/rentals',          icon: Bookmark },
      { label: 'Rental Invoices',       path: '/lehenga/rental-invoices',  icon: Receipt },
      { label: 'New Lehenga Sale',      path: '/lehenga/sale',             icon: ShoppingBag },
      { label: 'Saved Sales',           path: '/lehenga/sales',            icon: FileText },
      { label: 'Lehenga Inventory',     path: '/lehenga/inventory',        icon: Boxes },
    ],
  },
  {
    id: 'chatbot', label: 'Chatbot', icon: Bot,
    children: [
      { label: 'Instagram Leads', path: '/instagram-leads', icon: Instagram },
      { label: 'Chatbot Learning', path: '/chatbot/learning', icon: GraduationCap },
    ],
  },
  { id: 'social', label: 'Social Media', icon: Share2, path: '/social' },
  { id: 'urgent-alerts', label: 'Urgent Alerts', icon: Bell, path: '/bridal/urgent-alerts', urgent: true },
  {
    id: 'loyalty', label: 'Loyalty & Points', icon: Gift,
    children: [
      { label: 'Points Dashboard', path: '/loyalty',         icon: Gift  },
      { label: 'Customer Points',  path: '/loyalty/customers', icon: Users },
    ],
  },
  {
    id: 'settings', label: 'Settings', icon: Settings,
    children: [
      { label: 'Company Settings',    path: '/settings',             icon: Building2 },
      { label: 'My Profile',          path: '/settings/profile',     icon: UserCog },
      { label: 'Staff',               path: '/staff',                icon: Users },
      { label: 'Roles & Permissions', path: '/staff/roles',          icon: Shield },
      { label: 'GST Calculator',      path: '/tools/gst-calculator', icon: Calculator },
    ],
  },
  {
    id: 'shipping', label: 'Shipping Settings', icon: Truck,
    children: [
      { label: 'Reports',         path: '/reports/sales',     icon: BarChart2 },
      { label: 'Purchase Report', path: '/reports/purchases', icon: ShoppingCart },
      { label: 'GST Report',      path: '/reports/gst',       icon: FileSpreadsheet },
      { label: 'Analytics',       path: '/reports/analytics', icon: PieChart },
    ],
  },
]

function MenuItem({ item, urgentCount = 0 }) {
  const location = useLocation()

  const hasActiveChild = item.children?.some((c) =>
    !c.noActive && (location.pathname === c.path || location.pathname.startsWith(c.path + '/'))
  )

  const [expanded, setExpanded] = useState(() => hasActiveChild ?? false)
  const Icon = item.icon

  const handleParentClick = () => {
    setExpanded((v) => !v)
  }

  if (!item.children) {
    const isUrgent = item.urgent && urgentCount > 0
    return (
      <NavLink
        to={item.path}
        className={({ isActive }) =>
          `flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors border-l-2 ${
            isActive
              ? 'border-red-500 bg-red-500/10 text-red-400'
              : isUrgent
              ? 'border-red-500/60 text-red-400 hover:bg-red-500/10'
              : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
          }`
        }
        style={isUrgent ? { animation: 'kp-urgent-blink 1.3s ease-in-out infinite' } : undefined}
      >
        <Icon className={`h-[17px] w-[17px] shrink-0 ${isUrgent ? 'text-red-400' : ''}`} />
        <span className="truncate flex-1">{item.label}</span>
        {item.urgent && urgentCount > 0 && (
          <span className="ml-auto shrink-0 min-w-[20px] h-5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center px-1.5">
            {urgentCount}
          </span>
        )}
      </NavLink>
    )
  }

  return (
    <div>
      <button
        onClick={handleParentClick}
        className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors border-l-2 ${
          hasActiveChild
            ? 'border-amber-500 bg-amber-500/10 text-amber-400'
            : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
        }`}
      >
        <Icon className="h-[17px] w-[17px] shrink-0" />
        <span className="flex-1 text-left truncate">{item.label}</span>
        {expanded
          ? <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
          : <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" />
        }
      </button>

      {expanded && (
        <div className="bg-black/20">
          {item.children.map((child) => {
            const isActive = !child.noActive && (
              location.pathname === child.path ||
              location.pathname.startsWith(child.path + '/')
            )
            const ChildIcon = child.icon
            return (
              <NavLink
                key={child.path + child.label}
                to={child.path}
                className={`flex items-center gap-3 pl-9 pr-4 py-2 text-xs border-l-2 transition-colors ${
                  isActive
                    ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-medium'
                    : 'border-transparent text-slate-500 hover:bg-white/5 hover:text-slate-300'
                }`}
              >
                <ChildIcon className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="truncate">{child.label}</span>
              </NavLink>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function Sidebar({ mobileOpen, onMobileClose }) {
  const { firm, user } = useAuthStore()
  const navigate = useNavigate()
  const [urgentCount, setUrgentCount] = useState(0)

  useEffect(() => {
    const fetchUrgent = async () => {
      try {
        const res = await bridalAPI.getUrgentAlerts()
        if (res.data?.success) {
          setUrgentCount((res.data.today?.length || 0) + (res.data.overdue?.length || 0))
        }
      } catch (_) {}
    }
    fetchUrgent()
    const interval = setInterval(fetchUrgent, 5 * 60 * 1000)
    return () => clearInterval(interval)
  }, [])

  const role = user?.role_name || 'staff'
  const visibleMenu = MENU.filter(item => !item.allowedRoles || item.allowedRoles.includes(role))

  const SidebarContent = ({ onClose }) => (
    <div className="flex flex-col h-full bg-slate-900">
      {/* Logo */}
      <div className="flex items-center justify-between px-4 h-16 shrink-0 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
            {(firm?.name || 'K').charAt(0).toUpperCase()}
          </div>
          <div className="overflow-hidden">
            <p className="font-bold text-white truncate text-sm leading-tight">
              {firm?.name || 'Kavipushp Jewels'}
            </p>
            <p className="text-xs text-slate-500 truncate">Admin Panel</p>
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 rounded text-slate-500 hover:text-white hover:bg-white/10 lg:hidden">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2">
        <style>{`@keyframes kp-urgent-blink { 0%,100%{background:rgba(239,68,68,0.12)} 50%{background:rgba(239,68,68,0.25)} }`}</style>
        {visibleMenu.map((item) => (
          <MenuItem key={item.id} item={item} urgentCount={item.urgent ? urgentCount : 0} />
        ))}
      </nav>

      {/* User info */}
      <div
        data-close-menu
        className="flex items-center gap-3 px-4 py-3 border-t border-slate-800 shrink-0 cursor-pointer hover:bg-white/5 transition-colors"
        onClick={() => navigate('/settings/profile')}
      >
        <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center shrink-0">
          <User className="h-3.5 w-3.5 text-amber-400" />
        </div>
        <div className="flex-1 overflow-hidden">
          <p className="text-xs font-medium text-slate-200 truncate">{firm?.name || 'My Firm'}</p>
          <p className="text-xs text-slate-500 truncate">{user?.email || ''}</p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
      </div>
    </div>
  )

  return (
    <>
      <aside className="fixed top-0 left-0 h-full w-64 z-30 hidden lg:flex flex-col">
        <SidebarContent />
      </aside>
      <aside
        onClick={(e) => { if (e.target.closest('a[href], [data-close-menu]')) onMobileClose() }}
        className={`fixed top-0 left-0 h-full w-72 z-50 flex flex-col transition-transform duration-300 lg:hidden ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <SidebarContent onClose={onMobileClose} />
      </aside>

    </>
  )
}
