import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'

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

type LedgerRecord = {
  id: string
  created_at: string
  item_id: string
  location_id: string | null
  movement_type: string
  quantity_change: number
  notes: string | null
  created_by: string | null
}

type MovementBadgeConfig = {
  label: string
  className: string
}

const MOVEMENT_BADGES: Record<string, MovementBadgeConfig> = {
  RECEIPT: {
    label: 'Receipt',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  ISSUE: {
    label: 'Issue',
    className: 'border-orange-200 bg-orange-50 text-orange-700',
  },
  ADJUSTMENT_OUT: {
    label: 'Adjustment Out',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  ADJUSTMENT_IN: {
    label: 'Adjustment In',
    className: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  TRANSFER_IN: {
    label: 'Transfer In',
    className: 'border-teal-200 bg-teal-50 text-teal-700',
  },
  TRANSFER_OUT: {
    label: 'Transfer Out',
    className: 'border-slate-200 bg-slate-50 text-slate-700',
  },
  SALE: {
    label: 'Sale',
    className: 'border-slate-200 bg-slate-50 text-slate-700',
  },
}

function getMovementBadge(movementType: string): MovementBadgeConfig {
  return (
    MOVEMENT_BADGES[movementType] ?? {
      label: movementType,
      className: 'border-slate-200 bg-slate-50 text-slate-700',
    }
  )
}

function formatDateTime(isoString: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(isoString))
}

export function InventoryHistoryPage() {
  const [ledger, setLedger] = useState<LedgerRecord[]>([])
  const [itemNames, setItemNames] = useState<Record<string, string>>({})
  const [locationNames, setLocationNames] = useState<Record<string, string>>({})
  const [performedByNames, setPerformedByNames] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadHistory() {
    setIsLoading(true)
    setError(null)

    try {
      const { data: ledgerData, error: ledgerError } = await supabase
        .from('SUP_Stock_Ledger')
        .select('id, created_at, item_id, location_id, movement_type, quantity_change, notes, created_by')
        .order('created_at', { ascending: false })
        .limit(500)

      if (ledgerError) {
        throw ledgerError
      }

      const records = ledgerData ?? []

      const uniqueItemIds = [...new Set(records.map((r) => r.item_id).filter(Boolean))]
      const uniqueLocationIds = [...new Set(records.map((r) => r.location_id).filter((id): id is string => Boolean(id)))]
      const uniqueUserIds = [...new Set(records.map((r) => r.created_by).filter((id): id is string => Boolean(id)))]

      const [itemsResult, locationsResult, profilesResult] = await Promise.all([
        uniqueItemIds.length > 0
          ? supabase.from('SUP_Items').select('id, item_name').in('id', uniqueItemIds)
          : Promise.resolve({ data: [] as { id: string; item_name: string }[], error: null }),
        uniqueLocationIds.length > 0
          ? supabase.from('SUP_Locations').select('id, location_name').in('id', uniqueLocationIds)
          : Promise.resolve({ data: [] as { id: string; location_name: string }[], error: null }),
        uniqueUserIds.length > 0
          ? supabase.from('SUP_User_Profiles').select('user_id, full_name').in('user_id', uniqueUserIds)
          : Promise.resolve({ data: [] as { user_id: string; full_name: string | null }[], error: null }),
      ])

      setLedger(records)

      setItemNames(
        (itemsResult.data ?? []).reduce<Record<string, string>>((acc, item) => {
          acc[item.id] = item.item_name
          return acc
        }, {}),
      )

      setLocationNames(
        (locationsResult.data ?? []).reduce<Record<string, string>>((acc, loc) => {
          acc[loc.id] = loc.location_name
          return acc
        }, {}),
      )

      setPerformedByNames(
        (profilesResult.data ?? []).reduce<Record<string, string>>((acc, profile) => {
          acc[profile.user_id] = profile.full_name ?? 'Unknown user'
          return acc
        }, {}),
      )
    } catch (caughtError) {
      setError(getFriendlySupabaseError(caughtError, 'Stock ledger history is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadHistory()
  }, [])

  return (
    <div className="space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Stock History</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Full audit trail of all stock movements — receipts, issues, adjustments, and transfers — ordered by most
          recent. Displays the latest 500 records.
        </p>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">Stock Ledger</h2>
            <p className="mt-1 text-sm text-slate-500">
              {isLoading ? 'Loading...' : `${ledger.length} record${ledger.length === 1 ? '' : 's'} (latest 500)`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadHistory()}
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
              <div>
                <p className="font-medium">Stock ledger history is temporarily unavailable.</p>
                <p className="mt-1 text-amber-900/80">{error}</p>
              </div>
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <div className="flex min-h-64 items-center justify-center px-6 py-10 text-slate-500">
            <LoaderCircle className="mr-3 h-5 w-5 animate-spin" />
            Loading stock history...
          </div>
        ) : (
          <div className="overflow-x-auto px-4 py-4 sm:px-6 sm:py-6">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead>Date & Time</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Movement Type</TableHead>
                  <TableHead>Qty Change</TableHead>
                  <TableHead>Performed By</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.length > 0 ? (
                  ledger.map((record) => {
                    const badge = getMovementBadge(record.movement_type)
                    const isNegative = record.quantity_change < 0

                    return (
                      <TableRow key={record.id}>
                        <TableCell className="whitespace-nowrap text-sm text-slate-700">
                          {formatDateTime(record.created_at)}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-slate-900">
                            {itemNames[record.item_id] ?? 'Unknown item'}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-slate-700">
                          {record.location_id ? (locationNames[record.location_id] ?? 'Unknown location') : '—'}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn('whitespace-nowrap rounded-full px-3 py-1 font-medium', badge.className)}
                          >
                            {badge.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              isNegative ? 'text-red-600' : 'text-emerald-600',
                            )}
                          >
                            {isNegative ? '' : '+'}
                            {new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(
                              record.quantity_change,
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-slate-700">
                          {record.created_by ? (performedByNames[record.created_by] ?? '—') : '—'}
                        </TableCell>
                        <TableCell className="max-w-[220px] truncate text-sm text-slate-500">
                          {record.notes ?? '—'}
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-slate-500">
                      No ledger records found. Stock movements will appear here after receipts, issues, or adjustments.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  )
}
