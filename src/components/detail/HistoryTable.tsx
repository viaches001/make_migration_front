import { Fragment, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RotateCcw, Sparkles } from 'lucide-react'
import { RunEmails } from '@/components/detail/RunEmails'
import { runModeOf } from '@/lib/runMode'
import type { Execution } from '@/types/automation'
import { cn, formatDateTime, formatDuration, friendlyText } from '@/lib/format'

interface Props {
  scenarioId: string
  rows: Execution[]
  onAnalyze: (execution: Execution) => void
  /** Numbered pages: the page shown (from 1), runs per page, and all runs of this mode. */
  page?: number
  pageSize?: number
  total?: number
  loadingPage?: boolean
  onPage?: (page: number) => void
  /** New order from email: runs a skipped or failed run's row again. */
  onRerun?: (execution: Execution) => void
  rerunningId?: string | null
  /** Shown instead of "Nothing has run yet." when there are no rows, for example for a search. */
  emptyText?: string
}

const statusStyles: Record<string, string> = {
  success: 'bg-emerald-50 text-emerald-700',
  error: 'bg-red-50 text-red-700',
  warning: 'bg-amber-50 text-amber-700',
  running: 'bg-sky-50 text-sky-700',
  pending: 'bg-sky-50 text-sky-700',
  listening: 'bg-sky-50 text-sky-700',
  incomplete: 'bg-orange-50 text-orange-700',
  skipped: 'bg-slate-100 text-slate-600',
}

/** A finished run that stopped on purpose and changed nothing ("Skipped. …", before "Stopped. …"). */
function shownStatus(row: Pick<Execution, 'status' | 'summary'>) {
  const summary = row.summary ?? ''
  if (row.status === 'success' && (summary.startsWith('Stopped.') || summary.startsWith('Skipped.'))) return 'skipped'
  return row.status
}

function statusLabel(status: string) {
  if (status === 'listening') return 'Listening'
  if (status === 'running' || status === 'pending') return 'Working'
  if (status === 'success') return 'Done'
  if (status === 'skipped') return 'Skipped'
  if (status === 'error') return 'Problem'
  if (status === 'incomplete') return 'Stopped'
  if (status === 'warning') return 'Check'
  return status
}

function isPending(status: string) {
  return status === 'running' || status === 'pending' || status === 'listening'
}

/** Page numbers to show: the first, the last, and two either side of the current one. */
function pageNumbers(page: number, count: number): (number | 'gap')[] {
  const shown: (number | 'gap')[] = []
  for (let number = 1; number <= count; number += 1) {
    if (number === 1 || number === count || Math.abs(number - page) <= 2) shown.push(number)
    else if (shown[shown.length - 1] !== 'gap') shown.push('gap')
  }
  return shown
}

function Pager({
  page,
  pageSize,
  total,
  loading,
  onPage,
  top = false,
}: {
  page: number
  pageSize: number
  total: number
  loading: boolean
  onPage: (page: number) => void
  /** Above the table: a line below it instead of above. */
  top?: boolean
}) {
  const count = Math.max(1, Math.ceil(total / pageSize))
  const first = (page - 1) * pageSize + 1
  const last = Math.min(total, page * pageSize)
  const button =
    'inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-semibold disabled:opacity-40'
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-helm-50 px-4 py-2.5',
        top ? 'border-b' : 'border-t',
      )}
    >
      <span className="text-xs text-helm-400">
        {loading ? 'Loading…' : `Runs ${first}–${last} of ${total}`}
      </span>
      <nav className="flex items-center gap-1" aria-label="Pages of runs">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={loading || page <= 1}
          className={cn(button, 'text-helm-500 hover:bg-helm-50')}
          aria-label="Newer runs"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pageNumbers(page, count).map((number, index) =>
          number === 'gap' ? (
            <span key={`gap-${index}`} className="px-1 text-xs text-helm-300">
              …
            </span>
          ) : (
            <button
              key={number}
              type="button"
              onClick={() => onPage(number)}
              disabled={loading || number === page}
              aria-current={number === page ? 'page' : undefined}
              className={cn(
                button,
                number === page ? 'bg-helm-600 text-white disabled:opacity-100' : 'text-helm-500 hover:bg-helm-50',
              )}
            >
              {number}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={loading || page >= count}
          className={cn(button, 'text-helm-500 hover:bg-helm-50')}
          aria-label="Older runs"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  )
}


