import type { ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertCircle, Boxes, KeyRound, ShieldAlert, ShieldCheck, TimerReset, User } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer } from 'recharts'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'

type DashboardItemRecord = {
  id: string
  is_active: boolean
  reorder_point: number
}

type DashboardLotRecord = {
  item_id: string
  quantity_on_hand: number
  expiration_date: string | null
  status: string
}

type DashboardPrRecord = {
  id: string
}

type DashboardSummary = {
  totalItems: number
  lowStockAlert: number
  expiringSoon: number
  pendingPrs: number
}

type DashboardFinancialLogRecord = {
  transaction_type: 'REVENUE' | 'EXPENSE' | 'LOSS'
  amount: number
  transaction_date: string
}

type DashboardPerformancePoint = {
  label: string
  net: number
}

type DashboardPerformanceSummary = {
  netAmount: number
  revenue: number
  costs: number
  trend: DashboardPerformancePoint[]
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { error, isAuthenticating, needsAdminSetup, permissions, profile, role, setupAdminAccount, user } = useAuth()
  const [summary, setSummary] = useState<DashboardSummary>({
    totalItems: 0,
    lowStockAlert: 0,
    expiringSoon: 0,
    pendingPrs: 0,
  })
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [isSummaryLoading, setIsSummaryLoading] = useState(true)
  const [performance, setPerformance] = useState<DashboardPerformanceSummary>({
    netAmount: 0,
    revenue: 0,
    costs: 0,
    trend: [],
  })

  const enabledPermissionCount = Object.values(permissions).filter(Boolean).length

  const loadSummary = useCallback(async () => {
    setIsSummaryLoading(true)
    setSummaryError(null)

    try {
      const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
      const rollingStart = addMonths(currentMonthStart, -5)

      const [itemsResult, lotsResult, pendingPrsResult, financialLogsResult] = await Promise.all([
        supabase.from('SUP_Items').select('id, is_active, reorder_point'),
        supabase.from('SUP_Item_Lots').select('item_id, quantity_on_hand, expiration_date, status'),
        supabase.from('SUP_Purchase_Requisitions').select('id').in('status', ['PENDING', 'PENDING_APPROVAL']),
        supabase.from('SUP_Financial_Logs').select('transaction_type, amount, transaction_date').gte('transaction_date', rollingStart.toISOString()),
      ])

      for (const result of [itemsResult, lotsResult, pendingPrsResult, financialLogsResult]) {
        if (result.error) {
          throw result.error
        }
      }

      const items = ((itemsResult.data ?? []) as any[]).map((item) => ({
        ...item,
        reorder_point: Number(item.reorder_point ?? 0),
      })) as DashboardItemRecord[]
      const lots = ((lotsResult.data ?? []) as any[]).map((lot) => ({
        ...lot,
        quantity_on_hand: Number(lot.quantity_on_hand ?? 0),
      })) as DashboardLotRecord[]
      const pendingPrs = (pendingPrsResult.data ?? []) as DashboardPrRecord[]
      const financialLogs = ((financialLogsResult.data ?? []) as any[]).map((log) => ({
        ...log,
        amount: Number(log.amount ?? 0),
      })) as DashboardFinancialLogRecord[]

      const quantityByItemId = lots.reduce<Record<string, number>>((totals, lot) => {
        totals[lot.item_id] = (totals[lot.item_id] ?? 0) + lot.quantity_on_hand
        return totals
      }, {})

      const today = new Date()
      const currentDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
      const thirtyDaysFromNow = new Date(currentDay)
      thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30)

      const expiringSoon = lots.filter((lot) => {
        if (lot.status !== 'ACTIVE' || !lot.expiration_date) {
          return false
        }

        const expirationDate = new Date(lot.expiration_date)
        const expirationDay = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate())

        return expirationDay >= currentDay && expirationDay <= thirtyDaysFromNow
      }).length

      const lowStockAlert = items.filter((item) => {
        const quantityOnHand = quantityByItemId[item.id] ?? 0
        return item.is_active && item.reorder_point > 0 && quantityOnHand <= item.reorder_point
      }).length

      const nextMonthStart = new Date(today.getFullYear(), today.getMonth() + 1, 1)
      const monthLogs = financialLogs.filter((log) => {
        const transactionDate = new Date(log.transaction_date)
        return transactionDate >= currentMonthStart && transactionDate < nextMonthStart
      })

      const revenue = monthLogs
        .filter((log) => log.transaction_type === 'REVENUE')
        .reduce((total, log) => total + log.amount, 0)

      const costs = monthLogs
        .filter((log) => log.transaction_type === 'EXPENSE' || log.transaction_type === 'LOSS')
        .reduce((total, log) => total + log.amount, 0)

      const trendLookup = new Map<string, DashboardPerformancePoint>()
      const trend: DashboardPerformancePoint[] = []

      for (let index = 0; index < 6; index += 1) {
        const monthDate = addMonths(currentMonthStart, index - 5)
        const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`
        const point = {
          label: monthDate.toLocaleString('en-US', { month: 'short' }),
          net: 0,
        }
        trendLookup.set(key, point)
        trend.push(point)
      }

      for (const log of financialLogs) {
        const transactionDate = new Date(log.transaction_date)
        const key = `${transactionDate.getFullYear()}-${String(transactionDate.getMonth() + 1).padStart(2, '0')}`
        const point = trendLookup.get(key)

        if (!point) {
          continue
        }

        if (log.transaction_type === 'REVENUE') {
          point.net += log.amount
        } else {
          point.net -= log.amount
        }
      }

      setSummary({
        totalItems: items.length,
        lowStockAlert,
        expiringSoon,
        pendingPrs: pendingPrs.length,
      })
      setPerformance({
        netAmount: revenue - costs,
        revenue,
        costs,
        trend,
      })
    } catch (caughtError) {
      setSummaryError(getFriendlySupabaseError(caughtError, 'Dashboard summary is temporarily unavailable.'))
      setSummary({
        totalItems: 0,
        lowStockAlert: 0,
        expiringSoon: 0,
        pendingPrs: 0,
      })
      setPerformance({
        netAmount: 0,
        revenue: 0,
        costs: 0,
        trend: [],
      })
    } finally {
      setIsSummaryLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSummary()

    const channel = supabase
      .channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Items' }, () => { void loadSummary() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Item_Lots' }, () => { void loadSummary() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Purchase_Requisitions' }, () => { void loadSummary() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Financial_Logs' }, () => { void loadSummary() })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [loadSummary])

  async function handleSetupAdmin() {
    try {
      await setupAdminAccount()
      toast.success('Super Admin role assigned', {
        description: 'Redirecting to User Management…',
      })
      navigate('/admin/users')
    } catch (caughtError) {
      toast.error('Unable to configure admin account', {
        description: caughtError instanceof Error ? caughtError.message : 'Setup failed.',
      })
    }
  }

  return (
    <div className="space-y-5">
      {needsAdminSetup ? (
        <div className="erp-card flex items-center justify-between gap-4 border-blue-200 bg-blue-50/60 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">First-Time Setup Required</p>
              <p className="text-[11px] leading-4 text-slate-500">
                No role assigned — bootstrap as <span className="font-semibold text-blue-700">Super Admin</span> to unlock the full ERP.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void handleSetupAdmin() }}
            disabled={isAuthenticating}
            className="btn-primary shrink-0"
          >
            {isAuthenticating ? 'Configuring...' : '👑 Setup Super Admin'}
          </button>
        </div>
      ) : null}

      {/* Header card */}
      <div className="erp-card overflow-hidden border-l-4 border-l-blue-600 px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-blue-600">Hospital ERP Foundation</span>
            <h1 className="mt-0.5 text-base font-bold text-slate-900">SUP POS · SCM · RBAC Frontend</h1>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">
              Operational dashboard. Navigate via the left sidebar to Security, Inventory, and POS.
            </p>
          </div>
          <div className="hidden shrink-0 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-center sm:block">
            <p className="text-lg font-bold text-blue-700">{enabledPermissionCount}</p>
            <p className="text-[9px] font-semibold uppercase tracking-widest text-blue-500">Permissions</p>
          </div>
        </div>
      </div>

      {summaryError ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {summaryError}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <OperationalCard
          icon={<Boxes className="h-3.5 w-3.5" />}
          iconColor="text-blue-600 bg-blue-50 border-blue-100"
          label="Total Items"
          value={isSummaryLoading ? 'Loading...' : String(summary.totalItems)}
          sub="Item master records across the catalog"
        />
        <OperationalCard
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          iconColor="text-amber-700 bg-amber-50 border-amber-100"
          label="Low Stock Alert"
          value={isSummaryLoading ? 'Loading...' : String(summary.lowStockAlert)}
          sub="Active items at or below their reorder point"
          onClick={() => navigate('/inventory/items?filter=low-stock')}
        />
        <OperationalCard
          icon={<TimerReset className="h-3.5 w-3.5" />}
          iconColor="text-red-700 bg-red-50 border-red-100"
          label="Expiring Soon (30 days)"
          value={isSummaryLoading ? 'Loading...' : String(summary.expiringSoon)}
          sub="Active lots reaching expiry within 30 days"
        />
        <OperationalCard
          icon={<Activity className="h-3.5 w-3.5" />}
          iconColor="text-slate-700 bg-slate-100 border-slate-200"
          label="Pending PRs"
          value={isSummaryLoading ? 'Loading...' : String(summary.pendingPrs)}
          sub="Purchase requisitions awaiting approval"
        />
      </div>

      <section className="erp-card px-4 py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-md">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">Monthly Performance</p>
            <h2 className="mt-1 text-sm font-bold text-slate-900">
              {isSummaryLoading
                ? 'Loading performance...'
                : `${performance.netAmount >= 0 ? 'Profit' : 'Loss'} ${formatCompactCurrency(Math.abs(performance.netAmount))}`}
            </h2>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">
              Revenue {formatCompactCurrency(performance.revenue)} against expenses and losses {formatCompactCurrency(performance.costs)} in the current month.
            </p>
            <button type="button" onClick={() => navigate('/analytics')} className="btn-primary mt-3 h-8 text-[11px]">
              View Full Analytics
            </button>
          </div>
          <div className="h-28 min-w-0 flex-1 rounded-lg border border-slate-100 bg-slate-50 px-2 py-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={performance.trend} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <Bar dataKey="net" radius={[4, 4, 0, 0]}>
                  {performance.trend.map((point) => (
                    <Cell key={point.label} fill={point.net >= 0 ? '#2563eb' : '#dc2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Stat cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<User className="h-3.5 w-3.5" />}
          iconColor="text-blue-600 bg-blue-50 border-blue-100"
          label="Account"
          value={user?.email ?? 'No active session'}
          sub="Authenticated via Supabase Auth"
        />
        <StatCard
          icon={<Activity className="h-3.5 w-3.5" />}
          iconColor="text-slate-600 bg-slate-100 border-slate-200"
          label="Profile"
          value={profile?.fullName ?? 'Profile pending'}
          sub={`Role ID: ${profile?.roleId ? profile.roleId.slice(0, 8) + '…' : 'Not assigned'}`}
        />
        <StatCard
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          iconColor="text-blue-600 bg-blue-50 border-blue-100"
          label="Resolved Role"
          value={role?.roleName ?? role?.code ?? 'No role assigned'}
          sub={role?.code ?? 'Grant rbac.view to show'}
        />
        <StatCard
          icon={<KeyRound className="h-3.5 w-3.5" />}
          iconColor="text-emerald-600 bg-emerald-50 border-emerald-100"
          label="Effective Permissions"
          value={`${enabledPermissionCount} granted`}
          sub="Resolved via Supabase RPC"
        />
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}
    </div>
  )
}

function OperationalCard({
  icon,
  iconColor,
  label,
  value,
  sub,
  onClick,
}: {
  icon: ReactNode
  iconColor: string
  label: string
  value: string
  sub: string
  onClick?: () => void
}) {
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="erp-card p-3.5 text-left transition hover:border-blue-200 hover:bg-blue-50/30">
        <div className="flex items-center gap-2.5">
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${iconColor}`}>
            {icon}
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</p>
        </div>
        <p className="mt-2.5 truncate text-lg font-bold text-slate-900">{value}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-slate-400">{sub}</p>
      </button>
    )
  }

  return (
    <div className="erp-card p-3.5">
      <div className="flex items-center gap-2.5">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${iconColor}`}>
          {icon}
        </div>
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      </div>
      <p className="mt-2.5 truncate text-lg font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 text-[11px] leading-4 text-slate-400">{sub}</p>
    </div>
  )
}

function StatCard({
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
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${iconColor}`}
        >
          {icon}
        </div>
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      </div>
      <p className="mt-2.5 truncate text-sm font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-slate-400">{sub}</p>
    </div>
  )
}

function addMonths(date: Date, monthOffset: number) {
  return new Date(date.getFullYear(), date.getMonth() + monthOffset, 1)
}

function formatCompactCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount)
}