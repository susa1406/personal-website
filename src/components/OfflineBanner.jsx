import { useState, useEffect, useCallback } from 'react'
import { WifiOff, RefreshCw } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { flushOfflineQueue, getPendingCount } from '../services/offlineQueue'
import toast from 'react-hot-toast'

export default function OfflineBanner() {
  const { user } = useAuth()
  const [offline, setOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false))
  const [pendingCount, setPendingCount] = useState(() => getPendingCount(user?.id))
  const [syncing, setSyncing] = useState(false)

  const syncNow = useCallback(async (showToast = false) => {
    if (!user?.id || (typeof navigator !== 'undefined' && !navigator.onLine)) return
    const count = getPendingCount(user.id)
    setPendingCount(count)
    if (count === 0) return

    setSyncing(true)
    try {
      const { syncedCount, remainingCount } = await flushOfflineQueue(user.id)
      setPendingCount(remainingCount)
      if (syncedCount > 0) {
        toast.success(`Synced ${syncedCount} offline entr${syncedCount === 1 ? 'y' : 'ies'} to cloud!`)
      } else if (showToast && remainingCount > 0) {
        toast.error('Some offline entries could not sync yet')
      }
    } finally {
      setSyncing(false)
    }
  }, [user?.id])

  useEffect(() => {
    setPendingCount(getPendingCount(user?.id))
    syncNow(false)
  }, [user?.id, syncNow])

  useEffect(() => {
    function onOffline() {
      setOffline(true)
    }
    function onOnline() {
      setOffline(false)
      toast.success('Connection restored')
      syncNow(false)
    }
    function onDataUpdate() {
      setPendingCount(getPendingCount(user?.id))
    }

    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    window.addEventListener('jarvis-data-updated', onDataUpdate)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('jarvis-data-updated', onDataUpdate)
    }
  }, [user?.id, syncNow])

  if (!offline && pendingCount === 0) return null

  return (
    <div
      className={`offline-banner ${!offline && pendingCount > 0 ? 'sync-pending' : ''}`}
      role="status"
      aria-live="polite"
    >
      {offline ? (
        <>
          <WifiOff size={14} />
          <span>
            Offline mode — viewing cached data.
            {pendingCount > 0
              ? ` ${pendingCount} pending entr${pendingCount === 1 ? 'y' : 'ies'} will auto-sync when online.`
              : ' New Income & Expense entries save locally.'}
          </span>
        </>
      ) : (
        <>
          <RefreshCw size={14} className={syncing ? 'notif-spin' : ''} />
          <span>{pendingCount} offline entr{pendingCount === 1 ? 'y' : 'ies'} waiting to sync.</span>
          <button
            type="button"
            className="offline-sync-btn"
            disabled={syncing}
            onClick={() => syncNow(true)}
          >
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </>
      )}
    </div>
  )
}
