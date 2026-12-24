import { useState, useEffect } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  LayoutDashboard, Wallet, Receipt, BookOpen,
  Target, StickyNote, Settings, Menu, X, TrendingUp, BarChart2
} from 'lucide-react'
import QuickAdd from './QuickAdd'
import NotificationBell from './NotificationBell'
import { syncDueRecurringRules } from '../services/recurringService'
import toast from 'react-hot-toast'

const NAV_ITEMS = [
  { path: '/',           label: 'Dashboard',   icon: LayoutDashboard },
  { path: '/money',      label: 'Money',        icon: Wallet },
  { path: '/expenses',   label: 'Expenses',     icon: Receipt },
  { path: '/experiences',label: 'Experiences',  icon: BookOpen },
  { path: '/goals',      label: 'Goals',        icon: Target },
  { path: '/notes',      label: 'Notes',        icon: StickyNote },
  { path: '/reports',    label: 'Reports',      icon: BarChart2 },
  { path: '/settings',   label: 'Settings',     icon: Settings },
]

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (!user?.id) return
    syncDueRecurringRules(user.id)
      .then(res => {
        if (res.totalGenerated > 0) {
          toast.success(`Auto-logged ${res.totalGenerated} recurring entr${res.totalGenerated === 1 ? 'y' : 'ies'}`)
        }
      })
      .catch(() => {})
  }, [user?.id])

  function navTo(path) {
    navigate(path)
    setSidebarOpen(false)
  }

  function isActive(path) {
    if (path === '/') return location.pathname === '/'
    return location.pathname.startsWith(path)
  }

  return (
    <div className="app-layout">
      {/* Sidebar Overlay */}
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <TrendingUp size={20} color="#fff" />
          </div>
          <div className="sidebar-logo-text">
            <div className="sidebar-logo-title">FinTrack Pro</div>
            <div className="sidebar-logo-subtitle">Finance Suite</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
            <button
              key={path}
              className={`sidebar-nav-item ${isActive(path) ? 'active' : ''}`}
              onClick={() => navTo(path)}
            >
              <Icon className="sidebar-nav-icon" size={17} />
              {label}
            </button>
          ))}
        </nav>

        <div className="sidebar-status">
          <div className="status-indicator">
            <div className="status-dot" />
            <div>
              <div className="status-text">CLOUD SYNC ACTIVE</div>
              <div className="status-subtext">ENCRYPTED WORKSPACE CONNECTED</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Topbar */}
      <header className="topbar">
        <div className="topbar-logo">
          <div className="sidebar-logo-icon" style={{ width: 30, height: 30 }}>
            <TrendingUp size={16} color="#fff" />
          </div>
          <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: 0.4, color: '#f8fafc' }}>FinTrack Pro</span>
        </div>
        <button className="menu-btn" onClick={() => setSidebarOpen(o => !o)} aria-label="Toggle menu">
          {sidebarOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>

      {/* Main Content */}
      <main className="main-content" style={{ marginTop: 0 }}>
        <Outlet />
      </main>

      {/* In-app Notification Bell */}
      <NotificationBell />

      {/* Floating Quick Add button — visible on all pages */}
      <QuickAdd />
    </div>
  )
}
