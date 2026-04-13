import {
  AlertCircle,
  Banknote,
  Building2,
  ChevronDown,
  ChevronRight,
  FileStack,
  LoaderCircle,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { useDrugLabelPrint } from '@/components/print/useDrugLabelPrint'
import { useInvoicePrint } from '@/components/print/useInvoicePrint'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type InvoiceRecord = {
  id: string
  invoice_number: string | number | null
  external_patient_id: string | null
  patient_name: string | null
  payment_method: string | null
  payment_status: string | null
  total_amount: number | null
  amount_received: number | null
  change_amount: number | null
  created_at: string
}

type InvoiceLineRecord = {
  id: string
  invoice_id: string
  item_code_snapshot: string | null
  item_name_snapshot: string | null
  quantity: number | null
  unit_price: number | null
  line_total: number | null
  usage_instructions: string | null
}

type PaymentMethodFilter = 'ALL' | 'CASH' | 'TRANSFER' | 'DEBT'
type PaymentStatusFilter = 'ALL' | 'PAID' | 'UNPAID'
type SettlementMethod = 'CASH' | 'TRANSFER'

function formatAmount(value: number | null | undefined) {
  if (value === null || value === undefined) {
    return '0.00'
  }

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function isSameLocalDay(value: string, target: Date) {
  const date = new Date(value)
  return date.getFullYear() === target.getFullYear()
    && date.getMonth() === target.getMonth()
    && date.getDate() === target.getDate()
}

function statusClass(status: string | null) {
  if (status === 'PAID') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  }

  if (status === 'UNPAID') {
    return 'border-amber-200 bg-amber-50 text-amber-700'
  }

  return 'border-slate-200 bg-slate-50 text-slate-700'
}

function paymentMethodClass(method: string | null) {
  if (method === 'CASH') {
    return 'border-blue-200 bg-blue-50 text-blue-700'
  }

  if (method === 'TRANSFER') {
    return 'border-sky-200 bg-sky-50 text-sky-700'
  }

  if (method === 'DEBT') {
    return 'border-amber-200 bg-amber-50 text-amber-700'
  }

  return 'border-slate-200 bg-slate-50 text-slate-700'
}

export function SalesHistoryPage() {
  const { hasPermission } = useAuth()
  const canManagePayments = hasPermission('pos.manage')
  const { isPreparing: isPreparingReceipt, printInvoice, printTemplateNode } = useInvoicePrint()
  const {
    isPreparing: isPreparingLabels,
    printDrugLabels,
    printTemplateNode: drugLabelTemplateNode,
  } = useDrugLabelPrint()
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([])
  const [summaryInvoices, setSummaryInvoices] = useState<InvoiceRecord[]>([])
  const [lineItems, setLineItems] = useState<Record<string, InvoiceLineRecord[]>>({})
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [loadingLineIds, setLoadingLineIds] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('ALL')
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatusFilter>('ALL')
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null)
  const [settlementMethod, setSettlementMethod] = useState<SettlementMethod>('CASH')
  const [settlementAmount, setSettlementAmount] = useState('0')
  const [isSettling, setIsSettling] = useState(false)

  const settlementNumericAmount = Number(settlementAmount || 0)
  const hasDateFilter = Boolean(startDate || endDate)
  const summaryWindowLabel = hasDateFilter ? 'Selected Range' : 'Today'

  async function loadInvoices() {
    setIsLoading(true)
    setError(null)

    try {
      let summaryQuery = supabase
        .from('SUP_Invoices')
        .select('id, invoice_number, external_patient_id, patient_name, payment_method, payment_status, total_amount, amount_received, change_amount, created_at')
        .order('created_at', { ascending: false })
        .limit(1000)

      if (startDate) {
        summaryQuery = summaryQuery.gte('created_at', `${startDate}T00:00:00`)
      }

      if (endDate) {
        summaryQuery = summaryQuery.lt('created_at', `${endDate}T23:59:59.999`)
      }

      let filteredQuery = supabase
        .from('SUP_Invoices')
        .select('id, invoice_number, external_patient_id, patient_name, payment_method, payment_status, total_amount, amount_received, change_amount, created_at')
        .order('created_at', { ascending: false })
        .limit(250)

      if (startDate) {
        filteredQuery = filteredQuery.gte('created_at', `${startDate}T00:00:00`)
      }

      if (endDate) {
        filteredQuery = filteredQuery.lt('created_at', `${endDate}T23:59:59.999`)
      }

      if (paymentMethodFilter !== 'ALL') {
        filteredQuery = filteredQuery.eq('payment_method', paymentMethodFilter)
      }

      if (paymentStatusFilter !== 'ALL') {
        filteredQuery = filteredQuery.eq('payment_status', paymentStatusFilter)
      }

      const [summaryResult, filteredResult] = await Promise.all([
        summaryQuery,
        filteredQuery,
      ])

      if (summaryResult.error) throw summaryResult.error
      if (filteredResult.error) throw filteredResult.error

      setSummaryInvoices((summaryResult.data ?? []) as InvoiceRecord[])
      setInvoices((filteredResult.data ?? []) as InvoiceRecord[])
    } catch (caughtError) {
      setError(getFriendlySupabaseError(caughtError, 'Sales history is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadInvoices()
  }, [startDate, endDate, paymentMethodFilter, paymentStatusFilter])

  const summary = useMemo(() => {
    const today = new Date()
    const revenueSource = hasDateFilter
      ? summaryInvoices
      : summaryInvoices.filter((invoice) => isSameLocalDay(invoice.created_at, today))

    return revenueSource.reduce(
      (accumulator, invoice) => {
        const totalAmount = Number(invoice.total_amount ?? 0)

        accumulator.totalRevenue += totalAmount

        if (invoice.payment_method === 'CASH' && invoice.payment_status === 'PAID') {
          accumulator.cash += totalAmount
        }

        if (invoice.payment_method === 'TRANSFER' && invoice.payment_status === 'PAID') {
          accumulator.transfer += totalAmount
        }

        return accumulator
      },
      {
        totalRevenue: 0,
        cash: 0,
        transfer: 0,
      },
    )
  }, [hasDateFilter, summaryInvoices])

  const outstandingDebt = useMemo(
    () => summaryInvoices.reduce((accumulator, invoice) => {
      if (invoice.payment_status === 'UNPAID') {
        return accumulator + Number(invoice.total_amount ?? 0)
      }

      return accumulator
    }, 0),
    [summaryInvoices],
  )

  function applySettlementLocally(invoiceId: string, method: SettlementMethod, amountReceived: number, changeAmount: number) {
    const updateInvoice = (invoice: InvoiceRecord) => {
      if (invoice.id !== invoiceId) {
        return invoice
      }

      return {
        ...invoice,
        payment_status: 'PAID',
        payment_method: method,
        amount_received: amountReceived,
        change_amount: changeAmount,
      }
    }

    setInvoices((current) => current.map(updateInvoice))
    setSummaryInvoices((current) => current.map(updateInvoice))
  }

  async function toggleInvoice(invoiceId: string) {
    if (expandedIds.has(invoiceId)) {
      setExpandedIds((current) => {
        const next = new Set(current)
        next.delete(invoiceId)
        return next
      })
      return
    }

    setExpandedIds((current) => new Set([...current, invoiceId]))

    if (lineItems[invoiceId]) {
      return
    }

    setLoadingLineIds((current) => new Set([...current, invoiceId]))

    try {
      const { data, error: linesError } = await supabase
        .from('SUP_Invoice_Items')
        .select('id, invoice_id, item_code_snapshot, item_name_snapshot, quantity, unit_price, line_total, usage_instructions')
        .eq('invoice_id', invoiceId)
        .order('id', { ascending: true })

      if (linesError) {
        throw linesError
      }

      setLineItems((current) => ({ ...current, [invoiceId]: (data ?? []) as InvoiceLineRecord[] }))
    } catch {
      setExpandedIds((current) => {
        const next = new Set(current)
        next.delete(invoiceId)
        return next
      })
    } finally {
      setLoadingLineIds((current) => {
        const next = new Set(current)
        next.delete(invoiceId)
        return next
      })
    }
  }

  function openSettlementDialog(invoice: InvoiceRecord) {
    setSelectedInvoice(invoice)
    setSettlementMethod('CASH')
    setSettlementAmount(String(Number(invoice.total_amount ?? 0)))
  }

  async function handlePrintReceipt(invoiceId: string) {
    try {
      await printInvoice(invoiceId, 'THERMAL_80MM')
    } catch (caughtError) {
      toast.error('Receipt print unavailable', {
        description: getFriendlySupabaseError(caughtError),
      })
    }
  }

  async function handlePrintLabels(invoiceId: string) {
    try {
      await printDrugLabels(invoiceId)
    } catch (caughtError) {
      toast.error('Drug label print unavailable', {
        description: getFriendlySupabaseError(caughtError),
      })
    }
  }

  async function handleSettlePayment() {
    if (!selectedInvoice) {
      return
    }

    const totalAmount = Number(selectedInvoice.total_amount ?? 0)
    if (settlementNumericAmount < totalAmount) {
      toast.error('Amount received is insufficient', {
        description: 'Settlement amount must be greater than or equal to the outstanding balance.',
      })
      return
    }

    setIsSettling(true)

    try {
      const changeAmount = settlementMethod === 'CASH'
        ? Math.max(settlementNumericAmount - totalAmount, 0)
        : 0

      const { error: updateError } = await supabase
        .from('SUP_Invoices')
        .update({
          payment_status: 'PAID',
          payment_method: settlementMethod,
          amount_received: settlementNumericAmount,
          change_amount: changeAmount,
        })
        .eq('id', selectedInvoice.id)

      if (updateError) {
        throw updateError
      }

      applySettlementLocally(selectedInvoice.id, settlementMethod, settlementNumericAmount, changeAmount)
      setSelectedInvoice(null)

      toast.success('Debt settled', {
        description: `Invoice ${selectedInvoice.invoice_number ?? selectedInvoice.id} marked as PAID via ${settlementMethod}.`,
      })

      void loadInvoices()
    } catch (caughtError) {
      toast.error('Could not settle payment', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSettling(false)
    }
  }

  return (
    <div className="space-y-4">
      {printTemplateNode}
      {drugLabelTemplateNode}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-blue-200 bg-blue-50 text-blue-700">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Total Revenue ({summaryWindowLabel})</div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-950">{formatAmount(summary.totalRevenue)}</div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Cash In Drawer ({summaryWindowLabel})</div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-950">{formatAmount(summary.cash)}</div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Bank Transfers ({summaryWindowLabel})</div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-950">{formatAmount(summary.transfer)}</div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Outstanding Debt ({hasDateFilter ? 'Selected Range' : 'Unpaid'})</div>
              <div className="mt-1 text-xl font-bold tracking-tight text-slate-950">{formatAmount(outstandingDebt)}</div>
            </div>
          </div>
        </div>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-5 sm:px-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Sales History & Debt Management</h1>
            <p className="mt-1 text-sm text-slate-500">
              Review invoices, track payment channels, and settle member debt balances.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadInvoices()}
            disabled={isLoading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            Refresh
          </button>
        </div>

        <div className="grid gap-3 border-b border-slate-200 px-6 py-4 sm:grid-cols-2 lg:grid-cols-5 sm:px-8">
          <div className="space-y-1.5">
            <label htmlFor="sales_history_start" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
              Start Date
            </label>
            <input
              id="sales_history_start"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sales_history_end" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
              End Date
            </label>
            <input
              id="sales_history_end"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sales_history_method" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
              Payment Method
            </label>
            <select
              id="sales_history_method"
              value={paymentMethodFilter}
              onChange={(event) => setPaymentMethodFilter(event.target.value as PaymentMethodFilter)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            >
              <option value="ALL">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="TRANSFER">Transfer</option>
              <option value="DEBT">Debt</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sales_history_status" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
              Payment Status
            </label>
            <select
              id="sales_history_status"
              value={paymentStatusFilter}
              onChange={(event) => setPaymentStatusFilter(event.target.value as PaymentStatusFilter)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="UNPAID">Unpaid</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setStartDate('')
                setEndDate('')
                setPaymentMethodFilter('ALL')
                setPaymentStatusFilter('ALL')
              }}
              className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {error ? (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-900 sm:px-8">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <div className="flex min-h-72 items-center justify-center text-slate-500">
            <LoaderCircle className="mr-3 h-5 w-5 animate-spin" />
            Loading sales history...
          </div>
        ) : (
          <div className="overflow-x-auto px-4 py-4 sm:px-6 sm:py-6">
            <Table className="min-w-[980px]">
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead className="w-8" />
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Patient Name</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Payment Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.length > 0 ? (
                  invoices.map((invoice) => {
                    const isExpanded = expandedIds.has(invoice.id)
                    const isLoadingLines = loadingLineIds.has(invoice.id)
                    const lines = lineItems[invoice.id] ?? []
                    const unpaid = invoice.payment_status === 'UNPAID'

                    return (
                      <Fragment key={invoice.id}>
                        <TableRow className="cursor-pointer hover:bg-slate-50" onClick={() => void toggleInvoice(invoice.id)}>
                          <TableCell className="w-8 pr-0">
                            {isLoadingLines ? (
                              <LoaderCircle className="h-4 w-4 animate-spin text-slate-400" />
                            ) : isExpanded ? (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-slate-400" />
                            )}
                          </TableCell>
                          <TableCell className="font-semibold text-slate-900">{String(invoice.invoice_number ?? invoice.id)}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-slate-700">{formatDateTime(invoice.created_at)}</TableCell>
                          <TableCell>
                            <div className="font-medium text-slate-900">{invoice.patient_name ?? 'Walk-in / Counter Patient'}</div>
                            <div className="text-[11px] text-slate-400">{invoice.external_patient_id ?? '—'}</div>
                          </TableCell>
                          <TableCell className="text-right font-semibold text-slate-900 tabular-nums">{formatAmount(invoice.total_amount)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={cn('rounded-full px-3 py-1 font-medium', paymentMethodClass(invoice.payment_method))}>
                              {(invoice.payment_method ?? 'UNKNOWN').toLowerCase()}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={cn('rounded-full px-3 py-1 font-medium', statusClass(invoice.payment_status))}>
                              {(invoice.payment_status ?? 'UNKNOWN').toLowerCase()}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isPreparingReceipt}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handlePrintReceipt(invoice.id)
                                }}
                                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isPreparingReceipt ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Receipt className="h-3.5 w-3.5" />}
                                Print Receipt
                              </button>
                              <button
                                type="button"
                                disabled={isPreparingLabels}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void handlePrintLabels(invoice.id)
                                }}
                                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isPreparingLabels ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <FileStack className="h-3.5 w-3.5" />}
                                Print Label
                              </button>
                              {unpaid ? (
                                <button
                                  type="button"
                                  disabled={!canManagePayments}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    openSettlementDialog(invoice)
                                  }}
                                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Banknote className="h-3.5 w-3.5" />
                                  Settle Payment
                                </button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>

                        {isExpanded ? (
                          <TableRow className="bg-slate-50/70">
                            <TableCell colSpan={8} className="px-6 py-0">
                              <div className="border-l-2 border-slate-200 py-3 pl-4">
                                <div className="mb-3 flex flex-wrap gap-4 text-[11px] text-slate-500">
                                  <div>Amount received: <span className="font-semibold text-slate-800">{formatAmount(invoice.amount_received)}</span></div>
                                  <div>Change: <span className="font-semibold text-slate-800">{formatAmount(invoice.change_amount)}</span></div>
                                </div>

                                {lines.length > 0 ? (
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="text-left">
                                        <th className="pb-2 font-medium text-slate-500">Item</th>
                                        <th className="w-16 pb-2 text-center font-medium text-slate-500">Qty</th>
                                        <th className="w-24 pb-2 text-right font-medium text-slate-500">Unit Price</th>
                                        <th className="w-56 pb-2 font-medium text-slate-500">Usage</th>
                                        <th className="w-24 pb-2 text-right font-medium text-slate-500">Total</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {lines.map((line) => (
                                        <tr key={line.id}>
                                          <td className="py-1.5 text-slate-800">
                                            <div className="font-medium">{line.item_name_snapshot ?? 'Unknown item'}</div>
                                            <div className="text-[10px] text-slate-400">{line.item_code_snapshot ?? 'ITEM'}</div>
                                          </td>
                                          <td className="py-1.5 text-center tabular-nums text-slate-700">{line.quantity ?? 0}</td>
                                          <td className="py-1.5 text-right tabular-nums text-slate-700">{formatAmount(line.unit_price)}</td>
                                          <td className="py-1.5 text-[11px] text-slate-500">{line.usage_instructions?.trim() || '—'}</td>
                                          <td className="py-1.5 text-right tabular-nums font-medium text-slate-900">{formatAmount(line.line_total)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                ) : (
                                  <div className="py-3 text-[12px] text-slate-400">No line items found for this invoice.</div>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="py-14 text-center text-sm text-slate-400">
                      No invoices match the current filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <Dialog open={Boolean(selectedInvoice)} onOpenChange={(open) => { if (!open) setSelectedInvoice(null) }}>
        <DialogContent className="max-w-lg rounded-[1.75rem] p-6 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-950">Settle Payment</DialogTitle>
            <DialogDescription className="text-[13px] leading-6 text-slate-600">
              Settle the outstanding balance for invoice {selectedInvoice ? String(selectedInvoice.invoice_number ?? selectedInvoice.id) : '—'}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-600">
              <div className="flex justify-between">
                <span>Patient</span>
                <span className="font-semibold text-slate-900">{selectedInvoice?.patient_name ?? 'Walk-in / Counter Patient'}</span>
              </div>
              <div className="mt-2 flex justify-between">
                <span>Outstanding Balance</span>
                <span className="font-semibold text-slate-900">{formatAmount(selectedInvoice?.total_amount)}</span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="settlement_method" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  Payment Method
                </label>
                <select
                  id="settlement_method"
                  value={settlementMethod}
                  onChange={(event) => setSettlementMethod(event.target.value as SettlementMethod)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="CASH">CASH</option>
                  <option value="TRANSFER">TRANSFER</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="settlement_amount" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  Amount Received
                </label>
                <input
                  id="settlement_amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={settlementAmount}
                  onChange={(event) => setSettlementAmount(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setSelectedInvoice(null)}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => { void handleSettlePayment() }}
              disabled={!selectedInvoice || isSettling || !canManagePayments}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-[13px] font-semibold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isSettling ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              {isSettling ? 'Saving...' : 'Mark as Paid'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}