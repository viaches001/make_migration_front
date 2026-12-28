import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowRight, Check, Database, Sparkles, FileDown, FilePlus2, Filter, Mail, MailSearch, Receipt, Search, Square, Webhook, X } from 'lucide-react'
import type { EmailRecipients, Execution, ScenarioAccounts } from '@/types/automation'
import { AccountPicker } from '@/components/detail/AccountPicker'
import { ExtraRecipientsEditor, RecipientsEditor } from '@/components/detail/RecipientsEditor'
import { cn, friendlyText } from '@/lib/format'
import { useState } from 'react'
import { arNodeDetail, inboundNodeDetail, inboxNodeDetail, inventoryNodeDetail, invoiceNodeDetail, nodeDetail, numbersCheckNodeDetail, pickupNodeDetail, orderHealthNodeDetail, poReceivedNodeDetail, poSyncNodeDetail, popNodeDetail, warehouseNodeDetail, type FlowField, type FlowProgress, type FlowRowAction } from '@/components/detail/flowNodes'
import { markNumbersCheckExpected } from '@/lib/api'

export type { FlowProgress }

interface Step {
  icon: LucideIcon
  kicker: string
  title: string
  detail: string
  stop?: string
}

// New order from email: Monday's Gmail automation adds each email to orders@ as a row in
// Submitted Queue; this reads the email and fills that row only when it is a purchase order.
const inboxSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'New row in Submitted Queue',
    detail: 'Monday’s Gmail automation adds each email to orders@ as a row; Monday tells this automation.',
  },
  {
    icon: Sparkles,
    kicker: 'Read',
    title: 'Is it a purchase order?',
    detail: 'AI reads the email on the row and its files.',
    stop: 'Not a purchase order: the row is left as it is',
  },
  {
    icon: FilePlus2,
    kicker: 'Monday',
    title: 'Fill in the row',
    detail: 'PO File, columns, Status Working on it, subitems and a note, on that same row.',
  },
]

// Test mode does the same with the next new row after Test run is pressed.
const inboxTestSteps: Step[] = [
  {
    icon: MailSearch,
    kicker: 'Listen',
    title: 'Wait for a new row',
    detail: 'Waits for the next row Monday adds to Submitted Queue after you press Test run.',
  },
  inboxSteps[1],
  inboxSteps[2],
]

const inboundSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Shipment status changes',
    detail: 'Runs when Shipment Status changes on NEW Domestic.',
  },
  {
    icon: MailSearch,
    kicker: 'Read',
    title: 'Read the shipment',
    detail: 'Loads the warehouse, the brand, and the inbound report.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Inbound Complete',
    detail: 'Continues only when the shipment is marked Inbound Complete.',
    stop: 'Another status stops here',
  },
  {
    icon: Mail,
    kicker: 'Brand',
    title: 'Brand owners',
    detail: 'Uses the Ops Manager address, plus the brand’s manager addresses when they are filled in.',
    stop: 'No brand email stops here',
  },
  {
    icon: FileDown,
    kicker: 'Report',
    title: 'Inbound report',
    detail: 'Attaches every inbound report and names the warehouse. With no report, the email goes without one.',
  },
  {
    icon: Check,
    kicker: 'Send',
    title: 'Send the email',
    detail: 'Sends one email to the brand owners and the Ops Manager, from the logistics mailbox with the logistics signature.',
  },
]

const pickupSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Order is staged',
    detail: 'Starts when an account manager marks the order staged.',
  },
  {
    icon: Square,
    kicker: 'Order',
    title: 'Read the order',
    detail: 'Opens the purchase order, the warehouse, and the email addresses.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Staged',
    detail: 'Continues only when the order is staged.',
    stop: 'Any other status stops here.',
  },
  {
    icon: MailSearch,
    kicker: 'Who',
    title: 'Outgoing or direct',
    detail: 'Outgoing uses the purchase order email. Direct uses both client emails.',
  },
  {
    icon: FileDown,
    kicker: 'Details',
    title: 'Pick up details',
    detail: 'Outgoing includes the warehouse, address, and instructions. Direct names the licensee.',
  },
  {
    icon: Mail,
    kicker: 'Send',
    title: 'Pick up email',
    detail: 'Tells them the order is ready for pick up.',
  },
]

const receivedSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Order is received',
    detail: 'Starts when an account manager marks the order received.',
  },
  {
    icon: Square,
    kicker: 'Order',
    title: 'Read the order',
    detail: 'Opens the order, the purchase order number, and the distributor email.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Received',
    detail: 'Continues only when the order is marked received.',
    stop: 'Any other status stops here.',
  },
  {
    icon: MailSearch,
    kicker: 'Who',
    title: 'Outgoing or direct',
    detail: 'Outgoing uses the purchase order email, or the Distributor Email when no distributor partner is picked. Direct uses the client emails.',
  },
  {
    icon: FileDown,
    kicker: 'File',
    title: 'Purchase order',
    detail: 'Attaches the purchase order from the order.',
  },
  {
    icon: Mail,
    kicker: 'Send',
    title: 'Receipt email',
    detail: 'Tells the distributor the purchase order was received.',
  },
]

const invoiceSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Order is set to Create Invoice',
    detail: 'Starts when an account manager sets Client Status to Create Invoice.',
  },
  {
    icon: Square,
    kicker: 'Order',
    title: 'Read the order',
    detail: 'Opens the Distributor Partner, Client, Carrier, PO number, shipped date and subitems.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Create Invoice',
    detail: 'Continues only for Create Invoice, with a Distributor Partner and no invoice number yet.',
    stop: 'Another status, or an order already invoiced, stops here.',
  },
  {
    icon: Search,
    kicker: 'QuickBooks',
    title: 'Find customer and items',
    detail: 'Matches the distributor’s Legal Name to a customer, and each subitem to a product.',
    stop: 'No match, or several, stops here.',
  },
  {
    icon: Receipt,
    kicker: 'QuickBooks',
    title: 'Create the invoice',
    detail: 'Numbers it from the Invoice Counter and makes it in QuickBooks. Practice only shows it.',
  },
  {
    icon: FilePlus2,
    kicker: 'Monday',
    title: 'Update Monday',
    detail: 'Invoice Number on the order, counter +1, A/R Follow-Ups row with the PDF, then Invoice Sent.',
  },
]

// A/R follow-up email: Make.com "6 Accounts Receivable Followup NEW".
const arSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Row set to Send Followup',
    detail: 'Starts when a row on A/R Follow-Ups changes; only Send Followup rows go on.',
  },
  {
    icon: Square,
    kicker: 'Row',
    title: 'Read the A/R row',
    detail: 'Opens the invoice number, PO number, client, due date, invoice file and distributor emails.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Send Followup, not Paid',
    detail: 'Continues only when Send Followup is set, the invoice is not Paid, and there is an Invoice File.',
    stop: 'Paid, another Send Followup value, or no file stops here.',
  },
  {
    icon: MailSearch,
    kicker: 'Who',
    title: 'Distributor emails',
    detail: 'The first address in Accounting Email and in Escalation Contact.',
    stop: 'No address stops here.',
  },
  {
    icon: Receipt,
    kicker: 'Which',
    title: 'Invoice or reminder',
    detail: 'Before the Due Date: the invoice. From the Due Date on: the past-due reminder.',
    stop: 'No Due Date stops here.',
  },
  {
    icon: Mail,
    kicker: 'Send',
    title: 'Email the invoice',
    detail: 'From accounting@helmsmanimports.com, with the Invoice File attached.',
  },
  {
    icon: FilePlus2,
    kicker: 'Monday',
    title: 'No send necessary',
    detail: 'Sets Send Followup to No send necessary, so the row is emailed once. Practice leaves Monday as it is.',
  },
]

