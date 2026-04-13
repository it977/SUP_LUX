import {
  AlertCircle,
  FileUp,
  LoaderCircle,
  ReceiptText,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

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

type ExpenseCategoryOption = {
  value: string
  label: string
}

type ExpensePaymentMethod = 'CASH' | 'BANK'

type ExpenseLogRecord = {
  id: string
  expense_date: string
  category: string
  amount: number
  payment_method: ExpensePaymentMethod
  receipt_path: string | null
  receipt_file_name: string | null
  notes: string | null
  created_at: string
}

const EXPENSE_CATEGORIES: ExpenseCategoryOption[] = [
  { value: 'ELECTRICITY', label: 'Electricity' },
  { value: 'WATER', label: 'Water' },
  { value: 'STAFF_SALARY', label: 'Staff Salary' },
  { value: 'MEDICAL_SUPPLIES', label: 'Purchase of Medical Supplies' },
  { value: 'RENT', label: 'Rent' },
  { value: 'INTERNET', label: 'Internet / Telecom' },
  { value: 'OTHER', label: 'Other' },
]

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatDate(dateValue: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateValue))
}

function defaultDateValue() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

export function ExpenseLoggingPage() {
  const { user } = useAuth()
  const [expenses, setExpenses] = useState<ExpenseLogRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expenseDate, setExpenseDate] = useState(defaultDateValue)
  const [category, setCategory] = useState('ELECTRICITY')
  const [customCategory, setCustomCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('CASH')
  const [notes, setNotes] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptFileInputKey, setReceiptFileInputKey] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [openingReceiptId, setOpeningReceiptId] = useState<string | null>(null)

  const summary = useMemo(() => {
    const currentMonth = new Date().getMonth()
    const currentYear = new Date().getFullYear()

    return expenses.reduce(
      (accumulator, expense) => {
        const amountValue = Number(expense.amount ?? 0)
        const expenseDateValue = new Date(expense.expense_date)

        accumulator.total += amountValue

        if (expense.payment_method === 'CASH') {
          accumulator.cash += amountValue
        }

        if (expense.payment_method === 'BANK') {
          accumulator.bank += amountValue
        }

        if (
          expenseDateValue.getMonth() === currentMonth
          && expenseDateValue.getFullYear() === currentYear
        ) {
          accumulator.thisMonth += amountValue
        }

        return accumulator
      },
      { total: 0, cash: 0, bank: 0, thisMonth: 0 },
    )
  }, [expenses])

  async function loadExpenses() {
    setIsLoading(true)
    setError(null)

    try {
      const { data, error: expenseError } = await supabase
        .from('SUP_Expense_Logs')
        .select('id, expense_date, category, amount, payment_method, receipt_path, receipt_file_name, notes, created_at')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(100)

      if (expenseError) {
        throw expenseError
      }

      setExpenses(
        ((data ?? []) as ExpenseLogRecord[]).map((row) => ({
          ...row,
          amount: Number(row.amount ?? 0),
        })),
      )
    } catch (caughtError) {
      setExpenses([])
      setError(getFriendlySupabaseError(caughtError, 'Expense logs are temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadExpenses()

    const channel = supabase
      .channel('expense-logs-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Expense_Logs' }, () => { void loadExpenses() })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])

  async function handleOpenReceipt(expense: ExpenseLogRecord) {
    if (!expense.receipt_path) {
      return
    }

    setOpeningReceiptId(expense.id)

    try {
      const { data, error: signedUrlError } = await supabase
        .storage
        .from('expense-receipts')
        .createSignedUrl(expense.receipt_path, 60)

      if (signedUrlError) {
        throw signedUrlError
      }

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    } catch (caughtError) {
      toast.error('Unable to open receipt', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setOpeningReceiptId(null)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    let uploadedReceiptPath: string | null = null

    try {
      if (!user?.id) {
        throw new Error('A real authenticated user is required to log expenses.')
      }

      const amountValue = Number(amount)
      if (!Number.isFinite(amountValue) || amountValue <= 0) {
        throw new Error('Expense amount must be greater than zero.')
      }

      const effectiveCategory = category === 'OTHER'
        ? customCategory.trim()
        : EXPENSE_CATEGORIES.find((option) => option.value === category)?.label ?? category

      if (!effectiveCategory) {
        throw new Error('Expense category is required.')
      }

      if (receiptFile) {
        if (receiptFile.size > 5 * 1024 * 1024) {
          throw new Error('Receipt uploads must be 5 MB or smaller.')
        }

        const safeFileName = receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')
        uploadedReceiptPath = `${user.id}/${Date.now()}-${safeFileName}`

        const { error: uploadError } = await supabase
          .storage
          .from('expense-receipts')
          .upload(uploadedReceiptPath, receiptFile, {
            cacheControl: '3600',
            upsert: false,
          })

        if (uploadError) {
          throw uploadError
        }
      }

      const { error: createExpenseError } = await supabase.rpc('sup_create_expense_log', {
        p_expense_date: expenseDate,
        p_category: effectiveCategory,
        p_amount: amountValue,
        p_payment_method: paymentMethod,
        p_receipt_path: uploadedReceiptPath,
        p_receipt_file_name: receiptFile?.name ?? null,
        p_notes: notes.trim() || null,
      })

      if (createExpenseError) {
        throw createExpenseError
      }

      toast.success('Expense recorded', {
        description: `${effectiveCategory} was added to the finance log successfully.`,
      })

      setExpenseDate(defaultDateValue())
      setCategory('ELECTRICITY')
      setCustomCategory('')
      setAmount('')
      setPaymentMethod('CASH')
      setNotes('')
      setReceiptFile(null)
      setReceiptFileInputKey((current) => current + 1)
      await loadExpenses()
    } catch (caughtError) {
      if (uploadedReceiptPath) {
        await supabase.storage.from('expense-receipts').remove([uploadedReceiptPath])
      }

      toast.error('Unable to record expense', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">Total Expenses</p>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatAmount(summary.total)}</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">This Month</p>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatAmount(summary.thisMonth)}</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">Paid By Cash</p>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatAmount(summary.cash)}</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">Paid By Bank</p>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatAmount(summary.bank)}</p>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[0.95fr_1.35fr]">
        <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-blue-200 bg-blue-50 text-blue-700">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-slate-900">Expense Management</h1>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">
                  Log operational spending such as utilities, salaries, and supply purchases.
                </p>
              </div>
            </div>
          </div>

          <form className="space-y-4 px-5 py-4" onSubmit={handleSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Date</span>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(event) => setExpenseDate(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                  required
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Amount</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                  placeholder="0.00"
                  required
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Category</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                >
                  {EXPENSE_CATEGORIES.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Payment Method</span>
                <select
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value as ExpensePaymentMethod)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank</option>
                </select>
              </label>
            </div>

            {category === 'OTHER' ? (
              <label className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Custom Category</span>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(event) => setCustomCategory(event.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                  placeholder="Enter the expense category"
                  required
                />
              </label>
            ) : null}

            <label className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Receipt Upload (Optional)</span>
              <input
                key={receiptFileInputKey}
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)}
                className="block w-full rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-[12px] file:font-semibold file:text-slate-700"
              />
              <p className="text-[11px] text-slate-400">Accepted formats: PNG, JPG, WEBP, PDF. Maximum 5 MB.</p>
            </label>

            <label className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">Notes (Optional)</span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={4}
                className="min-h-[96px] w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                placeholder="Add context for the expense entry if needed..."
              />
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-[13px] font-semibold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isSubmitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {isSubmitting ? 'Saving Expense...' : 'Save Expense'}
            </button>
          </form>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-700">
                <ReceiptText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Recent Expense Logs</h2>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">Latest 100 expense entries recorded in the system.</p>
              </div>
            </div>
          </div>

          {error ? (
            <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          {isLoading ? (
            <div className="flex min-h-64 items-center justify-center px-4 py-8 text-xs text-slate-500">
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              Loading expense logs...
            </div>
          ) : (
            <div className="overflow-x-auto px-4 py-4">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Receipt</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.length > 0 ? (
                    expenses.map((expense) => (
                      <TableRow key={expense.id}>
                        <TableCell className="text-sm text-slate-700">{formatDate(expense.expense_date)}</TableCell>
                        <TableCell className="font-medium text-slate-900">{expense.category}</TableCell>
                        <TableCell className="text-right font-semibold text-slate-900">{formatAmount(expense.amount)}</TableCell>
                        <TableCell>
                          <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-700">
                            {expense.payment_method}
                          </span>
                        </TableCell>
                        <TableCell>
                          {expense.receipt_path ? (
                            <button
                              type="button"
                              onClick={() => { void handleOpenReceipt(expense) }}
                              disabled={openingReceiptId === expense.id}
                              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {openingReceiptId === expense.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <ReceiptText className="h-3.5 w-3.5" />}
                              {expense.receipt_file_name ?? 'Open Receipt'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">No receipt</span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[240px] truncate text-[12px] text-slate-500">{expense.notes ?? '—'}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12 text-center text-sm text-slate-500">
                        No expense logs have been recorded yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}