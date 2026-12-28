import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, Play, Search, X } from 'lucide-react'
import {
  checkInbox,
  checkMonday,
  continueExecution,
  fetchExecution,
  fetchHealth,
  fetchHistory,
  fetchIncomplete,
  fetchScenario,
  ignoreExecution,
  retryExecution,
  runScenario,
  saveAccount,
  saveRecipients,
  setScenarioStatus,
  type RunMode,
} from '@/lib/api'
import type { Execution, Scenario, ScenarioStatus } from '@/types/automation'
import { belongsToMode } from '@/lib/runMode'
import { CompareView } from '@/components/detail/CompareView'
import { DetailTabs, type DetailTab } from '@/components/detail/DetailTabs'
import { FlowView } from '@/components/detail/FlowView'
import { arFlowOutcome, flowOutcome, numbersCheckFlowOutcome, orderHealthFlowOutcome, inboundFlowOutcome, inboxFlowOutcome, inventoryFlowOutcome, invoiceFlowOutcome, pickupFlowOutcome, poReceivedFlowOutcome, poSyncFlowOutcome } from '@/components/detail/flowNodes'
import { HistoryTable } from '@/components/detail/HistoryTable'
import { IncompleteTable } from '@/components/detail/IncompleteTable'
import { AiErrorPanel } from '@/components/panels/AiErrorPanel'
import { cn, formatDateTime, friendlyText } from '@/lib/format'