const steps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Start',
    title: 'Order is ready',
    detail: 'Starts when an order is marked for brand approval.',
  },
  {
    icon: Square,
    kicker: 'Order',
    title: 'Read the order',
    detail: 'Opens the order, the purchase order, and the email addresses.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Brand approval',
    detail: 'Continues only when the order is ready for brand approval.',
    stop: 'Any other status stops here.',
  },
  {
    icon: FileDown,
    kicker: 'File',
    title: 'Purchase order',
    detail: 'Collects each purchase order file. One email is sent for each file.',
  },
  {
    icon: MailSearch,
    kicker: 'Email',
    title: 'Who receives it',
    detail: 'Uses the client email addresses on the order.',
  },
  {
    icon: Mail,
    kicker: 'Send',
    title: 'Send the email',
    detail: 'Emails the purchase order and asks the client to approve it.',
  },
]

export const FLOW_STEP_COUNT = steps.length

const inventorySteps: Step[] = [
  {
    icon: Filter,
    kicker: 'File',
    title: 'Newest file',
    detail: 'Opens the latest 7D inventory file.',
  },
  {
    icon: Square,
    kicker: 'Catalog',
    title: 'New products',
    detail: 'Adds any product that is not in the catalog yet.',
  },
  {
    icon: FileDown,
    kicker: 'Quantities',
    title: 'Read quantities',
    detail: 'Reads how many cases are available.',
  },
  {
    icon: Check,
    kicker: 'Save',
    title: 'Update inventory',
    detail: 'Saves the new quantities and dates.',
  },
]

export const INVENTORY_FLOW_STEP_COUNT = inventorySteps.length

const warehouseSteps: Step[] = [
  {
    icon: Filter,
    kicker: 'File',
    title: 'Newest file',
    detail: 'Opens the latest inventory file for this warehouse.',
  },
  {
    icon: FileDown,
    kicker: 'Quantities',
    title: 'Read quantities',
    detail: 'Adds up available, allocated, and in bond for each code.',
  },
  {
    icon: Square,
    kicker: 'Changes',
    title: 'What changed',
    detail: 'Keeps only the codes whose quantity or date is different.',
  },
  {
    icon: Check,
    kicker: 'Save',
    title: 'Update inventory',
    detail: 'Saves those quantities for this warehouse.',
  },
]

const popSteps: Step[] = [
  {
    icon: Filter,
    kicker: 'Files',
    title: 'Warehouse files',
    detail: 'Opens the newest 7D, Hanover, FDL and Network Logistics files, one at a time.',
  },
  {
    icon: FileDown,
    kicker: 'Quantities',
    title: 'Read quantities',
    detail: "Reads each code's quantity in the warehouse's own unit.",
  },
  {
    icon: Square,
    kicker: 'Changes',
    title: 'What changed',
    detail: "Matches each POP row's code in its own warehouse's file and keeps the ones that differ.",
  },
  {
    icon: Check,
    kicker: 'Save',
    title: 'Update Available',
    detail: 'Saves Available on the POP board. Rows are never added or renamed.',
  },
]

// PO sync: keeps the Helmsman orders table in step with the Outgoing Orders board.
const poSyncSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Trigger',
    title: 'Order changed on Monday',
    detail: 'Client Status changed, moved to another group, or created, archived, deleted or restored. Run and the daily check take every order.',
  },
  {
    icon: Search,
    kicker: 'Monday',
    title: 'Read the order',
    detail: 'Reads its Client Status, group and board as they are now.',
  },
  {
    icon: Database,
    kicker: 'Save',
    title: 'Update the orders table',
    detail: 'Saves status and group on its orders row, or marks it deleted. Live saves production, then staging. Test saves staging only.',
  },
]

// Order lines check: finds order lines the reports miss or count twice, and fixes them.
const orderHealthSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Trigger',
    title: 'Every day',
    detail: 'Runs at 7:30 AM ET, and when you press Run.',
  },
  {
    icon: Search,
    kicker: 'Check',
    title: 'Find lost and doubled lines',
    detail: 'Lines whose order is gone or deleted, two lines for one Monday subitem, and orders with no lines. Monday says which order each line belongs to now.',
  },
  {
    icon: Database,
    kicker: 'Fix',
    title: 'Fix the lines, flag the rest',
    detail: 'Moves a lost line to its re-created order, and marks deleted a line gone from Monday or an exact copy. Live fixes production, then staging. Test fixes staging only.',
  },
]

