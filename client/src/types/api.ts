export type ApiHealthResponse = {
  success: boolean
  message: string
  timestamp: string
}

export type ApiSuccess<T> = {
  success: true
  message: string
  data: T
}

export type ApiErrorBody = {
  success: false
  message: string
  error?: {
    code: string
    details?: unknown
  }
}

export type Pagination = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type ListResult<T> = {
  items: T[]
  pagination: Pagination
}

export type InvoiceStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'DISPUTED'
  | 'CANCELLED'

export type ReminderStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PAUSED'
  | 'SENT'
  | 'FAILED'
  | 'CANCELLED'

export type PaymentVerificationStatus = 'PENDING' | 'VERIFIED' | 'FAILED'

export type Business = {
  id: string
  ownerId: string
  businessName: string
  email: string
  phone: string | null
  address: string | null
  logoUrl: string | null
  currency: string
  timezone: string
  createdAt: string
  updatedAt: string
}

export type Customer = {
  id: string
  businessId: string
  name: string
  email: string | null
  phone: string | null
  companyName: string | null
  createdAt: string
  updatedAt: string
}

export type Invoice = {
  id: string
  businessId: string
  customerId: string
  invoiceNumber: string
  description: string | null
  amount: string
  amountPaid: string
  currency: string
  issueDate: string
  dueDate: string
  paymentUrl: string | null
  publicToken: string | null
  status: InvoiceStatus
  isOverdue: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
    email: string | null
    companyName: string | null
  }
}

export type Reminder = {
  id: string
  sequenceId: string
  invoiceId: string
  invoiceNumber: string
  stage: number
  subject: string
  message: string
  scheduledAt: string
  approvedAt: string | null
  pausedAt: string | null
  sentAt: string | null
  providerMessageId: string | null
  deliveryStatus: string | null
  retryCount: number
  nextRetryAt: string | null
  lastAttemptAt: string | null
  failureReason: string | null
  status: ReminderStatus
  timezone: string
  sequence: {
    id: string
    isActive: boolean
    requiresApproval: boolean
  }
  createdAt: string
  updatedAt: string
}

export type ReminderPreview = {
  stageTitle: string
  subject: string
  html: string
  text: string
}

export type Payment = {
  id: string
  invoiceId: string
  invoiceNumber: string
  amount: string
  currency: string
  paymentMethod: string
  transactionReference: string | null
  paymentDate: string
  verificationStatus: PaymentVerificationStatus
  source: 'manual' | 'verified' | 'failed'
  createdAt: string
}

export type Activity = {
  id: string
  businessId: string
  invoiceId: string | null
  activityType: string
  description: string
  metadata: Record<string, unknown> | null
  createdAt: string
}

export type PaymentPromiseItem = {
  id: string
  invoiceId: string
  invoiceNumber: string
  customerName: string
  promisedDate: string
  customerNote: string | null
  status: string
  createdAt: string
}

export type PublicPaymentPromise = {
  promisedDate: string
  customerNote: string | null
  status: string
  createdAt: string
}

export type PublicDispute = {
  reason: string
  description: string
  status: string
  createdAt: string
}

export type PublicInvoice = {
  invoiceNumber: string
  description: string | null
  amount: string
  amountPaid: string
  remaining: string
  currency: string
  issueDate: string
  dueDate: string
  status: InvoiceStatus
  isOverdue: boolean
  paymentUrl: string | null
  business: {
    businessName: string
    email: string
    phone: string | null
    address: string | null
    logoUrl: string | null
  }
  customer: {
    name: string
    companyName: string | null
  }
  paymentPromises: PublicPaymentPromise[]
  disputes: PublicDispute[]
}
