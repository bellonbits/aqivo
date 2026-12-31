export type WorkflowLifecycleStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'FAILED' | 'ARCHIVED'
export type WorkflowCategory =
  | 'Customer Support'
  | 'Invoice Processing'
  | 'Finance'
  | 'Operations'
  | 'Data Processing'
  | 'Custom'

export type WorkflowNodeCategory = 'trigger' | 'ai' | 'condition' | 'action' | 'integration' | 'utility'

export interface WorkflowNodeData {
  label: string
  category: WorkflowNodeCategory
  nodeType: string
  description: string
  requiredConfigKey?: string
  config: Record<string, string | number | boolean>
  outputMapping?: string
  errorHandling?: 'FAIL' | 'CONTINUE' | 'RETRY'
  retryCount?: number
  timeoutSec?: number
  planned?: boolean
}

export interface WorkflowGraphNode {
  id: string
  x: number
  y: number
  data: WorkflowNodeData
}

export interface WorkflowGraphEdge {
  id: string
  source: string
  target: string
}

export interface WorkflowGraph {
  nodes: WorkflowGraphNode[]
  edges: WorkflowGraphEdge[]
}

export interface WorkflowVersionEntry {
  version: number
  author: string
  created_at: string
  summary: string
  graph: WorkflowGraph
}

export interface WorkflowDefinitionItem {
  id: string
  name: string
  description: string
  category: WorkflowCategory | string
  trigger_type: string
  lifecycle_status: WorkflowLifecycleStatus
  requires_approval: boolean
  retry_limit: number
  is_active: boolean
  conditions: Record<string, unknown>
  actions: string[]
  graph: WorkflowGraph
  settings: {
    retry_limit: number
    backoff_seconds: number
    timeout_seconds: number
    concurrency_limit: number
    notify_on_failure: boolean
  }
  versions: WorkflowVersionEntry[]
  owner_name: string
  executions_count: number
  success_rate: number | null
  last_execution_at: string | null
  updated_at: string | null
  created_at: string | null
}

export interface WorkflowExecutionItem {
  id: string
  workflow_id: string | null
  workflow_name: string
  trigger_type: string
  entity_type: string
  entity_id: string
  status: string
  steps_log: Array<Record<string, unknown>>
  error_message?: string | null
  created_at: string | null
}

export interface NodeCatalogEntry {
  nodeType: string
  label: string
  category: WorkflowNodeCategory
  description: string
  requiredConfigKey?: string
  defaultConfig: Record<string, string | number | boolean>
  planned?: boolean
}