// Numbers check: recounts the app's numbers on its own and flags what's off.
const numbersCheckSteps: Step[] = [
  {
    icon: Webhook,
    kicker: 'Trigger',
    title: 'Every day',
    detail: 'Runs at 8:00 AM ET, after the Order lines check, and when you press Run.',
  },
  {
    icon: Search,
    kicker: 'Recount',
    title: 'Recount every order from Monday',
    detail: 'Reads each shipped order since January 1 last year from Outgoing Orders and compares its cases and dollars with the database. Live checks production, then staging. Test checks staging only.',
  },
  {
    icon: Filter,
    kicker: 'Check',
    title: 'Flag what looks wrong',
    detail: 'Orders that differ from Monday, lines with no product, a product on two records, MOS over 24 with recent orders, and brands down 70% against last year.',
  },
  {
    icon: Sparkles,
    kicker: 'AI',
    title: 'Group and explain the new flags',
    detail: 'The AI groups flags that share a cause, ranks them by dollars and writes the likely cause and a fix.',
  },
  {
    icon: Mail,
    kicker: 'Email',
    title: 'Email the new flags',
    detail: 'One email, split into production and staging, to viacheslav and anyone added here.',
  },
]

function stepState(index: number, progress: FlowProgress | null) {
  if (!progress) return 'idle' as const
  if (progress.waiting && index === progress.current) return 'ready' as const
  if (progress.stopped && index === progress.current) return 'stopped' as const
  if (progress.stopped && index > progress.current) return 'idle' as const
  if (index < progress.current) return 'done' as const
  if (index === progress.current) return 'active' as const
  return 'idle' as const
}

interface Props {
  variant?: 'brand' | 'received' | 'pickup' | 'invoice' | 'ar' | 'inbound' | 'inbox' | 'inventory' | 'warehouse' | 'pop' | 'posync' | 'orderhealth' | 'numberscheck'
  progress?: FlowProgress | null
  execution?: Execution | null
  mailMode?: 'log' | 'ses' | null
  boardName?: string
  boardId?: string
  selected: number | null
  onSelect: (index: number | null) => void
  recipients?: EmailRecipients
  onSaveRecipients?: (next: EmailRecipients) => Promise<void>
  /** Accounts chosen on the Send email and QuickBooks steps, from those connected in Settings. */
  accounts?: ScenarioAccounts
  onSaveAccount?: (kind: 'gmail' | 'quickbooks', value: string) => Promise<void>
  /** Who always gets the email, shown next to the added addresses (Numbers check). */
  alwaysTo?: string[]
  /** The page's mode. The practice list only matters, and only shows, in practice. */
  mode?: 'test' | 'production'
  /** Shown under the steps, for example the sample file to compare with the result. */
  preview?: ReactNode
}

