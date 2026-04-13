import { AlertCircle, ChevronDown, ChevronRight, FileStack, FileText, LoaderCircle, Receipt, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { useDrugLabelPrint } from '@/components/print/useDrugLabelPrint'
import { useInvoicePrint } from '@/components/print/useInvoicePrint'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type InvoiceRecord = {
  id: string
  invoice_number: string
  external_patient_id: string | null
  patient_name: string | null
  visit_id: string | null
  location_id: string | null
  status: string
  total_amount: number | null
  created_at: string
  created_by: string | null
}

type InvoiceItemRecord = {
  id: string
  invoice_id: string
  item_code_snapshot: string | null
  item_name_snapshot: string | null
  quantity: number
  unit_price: number
  discount_amount: number | null
  tax_amount: number | null
  line_total: number | null
  usage_instructions: string | null
}

type InvoiceListProps = {
  refreshKey: number
}

const STATUS_BADGE: Record<string, string> = {
  PAID: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  DRAFT: 'border-amber-200 bg-amber-50 text-amber-700',
  VOIDED: 'border-red-200 bg-red-50 text-red-600',
  PENDING: 'border-blue-200 bg-blue-50 text-blue-700',
}

function getStatusClass(status: string) {
  return STATUS_BADGE[status.toUpperCase()] ?? 'border-slate-200 bg-slate-50 text-slate-700'
}

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

function fmt(n: number | null) {
  if (n === null || n === undefined) return '—'
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}

export function InvoiceList({ refreshKey }: InvoiceListProps) {
  const { isPreparing, printInvoice, printTemplateNode } = useInvoicePrint()
  const { isPreparing: isPreparingLabels, printDrugLabels, printTemplateNode: drugLabelTemplateNode } = useDrugLabelPrint()
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([])
  const [lineItems, setLineItems] = useState<Record<string, InvoiceItemRecord[]>>({})
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [loadingLineIds, setLoadingLineIds] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadInvoices() {
    setIsLoading(true)
    setError(null)

    try {
      const { data, error: invoiceError } = await supabase
        .from('SUP_Invoices')
        .select('id, invoice_number, external_patient_id, patient_name, visit_id, location_id, status, total_amount, created_at, created_by')
        .order('created_at', { ascending: false })
        .limit(100)

      if (invoiceError) {
        throw invoiceError
      }

      setInvoices(data ?? [])
    } catch (err) {
      setError(getFriendlySupabaseError(err, 'Invoice data is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadInvoices()
  }, [refreshKey])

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

    // Already fetched
    if (lineItems[invoiceId]) {
      return
    }

    setLoadingLineIds((current) => new Set([...current, invoiceId]))

    try {
      const { data: lines, error: lineError } = await supabase
        .from('SUP_Invoice_Items')
        .select('id, invoice_id, item_code_snapshot, item_name_snapshot, quantity, unit_price, discount_amount, tax_amount, line_total, usage_instructions')
        .eq('invoice_id', invoiceId)
        .order('id', { ascending: true })

      if (lineError) {
        throw lineError
      }

      setLineItems((current) => ({ ...current, [invoiceId]: (lines ?? []) as InvoiceItemRecord[] }))
    } catch (err) {
      // Silently collapse on error — user can retry by toggling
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

  return (
    <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
      {printTemplateNode}
      {drugLabelTemplateNode}
      <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">Recent Invoices</h2>
          <p className="mt-1 text-sm text-slate-500">
            {isLoading ? 'Loading...' : `${invoices.length} invoice${invoices.length === 1 ? '' : 's'} (latest 100)`}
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

      {error ? (
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-900 sm:px-8">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex min-h-64 items-center justify-center text-slate-500">
          <LoaderCircle className="mr-3 h-5 w-5 animate-spin" />
          Loading invoices...
        </div>
      ) : (
        <>
        <div className="overflow-x-auto px-4 py-4 sm:px-6 sm:py-6">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="w-8" />
                <TableHead>Invoice #</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>External Patient ID / HN</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Print</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length > 0 ? (
                invoices.map((invoice) => {
                  const isExpanded = expandedIds.has(invoice.id)
                  const isLoadingLines = loadingLineIds.has(invoice.id)
                  const lines = lineItems[invoice.id] ?? []

                  return (
                    <>
                      <TableRow
                        key={invoice.id}
                        className="cursor-pointer hover:bg-slate-50"
                        onClick={() => void toggleInvoice(invoice.id)}
                      >
                        <TableCell className="w-8 pr-0">
                          {isLoadingLines ? (
                            <LoaderCircle className="h-4 w-4 animate-spin text-slate-400" />
                          ) : isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                        </TableCell>
                        <TableCell className="font-semibold text-slate-900">{invoice.invoice_number}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-slate-700">
                          {formatDateTime(invoice.created_at)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn('rounded-full px-3 py-1 font-medium', getStatusClass(invoice.status))}
                          >
                            {invoice.status.charAt(0) + invoice.status.slice(1).toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[180px] truncate font-mono text-xs text-slate-500">
                            <div>{invoice.external_patient_id ?? invoice.visit_id ?? '—'}</div>
                            <div className="truncate text-[10px] text-slate-400">{invoice.patient_name ?? '—'}</div>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-slate-900 tabular-nums">
                          ${fmt(invoice.total_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void printInvoice(invoice.id, 'A4').catch((caughtError) => {
                                  toast.error('Invoice print unavailable', {
                                    description: getFriendlySupabaseError(caughtError),
                                  })
                                })
                              }}
                              className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[10px] font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              A4
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                void printInvoice(invoice.id, 'THERMAL_80MM').catch((caughtError) => {
                                  toast.error('Receipt print unavailable', {
                                    description: getFriendlySupabaseError(caughtError),
                                  })
                                })
                              }}
                              className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              80mm
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>

                      {isExpanded && lines.length > 0 && (
                        <TableRow key={`${invoice.id}-lines`} className="bg-slate-50/60">
                          <TableCell colSpan={7} className="px-6 py-0">
                            <div className="border-l-2 border-slate-200 pl-4 py-3">
                              <div className="mb-3 flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void printInvoice(invoice.id, 'A4').catch((caughtError) => {
                                      toast.error('Invoice print unavailable', {
                                        description: getFriendlySupabaseError(caughtError),
                                      })
                                    })
                                  }}
                                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[10px] font-semibold text-blue-700 transition hover:bg-blue-100"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  Print Invoice
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void printDrugLabels(invoice.id).catch((caughtError) => {
                                      toast.error('Drug label print unavailable', {
                                        description: getFriendlySupabaseError(caughtError),
                                      })
                                    })
                                  }}
                                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50"
                                >
                                  <FileStack className="h-3.5 w-3.5" />
                                  Print All Labels
                                </button>
                              </div>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-left">
                                    <th className="pb-2 font-medium text-slate-500">Item</th>
                                    <th className="pb-2 font-medium text-slate-500 text-center w-16">Qty</th>
                                    <th className="pb-2 font-medium text-slate-500 text-right w-24">Unit Price</th>
                                    <th className="pb-2 font-medium text-slate-500 w-56">Usage</th>
                                    <th className="pb-2 font-medium text-slate-500 text-right w-24">Total</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {lines.map((line) => (
                                    <tr key={line.id}>
                                      <td className="py-1.5 text-slate-800">
                                        <div className="font-medium">{line.item_name_snapshot ?? 'Unknown item'}</div>
                                        <div className="text-[10px] text-slate-400">{line.item_code_snapshot ?? 'ITEM'}</div>
                                      </td>
                                      <td className="py-1.5 text-center tabular-nums text-slate-700">
                                        {line.quantity}
                                      </td>
                                      <td className="py-1.5 text-right tabular-nums text-slate-700">
                                        ${fmt(line.unit_price)}
                                      </td>
                                      <td className="py-1.5 text-[11px] text-slate-500">
                                        {line.usage_instructions?.trim() || '—'}
                                      </td>
                                      <td className="py-1.5 text-right tabular-nums font-medium text-slate-900">
                                        ${fmt(line.line_total)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}

                      {isExpanded && !isLoadingLines && lines.length === 0 && (
                        <TableRow key={`${invoice.id}-empty`} className="bg-slate-50/60">
                          <TableCell colSpan={7} className="py-3 text-center text-xs text-slate-500">
                            No line items found for this invoice.
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  )
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-slate-500">
                    No invoices yet. Complete a sale from the New Sale tab to generate the first invoice.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {isPreparing ? (
          <div className="border-t border-slate-100 px-6 py-3 text-[11px] text-slate-500">
            Preparing printable document...
          </div>
        ) : isPreparingLabels ? (
          <div className="border-t border-slate-100 px-6 py-3 text-[11px] text-slate-500">
            Preparing drug labels...
          </div>
        ) : null}
        </>
      )}
    </section>
  )
}