export function ScenarioDetailPage() {
  const { id = '' } = useParams()
  const { mode } = useOutletContext<{ mode: RunMode }>()
  const [scenario, setScenario] = useState<Scenario | null>(null)
  const [missing, setMissing] = useState(false)
  const [tab, setTab] = useState<DetailTab>('flow')
  const [history, setHistory] = useState<Execution[]>([])
  // Runs are shown a page at a time; the page being looked at stays put while new runs arrive.
  const [historyPage, setHistoryPage] = useState(1)
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyPageSize, setHistoryPageSize] = useState(25)
  const [loadingPage, setLoadingPage] = useState(false)
  const historyPageRef = useRef(1)
  // Runs search (PO number, order, invoice…). Its results are kept apart from the normal list,
  // so the Steps tab keeps showing the latest run.
  const [search, setSearch] = useState('')
  const searchRef = useRef('')
  const foundPageRef = useRef(1)
  const [found, setFound] = useState<{ rows: Execution[]; total: number; page: number; pageSize: number } | null>(null)
  const [searching, setSearching] = useState(false)
  const [latestFull, setLatestFull] = useState<Execution | null>(null)
  const [incomplete, setIncomplete] = useState<Execution[]>([])
  const [activeExecution, setActiveExecution] = useState<Execution | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progressNote, setProgressNote] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [mailMode, setMailMode] = useState<'log' | 'ses' | null>(null)
  const [pendingRun, setPendingRun] = useState<Execution | null>(null)
  const [flowProgress, setFlowProgress] = useState<ReturnType<typeof flowOutcome> | null>(null)
  const [flowExecution, setFlowExecution] = useState<Execution | null>(null)
  const [selectedNode, setSelectedNode] = useState<number | null>(null)
  const watchId = useRef<string | null>(null)
  const practiceAddress = scenario?.recipients?.practice.join(', ') || 'the practice address'

  // Runs and Needs attention show only the selected mode's runs.
  const load = useCallback(async () => {
    const [scenarioBody, historyBody, incompleteBody] = await Promise.all([
      fetchScenario(id),
      fetchHistory(id, mode, undefined, 1),
      fetchIncomplete(id, mode),
    ])
    setScenario(scenarioBody.scenario)
    historyPageRef.current = 1
    setHistoryPage(1)
    setHistory(historyBody.executions.filter((row) => belongsToMode(row, mode)))
    setHistoryTotal(historyBody.total ?? historyBody.executions.length)
    setHistoryPageSize(historyBody.limit)
    setIncomplete(incompleteBody.executions.filter((row) => belongsToMode(row, mode)))
  }, [id, mode])

  // New runs show up without a reload: runs started by Monday, a schedule or another person
  // appear within seconds while the page is open, and as soon as the tab is looked at again.
  useEffect(() => {
    let stopped = false
    async function refresh() {
      if (document.visibilityState !== 'visible') return
      try {
        const [scenarioBody, historyBody, incompleteBody] = await Promise.all([
          fetchScenario(id),
          fetchHistory(id, mode, undefined, historyPageRef.current),
          fetchIncomplete(id, mode),
        ])
        if (stopped) return
        setScenario(scenarioBody.scenario)
        if (historyBody.page === historyPageRef.current) {
          setHistory(historyBody.executions.filter((row) => belongsToMode(row, mode)))
          setHistoryTotal(historyBody.total ?? historyBody.executions.length)
        }
        const query = searchRef.current
        if (query) {
          const shownPage = foundPageRef.current
          const searchBody = await fetchHistory(id, mode, undefined, shownPage, query)
          if (!stopped && searchRef.current === query) {
            setFound({
              rows: searchBody.executions.filter((row) => belongsToMode(row, mode)),
              total: searchBody.total ?? searchBody.executions.length,
              page: shownPage,
              pageSize: searchBody.limit,
            })
          }
        }
        setIncomplete(incompleteBody.executions.filter((row) => belongsToMode(row, mode)))
      } catch {
        // The next refresh tries again.
      }
    }
    const timer = window.setInterval(() => void refresh(), 10000)
    const onVisible = () => void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [id, mode])

  // A finished run from the other mode should not stay on the Steps tab after switching.
  useEffect(() => {
    if (watchId.current) return
    setFlowExecution(null)
    setFlowProgress(null)
    setLatestFull(null)
  }, [mode])

  // Search as the person types, a moment after they stop.
  useEffect(() => {
    const query = search.trim()
    searchRef.current = query
    if (!query) {
      setFound(null)
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = window.setTimeout(() => {
      fetchHistory(id, mode, undefined, 1, query)
        .then((body) => {
          if (searchRef.current !== query) return
          foundPageRef.current = 1
          setFound({
            rows: body.executions.filter((row) => belongsToMode(row, mode)),
            total: body.total ?? body.executions.length,
            page: 1,
            pageSize: body.limit,
          })
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Search failed'))
        .finally(() => {
          if (searchRef.current === query) setSearching(false)
        })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, id, mode])

  async function goToPage(page: number) {
    setLoadingPage(true)
    try {
      const query = searchRef.current
      if (query) {
        const body = await fetchHistory(id, mode, undefined, page, query)
        if (searchRef.current === query) {
          foundPageRef.current = page
          setFound({
            rows: body.executions.filter((row) => belongsToMode(row, mode)),
            total: body.total ?? body.executions.length,
            page,
            pageSize: body.limit,
          })
        }
        return
      }
      const body = await fetchHistory(id, mode, undefined, page)
      historyPageRef.current = page
      setHistoryPage(page)
      setHistory(body.executions.filter((row) => belongsToMode(row, mode)))
      setHistoryTotal(body.total ?? body.executions.length)
      setHistoryPageSize(body.limit)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load these runs')
    } finally {
      setLoadingPage(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    load()
      .catch((err: unknown) => {
        if (cancelled) return
        const message = err instanceof Error ? err.message : 'Could not load scenario'
        if (message.includes('not found') || message.includes('404')) setMissing(true)
        else setError(message)
      })
    fetchHealth()
      .then((health) => {
        if (!cancelled) setMailMode(health.mailMode)
      })
      .catch(() => {
        if (!cancelled) setMailMode(null)
      })
    return () => {
      cancelled = true
    }
  }, [load])

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 30000)
  }

  async function handleToggle() {
    if (!scenario) return
    const next: ScenarioStatus = scenario.status === 'on' ? 'off' : 'on'
    const body = await setScenarioStatus(scenario.id, next)
    setScenario(body.scenario)
  }

  function beginPending() {
    setPendingRun({
      id: `pending-${id}`,
      scenarioId: id,
      status: 'pending',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      durationMs: null,
      operations: 0,
      summary: 'Running',
    })
  }

  const inventoryScenario = id === 'sc-inventory-sync-7d'
  const warehouseScenario =
    id === 'sc-inventory-sync-fdl' || id === 'sc-inventory-sync-hanover' || id === 'sc-inventory-sync-nl'
  const popScenario = id === 'sc-inventory-sync-pop'
  const receivedScenario = id === 'sc-po-received-email'
  const pickupScenario = id === 'sc-ready-for-pickup-email'
  const invoiceScenario = id === 'sc-create-quickbooks-invoice'
  const arScenario = id === 'sc-ar-followup-email'
  const inboundScenario = id === 'sc-inbound-complete-email'
  const inboxScenario = id === 'sc-new-order-from-email'
  const brandScenario = id === 'sc-brand-approval-email'
  const poSyncScenario = id === 'sc-po-sync'
  const orderHealthScenario = id === 'sc-order-health'
  const numbersCheckScenario = id === 'sc-numbers-check'
  // Outgoing order emails wait for this Client Status on the Outgoing Orders board.
  const outgoingStatus = brandScenario
    ? 'Brand Approval'
    : receivedScenario
      ? 'Received'
      : pickupScenario
        ? 'Staged'
        : invoiceScenario
          ? 'Create Invoice'
          : arScenario
            ? 'Send Followup'
            : null
  // Test runs of these wait for the next Monday event instead of picking an order.
  // New order from email listens too in Test mode: for the next email to the orders mailbox.
  const listenerScenario = inboundScenario || outgoingStatus !== null || inboxScenario
  const showCompare = (inventoryScenario || warehouseScenario) && mode === 'production'
  const activeTab = showCompare || tab !== 'compare' ? tab : 'history'
  const outcomeFor = inventoryScenario || warehouseScenario || popScenario
    ? inventoryFlowOutcome
    : poSyncScenario
    ? poSyncFlowOutcome
    : orderHealthScenario
    ? orderHealthFlowOutcome
    : numbersCheckScenario
    ? numbersCheckFlowOutcome
    : receivedScenario
      ? poReceivedFlowOutcome
      : pickupScenario
        ? pickupFlowOutcome
        : invoiceScenario
          ? invoiceFlowOutcome
          : arScenario
          ? arFlowOutcome
          : inboundScenario
          ? inboundFlowOutcome
          : inboxScenario
            ? inboxFlowOutcome
            : flowOutcome

  async function followRun(first: { execution: Execution }) {
    let body = first
    let guard = 0
    while (body.execution.status === 'running' && guard < 400) {
      guard += 1
      setFlowExecution(body.execution)
      setFlowProgress(
        inventoryScenario || warehouseScenario || popScenario
          ? inventoryFlowOutcome(body.execution)
          : receivedScenario
            ? poReceivedFlowOutcome(body.execution)
            : pickupScenario
              ? pickupFlowOutcome(body.execution)
              : invoiceScenario
                ? invoiceFlowOutcome(body.execution)
                : arScenario
                ? arFlowOutcome(body.execution)
                : inboundScenario
                ? inboundFlowOutcome(body.execution)
                : { current: 0 },
      )
      setProgressNote(friendlyText(body.execution.summary ?? 'Working.'))
      body = await continueExecution(id, body.execution.id)
    }
    const outcome = outcomeFor(body.execution)
    setFlowExecution(body.execution)
    setFlowProgress(outcome)
    setProgressNote(null)
    await load()
    showToast(friendlyText(body.execution.summary ?? 'Finished'))
  }

  const watchInboundListener = useCallback(
    async (execution: Execution) => {
      if (watchId.current === execution.id) return
      watchId.current = execution.id
      setRunning(true)
      setError(null)
      setTab('flow')
      setPendingRun(null)
      setFlowExecution(execution)
      setFlowProgress({ current: 0 })
      setProgressNote(
        inboxScenario
          ? 'Listening for a new row in Submitted Queue. Send an email to orders@helmsmanimports.com: when Monday adds it as a row, its email is read and, if it is a purchase order, that row is filled in.'
          : invoiceScenario
            ? 'Listening for an order set to Create Invoice on Monday. The practice run only shows the invoice it would make: nothing is made in QuickBooks or changed on Monday.'
          : arScenario
            ? `Listening for an A/R Follow-Ups row set to Send Followup on Monday. The email goes to ${practiceAddress} and Monday is not changed, then listening stops.`
          : outgoingStatus
            ? `Listening for an order set to ${outgoingStatus} on Monday. The email goes to ${practiceAddress}, then listening stops.`
            : `Listening for a Monday inbound complete event. The email goes to ${practiceAddress}, then listening stops.`,
      )
      try {
        let current = execution
        // New order from email keeps going after the email is read, until it is on Monday.
        const going = (run: Execution) => run.status === 'listening' || (inboxScenario && run.status === 'running')
        while (going(current)) {
          await new Promise((resolve) => window.setTimeout(resolve, inboxScenario ? 4000 : 2000))
          if (watchId.current !== execution.id) return
          // Outgoing order emails also ask Monday themselves, in case Monday's webhook does not reach the backend.
          // New order from email asks the mailbox for an email that arrived after Test run was pressed.
          const answer = inboxScenario
            ? await checkInbox(id, execution.id)
            : outgoingStatus
              ? await checkMonday(id, execution.id)
              : await fetchExecution(id, execution.id)
          const found = answer.execution
          if (watchId.current !== execution.id) return
          setError('error' in answer && answer.error ? `The mailbox could not be checked: ${answer.error}` : null)
          current = found
          setFlowExecution(found)
          if (found.status !== 'listening') setFlowProgress(outcomeFor(found))
          if (inboxScenario && found.status === 'running') setProgressNote(friendlyText(found.summary ?? 'Working…'))
        }
        if (watchId.current !== execution.id) return
        setProgressNote(null)
        await load()
        showToast(friendlyText(current.summary ?? 'Finished'))
      } catch (err: unknown) {
        if (watchId.current !== execution.id) return
        setError(err instanceof Error ? err.message : 'Could not keep listening')
        setProgressNote(null)
      } finally {
        if (watchId.current === execution.id || watchId.current === null) {
          if (watchId.current === execution.id) watchId.current = null
          setRunning(false)
        }
      }
    },
    // outcomeFor and outgoingStatus follow id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, load, practiceAddress],
  )

  useEffect(() => {
    return () => {
      watchId.current = null
    }
  }, [id, mode])

  useEffect(() => {
    if (!listenerScenario || mode !== 'test') return
    const open = history.find(
      (row) => row.status === 'listening' || (inboxScenario && row.status === 'running'),
    )
    if (!open) return
    void watchInboundListener(open)
  }, [history, listenerScenario, mode, watchInboundListener])

  // Lists carry light rows only. The flow view loads the newest run in full, and only when it is open.
  const newest = history.find((row) => row.status !== 'pending') ?? null
  const newestKey = newest ? `${newest.id}:${newest.status}:${newest.finishedAt ?? ''}` : ''
  useEffect(() => {
    if (activeTab !== 'flow' || flowExecution || !newest) return
    let cancelled = false
    fetchExecution(id, newest.id)
      .then((body) => {
        if (!cancelled) setLatestFull(body.execution)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // newestKey stands in for the newest row, so a finished or changed run is fetched again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, flowExecution, id, newestKey])

  async function handleRunSample() {
    setRunning(true)
    setError(null)
    setProgressNote(null)
    setTab('flow')
    beginPending()
    setFlowExecution(null)
    setFlowProgress({ current: 0 })
    try {
      const started = await runScenario(id, mode, {})
      if (listenerScenario && mode === 'test' && started.execution.status === 'listening') {
        setPendingRun(null)
        await watchInboundListener(started.execution)
        return
      }
      await followRun(started)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sample run failed')
      setProgressNote(null)
      setFlowProgress(null)
      setFlowExecution(null)
      await load().catch(() => undefined)
    } finally {
      setPendingRun(null)
      if (!(listenerScenario && mode === 'test' && watchId.current)) setRunning(false)
    }
  }

  async function handleRetry(execId: string) {
    beginPending()
    setError(null)
    try {
      await followRun(await retryExecution(id, execId, mode))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Retry failed')
      setProgressNote(null)
      await load().catch(() => undefined)
    } finally {
      setPendingRun(null)
    }
  }

  // New order from email: a Rerun takes the run's Submitted Queue row again; the steps go on
  // on the server, so the page just follows the run until it finishes.
  const [rerunningId, setRerunningId] = useState<string | null>(null)
  async function handleRerun(execution: Execution) {
    setRerunningId(execution.id)
    setError(null)
    try {
      let current = (await retryExecution(id, execution.id, mode)).execution
      for (let guard = 0; current.status === 'running' && guard < 60; guard += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 3000))
        current = (await fetchExecution(id, execution.id)).execution
      }
      await load()
      showToast(friendlyText(current.summary ?? 'Finished'))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Rerun failed')
      await load().catch(() => undefined)
    } finally {
      setRerunningId(null)
    }
  }

  async function handleIgnore(execId: string) {
    await ignoreExecution(id, execId)
    await load()
    showToast('Cleared')
  }

  if (missing) {
    return (
      <div className="px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-dashed border-helm-200 bg-white px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold text-helm-600">Scenario not found</p>
          <Link to="/" className="mt-3 inline-block text-sm font-semibold text-coral">
            Back to scenarios
          </Link>
        </div>
      </div>
    )
  }

  if (!scenario) {
    return <p className="px-6 py-8 text-sm text-helm-400">{error ? friendlyText(error) : 'Loading…'}</p>
  }

  const status = scenario.status
  const latestRow = history.find((row) => row.status !== 'pending') ?? null
  const shownExecution =
    flowExecution ?? (latestFull && latestFull.id === latestRow?.id ? latestFull : latestRow)
  // A run just started shows at the top of the first page.
  const historyRows =
    pendingRun && historyPage === 1
      ? [pendingRun, ...history.filter((row) => row.status !== 'running')]
      : history

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-helm-100 bg-white px-4 pt-3 sm:px-6">
        <Link
          to="/"
          className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-helm-400 hover:text-helm-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Home
        </Link>

        <div className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-helm-400">
                {scenario.folder}
              </span>
              <span className="text-xs text-helm-300">
                Last run {formatDateTime(scenario.lastRunAt)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-xl font-semibold tracking-tight text-helm-700 sm:text-2xl">
                {scenario.name}
              </h1>
              {mode === 'production' && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700"
                  title={
                  invoiceScenario
                    ? 'Runs here make real QuickBooks invoices and update Monday.'
                    : poSyncScenario || orderHealthScenario
                      ? 'Runs here update the Helmsman production database, then staging.'
                      : numbersCheckScenario
                      ? 'Runs here read the Helmsman production database, then staging, and email new flags.'
                      : 'Runs here email real clients and update Monday.'
                }
                >
                  <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
                  You are in Live mode
                </span>
              )}
            </div>
            {tab !== 'flow' && (
              <>
                <p className="mt-0.5 max-w-4xl text-sm text-helm-400">
                  {scenario.description}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'production' && (
              <button
                type="button"
                role="switch"
                aria-checked={status === 'on'}
                onClick={() => {
                  handleToggle().catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : 'Could not update status')
                  })
                }}
                className="flex items-center gap-2 rounded-xl border border-helm-100 px-3 py-2 text-sm font-semibold text-helm-600"
              >
                <span
                  className={cn(
                    'relative h-6 w-11 rounded-full transition',
                    status === 'on' ? 'bg-helm-500' : 'bg-slate-300',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition',
                      status === 'on' ? 'left-[22px]' : 'left-0.5',
                    )}
                  />
                </span>
                {status === 'on' ? 'On' : 'Off'}
              </button>
            )}
            <button
              type="button"
              onClick={handleRunSample}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-xl bg-helm-600 px-4 py-2 text-sm font-semibold text-white hover:bg-helm-500 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {running && flowExecution?.status === 'listening'
                ? 'Listening…'
                : running
                  ? mode === 'test' ? 'Test running…' : 'Running…'
                  : mode === 'test' ? 'Test run' : 'Run'}
            </button>
          </div>
        </div>

        {progressNote && <p className="pb-2 text-sm text-helm-500">{progressNote}</p>}
        {error && <p className="pb-2 text-sm text-red-600">{friendlyText(error)}</p>}

        <DetailTabs
          active={activeTab}
          incompleteCount={incomplete.length}
          showCompare={showCompare}
          onChange={setTab}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-4 sm:px-6">
        {activeTab === 'history' && scenario.folder !== 'Inventory' && (
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <label className="relative w-full max-w-sm">
              <span className="sr-only">Search runs</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-helm-300" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by PO number, order or invoice"
                className="w-full rounded-xl border border-helm-100 bg-white py-2 pl-9 pr-9 text-sm text-helm-700 placeholder:text-helm-300 focus:border-helm-400 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-helm-300 hover:bg-helm-50 hover:text-helm-600"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </label>
            {search.trim() && (
              <span className="text-xs text-helm-400" role="status">
                {searching
                  ? 'Searching…'
                  : found
                    ? `${found.total} ${found.total === 1 ? 'run matches' : 'runs match'} "${search.trim()}"`
                    : ''}
              </span>
            )}
          </div>
        )}
        {activeTab === 'history' && (
          <HistoryTable
            scenarioId={id}
            rows={found ? found.rows : historyRows}
            emptyText={found ? `No runs match "${search.trim()}".` : undefined}
            onAnalyze={setActiveExecution}
            page={found ? found.page : historyPage}
            pageSize={found ? found.pageSize : historyPageSize}
            total={found ? found.total : historyTotal}
            loadingPage={loadingPage}
            onPage={(page) => void goToPage(page)}
            onRerun={inboxScenario ? (row) => void handleRerun(row) : undefined}
            rerunningId={rerunningId}
          />
        )}

        {activeTab === 'flow' && (
          <FlowView
            mode={mode}
            recipients={scenario.recipients}
            onSaveRecipients={async (next) => {
              const body = await saveRecipients(scenario.id, next)
              setScenario(body.scenario)
            }}
            accounts={scenario.accounts ?? { gmail: '', quickbooks: '' }}
            alwaysTo={scenario.alwaysTo}
            onSaveAccount={async (kind, value) => {
              const body = await saveAccount(scenario.id, kind, value)
              setScenario(body.scenario)
            }}
            variant={
              inventoryScenario
                ? 'inventory'
                : warehouseScenario
                  ? 'warehouse'
                  : popScenario
                    ? 'pop'
                    : poSyncScenario
                    ? 'posync'
                    : orderHealthScenario
                    ? 'orderhealth'
                    : numbersCheckScenario
                    ? 'numberscheck'
                    : receivedScenario
                    ? 'received'
                    : pickupScenario
                      ? 'pickup'
                      : invoiceScenario
                        ? 'invoice'
                        : arScenario
                        ? 'ar'
                        : inboundScenario
                        ? 'inbound'
                        : inboxScenario
                          ? 'inbox'
                          : 'brand'
            }
            progress={
              running || flowProgress
                ? flowProgress
                : shownExecution
                  ? outcomeFor(shownExecution)
                  : null
            }
            execution={running ? flowExecution : shownExecution}
            mailMode={mailMode}
            boardName={scenario.boardName}
            boardId={scenario.boardId}
            selected={selectedNode}
            onSelect={setSelectedNode}
          />
        )}

        {activeTab === 'incomplete' && (
          <IncompleteTable
            rows={incomplete}
            onAnalyze={setActiveExecution}
            onRetry={handleRetry}
            onIgnore={(execId) => {
              handleIgnore(execId).catch((err: unknown) => {
                setError(err instanceof Error ? err.message : 'Could not ignore the execution')
              })
            }}
          />
        )}

        {activeTab === 'compare' && <CompareView scenarioId={id} />}
      </div>

      {activeExecution && (
        <AiErrorPanel
          execution={activeExecution}
          analysis={activeExecution.analysis}
          onClose={() => setActiveExecution(null)}
        />
      )}

      {toast && (
        <div className="animate-toast fixed bottom-4 left-1/2 z-50 w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl bg-helm-700 px-4 py-3 text-sm font-medium leading-relaxed text-white shadow-lg">
          <div className="flex items-start gap-3">
            <p className="min-w-0 flex-1">{toast}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 text-white/80 hover:text-white"
              aria-label="Dismiss result"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