export const NODE_CATALOG: NodeCatalogEntry[] = [
  // Triggers
  { nodeType: 'EMAIL_RECEIVED', label: 'Incoming email', category: 'trigger', description: 'Starts when a customer or supplier email arrives.', requiredConfigKey: 'mailbox', defaultConfig: { mailbox: 'support@company.com' } },
  { nodeType: 'CUSTOMER_COMPLAINT', label: 'New customer complaint', category: 'trigger', description: 'Starts when a complaint case enters Customer Ops.', defaultConfig: { priority: 'ALL' } },
  { nodeType: 'INVOICE_UPLOADED', label: 'New invoice received', category: 'trigger', description: 'Starts when a supplier invoice is uploaded or synced.', defaultConfig: { currency: 'KES' } },
  { nodeType: 'SCHEDULED', label: 'Scheduled execution', category: 'trigger', description: 'Runs on a cron or interval schedule.', requiredConfigKey: 'cron', defaultConfig: { cron: '0 8 * * 1-5' } },
  { nodeType: 'WEBHOOK', label: 'Webhook received', category: 'trigger', description: 'Starts on verified inbound HTTP webhook.', defaultConfig: { verify_hmac: true } },
  { nodeType: 'MANUAL', label: 'Manual execution', category: 'trigger', description: 'Triggered manually by an authorized operator.', defaultConfig: {} },
  { nodeType: 'EXTERNAL_EVENT', label: 'External application event', category: 'trigger', description: 'Starts from connected e-commerce or ERP event.', defaultConfig: { source: 'SHOPIFY' } },

  // AI Processing
  { nodeType: 'AI_CLASSIFY_REQUEST', label: 'Classify customer request', category: 'ai', description: 'Categorizes complaint intent, urgency, and sentiment.', defaultConfig: { confidence_min: 0.75 } },
  { nodeType: 'AI_EXTRACT_INVOICE', label: 'Extract invoice information', category: 'ai', description: 'Extracts supplier, line items, VAT, and totals via OCR.', defaultConfig: { ocr_mode: 'STRICT' } },
  { nodeType: 'AI_GENERATE_DRAFT', label: 'Generate response draft', category: 'ai', description: 'Drafts a grounded reply using verified Knowledge Base facts.', defaultConfig: { tone: 'professional' } },
  { nodeType: 'AI_SUMMARIZE_DOCS', label: 'Summarize documents', category: 'ai', description: 'Produces a structured summary with source citations.', defaultConfig: { max_tokens: 400 } },
  { nodeType: 'AI_DETECT_INTENT', label: 'Identify customer intent', category: 'ai', description: 'Detects refund, replacement, billing, or delivery intent.', defaultConfig: {} },
  { nodeType: 'AI_EXTRACT_STRUCTURED', label: 'Extract structured information', category: 'ai', description: 'Maps unstructured text into validated JSON schema.', defaultConfig: {} },
  { nodeType: 'AI_MATCH_RECORDS', label: 'Match documents to records', category: 'ai', description: 'Matches invoices or emails against orders and POs.', defaultConfig: {} },

  // Conditions
  { nodeType: 'COND_IF_ELSE', label: 'If / Else', category: 'condition', description: 'Deterministic branch based on field expression.', requiredConfigKey: 'expression', defaultConfig: { expression: 'amount > 5000' } },
  { nodeType: 'COND_AMOUNT_THRESHOLD', label: 'Amount threshold', category: 'condition', description: 'Routes high-value transactions to approval.', requiredConfigKey: 'threshold', defaultConfig: { threshold: 25000, currency: 'KES' } },
  { nodeType: 'COND_SUPPLIER_MATCH', label: 'Supplier match', category: 'condition', description: 'Checks supplier verification against Data Sources.', defaultConfig: { require_verified: true } },
  { nodeType: 'COND_ORDER_MATCH', label: 'Customer order match', category: 'condition', description: 'Verifies order ID and delivery window.', defaultConfig: {} },
  { nodeType: 'COND_POLICY_CHECK', label: 'Policy validation', category: 'condition', description: 'Evaluates deterministic refund/approval policies.', defaultConfig: { policy: 'DEFAULT' } },
  { nodeType: 'COND_CONFIDENCE', label: 'Confidence threshold', category: 'condition', description: 'Escalates if AI confidence is below threshold.', defaultConfig: { min_confidence: 0.8 } },
  { nodeType: 'COND_DUPLICATE', label: 'Duplicate detection', category: 'condition', description: 'Blocks duplicate invoice numbers or repeated events.', defaultConfig: {} },
  { nodeType: 'COND_APPROVAL_REQUIRED', label: 'Approval required', category: 'condition', description: 'Deterministic human-in-the-loop gate.', defaultConfig: { role: 'FINANCE_APPROVER' } },

  // Actions
  { nodeType: 'ACT_CREATE_TICKET', label: 'Create support ticket', category: 'action', description: 'Creates a tracked Customer Ops case.', defaultConfig: {} },
  { nodeType: 'ACT_SEND_EMAIL', label: 'Send email', category: 'action', description: 'Dispatches approved reply via transactional outbox.', defaultConfig: { require_approval: true } },
  { nodeType: 'ACT_UPDATE_ORDER', label: 'Update order', category: 'action', description: 'Updates order status or fulfillment metadata.', defaultConfig: {} },
  { nodeType: 'ACT_CREATE_INVOICE', label: 'Create invoice record', category: 'action', description: 'Persists validated supplier invoice in AP ledger.', defaultConfig: {} },
  { nodeType: 'ACT_REQUEST_APPROVAL', label: 'Request human approval', category: 'action', description: 'Routes item to Review Queue for sign-off.', defaultConfig: { sla_hours: 24 } },
  { nodeType: 'ACT_NOTIFY_ADMIN', label: 'Notify administrator', category: 'action', description: 'Sends alert to workspace ops channel.', defaultConfig: {} },
  { nodeType: 'ACT_UPDATE_CRM', label: 'Update CRM', category: 'action', description: 'Syncs customer outcome to connected CRM.', defaultConfig: {} },
  { nodeType: 'ACT_CALL_API', label: 'Call external API', category: 'action', description: 'Executes signed HTTP request with retries.', requiredConfigKey: 'url', defaultConfig: { url: 'https://api.example.com/hook' } },

  // Integrations
  { nodeType: 'INT_EMAIL', label: 'Email (Gmail / Outlook)', category: 'integration', description: 'Reads or sends via connected mailbox.', defaultConfig: { provider: 'GMAIL' } },
  { nodeType: 'INT_ECOMMERCE', label: 'E-commerce (Shopify / Woo)', category: 'integration', description: 'Fetches orders and customer records.', defaultConfig: { provider: 'SHOPIFY' } },
  { nodeType: 'INT_ACCOUNTING', label: 'Accounting system', category: 'integration', description: 'Exports approved invoices and reconciles suppliers.', defaultConfig: { provider: 'ACCOUNTING' } },
  { nodeType: 'INT_CRM', label: 'CRM connector', category: 'integration', description: 'Syncs contacts and case notes.', defaultConfig: { provider: 'CRM' } },
  { nodeType: 'INT_REST_API', label: 'REST API', category: 'integration', description: 'Custom REST endpoint integration.', defaultConfig: {} },
  { nodeType: 'INT_WEBHOOKS', label: 'Webhooks', category: 'integration', description: 'Signed outbound webhook delivery.', defaultConfig: {} },
  { nodeType: 'INT_STORAGE', label: 'Document storage (S3)', category: 'integration', description: 'Stores PDFs and attachments securely.', defaultConfig: {} },

  // Utilities
  { nodeType: 'UTIL_DELAY', label: 'Delay', category: 'utility', description: 'Pauses execution for configured duration.', defaultConfig: { seconds: 60 } },
  { nodeType: 'UTIL_TRANSFORM', label: 'Data transformation', category: 'utility', description: 'Normalizes fields and currency values.', defaultConfig: {} },
  { nodeType: 'UTIL_VARIABLE', label: 'Variable assignment', category: 'utility', description: 'Sets workflow context variables.', defaultConfig: {} },
  { nodeType: 'UTIL_MERGE', label: 'Merge', category: 'utility', description: 'Joins parallel branches.', defaultConfig: {} },
  { nodeType: 'UTIL_SPLIT', label: 'Split', category: 'utility', description: 'Splits batch items for processing.', defaultConfig: {} },
  { nodeType: 'UTIL_VALIDATE', label: 'Validation', category: 'utility', description: 'Deterministic schema and required-field check.', defaultConfig: {} },
  { nodeType: 'UTIL_RETRY', label: 'Retry', category: 'utility', description: 'Configures exponential backoff retry policy.', defaultConfig: { max_retries: 3 } },
  { nodeType: 'UTIL_STOP', label: 'Stop workflow', category: 'utility', description: 'Cleanly terminates execution branch.', defaultConfig: {} },
]

