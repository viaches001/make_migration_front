import { useEffect, useState } from 'react'
import { KeyRound, Link2, Unlink } from 'lucide-react'
import {
  clearQuickBooksKeys,
  disconnectQuickBooks,
  fetchQuickBooksStatus,
  quickBooksConnectUrl,
  saveQuickBooksKeys,
} from '@/lib/api'
import type { QuickBooksStatus } from '@/types/automation'
import { cn, formatDateTime } from '@/lib/format'

/** The Intuit app keys (entered by the finance team), and the button to connect the company. */
export function QuickBooksConnection() {
  const [status, setStatus] = useState<QuickBooksStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    fetchQuickBooksStatus()
      .then(setStatus)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not check QuickBooks'))
  }, [])

  function connect() {
    const back = `${window.location.origin}${window.location.pathname}`
    window.location.href = quickBooksConnectUrl(back)
  }

  async function act(work: () => Promise<QuickBooksStatus>) {
    setBusy(true)
    setError(null)
    try {
      setStatus(await work())
      return true
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect QuickBooks? Invoices stop until someone connects it again.')) return
    await act(disconnectQuickBooks)
  }

  async function removeKeys() {
    if (!window.confirm('Remove the QuickBooks app keys? QuickBooks is disconnected and invoices stop until new keys are entered.')) return
    await act(clearQuickBooksKeys)
  }

  if (!status) return error ? <p className="text-sm text-red-600">QuickBooks: {error}</p> : <p className="text-sm text-helm-300">Checking QuickBooks…</p>

  const showForm = editing || !status.configured

  return (
    <div className="space-y-4">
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
        {status.connected && status.connectedAt && <span className="text-helm-300">since {formatDateTime(status.connectedAt)}</span>}
        {status.configured &&
          (status.connected ? (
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
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-helm-600 px-2.5 py-1 font-semibold text-white hover:bg-helm-500 disabled:opacity-60"
            >
              <Link2 className="h-3.5 w-3.5" />
              Connect QuickBooks
            </button>
          ))}
      </div>

      <div className="rounded-xl border border-helm-100 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <KeyRound className="h-4 w-4 text-helm-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-helm-700">App keys</p>
          {status.configured && !editing && (
            <>
              <span className="text-xs text-helm-400">
                Client ID ending {status.clientIdEnd || '…'}, {status.environment}
                {status.keysFrom === 'server' ? ', set on the server' : ''}
              </span>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-helm-500 hover:bg-helm-50 hover:text-helm-700"
              >
                Change keys
              </button>
              {status.keysFrom === 'settings' && (
                <button
                  type="button"
                  onClick={() => void removeKeys()}
                  disabled={busy}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-helm-400 hover:bg-helm-50 hover:text-red-600 disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </>
          )}
        </div>
        {showForm && (
          <KeysForm
            status={status}
            busy={busy}
            canCancel={status.configured}
            onCancel={() => setEditing(false)}
            onSave={async (keys) => {
              if (await act(() => saveQuickBooksKeys(keys))) setEditing(false)
            }}
          />
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  )
}

function KeysForm({
  status,
  busy,
  canCancel,
  onCancel,
  onSave,
}: {
  status: QuickBooksStatus
  busy: boolean
  canCancel: boolean
  onCancel: () => void
  onSave: (keys: { clientId: string; clientSecret: string; environment: string }) => Promise<void>
}) {
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [environment, setEnvironment] = useState(status.environment === 'sandbox' ? 'sandbox' : 'production')
  const input =
    'w-full rounded-lg border border-helm-100 px-3 py-1.5 text-sm text-helm-700 outline-none focus:border-helm-400'

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        void onSave({ clientId, clientSecret, environment })
      }}
    >
      <p className="text-xs leading-relaxed text-helm-400">
        From the Intuit Developer portal: your app, then Keys and credentials. Add this redirect URI to the app first:{' '}
        <code className="break-all rounded bg-helm-50 px-1 py-0.5 text-helm-600">{status.redirectUri}</code>
      </p>
      <label className="block">
        <span className="text-[11px] font-semibold text-helm-400">Client ID</span>
        <input className={input} value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" required />
      </label>
      <label className="block">
        <span className="text-[11px] font-semibold text-helm-400">Client Secret</span>
        <input
          className={input}
          type="password"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          autoComplete="new-password"
          required
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-semibold text-helm-400">Environment</span>
        <select className={input} value={environment} onChange={(e) => setEnvironment(e.target.value)}>
          <option value="production">Production (the real company)</option>
          <option value="sandbox">Sandbox (Intuit test company)</option>
        </select>
      </label>
      {canCancel && (
        <p className="text-xs text-amber-700">Saving new keys disconnects QuickBooks. Press Connect QuickBooks again afterwards.</p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || !clientId.trim() || !clientSecret.trim()}
          className="rounded-lg bg-helm-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-helm-500 disabled:opacity-50"
        >
          Save keys
        </button>
        {canCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-helm-400 hover:bg-helm-50 hover:text-helm-600"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
