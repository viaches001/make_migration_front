import { friendlyText } from '@/lib/format'
import type { Execution, NumbersCheckFlag, NumbersCheckGroup, NumbersCheckMonth, OrderHealthEntry, OrderSnapshot } from '@/types/automation'

export interface FlowProgress {
  current: number
  stopped?: boolean
  /** The current step waits for a button press, it is not running. */
  waiting?: boolean
}

const EMAIL_PATTERN = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/

export interface FlowField {
  label: string
  value: string
  html?: boolean
  /** `widths` are CSS widths per column; columns share the width equally without them. */
  table?: { headers: string[]; rows: string[][]; widths?: string[]; actions?: Array<FlowRowAction | null> }
}

/** A button at the end of a table row. */
export interface FlowRowAction {
  label: string
  done: string
  key: string
  expected: boolean
}

export interface FlowNotice {
  tone: 'error' | 'warning'
  text: string
}

export interface FlowNodeDetail {
  /** How the step works. Shown even before anything has run. */
  about?: FlowField[]
  /** Show the practice and extra recipient lists, which can be edited. */
  editRecipients?: boolean
  /** Show the live "Also send to" list, which can be edited (Numbers check email). */
  editExtra?: boolean
  settings: FlowField[]
  input: FlowField[]
  output: FlowField[]
  notice: FlowNotice | null
}

const EMPTY = 'Run this to see the result.'
const NOT_RUN = 'This step did not run.'

export function inboundFlowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped.')) return { current: 2, stopped: true }
  if (summary.includes('brand email')) return { current: 3, stopped: true }
  if (execution.status === 'error') return { current: 1, stopped: true }
  if (execution.status === 'incomplete') return { current: 3, stopped: true }
  return { current: 6 }
}

/**
 * New order from email, Live and Test alike: a new row in Submitted Queue (made by Monday's
 * Gmail automation), its email read, and the row filled in only when it is a purchase order.
 */
export function inboxFlowOutcome(execution: Pick<Execution, 'status' | 'summary' | 'order'>): FlowProgress {
  const summary = execution.summary ?? ''
  const stage = execution.order?.stage
  if (execution.status === 'listening') return { current: 0 }
  const writing = stage === 'links' || stage === 'fill' || stage === 'revise'
  if (execution.status === 'running' || execution.status === 'pending') return { current: writing ? 2 : 1 }
  if (execution.status === 'error') return { current: writing ? 2 : 1, stopped: true }
  if (summary.startsWith('Stopped.') || summary.startsWith('Skipped.')) return { current: 1, stopped: true }
  return { current: 3 }
}

export function pickupFlowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped.')) return { current: 2, stopped: true }
  if (summary.includes('Outgoing or Direct')) return { current: 3, stopped: true }
  if (
    summary.includes('purchase order email') ||
    summary.includes('client sales email') ||
    summary.includes('client order email')
  ) {
    return { current: 3, stopped: true }
  }
  if (
    summary.includes('PO number') ||
    summary.includes('bill of lading') ||
    summary.includes('warehouse') ||
    summary.includes('pick up address') ||
    summary.includes('pick up instructions') ||
    summary.includes('licensee account')
  ) {
    return { current: 4, stopped: true }
  }
  if (execution.status === 'error') return { current: 1, stopped: true }
  if (execution.status === 'incomplete') return { current: 4, stopped: true }
  return { current: 6 }
}

export function poReceivedFlowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped.')) return { current: 2, stopped: true }
  if (summary.includes('Outgoing or Direct')) return { current: 3, stopped: true }
  if (summary.includes('purchase order file')) return { current: 4, stopped: true }
  if (summary.includes('no email address')) return { current: 5, stopped: true }
  if (execution.status === 'error') return { current: 1, stopped: true }
  if (execution.status === 'incomplete') return { current: 4, stopped: true }
  return { current: 6 }
}

export function flowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped:') || summary.startsWith('Stopped.')) return { current: 2, stopped: true }
  if (execution.status === 'incomplete' && /PO File|purchase order file/i.test(summary)) {
    return { current: 3, stopped: true }
  }
  if (execution.status === 'incomplete') return { current: 4, stopped: true }
  if (execution.status === 'error') return { current: 1, stopped: true }
  return { current: 6 }
}

function firstEmail(raw?: string) {
  const text = (raw ?? '').trim().toLowerCase()
  const match = EMAIL_PATTERN.exec(text)
  return match?.[1] ?? ''
}

function receivedRecipients(order?: OrderSnapshot) {
  if ((order?.orderType || '') === 'Outgoing') {
    // No Distributor Partner (so no Purchase Order Email): the order's Distributor Email is used.
    const email = firstEmail(order?.purchaseEmail) || firstEmail(order?.distributorEmail)
    return email ? [email] : []
  }
  if ((order?.orderType || '') === 'Direct') return recipients(order)
  return []
}

function recipients(order?: OrderSnapshot) {
  const found: string[] = []
  for (const raw of [order?.salesEmail, order?.orderEmail]) {
    const email = firstEmail(raw)
    if (email && !found.includes(email)) found.push(email)
  }
  return found
}

/** Everything read from the PO file, with the order lines as a table. */
const DOCUMENT_NAMES: Record<string, string> = {
  purchase_order: 'Purchase order',
  revised_purchase_order: 'Revised purchase order',
  order_change: 'Order change',
  invoice: 'Invoice',
  bill_of_lading: 'Bill of lading',
  shipping_notice: 'Shipping notice',
  other: 'Not an order',
}

/** What the AI says the email is: 'Invoice (invoice 4471 from Wesh Wines)'. */
function documentText(order?: OrderSnapshot) {
  const name = DOCUMENT_NAMES[order?.documentType ?? ''] ?? ''
  if (!name) return 'Not judged (the email was not read)'
  return order?.documentReason ? `${name} (${order.documentReason})` : name
}

function orderDetailFields(order?: OrderSnapshot): FlowField[] {
  const lines = order?.orderLines ?? []
  const quantity = (line: NonNullable<OrderSnapshot['orderLines']>[number]) =>
    [line.quantity, line.unit].filter(Boolean).join(' ')
  return [
    { label: 'Document', value: documentText(order) },
    { label: 'PO date', value: order?.poDate || '—' },
    { label: 'Customer', value: order?.customer || '—' },
    { label: 'Ship to', value: order?.shipTo || '—' },
    { label: 'Delivery date', value: order?.deliveryDate || '—' },
    { label: 'Order', value: order?.orderSummary || '—' },
    {
      label: `Order lines (${lines.length})`,
      value: '',
      table: {
        headers: ['Product', 'Code', 'Qty', 'Unit price', 'Amount'],
        widths: ['38%', '19%', '13%', '15%', '15%'],
        rows: lines.map((line) => [
          line.product || '—',
          line.code || '—',
          quantity(line) || '—',
          line.unitPrice || '—',
          line.amount || '—',
        ]),
      },
    },
    { label: 'Total', value: orderTotal(order) },
  ]
}

/** The columns and subitems a Test run filled in when it was added to Monday by hand. */
function mondayMatchFields(order?: OrderSnapshot): FlowField[] {
  const match = order?.mondayMatch
  if (!match) return []
  const lines = match.lines ?? []
  const forReal = (name?: string) => (name ? ` (the order is for ${name})` : '')
  return [
    match.test
      ? { label: 'Client', value: `${match.client || 'TEST client not found'}${forReal(match.readClient)}` }
      : { label: 'Client', value: match.client || 'Not found' },
    match.test
      ? { label: 'Brand', value: `${match.brand || 'No TEST brand on the Brands board'}${forReal(match.readBrand)}` }
      : { label: 'Brand', value: match.brand || 'Not found' },
    { label: 'Distributor Partner', value: match.distributor || 'Not found' },
    { label: 'Carrier', value: match.carrier || (order?.carrier ? `${order.carrier} (not on the Carriers board)` : 'Not on the PO') },
    ...(match.needsReview
      ? [{ label: 'SKU Match', value: `${match.needsReview} line${match.needsReview === 1 ? '' : 's'} set to Needs Review; the client's AM was notified` }]
      : []),
    { label: 'State', value: match.state || 'Not found' },
    { label: 'Order Date', value: prettyDate(match.orderDate) || '—' },
    { label: 'Order', value: match.orderType || '—' },
    {
      label: `Subitems (${lines.length})`,
      value: '',
      table: {
        headers: ['Product', 'Item on Monday', 'Cases', 'Case price'],
        widths: ['32%', '40%', '12%', '16%'],
        rows: lines.map((line) => [
          line.product || '—',
          line.item ? `${line.item}${line.code ? ` (${line.code})` : ''}` : 'Left blank for the AM to link',
          line.cases ? `${line.cases}${line.readAs === 'bottles' ? ' (from bottles)' : ''}` : '—',
          line.casePrice || '—',
        ]),
      },
    },
  ]
}

