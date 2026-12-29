export type ScenarioStatus = 'on' | 'off' | 'error'

export type ExecutionStatus = 'success' | 'error' | 'warning' | 'running' | 'pending' | 'incomplete' | 'listening'

/** Practice runs go to `practice`. Live emails also go to `extra`. */
export interface EmailRecipients {
  practice: string[]
  extra: string[]
}

/** Accounts connected in Settings that this automation's steps use ("" = none chosen). */
export interface ScenarioAccounts {
  gmail: string
  quickbooks: string
}

export interface Scenario {
  id: string
  name: string
  description: string
  status: ScenarioStatus
  folder: string
  tags: string[]
  triggerLabel: string
  boardId?: string
  boardName?: string
  recipients?: EmailRecipients
  accounts?: ScenarioAccounts
  /** Numbers check: who always gets its email (not editable). */
  alwaysTo?: string[]
  lastRunAt: string | null
  successRate: number
  operationsUsed: number
}

export interface Execution {
  id: string
  scenarioId: string
  status: ExecutionStatus
  startedAt: string
  finishedAt: string | null
  durationMs: number | null
  operations: number
  summary?: string
  mode?: 'test' | 'production'
  errorSummary?: string
  incompleteReason?: string
  analysis?: AiAnalysis
  ignored?: boolean
  emails?: LoggedEmail[]
  order?: OrderSnapshot
  inventory?: InventoryRun
  /** Create QuickBooks invoice: the invoice made (Live) or that would be made (practice). */
  invoice?: InvoiceRecord
  /** PO sync: what was checked and which orders rows changed. */
  sync?: PoSyncRun
  /** Monday changes the run made (applied) or, in practice, would make. */
  mondayWrites?: Array<{ boardId?: string; itemId?: string; columnId?: string; applied?: boolean; mode?: string }> | null
}

export interface PoSyncItem {
  id: string
  name?: string
  state?: string
  board?: string
  group?: string
  status?: string
}

export interface PoSyncChange {
  database: string
  orderId?: number | null
  mondayId: string
  name?: string
  action: string
  statusBefore?: string | null
  groupBefore?: string | null
  status?: string | null
  group?: string | null
}

/** One line the Order lines check moved, marked deleted, or flagged for a person. */
export interface OrderHealthEntry {
  database?: string
  lineId?: number | null
  mondayId?: string
  product?: string
  cases?: number
  amount?: number
  orderFrom?: number | null
  orderFromName?: string
  orderTo?: number | null
  orderToName?: string
  action: 'move' | 'remove' | 'flag' | string
  why?: string
}

export interface PoSyncRun {
  /** "order-health" for the Order lines check, which shares this field with PO sync. */
  kind?: string
  mode?: 'test' | 'production'
  event?: string
  wholeBoard?: boolean
  boardOrders?: number | null
  items?: PoSyncItem[]
  checked?: Record<string, number | Record<string, number>>
  changeCount?: number
  changes?: PoSyncChange[]
  problems?: string[]
  checkOnly?: boolean
  flagCount?: number
  flags?: OrderHealthEntry[]
  /** Numbers check only. */
  months?: Record<string, NumbersCheckMonth[]>
  expectedCount?: number
  expected?: NumbersCheckFlag[]
  review?: NumbersCheckGroup[]
  reviewProblem?: string | null
  appNotes?: string[]
}

/** Numbers check: one thing that looks wrong in the app's numbers. */
export interface NumbersCheckFlag {
  key: string
  kind: string
  database?: string
  title?: string
  brand?: string
  why?: string
  amount?: number
  cases?: number
  shipDate?: string
}

export interface NumbersCheckMonth {
  month: string
  databaseCases: number
  databaseAmount: number
  mondayCases: number
  mondayAmount: number
}

/** The AI's note on flags that share one cause. */
export interface NumbersCheckGroup {
  title: string
  cause: string
  fix: string
  keys: string[]
  amount: number
}

export interface InvoiceRecord {
  docNumber: string
  customer: string
  customerId?: string
  total: number
  txnDate?: string
  dueDate?: string
  id?: string
  shipMethod?: string
  client?: string
  arItemId?: string
  pdfAttached?: boolean
  lines: Array<{ item: string; description: string; qty: number; unitPrice: number; amount: number }>
}

export interface InvoiceOrderLine {
  subitemId: string
  name: string
  itemName: string
  quantity: string
  unitPrice: string
}

export interface QuickBooksStatus {
  configured: boolean
  connected: boolean
  companyName: string
  realmId?: string
  connectedAt: string | null
  environment: string
  /** Where the Intuit app keys come from: entered in Settings, set on the server, or none. */
  keysFrom?: 'settings' | 'server' | ''
  /** The last 4 characters of the Client ID. The secret is never sent to the browser. */
  clientIdEnd?: string
  /** The redirect URI to add to the Intuit app. */
  redirectUri?: string
}