export function FlowView({
  variant = 'brand',
  progress = null,
  execution = null,
  mailMode = null,
  boardName = 'Outgoing Orders :: share',
  boardId = '3633344780',
  selected,
  onSelect,
  recipients,
  onSaveRecipients,
  accounts,
  onSaveAccount,
  alwaysTo,
  mode = 'production',
  preview,
}: Props) {
  const inboxTest = variant === 'inbox' && mode === 'test'
  const activeSteps =
    variant === 'inventory'
      ? inventorySteps
      : variant === 'warehouse'
        ? warehouseSteps
        : variant === 'pop'
          ? popSteps
          : variant === 'posync'
          ? poSyncSteps
          : variant === 'orderhealth'
          ? orderHealthSteps
          : variant === 'numberscheck'
          ? numbersCheckSteps
          : variant === 'received'
          ? receivedSteps
          : variant === 'pickup'
            ? pickupSteps
            : variant === 'invoice'
            ? invoiceSteps
            : variant === 'ar'
            ? arSteps
            : variant === 'inbound'
              ? inboundSteps
              : variant === 'inbox'
                ? inboxTest
                  ? inboxTestSteps
                  : inboxSteps
                : steps
  const live = variant === 'inventory' || variant === 'warehouse' || variant === 'pop'
  const detail =
    selected == null
      ? null
      : hideUnrun(
          variant === 'inventory'
            ? inventoryNodeDetail(selected, execution ?? null)
            : variant === 'warehouse'
              ? warehouseNodeDetail(selected, execution ?? null)
              : variant === 'pop'
                ? popNodeDetail(selected, execution ?? null)
                : variant === 'posync'
                ? poSyncNodeDetail(selected, execution ?? null)
                : variant === 'orderhealth'
                ? orderHealthNodeDetail(selected, execution ?? null)
                : variant === 'numberscheck'
                ? numbersCheckNodeDetail(selected, execution ?? null)
                : variant === 'received'
                ? poReceivedNodeDetail(selected, execution ?? null, mailMode, boardName, boardId)
                : variant === 'pickup'
                  ? pickupNodeDetail(selected, execution ?? null, mailMode, boardName, boardId)
                  : variant === 'invoice'
                  ? invoiceNodeDetail(selected, execution ?? null, boardName, boardId)
                  : variant === 'ar'
                  ? arNodeDetail(selected, execution ?? null, mailMode, boardName, boardId)
                  : variant === 'inbound'
                    ? inboundNodeDetail(selected, execution ?? null, mailMode, boardName, boardId)
                  : inboxTest
                    ? inboxNodeDetail(selected, execution ?? null, boardName, boardId, true)
                  : variant === 'inbox'
                    ? inboxNodeDetail(selected, execution ?? null, boardName, boardId)
                  : nodeDetail(selected, execution ?? null, mailMode, boardName, boardId),
          stepState(selected, progress),
          live,
        )
  const selectedTitle = selected == null ? '' : activeSteps[selected]?.title
  const selectedKicker = selected == null ? '' : activeSteps[selected]?.kicker
  const accountKind = selectedKicker === 'Send' ? 'gmail' : selectedKicker === 'QuickBooks' ? 'quickbooks' : null
  const picker =
    accountKind && accounts && onSaveAccount ? (
      <AccountPicker kind={accountKind} accounts={accounts} onSave={onSaveAccount} />
    ) : undefined

  return (
    <div className="flex min-h-[440px] flex-col gap-3 xl:flex-row">
    <section
      aria-label={
        variant === 'inventory'
          ? '7D inventory steps'
          : variant === 'warehouse'
            ? 'Warehouse inventory steps'
            : variant === 'pop'
              ? 'POP and packaging inventory steps'
              : variant === 'posync'
              ? 'PO sync steps'
              : variant === 'orderhealth'
              ? 'Order lines check steps'
              : variant === 'received'
              ? 'PO received steps'
              : variant === 'pickup'
                ? 'Ready for pick up steps'
                : variant === 'invoice'
                ? 'Create QuickBooks invoice steps'
                : variant === 'ar'
                ? 'A/R follow-up email steps'
                : variant === 'inbound'
                  ? 'Inbound complete steps'
                  : variant === 'inbox'
                    ? 'New order from email steps'
                    : 'Brand approval steps'
      }
      className="relative min-h-[440px] min-w-0 flex-1 overflow-auto rounded-2xl border border-helm-100 bg-white"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(#d9ebe9 1.1px, transparent 1.1px)',
          backgroundSize: '18px 18px',
        }}
      />
      <div className="relative flex min-w-max items-start px-5 pb-8 pt-6">
        {activeSteps.map((step, index) => {
          const state = stepState(index, progress)
          return (
            <div key={step.title} className="flex items-start">
              <div className={cn('flex w-56 flex-col items-center', state === 'idle' && progress && 'opacity-45')}>
                <button
                  type="button"
                  aria-pressed={selected === index}
                  onClick={() => onSelect(index)}
                  className={cn(
                    'w-full rounded-2xl border bg-white p-3 text-left shadow-node',
                    selected === index && 'ring-2 ring-helm-700',
                    state === 'active' && 'border-helm-500',
                    state === 'done' && 'border-helm-300',
                    state === 'stopped' && 'border-amber-400',
                    state === 'ready' && 'border-dashed border-helm-500',
                    state === 'idle' && 'border-helm-100',
                  )}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-lg',
                        state === 'done' ? 'bg-helm-600 text-white' : 'bg-helm-50 text-helm-600',
                        state === 'active' && 'animate-pulse',
                      )}
                    >
                      {state === 'done' ? <Check className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-helm-300">
                      {state === 'active'
                        ? execution?.status === 'listening'
                          ? 'Listening'
                          : 'Running'
                        : state === 'ready'
                          ? 'Your turn'
                          : step.kicker}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-semibold text-helm-700">{step.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-helm-400">{step.detail}</p>
                  {live && progress && (
                    <p
                      className={cn(
                        'mt-2 text-xs font-medium',
                        state === 'stopped' ? 'text-red-700' : 'text-helm-600',
                      )}
                    >
                      {state === 'done'
                        ? 'Done'
                        : state === 'stopped'
                          ? friendlyText(execution?.summary || 'Stopped')
                          : state === 'active'
                            ? friendlyText(execution?.summary || 'Working.')
                            : 'Waiting'}
                    </p>
                  )}
                </button>
                {step.stop && (
                  <>
                    <span className={cn('h-6 w-px', state === 'stopped' ? 'bg-amber-400' : 'bg-helm-200')} />
                    <p
                      className={cn(
                        'w-full rounded-xl border border-dashed px-3 py-2 text-center text-xs leading-relaxed',
                        state === 'stopped'
                          ? 'border-amber-400 bg-amber-50 text-amber-800'
                          : 'border-helm-200 bg-canvas text-helm-500',
                      )}
                    >
                      {step.stop}
                    </p>
                  </>
                )}
              </div>
              {index < activeSteps.length - 1 && (
                <ArrowRight
                  className={cn(
                    'mx-2 mt-12 h-4 w-4 shrink-0',
                    progress && index < progress.current ? 'text-helm-500' : 'text-helm-300',
                  )}
                />
              )}
            </div>
          )
        })}
      </div>
      {preview && <div className="relative px-5 pb-5">{preview}</div>}
    </section>
    <NodeInspector
      title={selectedTitle}
      blurb={selected == null ? '' : activeSteps[selected]?.detail || ''}
      detail={detail}
      onClose={() => onSelect(null)}
      recipients={recipients}
      practiceMode={mode === 'test'}
      alwaysTo={alwaysTo}
      onSaveRecipients={onSaveRecipients}
      picker={picker}
    />
    </div>
  )
}

