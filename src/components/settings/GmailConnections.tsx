import { useEffect, useState } from 'react'
import { Link2, Unlink } from 'lucide-react'
import { disconnectGmail, fetchGmailStatus, gmailConnectUrl } from '@/lib/api'
import type { GmailStatus } from '@/types/automation'
import { cn, formatDateTime } from '@/lib/format'

/** The mailboxes the automations may send from. Each is connected by signing in to it once. */
export function GmailConnections() {
  const [status, setStatus] = useState<GmailStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    fetchGmailStatus()
      .then(setStatus)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not check Gmail'))
  }, [])

  function connect(mailbox: string) {
    const back = `${window.location.origin}${window.location.pathname}`
    window.location.href = gmailConnectUrl(mailbox, back)
  }

  async function disconnect(mailbox: string) {
    if (!window.confirm(`Disconnect ${mailbox}? Automations set to send from it go by Amazon SES until it is connected again.`)) return
    setBusy(mailbox)
    try {
      setStatus(await disconnectGmail(mailbox))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not disconnect')
    } finally {
      setBusy(null)
    }
  }

  if (error) return <p className="text-sm text-red-600">Gmail: {error}</p>
  if (!status) return <p className="text-sm text-helm-300">Checking Gmail…</p>

  return (
    <div className="space-y-2">
      {!status.configured && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          The Google sign-in keys are not set on the server yet, so mailboxes cannot be connected.
        </p>
      )}
      <ul className="divide-y divide-helm-50 rounded-xl border border-helm-100">
        {status.mailboxes.map((mailbox) => (
          <li key={mailbox.email} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <span className="min-w-0 flex-1 font-medium text-helm-700">{mailbox.email}</span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                mailbox.connected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
              )}
            >
              <span className={cn('h-2 w-2 rounded-full', mailbox.connected ? 'bg-emerald-500' : 'bg-amber-500')} aria-hidden="true" />
              {mailbox.connected ? 'Connected' : mailbox.lostAt ? 'Sign-in removed' : 'Not connected'}
            </span>
            {mailbox.connected && mailbox.connectedAt && (
              <span className="text-xs text-helm-300">since {formatDateTime(mailbox.connectedAt)}</span>
            )}
            {mailbox.connected ? (
              <button
                type="button"
                onClick={() => void disconnect(mailbox.email)}
                disabled={busy === mailbox.email}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-helm-400 hover:bg-helm-50 hover:text-helm-600 disabled:opacity-60"
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => connect(mailbox.email)}
                disabled={!status.configured}
                className="inline-flex items-center gap-1 rounded-lg bg-helm-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-helm-500 disabled:opacity-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                Connect
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
