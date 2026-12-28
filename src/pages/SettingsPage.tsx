import { useSearchParams } from 'react-router-dom'
import { QuickBooksConnection } from '@/components/detail/QuickBooksConnection'
import { GmailConnections } from '@/components/settings/GmailConnections'

/** Connected accounts. Automations choose one of these on their Send email and QuickBooks steps. */
export function SettingsPage() {
  const [params] = useSearchParams()
  const connected = params.get('gmail')
  const gmailError = params.get('gmailError')

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-helm-700 sm:text-2xl">Settings</h1>
        <p className="mt-0.5 text-sm text-helm-400">
          Accounts the automations use. Once orders@ and accounting@ are connected, their automations send through Gmail on their own.
        </p>
      </div>

      {connected && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {connected} is connected.
        </p>
      )}
      {gmailError && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">
          {gmailError}
        </p>
      )}

      <section className="rounded-2xl border border-helm-100 bg-white p-5">
        <h2 className="font-display text-base font-semibold text-helm-700">Email accounts</h2>
        <p className="mb-4 mt-1 text-sm text-helm-400">
          Sign in to each mailbox once and allow sending. The app can send from these mailboxes only, nothing else in
          the company’s Google account. A mailbox can also remove the access from its own Google account.
        </p>
        <GmailConnections />
      </section>

      <section className="rounded-2xl border border-helm-100 bg-white p-5">
        <h2 className="font-display text-base font-semibold text-helm-700">QuickBooks</h2>
        <p className="mb-4 mt-1 text-sm text-helm-400">The QuickBooks company invoices are made in.</p>
        <QuickBooksConnection />
      </section>
    </div>
  )
}
