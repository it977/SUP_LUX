import { AlertCircle, Clock3, LoaderCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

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

type LotRecord = {
  id: string
  item_id: string
  location_id: string
  lot_number: string
  expiration_date: string | null
  quantity_on_hand: number
  status: string
}

type ItemRecord = {
  id: string
  item_code: string
  item_name: string
}

type LocationRecord = {
  id: string
  location_code: string
  location_name: string
}

function normalizeDay(dateValue: Date) {
  return new Date(dateValue.getFullYear(), dateValue.getMonth(), dateValue.getDate())
}

function getDaysUntilExpiry(dateValue: string) {
  const today = normalizeDay(new Date())
  const expiryDate = normalizeDay(new Date(dateValue))
  const millisecondsInDay = 1000 * 60 * 60 * 24

  return Math.ceil((expiryDate.getTime() - today.getTime()) / millisecondsInDay)
}

function getExpiryRisk(daysUntilExpiry: number) {
  if (daysUntilExpiry < 30) {
    return {
      label: `< 30 days`,
      className: 'border-red-200 bg-red-50 text-red-700',
    }
  }

  if (daysUntilExpiry < 60) {
    return {
      label: `< 60 days`,
      className: 'border-orange-200 bg-orange-50 text-orange-700',
    }
  }

  return {
    label: `< 90 days`,
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  }
}

function formatDate(dateValue: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateValue))
}

type ExpiryWatchlistProps = {
  refreshKey: number
}

export function ExpiryWatchlist({ refreshKey }: ExpiryWatchlistProps) {
  const [lots, setLots] = useState<LotRecord[]>([])
  const [itemLookup, setItemLookup] = useState<Record<string, ItemRecord>>({})
  const [locationLookup, setLocationLookup] = useState<Record<string, LocationRecord>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    async function loadWatchlist() {
      setIsLoading(true)
      setError(null)

      try {
        const { data: lotsData, error: lotsError } = await supabase
          .from('SUP_Item_Lots')
          .select('id, item_id, location_id, lot_number, expiration_date, quantity_on_hand, status')
          .eq('status', 'ACTIVE')
          .gt('quantity_on_hand', 0)
          .not('expiration_date', 'is', null)
          .order('expiration_date', { ascending: true })

        if (lotsError) {
          throw lotsError
        }

        if (!isMounted) {
          return
        }

        const today = normalizeDay(new Date())
        const ninetyDaysFromNow = new Date(today)
        ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90)

        const filteredLots = ((lotsData ?? []) as LotRecord[])
          .map((lot) => ({
            ...lot,
            quantity_on_hand: Number(lot.quantity_on_hand ?? 0),
          }))
          .filter((lot) => {
            if (!lot.expiration_date) {
              return false
            }

            const expiryDate = normalizeDay(new Date(lot.expiration_date))
            return expiryDate >= today && expiryDate <= ninetyDaysFromNow
          })

        const uniqueItemIds = [...new Set(filteredLots.map((lot) => lot.item_id))]
        const uniqueLocationIds = [...new Set(filteredLots.map((lot) => lot.location_id).filter(Boolean))]

        const [itemsResult, locationsResult] = await Promise.all([
          uniqueItemIds.length > 0
            ? supabase.from('SUP_Items').select('id, item_code, item_name').in('id', uniqueItemIds)
            : Promise.resolve({ data: [] as ItemRecord[], error: null }),
          uniqueLocationIds.length > 0
            ? supabase.from('SUP_Locations').select('id, location_code, location_name').in('id', uniqueLocationIds)
            : Promise.resolve({ data: [] as LocationRecord[], error: null }),
        ])

        if (itemsResult.error) {
          throw itemsResult.error
        }

        if (locationsResult.error) {
          throw locationsResult.error
        }

        if (!isMounted) {
          return
        }

        setLots(filteredLots)
        setItemLookup(
          (itemsResult.data ?? []).reduce<Record<string, ItemRecord>>((accumulator, item) => {
            accumulator[item.id] = item
            return accumulator
          }, {}),
        )
        setLocationLookup(
          (locationsResult.data ?? []).reduce<Record<string, LocationRecord>>((accumulator, location) => {
            accumulator[location.id] = location
            return accumulator
          }, {}),
        )
      } catch (caughtError) {
        if (!isMounted) {
          return
        }

        setLots([])
        setItemLookup({})
        setLocationLookup({})
        setError(getFriendlySupabaseError(caughtError, 'Expiry watchlist is temporarily unavailable.'))
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    void loadWatchlist()

    return () => {
      isMounted = false
    }
  }, [refreshKey])

  const watchlist = useMemo(
    () => lots.map((lot) => {
      const daysUntilExpiry = lot.expiration_date ? getDaysUntilExpiry(lot.expiration_date) : 999

      return {
        ...lot,
        daysUntilExpiry,
        expiryRisk: getExpiryRisk(daysUntilExpiry),
        itemCode: itemLookup[lot.item_id]?.item_code ?? 'ITEM',
        itemName: itemLookup[lot.item_id]?.item_name ?? 'Unknown item',
        locationLabel: locationLookup[lot.location_id]
          ? `${locationLookup[lot.location_id].location_code} · ${locationLookup[lot.location_id].location_name}`
          : 'Unknown location',
      }
    }),
    [itemLookup, locationLookup, lots],
  )

  return (
    <section className="erp-card overflow-hidden">
      <div className="border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-700">
            <Clock3 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Expiry Watchlist</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-5 text-slate-500">
              FEFO watchlist for active lots expiring within the next 90 days, ordered by the closest expiry date.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Expiry watchlist is temporarily unavailable.</p>
              <p className="mt-1 text-amber-900/80">{error}</p>
            </div>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex min-h-48 items-center justify-center px-4 py-8 text-xs text-slate-500">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          Loading expiry watchlist...
        </div>
      ) : (
        <div className="px-3 py-3">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Item</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Lot Number</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Location</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Expiry Date</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Days Left</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Qty On Hand</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Risk</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {watchlist.length > 0 ? (
                watchlist.map((lot) => (
                  <TableRow key={lot.id} className={cn(lot.daysUntilExpiry < 30 && 'bg-red-50/40 hover:bg-red-50/60', lot.daysUntilExpiry >= 30 && lot.daysUntilExpiry < 60 && 'bg-orange-50/30 hover:bg-orange-50/50', lot.daysUntilExpiry >= 60 && 'bg-amber-50/20 hover:bg-amber-50/40')}>
                    <TableCell className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{lot.itemName}</div>
                      <div className="text-[10px] text-slate-400">{lot.itemCode}</div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">{lot.lot_number}</TableCell>
                    <TableCell className="px-3 py-2.5 text-xs text-slate-600">{lot.locationLabel}</TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-900">{lot.expiration_date ? formatDate(lot.expiration_date) : '—'}</TableCell>
                    <TableCell className="px-3 py-2.5 font-semibold text-slate-700">{lot.daysUntilExpiry}</TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">{new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(lot.quantity_on_hand)}</TableCell>
                    <TableCell className="px-3 py-2.5">
                      <Badge variant="outline" className={cn('rounded px-2 py-0.5 text-[10px] font-medium', lot.expiryRisk.className)}>
                        {lot.expiryRisk.label}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-slate-500">
                    No active lots are expiring within the next 90 days.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}