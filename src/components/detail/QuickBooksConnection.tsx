import { useEffect, useState } from 'react'
import { Link2, Unlink } from 'lucide-react'
import { disconnectQuickBooks, fetchQuickBooksStatus, quickBooksConnectUrl } from '@/lib/api'
import type { QuickBooksStatus } from '@/types/automation'
import { cn, formatDateTime } from '@/lib/format'

/** Which QuickBooks company invoices go to, and the button to connect it. */
export function QuickBooksConnection() {
  const [status, setStatus] = useState<QuickBooksStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetchQuickBooksStatus()
      .then(setStatus)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not check QuickBooks'))
  }, [])

  function connect() {
    const back = `${window.location.origin}${window.location.pathname}`
    window.location.href = quickBooksConnectUrl(back)
  }

  async function disconnect() {
    if (!window.confirm('Disconnect QuickBooks? Invoices stop until someone connects it again.')) return
    setBusy(true)
    try {
      setStatus(await disconnectQuickBooks())
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not disconnect')
    } finally {
      setBusy(false)
    }
  }

  if (error) return <p className="text-xs text-red-600">QuickBooks: {error}</p>
  if (!status) return <p className="text-xs text-helm-300">Checking QuickBooks…</p>

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold',
          status.connected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
        )}
      >
        <span className={cn('h-2 w-2 rounded-full', status.connected ? 'bg-emerald-500' : 'bg-amber-500')} aria-hidden="true" />
        {status.connected
          ? `QuickBooks: ${status.companyName || 'connected'}${status.environment === 'sandbox' ? ' (sandbox)' : ''}`
          : 'QuickBooks is not connected'}
      </span>
      {status.connected && status.connectedAt && (
        <span className="text-helm-300">since {formatDateTime(status.connectedAt)}</span>
      )}
      {!status.configured ? (
        <span className="text-helm-400">The QuickBooks app keys are not set on the server yet.</span>
      ) : status.connected ? (
        <button
          type="button"
          onClick={() => void disconnect()}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-helm-400 hover:bg-helm-50 hover:text-helm-600 disabled:opacity-60"
        >
          <Unlink className="h-3.5 w-3.5" />
          Disconnect
        </button>
      ) : (
        <button
          type="button"
          onClick={connect}
          className="inline-flex items-center gap-1 rounded-lg bg-helm-600 px-2.5 py-1 font-semibold text-white hover:bg-helm-500"
        >
          <Link2 className="h-3.5 w-3.5" />
          Connect QuickBooks
        </button>
      )}
    </div>
  )
}