function orderTotal(order?: OrderSnapshot) {
  const total = order?.orderTotal ?? ''
  if (!total) return '—'
  // "10,560.00" reads better as "10,560.00 USD"; "$1,287.00" already says it.
  return order?.currency && /^[\d.,\s]+$/.test(total) ? `${total} ${order.currency}` : total
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}

/** The order's row on Monday: its name, and a link to open it when the address is known. */
function mondayRowFields(order?: OrderSnapshot): FlowField[] {
  if (!order?.pulseId) return [{ label: 'Monday item', value: '—' }]
  const name = order.mondayItemName || order.name || order.pulseId
  return [
    { label: 'Monday item', value: name },
    { label: 'Item ID', value: order.pulseId },
    { label: 'Status', value: 'Working on it' },
    ...(order.mondayUrl
      ? [
          {
            label: 'Open',
            value: `<a href="${escapeHtml(order.mondayUrl)}" target="_blank" rel="noreferrer" class="font-medium text-helm-600 underline">Open on Monday</a>`,
            html: true,
          },
        ]
      : []),
  ]
}

function fileNames(order?: OrderSnapshot) {
  const names = (order?.files ?? []).map((file) => file.fileName).filter(Boolean) as string[]
  return names.length > 0 ? names.join(', ') : 'No file'
}

/**
 * The "Send the email" result: where it really went, and on a practice run where it would go in Live.
 * `liveTo` is the run's own recipients, shown when nothing was sent yet.
 */
function sentEmailResult(
  execution: Execution | null,
  ran: boolean,
  mailMode: 'log' | 'ses' | null,
  liveTo: string[],
  attachmentFallback = '',
) {
  const emails = execution?.emails ?? []
  const sent = emails[0]
  const logged = sent?.delivery === 'logged' || (ran && mailMode === 'log' && !sent)
  const delivered = (sent?.to ?? []).filter(Boolean)
  const meantFor = (sent?.redirectedFrom ?? []).filter(Boolean)
  const attached = emails.map((email) => email.fileName).filter(Boolean).join(', ') || attachmentFallback
  const to = delivered.join(', ') || liveTo.join(', ')
  const result: FlowField[] = [{ label: logged ? 'Would go to' : 'Sent to', value: to || 'No address' }]
  if (meantFor.length) {
    result.push({ label: 'Practice run. In Live it goes to', value: meantFor.join(', ') })
  }
  result.push({ label: 'Subject', value: sent?.subject || '—' })
  if (emails.length > 1) result.push({ label: 'Emails', value: String(emails.length) })
  result.push(
    { label: 'Attachment', value: attached || 'None' },
    { label: 'Result', value: logged ? 'Prepared. Nothing was sent.' : friendlyText(execution?.summary ?? '') || 'Sent' },
  )
  return { result, to }
}

function mondayBoard(boardName: string, boardId: string): FlowField[] {
  return [
    { label: 'Monday board', value: boardName },
    { label: 'Board ID', value: boardId },
  ]
}

function reached(index: number, execution: Execution) {
  if (execution.status === 'listening') return index === 0
  const outcome = flowOutcome(execution)
  if (!outcome.stopped) return true
  return index <= outcome.current
}

export function nodeDetail(
  index: number,
  execution: Execution | null,
  mailMode: 'log' | 'ses' | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const ran = execution ? reached(index, execution) : false
  const stoppedHere = Boolean(execution && flowOutcome(execution).stopped && flowOutcome(execution).current === index)
  const summary = execution?.summary ?? execution?.errorSummary ?? ''

  if (index === 0) {
    const waiting = execution?.status === 'listening'
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Webhook', value: "My Monday Board's Column Values webhook" },
        { label: 'Watched column', value: 'Client Status' },
      ],
      input: waiting
        ? [{ label: 'Source', value: 'Waiting for Monday' }]
        : execution
          ? [{ label: 'Source', value: order?.source || 'monday' }]
          : [{ label: 'Value', value: EMPTY }],
      output: waiting
        ? [{ label: 'Order', value: 'No order set to Brand Approval yet' }]
        : !execution
          ? [{ label: 'Value', value: EMPTY }]
          : ran
            ? [{ label: 'Order', value: order?.name || 'An order changed' }]
            : [{ label: 'Value', value: NOT_RUN }],
      notice: null,
    }
  }

  if (index === 1) {
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Item ID', value: 'Pulse ID from the webhook' },
        { label: 'Show parent item', value: 'Yes' },
        { label: 'Show subitems', value: 'Yes' },
      ],
      input: execution
        ? [{ label: 'Pulse ID', value: order?.pulseId || '—' }]
        : [{ label: 'Value', value: EMPTY }],
      output:
        !execution
          ? [{ label: 'Value', value: EMPTY }]
          : !ran
            ? [{ label: 'Value', value: NOT_RUN }]
            : [
                { label: 'Name', value: order?.name || '—' },
                { label: 'Client Status', value: order?.clientStatus || '—' },
                { label: 'PO Number', value: order?.poNumber || '—' },
                { label: 'Client Sales Email', value: order?.salesEmail || '—' },
                { label: 'Client Order email', value: order?.orderEmail || '—' },
                { label: 'PO File', value: fileNames(order) },
              ],
      notice: stoppedHere ? { tone: 'error', text: summary || 'The order could not be opened.' } : null,
    }
  }

  if (index === 2) {
    const status = order?.clientStatus || '—'
    const passed = status === 'Brand Approval'
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Column', value: 'Client Status' },
        { label: 'Condition', value: 'Text equals' },
        { label: 'Value', value: 'Brand Approval' },
      ],
      input: execution ? [{ label: 'Client Status', value: status }] : [{ label: 'Value', value: EMPTY }],
      output: !execution
        ? [{ label: 'Value', value: EMPTY }]
        : !ran
          ? [{ label: 'Value', value: NOT_RUN }]
          : [{ label: 'Passed', value: passed ? 'Yes' : 'No' }],
      notice: stoppedHere ? { tone: 'warning', text: summary || 'Client Status is not Brand Approval.' } : null,
    }
  }

  if (index === 3) {
    const files = order?.files ?? []
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Column', value: 'PO File' },
        { label: 'Bundles', value: 'One email for each file. With no file, one email without an attachment.' },
      ],
      input: execution
        ? [{ label: 'Files', value: files.length ? fileNames(order) : 'No file' }]
        : [{ label: 'Value', value: EMPTY }],
      output: !execution
        ? [{ label: 'Value', value: EMPTY }]
        : !ran
          ? [{ label: 'Value', value: NOT_RUN }]
          : files.length
            ? files.map((file) => ({ label: 'Attachment', value: file.fileName || 'po-file' }))
            : [{ label: 'Attachment', value: 'No file' }],
      notice: stoppedHere
        ? { tone: 'warning', text: summary || 'This order has no purchase order file.' }
        : ran && files.length === 0
          ? { tone: 'warning', text: 'This order has no PO file. The email is sent without an attachment.' }
          : null,
    }
  }

  if (index === 4) {
    const found = recipients(order)
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Client Sales Email', value: 'Column lookup, first address' },
        { label: 'Client Order email', value: 'Column mirror3, first address' },
        { label: 'Transform', value: 'Trim, lowercase, then the first email' },
      ],
      input: execution
        ? [
            { label: 'Client Sales Email', value: order?.salesEmail || '—' },
            { label: 'Client Order email', value: order?.orderEmail || '—' },
          ]
        : [{ label: 'Value', value: EMPTY }],
      output: !execution
        ? [{ label: 'Value', value: EMPTY }]
        : !ran
          ? [{ label: 'Value', value: NOT_RUN }]
          : [{ label: 'Recipients', value: found.length ? found.join(', ') : 'No address' }],
      notice:
        stoppedHere || (ran && found.length === 0)
          ? { tone: 'warning', text: summary || 'This order has no email address.' }
          : null,
    }
  }

  const email = execution?.emails?.[0]
  const logged = email?.delivery === 'logged' || (ran && mailMode === 'log' && !email)
  const { result, to } = sentEmailResult(execution, ran, mailMode, recipients(order), fileNames(order))
  return {
    about: [
      {
        label: 'Sends to',
        value:
          'The order’s Client Sales Email and Client Order email. One email per purchase order file, with that file attached. With no file, one email without an attachment.',
      },
    ],
    editRecipients: true,
    settings: [
      { label: 'To', value: 'Addresses from the previous step' },
      { label: 'Subject', value: 'Brand Approval for PO {{PO Number}}' },
      {
        label: 'Body',
        value: 'Dear Helmsman Client, Please see PO below attached for approval. Regards, Helmsman Orders',
      },
      { label: 'Attachment', value: 'PO file from the download step' },
    ],
    input: execution
      ? [
          { label: 'To', value: to || '—' },
          { label: 'Subject', value: email?.subject || `Brand Approval for PO ${order?.poNumber || ''}` },
          { label: 'Attachment', value: email?.fileName || fileNames(order) },
        ]
      : [{ label: 'Value', value: EMPTY }],
    output: !execution
      ? [{ label: 'Value', value: EMPTY }]
      : !ran
        ? [{ label: 'Value', value: NOT_RUN }]
        : [
            ...result,
            {
              label: 'Message',
              value: email?.html || 'Dear Helmsman Client,<br><br>Please see PO below attached for approval.',
              html: true,
            },
          ],
    notice:
      ran && execution?.mode === 'test' && email?.delivery === 'sent'
        ? { tone: 'warning', text: 'Practice run. Sent only to the practice address.' }
        : ran && execution?.mode === 'test'
          ? { tone: 'warning', text: 'Practice run. The email was not sent.' }
        : ran && logged
          ? { tone: 'warning', text: 'The email was prepared here and was not sent.' }
            : stoppedHere
              ? { tone: 'error', text: summary || 'The email was not sent.' }
              : null,
  }
}