export const WORKFLOW_TEMPLATES: Array<{
  id: string
  name: string
  description: string
  category: WorkflowCategory
  trigger_type: string
  graph: WorkflowGraph
}> = [
  {
    id: 'tpl-invoice-po',
    name: 'Invoice Triage & PO Match',
    description: 'Extract invoice PDFs, verify supplier & PO match, gate high-value invoices for human approval.',
    category: 'Invoice Processing' as WorkflowCategory,
    trigger_type: 'INVOICE_UPLOADED',
    graph: {
      nodes: [
        { id: 'n1', x: 60, y: 110, data: { label: 'New invoice received', category: 'trigger' as const, nodeType: 'INVOICE_UPLOADED', description: 'Starts on invoice upload', config: { currency: 'KES' } } },
        { id: 'n2', x: 310, y: 110, data: { label: 'Extract invoice information', category: 'ai' as const, nodeType: 'AI_EXTRACT_INVOICE', description: 'OCR & line-item extraction', config: { ocr_mode: 'STRICT' } } },
        { id: 'n3', x: 560, y: 110, data: { label: 'Supplier match', category: 'condition' as const, nodeType: 'COND_SUPPLIER_MATCH', description: 'Verify supplier & PO', config: { require_verified: true } } },
        { id: 'n4', x: 810, y: 110, data: { label: 'Request human approval', category: 'action' as const, nodeType: 'ACT_REQUEST_APPROVAL', description: 'Send to Review Queue', config: { sla_hours: 24 } } },
      ],
      edges: [
        { id: 'e1-2', source: 'n1', target: 'n2' },
        { id: 'e2-3', source: 'n2', target: 'n3' },
        { id: 'e3-4', source: 'n3', target: 'n4' },
      ],
    },
  },
  {
    id: 'tpl-customer-refund',
    name: 'Customer Refund Policy Gate',
    description: 'Classify customer complaint, match order, evaluate refund policy, and queue draft reply for approval.',
    category: 'Customer Support' as WorkflowCategory,
    trigger_type: 'CUSTOMER_COMPLAINT',
    graph: {
      nodes: [
        { id: 'n1', x: 60, y: 110, data: { label: 'New customer complaint', category: 'trigger' as const, nodeType: 'CUSTOMER_COMPLAINT', description: 'Customer Ops inbox', config: { priority: 'ALL' } } },
        { id: 'n2', x: 310, y: 110, data: { label: 'Classify customer request', category: 'ai' as const, nodeType: 'AI_CLASSIFY_REQUEST', description: 'Detect intent & urgency', config: { confidence_min: 0.75 } } },
        { id: 'n3', x: 560, y: 110, data: { label: 'Policy validation', category: 'condition' as const, nodeType: 'COND_POLICY_CHECK', description: 'Deterministic refund rules', config: { policy: 'DEFAULT' } } },
        { id: 'n4', x: 810, y: 110, data: { label: 'Request human approval', category: 'action' as const, nodeType: 'ACT_REQUEST_APPROVAL', description: 'Approve before sending', config: { sla_hours: 12 } } },
      ],
      edges: [
        { id: 'e1-2', source: 'n1', target: 'n2' },
        { id: 'e2-3', source: 'n2', target: 'n3' },
        { id: 'e3-4', source: 'n3', target: 'n4' },
      ],
    },
  },
]