function hideUnrun(
  detail: ReturnType<typeof nodeDetail>,
  state: ReturnType<typeof stepState>,
  live = false,
) {
  if (state === 'done' || state === 'stopped' || state === 'ready' || (live && state === 'active')) return detail
  const waiting = [{ label: 'Value', value: 'This step has not finished yet.' }]
  return { ...detail, input: waiting, output: waiting, notice: null }
}

function NodeInspector({
  title,
  blurb,
  detail,
  onClose,
  recipients,
  practiceMode,
  alwaysTo,
  onSaveRecipients,
  picker,
}: {
  title: string
  blurb: string
  detail: ReturnType<typeof nodeDetail> | null
  onClose: () => void
  recipients?: EmailRecipients
  practiceMode: boolean
  alwaysTo?: string[]
  onSaveRecipients?: (next: EmailRecipients) => Promise<void>
  picker?: ReactNode
}) {
  return (
    <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-helm-100 bg-white xl:w-[520px]">
      {detail == null ? (
        <p className="px-5 py-8 text-sm leading-relaxed text-helm-400">Choose a step to see what it does.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 px-5 py-4">
            <div>
              <h3 className="font-display text-base font-semibold text-helm-700">{title}</h3>
              {blurb && <p className="mt-1 text-sm leading-relaxed text-helm-400">{blurb}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-helm-400 hover:bg-helm-50 hover:text-helm-600"
              aria-label="Close step details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-auto px-5 pb-5">
            {detail.notice && (
              <p
                className={cn(
                  'mb-4 rounded-xl px-3 py-2 text-sm leading-relaxed',
                  detail.notice.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800',
                )}
              >
                {friendlyText(detail.notice.text)}
              </p>
            )}
            {detail.about && detail.about.length > 0 && (
              <div className="mb-4 border-b border-helm-50 pb-4">
                <FieldList fields={detail.about} />
              </div>
            )}
            {picker && <div className="mb-4 border-b border-helm-50 pb-4">{picker}</div>}
            {detail.editRecipients && practiceMode && recipients && onSaveRecipients && (
              <div className="mb-4 border-b border-helm-50 pb-4">
                <RecipientsEditor recipients={recipients} onSave={onSaveRecipients} />
              </div>
            )}
            {detail.editExtra && recipients && onSaveRecipients && (
              <div className="mb-4 border-b border-helm-50 pb-4">
                <ExtraRecipientsEditor recipients={recipients} alwaysTo={alwaysTo ?? []} onSave={onSaveRecipients} />
              </div>
            )}
            <FieldList fields={detail.output} />
          </div>
        </div>
      )}
    </aside>
  )
}

function RowButton({ action }: { action: FlowRowAction }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  if (state === 'done') return <span className="text-helm-400">{action.done}</span>
  return (
    <button
      type="button"
      disabled={state === 'busy'}
      onClick={() => {
        setState('busy')
        markNumbersCheckExpected(action.key, action.expected)
          .then(() => setState('done'))
          .catch(() => setState('failed'))
      }}
      className="rounded-lg border border-helm-100 px-2 py-0.5 font-semibold text-helm-600 hover:bg-canvas disabled:opacity-50"
    >
      {state === 'failed' ? 'Try again' : action.label}
    </button>
  )
}

function FieldList({ fields }: { fields: FlowField[] }) {
  return (
    <dl className="space-y-3">
      {fields.map((field, index) => (
        <div key={`${field.label}-${index}`}>
          <dt className="text-[11px] font-semibold text-helm-400">{field.label}</dt>
          {field.table ? (
            field.table.rows.length ? (
              <dd className="mt-1 max-h-80 overflow-auto rounded-xl border border-helm-100">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  {field.table.widths && (
                    <colgroup>
                      {field.table.widths.map((width, column) => (
                        <col key={column} style={{ width }} />
                      ))}
                    </colgroup>
                  )}
                  <thead className="sticky top-0 bg-white">
                    <tr>
                      {field.table.headers.map((header) => (
                        <th key={header} className="border-b border-helm-100 px-2 py-1.5 font-semibold text-helm-400">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {field.table.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="odd:bg-canvas/50">
                        {row.map((cell, cellIndex) => {
                          const action = field.table?.actions?.[rowIndex]
                          const last = cellIndex === row.length - 1
                          return (
                            <td key={cellIndex} className="break-words px-2 py-1 align-top text-helm-700">
                              {action && last ? <RowButton action={action} /> : cell}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </dd>
            ) : (
              <dd className="mt-0.5 text-sm text-helm-400">None</dd>
            )
          ) : field.html ? (
            <dd
              className="mt-1 rounded-xl border border-helm-100 bg-canvas/60 px-3 py-2 text-sm leading-relaxed text-helm-700"
              dangerouslySetInnerHTML={{ __html: field.value }}
            />
          ) : (
            <dd className="mt-0.5 text-sm leading-relaxed text-helm-700">{field.value}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}
