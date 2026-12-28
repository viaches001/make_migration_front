import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchGmailStatus, fetchQuickBooksStatus } from '@/lib/api'
import type { ScenarioAccounts } from '@/types/automation'

interface Option {
  value: string
  label: string
}

interface Props {
  kind: 'gmail' | 'quickbooks'
  accounts: ScenarioAccounts
  onSave: (kind: 'gmail' | 'quickbooks', value: string) => Promise<void>
}

/** On a Send email or QuickBooks step: which account connected in Settings this step uses. */
export function AccountPicker({ kind, accounts, onSave }: Props) {
  const [options, setOptions] = useState<Option[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chosen = accounts[kind] || ''

  useEffect(() => {
    setOptions(null)
    setError(null)
    const load =
      kind === 'gmail'
        ? fetchGmailStatus().then((status) =>
            status.mailboxes.filter((item) => item.connected).map((item) => ({ value: item.email, label: item.email })),
          )
        : fetchQuickBooksStatus().then((status) =>
            status.connected && status.realmId
              ? [{ value: status.realmId, label: status.companyName || `QuickBooks company ${status.realmId}` }]
              : [],
          )
    load.then(setOptions).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the accounts'))
  }, [kind])

  async function choose(value: string) {
    setSaving(true)
    setError(null)
    try {
      await onSave(kind, value)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const label = kind === 'gmail' ? 'Gmail account' : 'QuickBooks account'
  const missing = chosen && options && !options.some((item) => item.value === chosen)

  return (
    <div>
      <label htmlFor={`account-${kind}`} className="text-[11px] font-semibold text-helm-400">
        {label}
      </label>
      <p className="mt-0.5 text-xs text-helm-300">
        {kind === 'gmail'
          ? 'Usual mailbox: the automation’s own address (orders@, or accounting@ for A/R). It sends through Gmail once that mailbox is connected in Settings, else by Amazon SES. Pick another only to override.'
          : 'The QuickBooks company the invoices are made in. Invoices stop until one is chosen.'}
      </p>
      {options == null && !error ? (
        <p className="mt-2 text-sm text-helm-300">Loading accounts…</p>
      ) : (
        <select
          id={`account-${kind}`}
          value={chosen}
          disabled={saving || options == null}
          onChange={(event) => void choose(event.target.value)}
          className="mt-2 w-full rounded-lg border border-helm-100 bg-white px-3 py-1.5 text-sm text-helm-700 outline-none focus:border-helm-400"
        >
          <option value="">{kind === 'gmail' ? 'Usual mailbox' : 'Choose an account'}</option>
          {missing && <option value={chosen}>{chosen} (not connected)</option>}
          {(options ?? []).map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      )}
      {kind === 'quickbooks' && options && options.length === 0 && (
        <p className="mt-1 text-xs text-amber-700">No {label.toLowerCase()} is connected yet.</p>
      )}
      {missing && (
        <p className="mt-1 text-xs text-amber-700">The chosen account is no longer connected. Connect it again in Settings.</p>
      )}
      <Link to="/settings" className="mt-1 inline-block text-xs font-semibold text-helm-500 hover:text-helm-700">
        Manage connections in Settings
      </Link>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