export function HistoryTable({
  scenarioId,
  rows,
  onAnalyze,
  page = 1,
  pageSize = 25,
  total = 0,
  loadingPage = false,
  onPage,
  onRerun,
  rerunningId = null,
  emptyText = 'Nothing has run yet.',
}: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (rows.length === 0 && page <= 1) {
    return (
      <div className="rounded-2xl border border-dashed border-helm-200 bg-white px-6 py-14 text-center text-sm text-helm-400">
        {emptyText}
      </div>
    )
  }

  const paged = Boolean(onPage) && total > pageSize
  return (
    <div className="overflow-hidden rounded-2xl border border-helm-100 bg-white">
      {paged && onPage && (
        <Pager page={page} pageSize={pageSize} total={total} loading={loadingPage} onPage={onPage} top />
      )}
      <table className="w-full text-left text-sm">
        <thead className="bg-canvas/80 text-[11px] uppercase tracking-wider text-helm-300">
          <tr>
            <th className="px-4 py-3 font-semibold">Result</th>
            <th className="px-4 py-3 font-semibold">Saved</th>
            <th className="px-4 py-3 font-semibold">When</th>
            <th className="px-4 py-3 font-semibold">Took</th>
            <th className="px-4 py-3 font-semibold">What happened</th>
            <th className="px-4 py-3 font-semibold" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const mode = runModeOf(row)
            const openable = !isPending(row.status) && !row.id.startsWith('pending-')
            const open = openable && openId === row.id
            return (
            <Fragment key={row.id}>
            <tr
              className={cn('border-t border-helm-50 hover:bg-helm-50/40', openable && 'cursor-pointer', open && 'bg-helm-50/40')}
              onClick={openable ? () => setOpenId(open ? null : row.id) : undefined}
              title={openable ? (open ? 'Hide this run' : 'Show this run and its emails') : undefined}
            >
              <td className="px-4 py-3">
                <span className="inline-flex items-center gap-1.5">
                {openable ? (
                  open ? (
                    <ChevronDown className="h-3.5 w-3.5 text-helm-400" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-helm-300" aria-hidden="true" />
                  )
                ) : (
                  <span className="w-3.5" />
                )}
                <span
                  className={cn(
                    'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                    statusStyles[shownStatus(row)],
                    isPending(row.status) && 'animate-pulse',
                  )}
                >
                  {statusLabel(shownStatus(row))}
                </span>
                </span>
              </td>
              <td className="px-4 py-3">
                {mode ? (
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      mode === 'production'
                        ? 'bg-helm-600 text-white'
                        : 'bg-helm-50 text-helm-600',
                    )}
                  >
                    {mode === 'production' ? 'Yes' : 'Practice only'}
                  </span>
                ) : (
                  <span className="text-helm-300">—</span>
                )}
              </td>
              <td className="px-4 py-3 text-helm-600">{formatDateTime(row.startedAt)}</td>
              <td className="px-4 py-3 text-helm-500">
                {isPending(row.status) ? '—' : formatDuration(row.durationMs)}
              </td>
              <td className="max-w-md truncate px-4 py-3 text-helm-500">
                {isPending(row.status) ? 'Working' : friendlyText(row.summary ?? row.errorSummary ?? 'Finished')}
              </td>
              <td className="px-4 py-3 text-right">
                <div className="flex justify-end gap-2">
                  {onRerun && (shownStatus(row) === 'skipped' || row.status === 'error') && !row.id.startsWith('pending-') && (
                    <button
                      type="button"
                      disabled={Boolean(rerunningId)}
                      onClick={(event) => {
                        event.stopPropagation()
                        onRerun(row)
                      }}
                      title="Run this row again with the current rules"
                      className="inline-flex items-center gap-1 rounded-lg bg-helm-50 px-2.5 py-1.5 text-xs font-semibold text-helm-600 hover:bg-helm-100 disabled:opacity-50"
                    >
                      <RotateCcw className={cn('h-3.5 w-3.5', rerunningId === row.id && 'animate-spin')} />
                      {rerunningId === row.id ? 'Running…' : 'Rerun'}
                    </button>
                  )}
                  {(row.status === 'error' || row.status === 'warning') && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onAnalyze(row)
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-helm-50 px-2.5 py-1.5 text-xs font-semibold text-helm-600 hover:bg-helm-100"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-gold" />
                      Why?
                    </button>
                  )}
                </div>
              </td>
            </tr>
            {open && (
              <tr className="border-t border-helm-50 bg-canvas/40">
                <td colSpan={6} className="px-4 py-4">
                  <RunEmails scenarioId={scenarioId} executionId={row.id} />
                </td>
              </tr>
            )}
            </Fragment>
            )
          })}
        </tbody>
      </table>
      {paged && onPage && (
        <Pager page={page} pageSize={pageSize} total={total} loading={loadingPage} onPage={onPage} />
      )}
    </div>
  )
}
