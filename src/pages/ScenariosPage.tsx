import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { fetchScenarios, setScenarioStatus, type RunMode } from '@/lib/api'
import type { Scenario, ScenarioStatus } from '@/types/automation'
import { ScenarioCard } from '@/components/scenarios/ScenarioCard'
import { ScenarioFilters } from '@/components/scenarios/ScenarioFilters'

export function ScenariosPage() {
  const { mode } = useOutletContext<{ mode: RunMode }>()
  const [items, setItems] = useState<Scenario[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'all' | ScenarioStatus>('all')

  useEffect(() => {
    let cancelled = false
    fetchScenarios()
      .then((body) => {
        if (cancelled) return
        if (!Array.isArray(body.scenarios)) {
          setItems([])
          setError('The list could not be loaded.')
          return
        }
        setItems(body.scenarios)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load scenarios')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const list = Array.isArray(items) ? items : []

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return list
      .filter((s) => {
        if (status !== 'all' && s.status !== status) return false
        if (!q) return true
        return (
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.tags.some((t) => t.includes(q))
        )
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [list, query, status])

  const groups = useMemo(() => {
    const order = ['Inventory', 'Outgoing orders', 'Accounts receivable', 'Shipments', 'Helmsman database']
    const names = [...new Set(filtered.map((scenario) => scenario.folder))]
    names.sort((left, right) => {
      const leftIndex = order.indexOf(left)
      const rightIndex = order.indexOf(right)
      if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right)
      if (leftIndex === -1) return 1
      if (rightIndex === -1) return -1
      return leftIndex - rightIndex
    })
    return names.map((name) => ({
      name,
      scenarios: filtered.filter((scenario) => scenario.folder === name),
    }))
  }, [filtered])

  async function handleToggle(id: string) {
    const current = items.find((scenario) => scenario.id === id)
    if (!current) return
    const next = current.status === 'on' ? 'off' : 'on'
    const body = await setScenarioStatus(id, next)
    setItems((prev) => prev.map((scenario) => (scenario.id === id ? body.scenario : scenario)))
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-helm-700">
            Updates
          </h1>
        </div>
        <div className="text-sm text-helm-400">
          <span className="font-semibold text-helm-600">{filtered.length}</span>
          {' · '}
          <span className="font-semibold text-helm-600">
            {list.filter((s) => s.status === 'on').length}
          </span>{' '}
          turned on
        </div>
      </div>

      <ScenarioFilters
        query={query}
        status={status}
        onQueryChange={setQuery}
        onStatusChange={setStatus}
      />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !error && (
        <p className="text-sm text-helm-400">Loading…</p>
      )}

      <div className="space-y-8">
        {groups.map((group) => (
          <section key={group.name} className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-helm-700">{group.name}</h2>
              <span className="text-xs text-helm-300">{group.scenarios.length}</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {group.scenarios.map((scenario) => (
                <ScenarioCard
                  key={scenario.id}
                  scenario={scenario}
                  onToggle={
                    mode === 'production'
                      ? (id) => {
                          handleToggle(id).catch((err: unknown) => {
                            setError(err instanceof Error ? err.message : 'Could not update the scenario')
                          })
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {!loading && filtered.length === 0 && !error && (
        <div className="rounded-2xl border border-dashed border-helm-200 bg-white px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-helm-600">
            Nothing matches
          </p>
          <p className="mt-1 text-sm text-helm-400">
            Try a different search.
          </p>
        </div>
      )}
    </div>
  )
}