export function inventoryFlowOutcome(execution: Pick<Execution, 'status' | 'inventory'>): FlowProgress {
  const step = execution.inventory?.flowStep ?? 0
  if (execution.status === 'running' || execution.status === 'pending') return { current: step }
  if (execution.status === 'error' || execution.status === 'incomplete') return { current: step, stopped: true }
  return { current: 4 }
}

/** PO sync: 0 Monday, 1 read the orders, 2 save. */
export function poSyncFlowOutcome(execution: Pick<Execution, 'status' | 'summary' | 'sync'>): FlowProgress {
  if (execution.status === 'running' || execution.status === 'pending') return { current: 1 }
  if (execution.status === 'error') return { current: execution.sync ? 2 : 1, stopped: true }
  return { current: 3 }
}

function syncAction(action: string) {
  if (action === 'update') return 'Updated'
  if (action === 'added') return 'Added'
  if (action === 'add') return 'Would add'
  if (action === 'restored') return 'Restored'
  return action.charAt(0).toUpperCase() + action.slice(1)
}

export function poSyncNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.sync
  const finished = execution?.status === 'success' || execution?.status === 'warning'
  const status = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const trigger = !execution
    ? EMPTY
    : run?.wholeBoard
      ? execution.order?.source === 'schedule'
        ? 'Daily check of the whole board'
        : 'Run: every order on the board'
      : `Monday event${run?.event ? ` (${run.event})` : ''}`
  const items = (run?.items ?? []).map((item) => [
    item.id,
    item.name || '',
    item.state || '',
    item.group || '',
    item.status || '',
  ])
  const checked = Object.entries(run?.checked ?? {}).map(([name, count]) => [name, String(count)])
  const changes = (run?.changes ?? []).map((change) => [
    change.database,
    change.name || change.mondayId,
    syncAction(change.action),
    [change.statusBefore, change.groupBefore].filter(Boolean).join(' · ') || '—',
    [change.status, change.group].filter(Boolean).join(' · ') || '—',
  ])
  const more = (run?.changeCount ?? 0) > changes.length ? ` (first ${changes.length} of ${run?.changeCount})` : ''
  const steps: FlowNodeDetail[] = [
    {
      settings: [],
      input: status,
      output: [{ label: 'Started by', value: trigger }],
      notice: null,
    },
    {
      settings: [],
      input: status,
      output: run?.wholeBoard
        ? [{ label: 'Orders on the board', value: run.boardOrders != null ? String(run.boardOrders) : EMPTY }]
        : items.length
          ? [tableField('Order on Monday', ['Item', 'Name', 'State', 'Group', 'Client Status'], items)]
          : [{ label: 'Order on Monday', value: execution ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: status,
      output: [
        ...(checked.length ? [tableField('Rows checked', ['Database', 'Rows'], checked)] : []),
        changes.length
          ? tableField(`Rows changed${more}`, ['Database', 'Order', 'Change', 'Was', 'Now'], changes)
          : { label: 'Rows changed', value: finished ? 'Nothing needed a change' : EMPTY },
        ...((run?.problems ?? []).length
          ? [{ label: 'Not saved', value: (run?.problems ?? []).join('; ') }]
          : []),
      ],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: status, output: status, notice: null }
  if (execution?.status === 'error' && index === poSyncFlowOutcome(execution).current) {
    chosen.notice = { tone: 'error', text: friendlyText(execution.summary || 'The sync stopped.') }
  } else if (execution?.status === 'warning' && index === 2) {
    chosen.notice = { tone: 'warning', text: friendlyText(execution.summary || '') }
  }
  return chosen
}

/** Order lines check: 0 schedule, 1 check the databases, 2 fix and flag. */
export function orderHealthFlowOutcome(execution: Pick<Execution, 'status' | 'summary' | 'sync'>): FlowProgress {
  if (execution.status === 'running' || execution.status === 'pending') return { current: 1 }
  if (execution.status === 'error') return { current: execution.sync ? 2 : 1, stopped: true }
  return { current: 3 }
}

const HEALTH_ACTIONS: Record<string, string> = { move: 'Moved', remove: 'Marked deleted', flag: 'To review' }

function healthOrder(entry: OrderHealthEntry) {
  const from = entry.orderFromName || (entry.orderFrom != null ? `#${entry.orderFrom}` : '—')
  if (entry.orderTo == null) return from
  return `${from} → ${entry.orderToName || `#${entry.orderTo}`}`
}

function healthRows(entries: OrderHealthEntry[]) {
  return entries.map((entry) => [
    entry.database || '',
    HEALTH_ACTIONS[entry.action] || entry.action,
    healthOrder(entry),
    entry.product || '—',
    entry.cases ? String(entry.cases) : '—',
    friendlyText(entry.why || ''),
  ])
}

export function orderHealthNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.sync
  const finished = execution?.status === 'success' || execution?.status === 'warning'
  const status = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const trigger = !execution ? EMPTY : execution.order?.source === 'schedule' ? 'Daily check' : 'Run'
  const checked = Object.entries(run?.checked ?? {}).map(([name, counts]) => {
    const c = (typeof counts === 'object' ? counts : {}) as Record<string, number>
    return [name, String(c.strayLines ?? 0), String(c.copies ?? 0), String(c.ordersWithoutLines ?? 0)]
  })
  const changes = (run?.changes ?? []) as unknown as OrderHealthEntry[]
  const flags = run?.flags ?? []
  const headers = ['Database', 'Change', 'Order', 'Product', 'Cases', 'Why']
  const moreChanges = (run?.changeCount ?? 0) > changes.length ? ` (first ${changes.length} of ${run?.changeCount})` : ''
  const moreFlags = (run?.flagCount ?? 0) > flags.length ? ` (first ${flags.length} of ${run?.flagCount})` : ''
  const steps: FlowNodeDetail[] = [
    { settings: [], input: status, output: [{ label: 'Started by', value: trigger }], notice: null },
    {
      settings: [],
      input: status,
      output: checked.length
        ? [tableField('Found', ['Database', 'Lines without a live order', 'Lines sharing a subitem', 'Orders without lines'], checked)]
        : [{ label: 'Found', value: execution ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: status,
      output: [
        changes.length
          ? tableField(`${run?.checkOnly ? 'Would change' : 'Changed'}${moreChanges}`, headers, healthRows(changes))
          : { label: 'Changed', value: finished ? 'Nothing needed a fix' : EMPTY },
        flags.length
          ? tableField(`To review${moreFlags}`, headers, healthRows(flags))
          : { label: 'To review', value: finished ? 'Nothing' : EMPTY },
        ...((run?.problems ?? []).length ? [{ label: 'Not checked', value: (run?.problems ?? []).join('; ') }] : []),
      ],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: status, output: status, notice: null }
  if (execution?.status === 'error' && index === orderHealthFlowOutcome(execution).current) {
    chosen.notice = { tone: 'error', text: friendlyText(execution.summary || 'The check stopped.') }
  } else if (execution?.status === 'warning' && index === 2) {
    chosen.notice = { tone: 'warning', text: friendlyText(execution.summary || '') }
  }
  return chosen
}

/** Numbers check: 0 schedule, 1 recount from Monday, 2 checks, 3 AI review, 4 email. */
export function numbersCheckFlowOutcome(execution: Pick<Execution, 'status' | 'summary' | 'sync'>): FlowProgress {
  if (execution.status === 'running' || execution.status === 'pending') return { current: 1 }
  if (execution.status === 'error') return { current: 1, stopped: true }
  return { current: 5 }
}

const NUMBER_KINDS: Record<string, string> = {
  'monday-diff': 'Differs from Monday',
  'monday-gone': 'Gone from Monday',
  'double-order': 'Counted twice',
  'no-product': 'Line with no product',
  'split-product': 'Product on two records',
  'high-mos': 'MOS too high',
  'brand-drop': 'Brand down 70%+',
  'app-mos': 'App MOS or cases differ',
  'app-sales': 'App sales YTD differs',
}

function wholeDollars(value?: number) {
  return value ? `$${Math.round(value).toLocaleString('en-US')}` : '—'
}

function numberRows(flags: NumbersCheckFlag[]) {
  return flags.map((flag) => [
    flag.database || '',
    NUMBER_KINDS[flag.kind] || flag.kind,
    flag.brand || '—',
    flag.title || '—',
    wholeDollars(flag.amount),
    friendlyText(flag.why || ''),
  ])
}

export function numbersCheckNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.sync
  const finished = execution?.status === 'success' || execution?.status === 'warning'
  const status = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const trigger = !execution ? EMPTY : execution.order?.source === 'schedule' ? 'Daily check' : 'Run'
  const ytd = Object.entries(run?.checked ?? {}).map(([name, counts]) => {
    const c = (typeof counts === 'object' ? counts : {}) as Record<string, unknown>
    const y = (c.ytd ?? {}) as Record<string, number>
    return [name, String(c.orders ?? 0), wholeDollars(y.databaseAmount), wholeDollars(y.mondayAmount), wholeDollars((y.mondayAmount ?? 0) - (y.databaseAmount ?? 0))]
  })
  const months = Object.entries(run?.months ?? {}).flatMap(([name, rows]) =>
    (rows as NumbersCheckMonth[])
      .filter((m) => Math.abs(m.mondayAmount - m.databaseAmount) > 1 || Math.abs(m.mondayCases - m.databaseCases) > 0.1)
      .map((m) => [name, m.month, `${m.databaseCases} cs, ${wholeDollars(m.databaseAmount)}`, `${m.mondayCases} cs, ${wholeDollars(m.mondayAmount)}`]),
  )
  const appRows = Object.entries(run?.checked ?? {}).map(([name, counts]) => {
    const app = ((typeof counts === 'object' ? counts : {}) as Record<string, unknown>).app as Record<string, number> | null | undefined
    return [name, app ? `${app.skus} SKUs and ${app.brands} sales totals read from the app's server` : 'Not compared']
  })
  const appNotes = run?.appNotes ?? []
  const flags = (run?.flags ?? []) as unknown as NumbersCheckFlag[]
  const expected = run?.expected ?? []
  const review = (run?.review ?? []) as NumbersCheckGroup[]
  const headers = ['Database', 'Flag', 'Brand', 'Order or product', '$', 'Why']
  const moreFlags = (run?.flagCount ?? 0) > flags.length ? ` (first ${flags.length} of ${run?.flagCount})` : ''
  const live = run?.mode === 'production'
  const flagTable = (label: string, rows: NumbersCheckFlag[], expect: boolean): FlowField => {
    const field = tableField(label, live ? [...headers, ''] : headers, numberRows(rows).map((row) => (live ? [...row, ''] : row)))
    if (live && field.table) {
      field.table.actions = rows.map((flag) => ({
        key: flag.key,
        expected: expect,
        label: expect ? 'Mark expected' : 'Reopen',
        done: expect ? 'Marked expected' : 'Reopened',
      }))
    }
    return field
  }
  const steps: FlowNodeDetail[] = [
    { settings: [], input: status, output: [{ label: 'Started by', value: trigger }], notice: null },
    {
      settings: [],
      input: status,
      output: [
        ytd.length
          ? tableField('Year to date', ['Database', 'Orders recounted', 'In the database', 'On Monday', 'Difference'], ytd)
          : { label: 'Year to date', value: execution ? '—' : EMPTY },
        ...(ytd.length
          ? [months.length ? tableField('Months that differ', ['Database', 'Month', 'In the database', 'On Monday'], months) : { label: 'Months that differ', value: 'None' }]
          : []),
        ...(appRows.length ? [tableField('Compared with the app', ['Database', 'App'], appRows)] : []),
        ...(appNotes.length ? [{ label: 'App comparison', value: appNotes.join('; ') }] : []),
      ],
      notice: null,
    },
    {
      settings: [],
      input: status,
      output: [
        flags.length
          ? flagTable(`To review${moreFlags}`, flags, true)
          : { label: 'To review', value: finished ? 'Nothing' : EMPTY },
        ...(expected.length ? [flagTable(`Marked expected (${run?.expectedCount ?? expected.length})`, expected, false)] : []),
        ...((run?.problems ?? []).length ? [{ label: 'Not checked', value: (run?.problems ?? []).join('; ') }] : []),
      ],
      notice: null,
    },
    {
      settings: [],
      input: status,
      output: review.length
        ? [tableField('AI review, biggest first', ['Group', '$', 'Flags', 'Likely cause', 'Fix'], review.map((g) => [g.title, wholeDollars(g.amount), String(g.keys.length), g.cause, g.fix]))]
        : [{ label: 'AI review', value: run?.reviewProblem ? `Didn't run: ${run.reviewProblem}` : finished ? (flags.length ? 'No new flags to review' : 'Nothing to review') : EMPTY }],
      notice: null,
    },
    {
      editExtra: true,
      settings: [],
      input: status,
      output: [
        {
          label: 'What is sent',
          value: 'After a live run with new flags (or a failed run), one email with a section for the production database and one for staging. Flags already sent stay quiet. Practice runs send nothing.',
        },
      ],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: status, output: status, notice: null }
  if (execution?.status === 'error' && index === numbersCheckFlowOutcome(execution).current) {
    chosen.notice = { tone: 'error', text: friendlyText(execution.summary || 'The check stopped.') }
  } else if (execution?.status === 'warning' && index === 2) {
    chosen.notice = { tone: 'warning', text: friendlyText(execution.summary || '') }
  }
  return chosen
}

function shownStep(execution: Execution | null) {
  if (!execution) return -1
  if (execution.status === 'success' || execution.status === 'warning') return 4
  return execution.inventory?.flowStep ?? 0
}

function tableField(
  label: string,
  headers: string[],
  rows: string[][],
): FlowField {
  return {
    label,
    value: rows.length ? '' : 'None',
    table: { headers, rows },
  }
}

function prettyDate(value?: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  if (!match) return value || ''
  return `${match[2]}/${match[3]}/${match[1]}`
}

function resultLine(run: Execution['inventory']): string {
  if (!run) return ''
  const updated = run.updated ?? run.updates?.length ?? 0
  const added = run.inserted ?? run.inserts?.length ?? 0
  const created = run.productsCreated ?? run.created?.length ?? 0
  const dates = run.datesUpdated ?? 0
  const removed = run.removed ?? 0
  const parts: string[] = []
  if (updated) parts.push(`${updated} quantities updated`)
  if (removed) parts.push(`${removed} missing codes set to zero`)
  if (dates) parts.push(`${dates} dates refreshed`)
  if (added) parts.push(`${added} new codes added`)
  if (created) parts.push(`${created} new products added`)
  const sentence = parts.length
    ? `${parts[0].charAt(0).toUpperCase()}${parts[0].slice(1)}${parts.length > 1 ? `, ${parts.slice(1).join(', ')}` : ''}.`
    : 'Everything already matched.'
  if (run.mode === 'test') return `Practice run. ${sentence} Nothing was saved to the live inventory.`
  return sentence
}

export function inventoryNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.inventory
  const step = shownStep(execution)
  const ran = step > index
  const failed = execution?.status === 'error' || execution?.status === 'incomplete'
  const waiting = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const created = (run?.created ?? []).map((row) => [row.code, row.name, String(row.pieces)])
  const updates = (run?.updates ?? []).map((row) => [row.code || '', row.name || '', String(row.available), row.date])
  const inserts = (run?.inserts ?? []).map((row) => [row.code, row.name, String(row.available), row.date])
  const stopped =
    failed && step === index
      ? { tone: execution?.status === 'error' ? 'error' as const : 'warning' as const, text: friendlyText(execution?.summary || 'The update stopped.') }
      : null
  const steps: FlowNodeDetail[] = [
    {
      settings: [],
      input: waiting,
      output: [{ label: 'File', value: run?.fileName || (ran ? '—' : EMPTY) }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: created.length
        ? [tableField('New products', ['Code', 'Item', 'Pieces'], created)]
        : [{ label: 'New products', value: ran ? 'None' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [{ label: 'Codes read', value: run?.stock?.length ? String(run.stock.length) : ran ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [
        { label: 'Result', value: run ? resultLine(run) : ran ? friendlyText(execution?.summary || '—') : EMPTY },
        ...(updates.length ? [tableField('Changes', ['Code', 'Item', 'Available', 'Date'], updates)] : []),
        ...(inserts.length ? [tableField('New codes', ['Code', 'Item', 'Available', 'Date'], inserts)] : []),
      ],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: waiting, output: waiting, notice: null }
  if (stopped) chosen.notice = stopped
  return chosen
}

export function warehouseNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.inventory
  const step = shownStep(execution)
  const ran = step > index
  const failed = execution?.status === 'error' || execution?.status === 'incomplete'
  const waiting = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const updates = (run?.updates ?? []).map((row) => [
    row.code || '',
    String(row.available),
    String(row.allocated ?? 0),
    String(row.inBond ?? 0),
    row.date,
  ])
  const stopped =
    failed && step === index
      ? { tone: execution?.status === 'error' ? 'error' as const : 'warning' as const, text: friendlyText(execution?.summary || 'The update stopped.') }
      : null
  const steps: FlowNodeDetail[] = [
    {
      settings: [],
      input: waiting,
      output: [
        { label: 'File', value: run?.fileName || (ran ? '—' : EMPTY) },
        { label: 'Date', value: prettyDate(run?.chosenBy) || (ran ? '—' : EMPTY) },
      ],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [{ label: 'Codes read', value: run?.stock?.length ? String(run.stock.length) : ran ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: updates.length
        ? [tableField('Changes', ['Code', 'Available', 'Allocated', 'In bond', 'Date'], updates)]
        : [{ label: 'Changes', value: ran ? 'No quantities needed a change' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [{ label: 'Result', value: run ? resultLine(run) : ran ? friendlyText(execution?.summary || '—') : EMPTY }],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: waiting, output: waiting, notice: null }
  if (stopped) chosen.notice = stopped
  return chosen
}

function amountText(value: unknown) {
  const number = Number(value)
  if (value === '' || value == null || Number.isNaN(number)) return String(value ?? '')
  return Number.isInteger(number) ? String(number) : String(Math.round(number * 100) / 100)
}

export function popNodeDetail(index: number, execution: Execution | null): FlowNodeDetail {
  const run = execution?.inventory
  const step = shownStep(execution)
  const ran = step > index
  const failed = execution?.status === 'error' || execution?.status === 'incomplete'
  const waiting = [{ label: 'Status', value: friendlyText(execution?.summary || 'Working.') }]
  const files = (run?.files ?? []).map((file) => [
    file.warehouse || '',
    file.name || '',
    file.problem ? `Not read: ${file.problem}` : file.codes != null ? `${file.codes} codes` : 'Waiting',
  ])
  const updates = (run?.updates ?? []).map((row) => [
    row.code || '',
    row.name || '',
    row.warehouse || '',
    row.before || '—',
    `${amountText(row.available)}${row.unit ? ` ${row.unit}` : ''}`,
  ])
  const stopped =
    failed && step === index
      ? { tone: execution?.status === 'error' ? 'error' as const : 'warning' as const, text: friendlyText(execution?.summary || 'The update stopped.') }
      : null
  const steps: FlowNodeDetail[] = [
    {
      settings: [],
      input: waiting,
      output: files.length ? [tableField('Files', ['Warehouse', 'File', 'Read'], files)] : [{ label: 'Files', value: ran ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [{ label: 'Codes read', value: run?.codesRead != null ? String(run.codesRead) : ran ? '—' : EMPTY }],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [
        { label: 'POP items found in the files', value: run?.matched != null ? String(run.matched) : ran ? '—' : EMPTY },
        ...(updates.length
          ? [tableField('Changes', ['Code', 'Item', 'Warehouse', 'Was', 'Now'], updates)]
          : [{ label: 'Changes', value: ran ? 'No quantities needed a change' : EMPTY }]),
      ],
      notice: null,
    },
    {
      settings: [],
      input: waiting,
      output: [{ label: 'Result', value: ran || execution?.status === 'success' || execution?.status === 'warning' ? friendlyText(execution?.summary || '—') : EMPTY }],
      notice: null,
    },
  ]
  const chosen = steps[index] ?? { settings: [], input: waiting, output: waiting, notice: null }
  if (stopped) chosen.notice = stopped
  return chosen
}

export function poReceivedNodeDetail(
  index: number,
  execution: Execution | null,
  mailMode: 'log' | 'ses' | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const outcome = execution ? poReceivedFlowOutcome(execution) : null
  const waiting = execution?.status === 'listening'
  const ran = waiting ? index === 0 : Boolean(outcome && (!outcome.stopped || index <= outcome.current))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const summary = execution?.summary ?? ''
  const found = receivedRecipients(order)

  if (index === 0) {
    return {
      settings: [...mondayBoard(boardName, boardId), { label: 'Watched column', value: 'Client Status' }],
      input: waiting
        ? [{ label: 'Source', value: 'Waiting for Monday' }]
        : execution
          ? [{ label: 'Source', value: order?.source || 'monday' }]
          : [{ label: 'Value', value: EMPTY }],
      output: waiting
        ? [{ label: 'Order', value: 'No order set to Received yet' }]
        : execution
          ? [{ label: 'Order', value: order?.name || 'An order changed' }]
          : [{ label: 'Value', value: EMPTY }],
      notice: null,
    }
  }
  if (index === 1) {
    return {
      settings: [...mondayBoard(boardName, boardId)],
      input: execution ? [{ label: 'Pulse ID', value: order?.pulseId || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [
            { label: 'Name', value: order?.name || '—' },
            { label: 'Client Status', value: order?.clientStatus || '—' },
            { label: 'Order', value: order?.orderType || '—' },
            { label: 'PO Number', value: order?.poNumber || '—' },
          ],
      notice: stoppedHere ? { tone: 'error', text: friendlyText(summary || 'The order could not be opened.') } : null,
    }
  }
  if (index === 2) {
    return {
      settings: [{ label: 'Continues when', value: 'Client Status is Received' }],
      input: execution ? [{ label: 'Client Status', value: order?.clientStatus || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Passed', value: order?.clientStatus === 'Received' ? 'Yes' : 'No' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 3) {
    return {
      settings: [
        { label: 'Outgoing', value: 'Purchase Order Email' },
        { label: 'Direct', value: 'Client email addresses' },
      ],
      input: execution ? [{ label: 'Order', value: order?.orderType || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Recipients', value: found.length ? found.join(', ') : 'No address' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 4) {
    return {
      settings: [{ label: 'Attachment', value: 'Purchase order file. With no file, the email goes out without one.' }],
      input: execution ? [{ label: 'Files', value: fileNames(order) }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Attachment', value: fileNames(order) }],
      notice: stoppedHere
        ? { tone: 'warning', text: friendlyText(summary) }
        : ran && !(order?.files ?? []).length
          ? { tone: 'warning', text: 'This order has no PO file. The email is sent without an attachment.' }
          : null,
    }
  }
  const { result, to } = sentEmailResult(execution, ran, mailMode, found)
  return {
    about: [
      {
        label: 'Sends to',
        value:
          'Outgoing orders: the Purchase Order Email. Direct orders: the client’s sales and order emails. One email per purchase order file, with that file attached. With no file, one email without an attachment.',
      },
      { label: 'From', value: 'orders@helmsmanimports.com' },
    ],
    editRecipients: true,
    settings: [{ label: 'From', value: 'orders@helmsmanimports.com' }],
    input: execution ? [{ label: 'To', value: to || '—' }] : [{ label: 'Value', value: EMPTY }],
    output: !ran ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }] : result,
    notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary || 'This order has no email address.') } : null,
  }
}

export function pickupNodeDetail(
  index: number,
  execution: Execution | null,
  mailMode: 'log' | 'ses' | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const outcome = execution ? pickupFlowOutcome(execution) : null
  const waiting = execution?.status === 'listening'
  const ran = waiting ? index === 0 : Boolean(outcome && (!outcome.stopped || index <= outcome.current))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const summary = execution?.summary ?? ''
  const outgoing = (order?.orderType || '') === 'Outgoing'
  const direct = (order?.orderType || '') === 'Direct'
  const purchase = firstEmail(order?.purchaseEmail)
  const sales = firstEmail(order?.salesEmail)
  const client = firstEmail(order?.orderEmail)
  const recipients = outgoing ? (purchase ? [purchase] : []) : direct ? [client, sales].filter(Boolean) : []

  if (index === 0) {
    return {
      settings: [...mondayBoard(boardName, boardId), { label: 'Watched column', value: 'Client Status' }],
      input: waiting
        ? [{ label: 'Source', value: 'Waiting for Monday' }]
        : execution
          ? [{ label: 'Source', value: order?.source || 'monday' }]
          : [{ label: 'Value', value: EMPTY }],
      output: waiting
        ? [{ label: 'Order', value: 'No order set to Staged yet' }]
        : execution
          ? [{ label: 'Order', value: order?.name || 'An order changed' }]
          : [{ label: 'Value', value: EMPTY }],
      notice: null,
    }
  }
  if (index === 1) {
    return {
      settings: [...mondayBoard(boardName, boardId)],
      input: execution ? [{ label: 'Pulse ID', value: order?.pulseId || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [
            { label: 'Name', value: order?.name || '—' },
            { label: 'Client Status', value: order?.clientStatus || '—' },
            { label: 'Order', value: order?.orderType || '—' },
            { label: 'PO Number', value: order?.poNumber || '—' },
          ],
      notice: stoppedHere ? { tone: 'error', text: friendlyText(summary || 'The order could not be opened.') } : null,
    }
  }
  if (index === 2) {
    return {
      settings: [{ label: 'Continues when', value: 'Client Status is Staged' }],
      input: execution ? [{ label: 'Client Status', value: order?.clientStatus || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Passed', value: order?.clientStatus === 'Staged' ? 'Yes' : 'No' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 3) {
    return {
      settings: [
        { label: 'Outgoing', value: 'Purchase Order Email' },
        { label: 'Direct', value: 'Client email addresses' },
      ],
      input: execution ? [{ label: 'Order', value: order?.orderType || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Recipients', value: recipients.length ? recipients.join(', ') : 'No address' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 4) {
    return {
      settings: [
        { label: 'Outgoing', value: 'Warehouse, address, and instructions' },
        { label: 'Direct', value: 'Licensee account' },
      ],
      input: execution ? [{ label: 'PO Number', value: order?.poNumber || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : outgoing
          ? [
              { label: 'Warehouse', value: order?.warehouseName || '—' },
              { label: 'Pick up address', value: order?.pickupAddress || '—' },
              { label: 'Pick up instructions', value: order?.pickupInstructions || '—' },
            ]
          : [{ label: 'Licensee', value: order?.licenseeName || '—' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  const { result, to } = sentEmailResult(execution, ran, mailMode, recipients)
  return {
    about: [
      {
        label: 'Sends to',
        value:
          'Outgoing orders: the Purchase Order Email, with the pick up address and instructions. Direct orders: the client’s order and sales emails.',
      },
      { label: 'From', value: 'orders@helmsmanimports.com' },
    ],
    editRecipients: true,
    settings: [{ label: 'From', value: 'orders@helmsmanimports.com' }],
    input: execution ? [{ label: 'To', value: to || '—' }] : [{ label: 'Value', value: EMPTY }],
    output: !ran ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }] : result,
    notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary || 'This order has no email address.') } : null,
  }
}

export function inboundNodeDetail(
  index: number,
  execution: Execution | null,
  mailMode: 'log' | 'ses' | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const outcome = execution ? inboundFlowOutcome(execution) : null
  const ran = Boolean(outcome && (!outcome.stopped || index <= outcome.current))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const summary = execution?.summary ?? ''
  const owners = (order?.brandEmails ?? []).filter(Boolean)
  const report = (order?.files ?? []).map((file) => file.fileName).filter(Boolean).join(', ')

  if (index === 0) {
    const waiting = execution?.status === 'listening'
    return {
      settings: [...mondayBoard(boardName, boardId), { label: 'Watched column', value: 'Shipment Status' }],
      input: waiting
        ? [{ label: 'Source', value: 'Waiting for Monday' }]
        : execution
          ? [{ label: 'Source', value: order?.source || 'monday' }]
          : [{ label: 'Value', value: EMPTY }],
      output: waiting
        ? [{ label: 'Shipment', value: 'No event yet' }]
        : execution
          ? [{ label: 'Shipment', value: order?.name || 'A shipment changed' }]
          : [{ label: 'Value', value: EMPTY }],
      notice: null,
    }
  }
  if (index === 1) {
    return {
      settings: [...mondayBoard(boardName, boardId)],
      input: execution ? [{ label: 'Pulse ID', value: order?.pulseId || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [
            { label: 'PO Number', value: order?.poNumber || '—' },
            { label: 'Shipment Status', value: order?.shipmentStatus || '—' },
            { label: 'Warehouse', value: order?.warehouseName || order?.warehouseLabel || '—' },
            { label: 'Brand emails', value: owners.length ? String(owners.length) : 'None' },
          ],
      notice: stoppedHere ? { tone: 'error', text: friendlyText(summary || 'The shipment could not be opened.') } : null,
    }
  }
  if (index === 2) {
    return {
      settings: [{ label: 'Continues when', value: 'Shipment Status is Inbound Complete' }],
      input: execution ? [{ label: 'Shipment Status', value: order?.shipmentStatus || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Passed', value: order?.shipmentStatus === 'Inbound Complete' ? 'Yes' : 'No' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 3) {
    return {
      settings: [
        { label: 'Ops Manager', value: 'Included' },
        { label: 'Brand Manager', value: 'Included when filled in' },
        { label: 'Brand Operations Manager', value: 'Included when filled in' },
      ],
      input: execution ? [{ label: 'Addresses', value: owners.join(', ') || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Recipients', value: owners.join(', ') || 'No address' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 4) {
    return {
      settings: [{ label: 'Attachment', value: 'Inbound Report when present' }],
      input: execution
        ? [
            { label: 'PO Number', value: order?.poNumber || '—' },
            { label: 'Warehouse', value: order?.warehouseName || order?.warehouseLabel || '—' },
          ]
        : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
        : [{ label: 'Report', value: report || 'No file' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  const { result, to } = sentEmailResult(execution, ran, mailMode, owners, report)
  return {
    about: [
      {
        label: 'Sends to',
        value:
          'The shipment’s Ops Manager, plus the Brand Manager and Brand Operations Manager of each linked brand when those are filled in. Duplicates are removed.',
      },
      { label: 'From', value: 'logistics@helmsmanimports.com' },
    ],
    editRecipients: true,
    settings: [{ label: 'From', value: 'logistics@helmsmanimports.com' }],
    input: execution ? [{ label: 'To', value: to || '—' }] : [{ label: 'Value', value: EMPTY }],
    output: !ran ? [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }] : result,
    notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
  }
}

export function inboxNodeDetail(
  index: number,
  execution: Execution | null,
  boardName: string,
  boardId: string,
  test = false,
): FlowNodeDetail {
  const order = execution?.order
  const outcome = execution ? inboxFlowOutcome(execution) : null
  const ran = Boolean(outcome && (index < outcome.current || (outcome.stopped && index === outcome.current)))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const waiting: FlowField[] = [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
  const notice: FlowNotice | null = stoppedHere
    ? { tone: execution?.status === 'error' ? 'error' : 'warning', text: friendlyText(execution?.summary ?? '') }
    : null

  if (index === 0) {
    const listening = execution?.status === 'listening'
    const sender = order?.senderName ? `${order.senderName} <${order.sender ?? ''}>` : order?.sender
    return {
      about: [
        ...mondayBoard(boardName, boardId),
        { label: 'Group', value: 'Submitted Queue' },
        { label: 'Rows from', value: 'Monday’s Gmail automation, one per email to orders@helmsmanimports.com' },
        test
          ? { label: 'Waits for', value: 'The next new row after you press Test run' }
          : { label: 'Starts', value: 'As soon as Monday adds the email to the row' },
      ],
      settings: [],
      input: waiting,
      output: listening
        ? [{ label: 'Value', value: 'Listening for a new row in Submitted Queue…' }]
        : order?.pulseId
          ? [
              { label: 'Row', value: order.name || order.pulseId },
              { label: 'From', value: sender || '—' },
              { label: 'Received', value: order.receivedAt || '—' },
              { label: 'Files', value: fileNames(order) },
            ]
          : waiting,
      notice: index === 0 ? null : notice,
    }
  }
  if (index === 1) {
    return {
      about: [
        { label: 'Reads', value: 'The email on the row and its files (PDFs, pictures, Word, Excel, CSV, text), with AI' },
        { label: 'Decides', value: 'Whether it is a purchase order. Only purchase orders go on to be filled in.' },
        { label: 'Otherwise', value: 'The row is left exactly as Monday made it' },
      ],
      settings: [],
      input: waiting,
      output: ran || outcome?.current === 2
        ? [
            { label: 'PO number', value: order?.poNumber || 'Not found' },
            ...(order?.original
              ? [
                  {
                    label: 'Same PO on Monday',
                    value: `Already on the board as <a href="https://helmsmanimports.monday.com/boards/${escapeHtml(boardId)}/pulses/${escapeHtml(order.original.id)}" target="_blank" rel="noreferrer" class="font-medium text-helm-600 underline">${escapeHtml(order.original.name)}</a>. Nothing was changed, to avoid a duplicate order.`,
                    html: true,
                  },
                ]
              : []),
            ...orderDetailFields(order),
            ...(order?.readNote ? [{ label: 'Note', value: friendlyText(order.readNote) }] : []),
          ]
        : waiting,
      notice,
    }
  }
  const filled = outcome?.current === 3
  return {
    about: [
      ...mondayBoard(boardName, boardId),
      {
        label: 'Fills in',
        value:
          'That same row: PO File, the name the team uses, Status Working on it, Client, Brand, State, Distributor Partner, Order Date, order type and PO number, one subitem per order line linked to the Items board in cases, and a note',
      },
      { label: 'PO already on the board', value: 'Skipped: neither that row nor this one is changed' },
      { label: 'Also', value: 'Ticks PO detected, and links the Carrier when the PO names one' },
      { label: 'Leaves', value: 'Rows the team already filled in, and anything that is not a purchase order' },
    ],
    settings: [],
    input: waiting,
    output: filled
      ? [
          ...(order?.original
            ? [{ label: 'Revised PO for', value: `${order.original.name}: its PO File and subitems were replaced; this row was left as it is` }]
            : []),
          ...mondayRowFields(order),
          ...mondayMatchFields(order),
          ...(order?.mondayProblems?.length
            ? [{ label: 'Not filled in', value: order.mondayProblems.map(friendlyText).join(' ') }]
            : []),
        ]
      : execution?.status === 'running' && outcome?.current === 2
        ? [{ label: 'Value', value: order?.stage === 'revise' ? 'Updating the original order…' : 'Filling in the row…' }]
        : waiting,
    notice: notice ?? (filled && order?.mondayProblems?.length ? { tone: 'warning', text: order.mondayProblems.join(' ') } : null),
  }
}

/**
 * Create QuickBooks invoice: 0 start, 1 read the order, 2 check, 3 find in QuickBooks,
 * 4 create the invoice, 5 update Monday. Practice runs stop being real after step 3.
 */
export function invoiceFlowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  if (execution.status === 'running' || execution.status === 'pending') return { current: 1 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped.')) return { current: 2, stopped: true }
  if (summary.includes('was made in QuickBooks')) return { current: 5, stopped: true }
  if (execution.status === 'incomplete') {
    if (summary.includes('already has invoice') || summary.includes('no Distributor Partner')) {
      return { current: 2, stopped: true }
    }
    return { current: 3, stopped: true }
  }
  if (execution.status === 'error') {
    if (summary.includes('Another invoice') || summary.includes('QuickBooks already has invoice')) {
      return { current: 4, stopped: true }
    }
    if (summary.includes('QuickBooks')) return { current: 3, stopped: true }
    return { current: 1, stopped: true }
  }
  return { current: 6 }
}

function dollars(value?: number | string | null) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function invoiceNodeDetail(
  index: number,
  execution: Execution | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const invoice = execution?.invoice
  const outcome = execution ? invoiceFlowOutcome(execution) : null
  const waiting = execution?.status === 'listening'
  const ran = waiting ? index === 0 : Boolean(outcome && (!outcome.stopped || index <= outcome.current))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const summary = execution?.summary ?? ''
  const practice = execution?.mode === 'test'
  const notRun = [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
  const stopNotice = (tone: 'error' | 'warning'): FlowNotice | null =>
    stoppedHere ? { tone, text: friendlyText(summary) } : null

  if (index === 0) {
    return {
      settings: [...mondayBoard(boardName, boardId), { label: 'Watched column', value: 'Client Status' }],
      input: waiting
        ? [{ label: 'Source', value: 'Waiting for Monday' }]
        : execution
          ? [{ label: 'Source', value: order?.source || 'monday' }]
          : [{ label: 'Value', value: EMPTY }],
      output: waiting
        ? [{ label: 'Order', value: 'No order set to Create Invoice yet' }]
        : execution
          ? [{ label: 'Order', value: order?.name || 'An order changed' }]
          : [{ label: 'Value', value: EMPTY }],
      notice: null,
    }
  }
  if (index === 1) {
    const lines = order?.lines ?? []
    return {
      settings: [
        ...mondayBoard(boardName, boardId),
        { label: 'Reads', value: 'Distributor Partner (and its Legal Name), Client, Carrier, PO Number, Shipped Date and the subitems' },
      ],
      input: execution ? [{ label: 'Pulse ID', value: order?.pulseId || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran
        ? notRun
        : [
            { label: 'Name', value: order?.name || '—' },
            { label: 'Distributor Partner', value: order?.distributorName || '—' },
            { label: 'Legal Name', value: order?.distributorLegalName || '—' },
            { label: 'Client', value: order?.clientName || '—' },
            { label: 'Carrier', value: order?.carrierName || '—' },
            { label: 'PO Number', value: order?.poNumber || '—' },
            { label: 'Shipped Date', value: order?.shippedDate || '—' },
            {
              label: 'Subitems',
              value: '',
              table: {
                headers: ['Item', 'Qty', 'Unit price'],
                rows: lines.map((line) => [line.itemName || line.name || '—', line.quantity || '—', line.unitPrice || '—']),
                widths: ['60%', '15%', '25%'],
              },
            },
          ],
      notice: execution?.status === 'error' && stoppedHere ? stopNotice('error') : null,
    }
  }
  if (index === 2) {
    return {
      settings: [
        { label: 'Continues when', value: 'Client Status is Create Invoice' },
        { label: 'And', value: 'A Distributor Partner is picked and Invoice Number is still empty' },
      ],
      input: execution
        ? [
            { label: 'Client Status', value: order?.clientStatus || '—' },
            { label: 'Invoice Number', value: order?.invoiceNumber || 'Empty' },
          ]
        : [{ label: 'Value', value: EMPTY }],
      output: !ran ? notRun : [{ label: 'Passed', value: stoppedHere ? 'No' : 'Yes' }],
      notice: stopNotice('warning'),
    }
  }
  if (index === 3) {
    return {
      about: [
        { label: 'Customer', value: 'The QuickBooks customer whose Company Name matches the Distributor Partner’s Legal Name.' },
        { label: 'Items', value: 'Each subitem’s linked item, matched by name to a QuickBooks product or service.' },
        { label: 'When several match', value: 'The exact name wins. Several partial matches stop the run, so nothing is billed twice.' },
      ],
      settings: [],
      input: execution ? [{ label: 'Legal Name', value: order?.distributorLegalName || '—' }] : [{ label: 'Value', value: EMPTY }],
      output: !ran || stoppedHere
        ? stoppedHere
          ? [{ label: 'Result', value: 'Stopped' }]
          : notRun
        : [
            { label: 'Customer', value: invoice?.customer || '—' },
            { label: 'Lines', value: String(invoice?.lines.length ?? 0) },
          ],
      notice: stopNotice(execution?.status === 'error' ? 'error' : 'warning'),
    }
  }
  if (index === 4) {
    const lines = invoice?.lines ?? []
    return {
      about: [
        { label: 'Invoice number', value: 'Prepend + Invoice Count from the Invoice Counter board, for example HM7110.' },
        { label: 'Date', value: 'Shipped Date (QuickBooks uses today when it is empty). QuickBooks sets the due date from the customer’s terms.' },
        { label: 'Also', value: 'PO Number as tracking number and in the memo, Client in the custom field, Carrier as ship via.' },
        { label: 'Practice', value: 'Shows the invoice it would make. Nothing is made in QuickBooks.' },
      ],
      settings: [],
      input: invoice ? [{ label: 'Customer', value: invoice.customer }] : [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }],
      output: !ran || !invoice
        ? notRun
        : [
            { label: practice ? 'Would make invoice' : 'Invoice', value: invoice.docNumber },
            { label: 'Total', value: dollars(invoice.total) },
            ...(invoice.dueDate ? [{ label: 'Due', value: invoice.dueDate }] : []),
            {
              label: 'Lines',
              value: '',
              table: {
                headers: ['Item', 'Qty', 'Price', 'Amount'],
                rows: lines.map((line) => [line.description, String(line.qty), dollars(line.unitPrice), dollars(line.amount)]),
                widths: ['46%', '12%', '20%', '22%'],
              },
            },
          ],
      notice: stopNotice('error'),
    }
  }
  return {
    about: [
      { label: 'Order', value: 'Invoice Number is written first, then Client Status is set to Invoice Sent at the end.' },
      { label: 'Invoice Counter', value: 'Invoice Count goes up by the Incrementor.' },
      { label: 'A/R Follow-Ups', value: 'A new row in Current with the invoice PDF, total, due date, PO number, distributor and client.' },
    ],
    settings: [],
    input: invoice ? [{ label: 'Invoice', value: invoice.docNumber }] : [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }],
    output: !ran
      ? notRun
      : practice
        ? [{ label: 'Result', value: 'Practice run: Monday was not changed.' }]
        : [{ label: 'Result', value: friendlyText(summary || '—') }],
    notice: stopNotice('error'),
  }
}

/** A/R follow-up email: which step a run stopped at, from its summary. */
export function arFlowOutcome(execution: Pick<Execution, 'status' | 'summary'>): FlowProgress {
  if (execution.status === 'listening') return { current: 0 }
  if (execution.status === 'running' || execution.status === 'pending') return { current: 1 }
  const summary = execution.summary ?? ''
  if (summary.startsWith('Stopped.') || summary.includes('no Invoice File')) return { current: 2, stopped: true }
  if (summary.includes('Accounting Email or Escalation Contact')) return { current: 3, stopped: true }
  if (summary.includes('no Due Date')) return { current: 4, stopped: true }
  if (execution.status === 'incomplete') return { current: 4, stopped: true }
  if (execution.status === 'error') return { current: 1, stopped: true }
  return { current: 7 }
}

function arRecipients(order?: OrderSnapshot) {
  const found: string[] = []
  for (const raw of [order?.accountingEmail ?? '', order?.escalationEmail ?? '']) {
    const email = firstEmail(raw)
    if (email && !found.includes(email)) found.push(email)
  }
  return found
}

export function arNodeDetail(
  index: number,
  execution: Execution | null,
  mailMode: 'log' | 'ses' | null,
  boardName: string,
  boardId: string,
): FlowNodeDetail {
  const order = execution?.order
  const outcome = execution ? arFlowOutcome(execution) : null
  const waiting = execution?.status === 'listening'
  const ran = waiting ? index === 0 : Boolean(outcome && (!outcome.stopped || index <= outcome.current))
  const stoppedHere = Boolean(outcome?.stopped && outcome.current === index)
  const summary = execution?.summary ?? ''
  const notRun = [{ label: 'Value', value: execution ? NOT_RUN : EMPTY }]
  const waitingFor = execution ? null : [{ label: 'Value', value: EMPTY }]
  const to = arRecipients(order)
  const subject = execution?.emails?.[0]?.subject ?? ''
  const reminder = subject.startsWith('Reminder:')

  if (index === 0) {
    return {
      settings: [...mondayBoard(boardName, boardId), { label: 'Watched', value: 'Any change on a row' }],
      input: waiting ? [{ label: 'Source', value: 'Waiting for Monday' }] : waitingFor ?? [{ label: 'Source', value: 'monday' }],
      output: waiting
        ? [{ label: 'Row', value: 'No row set to Send Followup yet' }]
        : waitingFor ?? [{ label: 'Row', value: order?.name || 'A row changed' }],
      notice: null,
    }
  }
  if (index === 1) {
    return {
      settings: [...mondayBoard(boardName, boardId)],
      input: waitingFor ?? [{ label: 'Item ID', value: order?.pulseId || '—' }],
      output: !ran
        ? notRun
        : [
            { label: 'Invoice #', value: order?.invoiceNumber || order?.name || '—' },
            { label: 'PO #', value: order?.poNumber || '—' },
            { label: 'Client', value: order?.clientName || '—' },
            { label: 'Distributor', value: order?.distributorName || '—' },
            { label: 'Due Date', value: prettyDate(order?.dueDate ?? undefined) || '—' },
            ...(order?.mondayUrl
              ? [
                  {
                    label: 'Open',
                    value: `<a href="${escapeHtml(order.mondayUrl)}" target="_blank" rel="noreferrer" class="font-medium text-helm-600 underline">Open on Monday</a>`,
                    html: true,
                  },
                ]
              : []),
          ],
      notice: stoppedHere ? { tone: 'error', text: friendlyText(summary || 'The row could not be opened.') } : null,
    }
  }
  if (index === 2) {
    return {
      settings: [
        { label: 'Send Followup', value: 'Send Followup' },
        { label: 'Status', value: 'Not Paid' },
        { label: 'Invoice File', value: 'At least one file' },
      ],
      input: waitingFor ?? [
        { label: 'Send Followup', value: order?.sendStatus || '—' },
        { label: 'Status', value: order?.paymentStatus || '—' },
        { label: 'Invoice File', value: fileNames(order) },
      ],
      output: !ran ? notRun : [{ label: 'Passed', value: stoppedHere ? 'No' : 'Yes' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 3) {
    return {
      settings: [
        { label: 'To', value: 'Accounting Email and Escalation Contact (Distributors board), the first address in each' },
      ],
      input: waitingFor ?? [
        { label: 'Accounting Email', value: order?.accountingEmail || '—' },
        { label: 'Escalation Contact', value: order?.escalationEmail || '—' },
      ],
      output: !ran ? notRun : [{ label: 'Recipients', value: to.length ? to.join(', ') : 'No address' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 4) {
    return {
      settings: [
        { label: 'Before the Due Date', value: 'Your Invoice # … From Helmsman Imports' },
        { label: 'On or after the Due Date', value: 'Reminder: Your Invoice … is Past Due' },
      ],
      input: waitingFor ?? [{ label: 'Due Date', value: prettyDate(order?.dueDate ?? undefined) || '—' }],
      output: !ran
        ? notRun
        : [{ label: 'Email', value: subject ? (reminder ? 'Past-due reminder' : 'Invoice') : '—' }],
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  if (index === 5) {
    const { result, to: shownTo } = sentEmailResult(execution, ran, mailMode, to, fileNames(order))
    return {
      about: [
        { label: 'Sends to', value: 'The Distributor’s Accounting Email and Escalation Contact.' },
        { label: 'From', value: 'accounting@helmsmanimports.com' },
      ],
      editRecipients: true,
      settings: [{ label: 'From', value: 'accounting@helmsmanimports.com' }],
      input: waitingFor ?? [{ label: 'To', value: shownTo || '—' }],
      output: !ran ? notRun : result,
      notice: stoppedHere ? { tone: 'warning', text: friendlyText(summary) } : null,
    }
  }
  const write = execution?.mondayWrites?.[0]
  return {
    settings: [
      ...mondayBoard(boardName, boardId),
      { label: 'Column', value: 'Send Followup' },
      { label: 'New value', value: 'No send necessary' },
    ],
    input: waitingFor ?? [{ label: 'Row', value: order?.name || '—' }],
    output: !ran
      ? notRun
      : [
          {
            label: 'Result',
            value: write?.applied
              ? 'Send Followup set to No send necessary'
              : 'Practice run: Monday was not changed',
          },
        ],
    notice: null,
  }
}
