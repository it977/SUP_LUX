import type { ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CircleDollarSign,
  FileDown,
  Filter,
  LoaderCircle,
  PackageSearch,
  Wallet,
} from 'lucide-react'
import { useReactToPrint } from 'react-to-print'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'

import { ExecutiveSummaryTemplate, type ExecutiveSummaryDocument } from '@/components/print/ReportPrintTemplates'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { loadHospitalBrandingSettings } from '@/lib/system-settings'
import { supabase } from '@/lib/supabase'

type DateRangePreset = 'TODAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'CUSTOM'
type WriteOffReasonFilter = 'ALL' | 'EXPIRED' | 'DAMAGED' | 'OTHER'

type FinancialLogRecord = {
  id: string
  transaction_type: 'REVENUE' | 'EXPENSE' | 'LOSS'
  amount: number
  transaction_date: string
  reference_type: string | null
  notes: string | null
  reason_code: 'EXPIRED' | 'DAMAGED' | 'OTHER' | null
}

type ExpenseLogRecord = {
  id: string
  expense_date: string
  category: string
  amount: number
  payment_method: 'CASH' | 'BANK'
  receipt_path: string | null
  receipt_file_name: string | null
  notes: string | null
  created_at: string
}

type PostedInvoiceRecord = {
  id: string
  total_amount: number
  posted_at: string | null
  created_at: string
  status: string
}

type SaleCostRecord = {
  invoice_id: string | null
  quantity_change: number
  unit_cost: number
  created_at: string
}

type InventoryLotRecord = {
  id: string
  item_id: string
  quantity_on_hand: number
  unit_cost: number
  expiration_date: string | null
  status: string
  item_code: string
  item_name: string
  item_type: string
  is_active: boolean
}

type PendingWriteOffRecord = {
  id: string
  item_id: string
  item_lot_id: string
  requested_qty: number
  unit_cost: number
  reason_code: 'EXPIRED' | 'DAMAGED' | 'OTHER'
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'
  notes: string | null
  created_at: string
  item_code: string
  item_name: string
  lot_number: string
}

type AnalyticsSummary = {
  totalInventoryValue: number
  spendInRange: number
  revenueInRange: number
  expiryRiskValue: number
}

type ProfitAndLossSummary = {
  totalSales: number
  cogs: number
  totalExpenses: number
  netProfit: number
}

type TrendPoint = {
  period: string
  revenue: number
  expense: number
}

type IncomeExpensePoint = {
  period: string
  income: number
  expense: number
}

type CategoryPoint = {
  name: string
  value: number
  color: string
}

type ExpiringRiskRow = {
  item_id: string
  item_code: string
  item_name: string
  item_type: string
  daysUntilExpiry: number
  valueAtRisk: number
}

const CATEGORY_COLORS = ['#2563eb', '#0f172a', '#0ea5e9', '#14b8a6', '#38bdf8', '#64748b']

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function endOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999)
}

function addMonths(date: Date, monthOffset: number) {
  return new Date(date.getFullYear(), date.getMonth() + monthOffset, 1)
}

function formatDateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatCompactCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount)
}

function formatItemType(itemType: string) {
  return itemType.charAt(0) + itemType.slice(1).toLowerCase()
}

function formatTooltipCurrency(value: string | number | ReadonlyArray<string | number> | undefined) {
  if (Array.isArray(value)) {
    return value.map((entry) => formatCurrency(Number(entry ?? 0))).join(', ')
  }

  return formatCurrency(Number(value ?? 0))
}

function getDaysUntil(dateValue: string) {
  const today = new Date()
  const startToday = startOfDay(today)
  const targetDate = new Date(dateValue)
  const targetDay = startOfDay(targetDate)
  return Math.ceil((targetDay.getTime() - startToday.getTime()) / 86400000)
}

function getDateRange(preset: DateRangePreset, customStart: string, customEnd: string) {
  const today = new Date()

  if (preset === 'TODAY') {
    return { start: startOfDay(today), end: endOfDay(today), label: 'Today' }
  }

  if (preset === 'LAST_7_DAYS') {
    return {
      start: startOfDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)),
      end: endOfDay(today),
      label: 'Last 7 Days',
    }
  }

  if (preset === 'CUSTOM') {
    return {
      start: customStart ? startOfDay(new Date(customStart)) : startOfMonth(today),
      end: customEnd ? endOfDay(new Date(customEnd)) : endOfDay(today),
      label: 'Custom Range',
    }
  }

  return { start: startOfMonth(today), end: endOfMonth(today), label: 'This Month' }
}