export interface GmailMailbox {
  email: string
  connected: boolean
  connectedAt: string | null
  /** When Google stopped accepting the sign-in (removed in the Google account, or expired). */
  lostAt: string | null
}

export interface GmailStatus {
  configured: boolean
  mailboxes: GmailMailbox[]
}

export interface OrderLine {
  product?: string
  code?: string
  quantity?: string
  unit?: string
  unitPrice?: string
  amount?: string
  vintage?: string
  name?: string
}

/** What a New order from email Test run filled in on Monday when added by hand. */
export interface MondayMatch {
  client?: string
  brand?: string
  distributor?: string
  carrier?: string
  needsReview?: number
  state?: string
  orderDate?: string
  orderType?: string
  /** Test rows: filed under the TEST client, with what the order was really for. */
  test?: boolean
  readClient?: string
  readBrand?: string
  lines?: Array<{ product?: string; item?: string; code?: string; cases?: string; casePrice?: string; readAs?: string }>
}

export interface OrderSnapshot {
  pulseId?: string
  name?: string
  clientStatus?: string
  orderType?: string
  poNumber?: string
  bolNumber?: string
  salesEmail?: string
  orderEmail?: string
  purchaseEmail?: string
  distributorEmail?: string
  pickupAddress?: string
  pickupInstructions?: string
  warehouseName?: string
  warehouseLabel?: string
  licenseeName?: string
  shipmentStatus?: string
  brandEmails?: string[]
  source?: string
  spreadsheetId?: string
  messageId?: string
  customer?: string
  orderSummary?: string
  readNote?: string
  /** Read from the PO file by AI (New order from email). */
  poDate?: string
  shipTo?: string
  deliveryDate?: string
  currency?: string
  orderTotal?: string
  orderLines?: OrderLine[]
  /** Test runs of New order from email read a file already on the board. */
  sampleAssetId?: string
  sampleItemId?: string
  mondayPoNumber?: string
  poMatches?: boolean | null
  /** Set when a Test run was added to Monday by hand. */
  mondayUrl?: string
  mondayItemName?: string
  /** Live email run: the PO number was already on the board, so that order was used. */
  existingOrder?: boolean | null
  /** Test run: the order already on the board with the PO number read, if any. */
  onBoard?: { id: string; name: string } | null
  /** What the AI says the email is: purchase_order, order_change, invoice, bill_of_lading, shipping_notice or other. */
  documentType?: string | null
  documentReason?: string | null
  /** Test run: the mailbox the email came from. */
  mailbox?: string | null
  /** New order from email: the run's step for its Submitted Queue row (read, fill, done). */
  stage?: string | null
  /** A revised PO: the order already on the board that it updated. */
  original?: { id: string; name: string } | null
  carrier?: string | null
  senderName?: string | null
  mondayProblems?: string[]
  mondayMatch?: MondayMatch
  sender?: string
  receivedAt?: string
  /** Create QuickBooks invoice: what the order bills. */
  invoiceNumber?: string | null
  shippedDate?: string | null
  distributorName?: string | null
  distributorLegalName?: string | null
  clientName?: string | null
  carrierName?: string | null
  lines?: InvoiceOrderLine[]
  /** A/R follow-up email: the A/R Follow-Ups row. */
  sendStatus?: string | null
  paymentStatus?: string | null
  dueDate?: string | null
  accountingEmail?: string | null
  escalationEmail?: string | null
  files?: Array<{ assetId?: string; fileName?: string; publicUrl?: string | null }>
}

export interface InventoryRun {
  spreadsheetIds?: string[]
  fileName?: string
  chosenBy?: string
  productsCreated?: number
  updated?: number
  datesUpdated?: number
  removed?: number
  inserted?: number
  databaseUpdated?: number
  databaseInserted?: number
  skipped?: string[]
  mode?: string
  flowStep?: number
  /** POP runs list the warehouse file each code came from. */
  files?: Array<{ name: string; modifiedTime?: string; warehouse?: string; codes?: number | null; problem?: string }>
  codesRead?: number
  matched?: number
  catalog?: Array<{ code: string; name: string; pieces: number }>
  created?: Array<{ code: string; name: string; pieces: number }>
  stock?: Array<{
    code: string
    name: string
    available: number
    pieces?: string | number
    allocated?: number
    inBond?: number
  }>
  updates?: Array<{
    item_id: string
    code?: string
    name?: string
    available: number
    allocated?: number
    inBond?: number
    date: string
    warehouse?: string
    before?: string
    unit?: string
  }>
  inserts?: Array<{ code: string; name: string; available: number; product_id?: string; date: string }>
}

export interface LoggedEmail {
  delivery: 'logged' | 'sent'
  to: string[]
  redirectedFrom?: string[]
  subject: string
  fileName?: string
  html?: string
}

export interface AiAnalysis {
  executionId: string
  title: string
  rootCause: string
  explanation: string
  suggestedFixes: string[]
  confidence: 'high' | 'medium' | 'low'
}
