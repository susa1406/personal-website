import { useState, useEffect } from 'react'
import { WifiOff } from 'lucide-react'
import toast from 'react-hot-toast'

export default function OfflineBanner() {
  const [offline, setOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false))

  useEffect(() => {
    function onOffline() {
      setOffline(true)
    }
    function onOnline() {
      setOffline(false)
      toast.success('Connection restored')
    }

    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  if (!offline) return null

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <WifiOff size={14} />
      <span>You are offline — viewing cached data. Saving changes requires internet.</span>
    </div>
  )
}
