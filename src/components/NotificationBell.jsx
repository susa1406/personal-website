import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell, CheckCheck, RefreshCw, X,
  AlertTriangle, AlertCircle, Target, Receipt, BarChart2, HardDrive
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchSmartNotifications } from '../services/notificationService'

const CATEGORY_ICON = {
  budget: AlertTriangle,
  balance: AlertCircle,
  goal: Target,
  checkin: Receipt,
  insight: BarChart2,
  backup: HardDrive,
}

function readStoredList(key) {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeStoredList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {}
}

export default function NotificationBell() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const wrapRef = useRef(null)

  const readKey = user ? `jarvis-notif-read:${user.id}` : 'jarvis-notif-read'
  const dismissKey = user ? `jarvis-notif-dismissed:${user.id}` : 'jarvis-notif-dismissed'

  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [alerts, setAlerts] = useState([])
  const [readIds, setReadIds] = useState(() => readStoredList(readKey))
  const [dismissedIds, setDismissedIds] = useState(() => readStoredList(dismissKey))

  // Sync storage keys if user changes
  useEffect(() => {
    setReadIds(readStoredList(readKey))
    setDismissedIds(readStoredList(dismissKey))
  }, [readKey, dismissKey])

  const refresh = useCallback(async () => {
    if (!user?.id) return
    setLoading(true)
    try {
      const next = await fetchSmartNotifications(user.id)
      setAlerts(next)

      // Prune stale IDs so localStorage stays tiny
      const activeSet = new Set(next.map(a => a.id))
      setReadIds(prev => {
        const filtered = prev.filter(id => activeSet.has(id))
        writeStoredList(readKey, filtered)
        return filtered
      })
      setDismissedIds(prev => {
        const filtered = prev.filter(id => activeSet.has(id))
        writeStoredList(dismissKey, filtered)
        return filtered
      })
    } catch {
      // Keep existing alerts silently on transient error
    } finally {
      setLoading(false)
    }
  }, [user?.id, readKey, dismissKey])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Refresh when user logs/updates/exports data anywhere in the app
  useEffect(() => {
    function handleDataUpdate() { refresh() }
    window.addEventListener('jarvis-data-updated', handleDataUpdate)
    return () => window.removeEventListener('jarvis-data-updated', handleDataUpdate)
  }, [refresh])

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!open) return
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const readSet = new Set(readIds)
  const dismissedSet = new Set(dismissedIds)
  const visibleAlerts = alerts.filter(a => !dismissedSet.has(a.id))
  const unreadCount = visibleAlerts.filter(a => !readSet.has(a.id)).length
  const hasDismissed = alerts.length > visibleAlerts.length

  function markAsRead(id) {
    if (readSet.has(id)) return
    const next = [...readIds, id]
    setReadIds(next)
    writeStoredList(readKey, next)
  }

  function markAllRead() {
    const next = Array.from(new Set([...readIds, ...visibleAlerts.map(a => a.id)]))
    setReadIds(next)
    writeStoredList(readKey, next)
  }

  function dismissAlert(e, id) {
    e.stopPropagation()
    const next = Array.from(new Set([...dismissedIds, id]))
    setDismissedIds(next)
    writeStoredList(dismissKey, next)
  }

  function restoreDismissed() {
    setDismissedIds([])
    writeStoredList(dismissKey, [])
  }

  function handleItemClick(alert) {
    markAsRead(alert.id)
    setOpen(false)
    if (alert.route) navigate(alert.route)
  }

  return (
    <div className="notif-anchor" ref={wrapRef}>
      <button
        type="button"
        className={`notif-bell-btn ${open ? 'active' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        title="Notifications"
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notif-dropdown" role="dialog" aria-label="Notifications">
          <div className="notif-header">
            <div className="notif-header-left">
              <span className="notif-header-title">Notifications</span>
              {unreadCount > 0 && (
                <span className="notif-unread-pill">{unreadCount} new</span>
              )}
            </div>
            <div className="notif-header-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-icon-btn"
                  onClick={markAllRead}
                  title="Mark all as read"
                  aria-label="Mark all as read"
                >
                  <CheckCheck size={15} />
                </button>
              )}
              <button
                type="button"
                className="notif-icon-btn"
                onClick={refresh}
                disabled={loading}
                title="Refresh alerts"
                aria-label="Refresh alerts"
              >
                <RefreshCw size={14} className={loading ? 'notif-spin' : ''} />
              </button>
            </div>
          </div>

          <div className="notif-list">
            {loading && visibleAlerts.length === 0 ? (
              <div className="notif-empty">Checking alerts...</div>
            ) : visibleAlerts.length === 0 ? (
              <div className="notif-empty">
                <div style={{ fontSize: 22, marginBottom: 6 }}>✅</div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>All caught up!</div>
                <div style={{ fontSize: 12, marginTop: 2 }}>No active alerts right now.</div>
                {hasDismissed && (
                  <button type="button" className="notif-restore-btn" onClick={restoreDismissed}>
                    Show dismissed alerts
                  </button>
                )}
              </div>
            ) : (
              visibleAlerts.map(alert => {
                const Icon = CATEGORY_ICON[alert.category] || Bell
                const isUnread = !readSet.has(alert.id)
                return (
                  <div
                    key={alert.id}
                    role="button"
                    tabIndex={0}
                    className={`notif-item ${isUnread ? 'unread' : ''}`}
                    onClick={() => handleItemClick(alert)}
                    onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && handleItemClick(alert)}
                  >
                    <div className={`notif-item-icon sev-${alert.severity}`}>
                      <Icon size={15} />
                    </div>
                    <div className="notif-item-body">
                      <div className="notif-item-title-row">
                        <span className="notif-item-title">{alert.title}</span>
                        {isUnread && <span className="notif-unread-dot" />}
                      </div>
                      <div className="notif-item-msg">{alert.message}</div>
                    </div>
                    <button
                      type="button"
                      className="notif-dismiss-btn"
                      onClick={e => dismissAlert(e, alert.id)}
                      title="Dismiss"
                      aria-label="Dismiss notification"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