function formatEventLabel(log: FinancialLogRecord) {
  if (log.reference_type === 'INVOICE') {
    return 'Invoice revenue'
  }

  if (log.reference_type === 'PURCHASE_ORDER') {
    return 'Purchase order expense'
  }

  if (log.reference_type === 'STOCK_WRITE_OFF') {
    return 'Inventory loss'
  }

  return formatItemType(log.transaction_type)
}

function formatEventDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

export function AnalyticsPage() {
  const printRef = useRef<HTMLDivElement>(null)
  const { hasPermission } = useAuth()
  const [financialLogs, setFinancialLogs] = useState<FinancialLogRecord[]>([])
  const [expenseLogs, setExpenseLogs] = useState<ExpenseLogRecord[]>([])
  const [postedInvoices, setPostedInvoices] = useState<PostedInvoiceRecord[]>([])
  const [saleCosts, setSaleCosts] = useState<SaleCostRecord[]>([])
  const [lastSixMonthInvoices, setLastSixMonthInvoices] = useState<PostedInvoiceRecord[]>([])
  const [lastSixMonthExpenses, setLastSixMonthExpenses] = useState<ExpenseLogRecord[]>([])
  const [inventoryLots, setInventoryLots] = useState<InventoryLotRecord[]>([])
  const [pendingWriteOffs, setPendingWriteOffs] = useState<PendingWriteOffRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isPreparingPrint, setIsPreparingPrint] = useState(false)
  const [isApproving, setIsApproving] = useState<string | null>(null)
  const [printDocument, setPrintDocument] = useState<ExecutiveSummaryDocument | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('THIS_MONTH')
  const [writeOffReasonFilter, setWriteOffReasonFilter] = useState<WriteOffReasonFilter>('ALL')
  const [customStartDate, setCustomStartDate] = useState(() => formatDateInput(startOfMonth(new Date())))
  const [customEndDate, setCustomEndDate] = useState(() => formatDateInput(new Date()))

  const canApproveWriteOffs = hasPermission('inventory.manage')
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: 'Executive-Analytics-Summary',
    onAfterPrint: () => setIsPreparingPrint(false),
  })
  const selectedRange = useMemo(
    () => getDateRange(dateRangePreset, customStartDate, customEndDate),
    [customEndDate, customStartDate, dateRangePreset],
  )
  const sixMonthChartRange = useMemo(() => {
    const currentMonthStart = startOfMonth(new Date())

    return {
      start: addMonths(currentMonthStart, -5),
      end: endOfDay(new Date()),
    }
  }, [])

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const [
        financialLogsResult,
        inventoryLotsResult,
        pendingWriteOffsResult,
        expenseLogsResult,
        postedInvoicesResult,
        saleCostsResult,
        sixMonthInvoicesResult,
        sixMonthExpensesResult,
      ] = await Promise.all([
        supabase
          .from('SUP_Financial_Logs')
          .select('id, transaction_type, amount, transaction_date, reference_type, notes, reason_code')
          .gte('transaction_date', selectedRange.start.toISOString())
          .lte('transaction_date', selectedRange.end.toISOString())
          .order('transaction_date', { ascending: false }),
        supabase
          .from('SUP_Item_Lots')
          .select('id, item_id, quantity_on_hand, unit_cost, expiration_date, status, SUP_Items!inner(id, item_code, item_name, item_type, is_active)')
          .eq('status', 'ACTIVE')
          .gt('quantity_on_hand', 0),
        supabase
          .from('SUP_Stock_Write_Offs')
          .select('id, item_id, item_lot_id, requested_qty, unit_cost, reason_code, status, notes, created_at')
          .eq('status', 'PENDING_APPROVAL')
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('SUP_Expense_Logs')
          .select('id, expense_date, category, amount, payment_method, receipt_path, receipt_file_name, notes, created_at')
          .gte('expense_date', formatDateInput(selectedRange.start))
          .lte('expense_date', formatDateInput(selectedRange.end))
          .order('expense_date', { ascending: false }),
        supabase
          .from('SUP_Invoices')
          .select('id, total_amount, posted_at, created_at, status')
          .eq('status', 'POSTED')
          .gte('posted_at', selectedRange.start.toISOString())
          .lte('posted_at', selectedRange.end.toISOString())
          .order('posted_at', { ascending: false }),
        supabase
          .from('SUP_Stock_Ledger')
          .select('invoice_id, quantity_change, unit_cost, created_at')
          .eq('movement_type', 'SALE')
          .not('invoice_id', 'is', null)
          .gte('created_at', selectedRange.start.toISOString())
          .lte('created_at', selectedRange.end.toISOString()),
        supabase
          .from('SUP_Invoices')
          .select('id, total_amount, posted_at, created_at, status')
          .eq('status', 'POSTED')
          .gte('posted_at', sixMonthChartRange.start.toISOString())
          .lte('posted_at', sixMonthChartRange.end.toISOString())
          .order('posted_at', { ascending: true }),
        supabase
          .from('SUP_Expense_Logs')
          .select('id, expense_date, category, amount, payment_method, receipt_path, receipt_file_name, notes, created_at')
          .gte('expense_date', formatDateInput(sixMonthChartRange.start))
          .lte('expense_date', formatDateInput(sixMonthChartRange.end))
          .order('expense_date', { ascending: true }),
      ])

      for (const result of [financialLogsResult, inventoryLotsResult, pendingWriteOffsResult, expenseLogsResult, postedInvoicesResult, saleCostsResult, sixMonthInvoicesResult, sixMonthExpensesResult]) {
        if (result.error) {
          throw result.error
        }
      }

      const writeOffRows = (pendingWriteOffsResult.data ?? []) as any[]
      const uniqueWriteOffItemIds = [...new Set(writeOffRows.map((row) => row.item_id).filter(Boolean))]
      const uniqueWriteOffLotIds = [...new Set(writeOffRows.map((row) => row.item_lot_id).filter(Boolean))]

      const [writeOffItemsResult, writeOffLotsResult] = await Promise.all([
        uniqueWriteOffItemIds.length > 0
          ? supabase.from('SUP_Items').select('id, item_code, item_name').in('id', uniqueWriteOffItemIds)
          : Promise.resolve({ data: [], error: null }),
        uniqueWriteOffLotIds.length > 0
          ? supabase.from('SUP_Item_Lots').select('id, lot_number').in('id', uniqueWriteOffLotIds)
          : Promise.resolve({ data: [], error: null }),
      ])

      if (writeOffItemsResult.error) {
        throw writeOffItemsResult.error
      }

      if (writeOffLotsResult.error) {
        throw writeOffLotsResult.error
      }

      const writeOffItemLookup = Object.fromEntries((writeOffItemsResult.data ?? []).map((item) => [item.id, item]))
      const writeOffLotLookup = Object.fromEntries((writeOffLotsResult.data ?? []).map((lot) => [lot.id, lot]))

      setFinancialLogs(
        ((financialLogsResult.data ?? []) as any[]).map((row) => ({
          ...row,
          amount: Number(row.amount ?? 0),
        })) as FinancialLogRecord[],
      )

      setExpenseLogs(
        ((expenseLogsResult.data ?? []) as any[]).map((row) => ({
          ...row,
          amount: Number(row.amount ?? 0),
        })) as ExpenseLogRecord[],
      )

      setPostedInvoices(
        ((postedInvoicesResult.data ?? []) as any[]).map((row) => ({
          ...row,
          total_amount: Number(row.total_amount ?? 0),
        })) as PostedInvoiceRecord[],
      )

      setSaleCosts(
        ((saleCostsResult.data ?? []) as any[]).map((row) => ({
          ...row,
          quantity_change: Number(row.quantity_change ?? 0),
          unit_cost: Number(row.unit_cost ?? 0),
        })) as SaleCostRecord[],
      )

      setLastSixMonthInvoices(
        ((sixMonthInvoicesResult.data ?? []) as any[]).map((row) => ({
          ...row,
          total_amount: Number(row.total_amount ?? 0),
        })) as PostedInvoiceRecord[],
      )

      setLastSixMonthExpenses(
        ((sixMonthExpensesResult.data ?? []) as any[]).map((row) => ({
          ...row,
          amount: Number(row.amount ?? 0),
        })) as ExpenseLogRecord[],
      )

      setInventoryLots(
        ((inventoryLotsResult.data ?? []) as any[]).map((row) => {
          const item = Array.isArray(row.SUP_Items) ? row.SUP_Items[0] : row.SUP_Items
          return {
            id: row.id,
            item_id: row.item_id,
            quantity_on_hand: Number(row.quantity_on_hand ?? 0),
            unit_cost: Number(row.unit_cost ?? 0),
            expiration_date: row.expiration_date,
            status: row.status,
            item_code: item?.item_code ?? 'ITEM',
            item_name: item?.item_name ?? 'Unknown item',
            item_type: item?.item_type ?? 'SUPPLY',
            is_active: Boolean(item?.is_active ?? true),
          }
        }),
      )

      setPendingWriteOffs(
        writeOffRows.map((row) => ({
          id: row.id,
          item_id: row.item_id,
          item_lot_id: row.item_lot_id,
          requested_qty: Number(row.requested_qty ?? 0),
          unit_cost: Number(row.unit_cost ?? 0),
          reason_code: row.reason_code,
          status: row.status,
          notes: row.notes,
          created_at: row.created_at,
          item_code: writeOffItemLookup[row.item_id]?.item_code ?? 'ITEM',
          item_name: writeOffItemLookup[row.item_id]?.item_name ?? 'Unknown item',
          lot_number: writeOffLotLookup[row.item_lot_id]?.lot_number ?? 'Unknown lot',
        })),
      )
    } catch (caughtError) {
      setError(getFriendlySupabaseError(caughtError, 'Analytics data is temporarily unavailable.'))
      setFinancialLogs([])
      setExpenseLogs([])
      setPostedInvoices([])
      setSaleCosts([])
      setLastSixMonthInvoices([])
      setLastSixMonthExpenses([])
      setInventoryLots([])
      setPendingWriteOffs([])
    } finally {
      setIsLoading(false)
    }
  }, [selectedRange.end, selectedRange.start, sixMonthChartRange.end, sixMonthChartRange.start])

  useEffect(() => {
    void loadAnalytics()

    const channel = supabase
      .channel('analytics-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Financial_Logs' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Expense_Logs' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Invoices' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Stock_Ledger' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Item_Lots' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Items' }, () => { void loadAnalytics() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Stock_Write_Offs' }, () => { void loadAnalytics() })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [loadAnalytics])

  const filteredLossLogs = useMemo(
    () => (writeOffReasonFilter === 'ALL'
      ? financialLogs.filter((log) => log.transaction_type === 'LOSS')
      : financialLogs.filter((log) => log.transaction_type === 'LOSS' && log.reason_code === writeOffReasonFilter)),
    [financialLogs, writeOffReasonFilter],
  )

  const recentFinancialEvents = useMemo(
    () => (writeOffReasonFilter === 'ALL' ? financialLogs.slice(0, 10) : filteredLossLogs.slice(0, 10)),
    [filteredLossLogs, financialLogs, writeOffReasonFilter],
  )

  const summary = useMemo<AnalyticsSummary>(() => {
    const spendInRange = financialLogs
      .filter((log) => log.transaction_type === 'EXPENSE')
      .reduce((total, log) => total + log.amount, 0)

    const revenueInRange = financialLogs
      .filter((log) => log.transaction_type === 'REVENUE')
      .reduce((total, log) => total + log.amount, 0)

    const totalInventoryValue = inventoryLots
      .filter((lot) => lot.is_active)
      .reduce((total, lot) => total + lot.quantity_on_hand * lot.unit_cost, 0)

    const expiryRiskValue = (writeOffReasonFilter === 'ALL' || writeOffReasonFilter === 'EXPIRED'
      ? inventoryLots
        .filter((lot) => lot.is_active && lot.expiration_date)
        .filter((lot) => {
          const expirationDate = new Date(lot.expiration_date as string)
          return expirationDate >= selectedRange.start && expirationDate <= selectedRange.end
        })
        .reduce((total, lot) => total + lot.quantity_on_hand * lot.unit_cost, 0)
      : 0)

    return {
      totalInventoryValue,
      spendInRange,
      revenueInRange,
      expiryRiskValue,
    }
  }, [financialLogs, inventoryLots, selectedRange.end, selectedRange.start, writeOffReasonFilter])

  const revenueVsExpense = useMemo<TrendPoint[]>(() => {
    const differenceInDays = Math.max(1, Math.ceil((selectedRange.end.getTime() - selectedRange.start.getTime()) / 86400000))
    const useMonthlyBuckets = differenceInDays > 90
    const useWeeklyBuckets = differenceInDays > 14 && differenceInDays <= 90
    const bucketLookup: Record<string, TrendPoint> = {}
    const trendPoints: TrendPoint[] = []

    if (useMonthlyBuckets) {
      const formatter = new Intl.DateTimeFormat('en-US', { month: 'short' })
      const bucketCount = Math.max(1, (selectedRange.end.getFullYear() - selectedRange.start.getFullYear()) * 12 + selectedRange.end.getMonth() - selectedRange.start.getMonth() + 1)
      for (let index = 0; index < bucketCount; index += 1) {
        const monthDate = addMonths(new Date(selectedRange.start.getFullYear(), selectedRange.start.getMonth(), 1), index)
        const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`
        const bucket = { period: `${formatter.format(monthDate)} ${String(monthDate.getFullYear()).slice(-2)}`, revenue: 0, expense: 0 }
        bucketLookup[key] = bucket
        trendPoints.push(bucket)
      }
    } else if (useWeeklyBuckets) {
      const current = new Date(selectedRange.start)
      while (current <= selectedRange.end) {
        const weekStart = startOfDay(current)
        const key = weekStart.toISOString().slice(0, 10)
        const bucket = { period: `${weekStart.getDate()} ${weekStart.toLocaleString('en-US', { month: 'short' })}`, revenue: 0, expense: 0 }
        bucketLookup[key] = bucket
        trendPoints.push(bucket)
        current.setDate(current.getDate() + 7)
      }
    } else {
      const current = new Date(selectedRange.start)
      while (current <= selectedRange.end) {
        const dayStart = startOfDay(current)
        const key = dayStart.toISOString().slice(0, 10)
        const bucket = { period: `${dayStart.getDate()} ${dayStart.toLocaleString('en-US', { month: 'short' })}`, revenue: 0, expense: 0 }
        bucketLookup[key] = bucket
        trendPoints.push(bucket)
        current.setDate(current.getDate() + 1)
      }
    }

    for (const log of financialLogs) {
      const transactionDate = new Date(log.transaction_date)
      let key: string

      if (useMonthlyBuckets) {
        key = `${transactionDate.getFullYear()}-${String(transactionDate.getMonth() + 1).padStart(2, '0')}`
      } else if (useWeeklyBuckets) {
        const weekStart = startOfDay(transactionDate)
        weekStart.setDate(weekStart.getDate() - weekStart.getDay())
        key = weekStart.toISOString().slice(0, 10)
      } else {
        key = startOfDay(transactionDate).toISOString().slice(0, 10)
      }

      const bucket = bucketLookup[key]
      if (!bucket) {
        continue
      }

      if (log.transaction_type === 'REVENUE') {
        bucket.revenue += log.amount
      }

      if (log.transaction_type === 'EXPENSE') {
        bucket.expense += log.amount
      }
    }

    return trendPoints
  }, [financialLogs, selectedRange.end, selectedRange.start])

  const profitAndLoss = useMemo<ProfitAndLossSummary>(() => {
    const totalSales = postedInvoices.reduce((total, invoice) => total + invoice.total_amount, 0)
    const cogs = saleCosts.reduce((total, cost) => total + Math.abs(cost.quantity_change) * cost.unit_cost, 0)
    const totalExpenses = expenseLogs.reduce((total, expense) => total + expense.amount, 0)

    return {
      totalSales,
      cogs,
      totalExpenses,
      netProfit: totalSales - cogs - totalExpenses,
    }
  }, [expenseLogs, postedInvoices, saleCosts])

  const incomeVsExpensesLastSixMonths = useMemo<IncomeExpensePoint[]>(() => {
    const formatter = new Intl.DateTimeFormat('en-US', { month: 'short' })
    const buckets: IncomeExpensePoint[] = []
    const bucketLookup = new Map<string, IncomeExpensePoint>()

    for (let index = 0; index < 6; index += 1) {
      const monthDate = addMonths(new Date(sixMonthChartRange.start), index)
      const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`
      const bucket = {
        period: `${formatter.format(monthDate)} ${String(monthDate.getFullYear()).slice(-2)}`,
        income: 0,
        expense: 0,
      }

      bucketLookup.set(key, bucket)
      buckets.push(bucket)
    }

    for (const invoice of lastSixMonthInvoices) {
      const postedDate = new Date(invoice.posted_at ?? invoice.created_at)
      const key = `${postedDate.getFullYear()}-${String(postedDate.getMonth() + 1).padStart(2, '0')}`
      const bucket = bucketLookup.get(key)

      if (bucket) {
        bucket.income += invoice.total_amount
      }
    }

    for (const expense of lastSixMonthExpenses) {
      const expenseDate = new Date(expense.expense_date)
      const key = `${expenseDate.getFullYear()}-${String(expenseDate.getMonth() + 1).padStart(2, '0')}`
      const bucket = bucketLookup.get(key)

      if (bucket) {
        bucket.expense += expense.amount
      }
    }

    return buckets
  }, [lastSixMonthExpenses, lastSixMonthInvoices, sixMonthChartRange.start])

  const inventoryByCategory = useMemo<CategoryPoint[]>(() => {
    const totals = inventoryLots.reduce<Record<string, number>>((accumulator, lot) => {
      if (!lot.is_active) {
        return accumulator
      }

      const key = lot.item_type || 'SUPPLY'
      accumulator[key] = (accumulator[key] ?? 0) + lot.quantity_on_hand * lot.unit_cost
      return accumulator
    }, {})

    return Object.entries(totals)
      .sort((left, right) => right[1] - left[1])
      .map(([name, value], index) => ({ name: formatItemType(name), value, color: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }))
  }, [inventoryLots])

  const topExpiringItems = useMemo<ExpiringRiskRow[]>(() => {
    if (!(writeOffReasonFilter === 'ALL' || writeOffReasonFilter === 'EXPIRED')) {
      return []
    }

    const grouped = new Map<string, ExpiringRiskRow>()

    for (const lot of inventoryLots) {
      if (!lot.is_active || !lot.expiration_date) {
        continue
      }

      const expirationDate = new Date(lot.expiration_date)
      if (expirationDate < selectedRange.start || expirationDate > selectedRange.end) {
        continue
      }

      const daysUntilExpiry = getDaysUntil(lot.expiration_date)
      const valueAtRisk = lot.quantity_on_hand * lot.unit_cost
      const existing = grouped.get(lot.item_id)

      if (!existing) {
        grouped.set(lot.item_id, {
          item_id: lot.item_id,
          item_code: lot.item_code,
          item_name: lot.item_name,
          item_type: lot.item_type,
          daysUntilExpiry,
          valueAtRisk,
        })
        continue
      }

      existing.valueAtRisk += valueAtRisk
      existing.daysUntilExpiry = Math.min(existing.daysUntilExpiry, daysUntilExpiry)
    }

    return Array.from(grouped.values()).sort((left, right) => right.valueAtRisk - left.valueAtRisk).slice(0, 5)
  }, [inventoryLots, selectedRange.end, selectedRange.start, writeOffReasonFilter])

  const filteredPendingWriteOffs = useMemo(
    () => (writeOffReasonFilter === 'ALL' ? pendingWriteOffs : pendingWriteOffs.filter((row) => row.reason_code === writeOffReasonFilter)),
    [pendingWriteOffs, writeOffReasonFilter],
  )

  useEffect(() => {
    if (!isPreparingPrint || !printDocument) {
      return
    }

    const frame = window.requestAnimationFrame(() => {
      void Promise.resolve(handlePrint()).catch(() => setIsPreparingPrint(false))
    })

    return () => window.cancelAnimationFrame(frame)
  }, [handlePrint, isPreparingPrint, printDocument])

  async function handleExportExecutiveSummary() {
    setIsPreparingPrint(true)

    try {
      const branding = await loadHospitalBrandingSettings()

      setPrintDocument({
        branding,
        generatedAt: new Date().toISOString(),
        rangeLabel: selectedRange.label,
        totalInventoryValue: summary.totalInventoryValue,
        spendInRange: summary.spendInRange,
        revenueInRange: summary.revenueInRange,
        expiryRiskValue: summary.expiryRiskValue,
        revenueVsExpense,
        inventoryByCategory,
        topExpiringItems: topExpiringItems.map((row) => ({
          itemCode: row.item_code,
          itemName: row.item_name,
          daysUntilExpiry: row.daysUntilExpiry,
          valueAtRisk: row.valueAtRisk,
        })),
      })
    } catch (caughtError) {
      setIsPreparingPrint(false)
      toast.error('Unable to prepare executive summary', {
        description: getFriendlySupabaseError(caughtError),
      })
    }
  }

  async function handleWriteOffDecision(writeOffId: string, approve: boolean) {
    setIsApproving(writeOffId)

    try {
      const { error: approvalError } = await supabase.rpc('sup_approve_write_off', {
        p_write_off_id: writeOffId,
        p_is_approved: approve,
        p_decision_notes: null,
      })

      if (approvalError) {
        throw approvalError
      }

      toast.success(approve ? 'Write-off approved' : 'Write-off rejected')
      await loadAnalytics()
    } catch (caughtError) {
      toast.error('Unable to complete write-off decision', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsApproving(null)
    }
  }

  return (
    <div className="space-y-4">
      <div aria-hidden="true" style={{ position: 'absolute', left: '-100000px', top: 0 }}>
        <div ref={printRef}>
          <ExecutiveSummaryTemplate document={printDocument} />
        </div>
      </div>

      <div className="erp-card overflow-hidden border-l-4 border-l-blue-600 px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-blue-600">Executive Analytics</span>
            <h1 className="mt-0.5 text-base font-bold text-slate-900">Financial & Inventory Insights</h1>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">Executive view of inventory value, operating performance, write-off causes, and expiry-linked financial risk.</p>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <button
              type="button"
              onClick={() => { void handleExportExecutiveSummary() }}
              disabled={isPreparingPrint}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-blue-300"
            >
              {isPreparingPrint ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
              {isPreparingPrint ? 'Preparing PDF...' : 'Export PDF'}
            </button>
            <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-center">
              <p className="text-lg font-bold text-blue-700">{selectedRange.label}</p>
              <p className="text-[9px] font-semibold uppercase tracking-widest text-blue-500">Active Range</p>
            </div>
          </div>
        </div>
      </div>

      <section className="erp-card px-4 py-3.5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex items-center gap-2 text-slate-700">
              <Filter className="h-3.5 w-3.5 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Filter Analytics</h2>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Adjust the financial event window and isolate write-off causes without leaving the dashboard.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[180px_180px_140px_140px]">
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Date Range</span>
              <select value={dateRangePreset} onChange={(event) => setDateRangePreset(event.target.value as DateRangePreset)} className="h-8 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400">
                <option value="TODAY">Today</option>
                <option value="LAST_7_DAYS">Last 7 Days</option>
                <option value="THIS_MONTH">This Month</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Write-off Reason</span>
              <select value={writeOffReasonFilter} onChange={(event) => setWriteOffReasonFilter(event.target.value as WriteOffReasonFilter)} className="h-8 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400">
                <option value="ALL">All Loss Reasons</option>
                <option value="EXPIRED">Expired</option>
                <option value="DAMAGED">Damaged</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            {dateRangePreset === 'CUSTOM' ? (
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Start Date</span>
                <input type="date" value={customStartDate} onChange={(event) => setCustomStartDate(event.target.value)} className="h-8 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400" />
              </label>
            ) : null}
            {dateRangePreset === 'CUSTOM' ? (
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">End Date</span>
                <input type="date" value={customEndDate} onChange={(event) => setCustomEndDate(event.target.value)} className="h-8 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400" />
              </label>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"><AlertCircle className="h-3.5 w-3.5 shrink-0" />{error}</div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={<ArrowUpRight className="h-3.5 w-3.5" />} iconColor="text-emerald-700 bg-emerald-50 border-emerald-100" label="Total Sales" value={isLoading ? 'Loading...' : formatCompactCurrency(profitAndLoss.totalSales)} sub={`Posted invoices inside ${selectedRange.label.toLowerCase()}`} />
        <KpiCard icon={<PackageSearch className="h-3.5 w-3.5" />} iconColor="text-orange-700 bg-orange-50 border-orange-100" label="COGS" value={isLoading ? 'Loading...' : formatCompactCurrency(profitAndLoss.cogs)} sub="Actual lot cost consumed by posted invoice sales" />
        <KpiCard icon={<Wallet className="h-3.5 w-3.5" />} iconColor="text-slate-700 bg-slate-100 border-slate-200" label="Total Expenses" value={isLoading ? 'Loading...' : formatCompactCurrency(profitAndLoss.totalExpenses)} sub={`Expense logs recorded during ${selectedRange.label.toLowerCase()}`} />
        <KpiCard icon={<CircleDollarSign className="h-3.5 w-3.5" />} iconColor={profitAndLoss.netProfit >= 0 ? 'text-blue-700 bg-blue-50 border-blue-100' : 'text-red-700 bg-red-50 border-red-100'} label="Net Profit" value={isLoading ? 'Loading...' : formatCompactCurrency(profitAndLoss.netProfit)} sub="Total Sales - COGS - Total Expenses" />
      </div>

      <div className="grid gap-3 xl:grid-cols-[1.45fr_1fr]">
        <section className="erp-card px-4 py-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Income vs Expenses</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Management view of posted income versus operating expenses across the last 6 months.</p>
            </div>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={incomeVsExpensesLastSixMonths} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#dbeafe" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactCurrency} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} width={54} />
                <Tooltip formatter={(value) => formatTooltipCurrency(value)} contentStyle={{ borderRadius: '14px', borderColor: '#bfdbfe', fontSize: '12px' }} cursor={{ fill: '#eff6ff' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="income" fill="#2563eb" radius={[4, 4, 0, 0]} name="Income" />
                <Bar dataKey="expense" fill="#0f172a" radius={[4, 4, 0, 0]} name="Expense" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="erp-card px-4 py-4">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-slate-900">Inventory Value by Category</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Current active inventory value distribution across item types.</p>
          </div>
          <div className="h-[260px]">
            {inventoryByCategory.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-[11px] text-slate-500">No inventory value available yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={inventoryByCategory} dataKey="value" nameKey="name" innerRadius={60} outerRadius={88} paddingAngle={2}>
                    {inventoryByCategory.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(value) => formatTooltipCurrency(value)} contentStyle={{ borderRadius: '14px', borderColor: '#bfdbfe', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-3 xl:grid-cols-[1.35fr_1fr]">
        <section className="erp-card overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Top 5 Expiring Items</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Highest-value items expiring inside the selected date window.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                  <th className="px-3 py-2 text-left">Item</th>
                  <th className="px-3 py-2 text-left">Category</th>
                  <th className="px-3 py-2 text-left">Days Until Expiry</th>
                  <th className="px-3 py-2 text-right">Value at Risk</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400"><LoaderCircle className="mx-auto h-4 w-4 animate-spin" /></td></tr>
                ) : topExpiringItems.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">No expiring inventory risk matches the current filters.</td></tr>
                ) : topExpiringItems.map((row) => (
                  <tr key={row.item_id} className="border-b border-slate-50 hover:bg-slate-50/60">
                    <td className="px-3 py-2.5"><div className="font-semibold text-slate-800">{row.item_name}</div><div className="text-[11px] text-slate-500">{row.item_code}</div></td>
                    <td className="px-3 py-2.5 text-slate-600">{formatItemType(row.item_type)}</td>
                    <td className="px-3 py-2.5"><span className="inline-flex rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">{row.daysUntilExpiry} days</span></td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-800">{formatCurrency(row.valueAtRisk)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-3">
          <section className="erp-card px-4 py-4">
            <div className="mb-3">
              <h2 className="text-sm font-bold text-slate-900">Recent Financial Events</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Latest 10 financial logs in the active filter window.</p>
            </div>
            <div className="space-y-2">
              {isLoading ? (
                <div className="flex min-h-24 items-center justify-center text-xs text-slate-500"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Loading events...</div>
              ) : recentFinancialEvents.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-[11px] text-slate-500">No financial events match the current filters.</div>
              ) : recentFinancialEvents.map((log) => (
                <div key={log.id} className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                  <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${log.transaction_type === 'REVENUE' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
                    {log.transaction_type === 'REVENUE' ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-semibold text-slate-800">{formatEventLabel(log)}</p><span className={`shrink-0 text-[11px] font-bold ${log.transaction_type === 'REVENUE' ? 'text-emerald-700' : 'text-red-700'}`}>{formatCurrency(log.amount)}</span></div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{log.notes ?? (log.reason_code ? `${formatItemType(log.reason_code)} loss` : 'No notes')}</p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.08em] text-slate-400"><span>{formatEventDate(log.transaction_date)}</span>{log.reason_code ? <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-red-700">{log.reason_code}</span> : null}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {canApproveWriteOffs ? (
            <section className="erp-card px-4 py-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Pending Write-offs</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">Approve or reject submitted losses before stock is reduced.</p>
                </div>
                <span className="inline-flex rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">{filteredPendingWriteOffs.length}</span>
              </div>
              <div className="space-y-2">
                {filteredPendingWriteOffs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-[11px] text-slate-500">No pending write-offs match the current reason filter.</div>
                ) : filteredPendingWriteOffs.map((request) => (
                  <div key={request.id} className="rounded-lg border border-slate-100 bg-white px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div><p className="text-xs font-semibold text-slate-800">{request.item_name}</p><p className="mt-0.5 text-[11px] text-slate-500">{request.item_code} · Lot {request.lot_number}</p></div>
                      <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">{request.reason_code}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500"><span>{request.requested_qty} units</span><span>{formatCurrency(request.requested_qty * request.unit_cost)}</span></div>
                    {request.notes ? <p className="mt-2 text-[11px] text-slate-500">{request.notes}</p> : null}
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => { void handleWriteOffDecision(request.id, true) }} disabled={isApproving === request.id} className="inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300">Approve</button>
                      <button type="button" onClick={() => { void handleWriteOffDecision(request.id, false) }} disabled={isApproving === request.id} className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  icon,
  iconColor,
  label,
  value,
  sub,
}: {
  icon: ReactNode
  iconColor: string
  label: string
  value: string
  sub: string
}) {
  return (
    <div className="erp-card p-3.5">
      <div className="flex items-center gap-2.5">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${iconColor}`}>{icon}</div>
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      </div>
      <p className="mt-2.5 truncate text-lg font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 text-[11px] leading-4 text-slate-400">{sub}</p>
    </div>
  )
}