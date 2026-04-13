import { AlertCircle, Boxes, FileDown, LoaderCircle, Package2, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useReactToPrint } from 'react-to-print'

import { ExpiryWatchlist } from '@/components/inventory/ExpiryWatchlist'
import { ItemMaster } from '@/components/inventory/ItemMaster'
import { InventoryStockReportTemplate, type InventoryStockReportDocument } from '@/components/print/ReportPrintTemplates'
import { StockLots } from '@/components/inventory/StockLots'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { loadHospitalBrandingSettings } from '@/lib/system-settings'
import { supabase } from '@/lib/supabase'

type InventorySummary = {
  totalSkus: number
  expiringSoon: number
  outOfStock: number
}

type SummaryItemRecord = {
  id: string
  item_code: string
  item_name: string
  reorder_point: number | null
  is_active: boolean
}

type SummaryLotRecord = {
  item_id: string
  quantity_on_hand: number
  expiration_date: string | null
}

type LowStockAlertRecord = {
  id: string
  item_code: string
  item_name: string
  minimumStock: number
  quantityOnHand: number
}

function getTabFromSearchParams(searchParams: URLSearchParams) {
  const tab = searchParams.get('tab')

  if (tab === 'lots') {
    return 'stock-lots'
  }

  if (tab === 'expiry') {
    return 'expiry-watchlist'
  }

  return 'item-master'
}

export function InventoryPage() {
  const printRef = useRef<HTMLDivElement>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const [refreshKey, setRefreshKey] = useState(0)
  const [activeTab, setActiveTab] = useState(getTabFromSearchParams(searchParams))
  const [summary, setSummary] = useState<InventorySummary>({
    totalSkus: 0,
    expiringSoon: 0,
    outOfStock: 0,
  })
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlertRecord[]>([])
  const [printDocument, setPrintDocument] = useState<InventoryStockReportDocument | null>(null)
  const [isPreparingPrint, setIsPreparingPrint] = useState(false)
  const [isSummaryLoading, setIsSummaryLoading] = useState(true)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const isLowStockOnly = searchParams.get('filter') === 'low-stock'

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: 'Inventory-Stock-Report',
    onAfterPrint: () => setIsPreparingPrint(false),
  })

  useEffect(() => {
    setActiveTab(getTabFromSearchParams(searchParams))
  }, [searchParams])

  function handleTabChange(value: string) {
    const next = new URLSearchParams(searchParams)

    if (value === 'stock-lots') {
      next.set('tab', 'lots')
    } else if (value === 'expiry-watchlist') {
      next.set('tab', 'expiry')
    } else {
      next.delete('tab')
    }

    setActiveTab(value)
    setSearchParams(next, { replace: true })
  }

  function handleLowStockFilterChange(mode: 'all' | 'low-stock') {
    const next = new URLSearchParams(searchParams)

    if (mode === 'low-stock') {
      next.set('filter', 'low-stock')
      next.delete('tab')
      setActiveTab('item-master')
    } else {
      next.delete('filter')
    }

    setSearchParams(next, { replace: true })
  }

  function openLowStockView() {
    const next = new URLSearchParams(searchParams)
    next.set('filter', 'low-stock')
    next.delete('tab')
    setActiveTab('item-master')
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    let isActive = true

    async function loadInventorySummary() {
      setIsSummaryLoading(true)
      setSummaryError(null)

      try {
        const [itemsResult, lotsResult] = await Promise.all([
          supabase.from('SUP_Items').select('id, item_code, item_name, reorder_point, is_active'),
          supabase.from('SUP_Item_Lots').select('item_id, quantity_on_hand, expiration_date'),
        ])

        if (itemsResult.error) {
          throw itemsResult.error
        }

        if (lotsResult.error) {
          throw lotsResult.error
        }

        if (!isActive) {
          return
        }

        const items = (itemsResult.data ?? []) as SummaryItemRecord[]
        const lots = (lotsResult.data ?? []) as SummaryLotRecord[]
        const today = new Date()
        const currentDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        const ninetyDaysFromNow = new Date(currentDay)
        ninetyDaysFromNow.setDate(ninetyDaysFromNow.getDate() + 90)

        const quantityByItemId = lots.reduce<Record<string, number>>((totals, lot) => {
          totals[lot.item_id] = (totals[lot.item_id] ?? 0) + Number(lot.quantity_on_hand ?? 0)
          return totals
        }, {})

        const expiringSoon = lots.filter((lot) => {
          if (!lot.expiration_date) {
            return false
          }

          const expirationDate = new Date(lot.expiration_date)
          const expirationDay = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate())

          return expirationDay >= currentDay && expirationDay <= ninetyDaysFromNow
        }).length

        const outOfStock = items.filter((item) => (quantityByItemId[item.id] ?? 0) <= 0).length
        const nextLowStockAlerts = items
          .filter((item) => item.is_active && Number(item.reorder_point ?? 0) > 0)
          .map((item) => ({
            id: item.id,
            item_code: item.item_code,
            item_name: item.item_name,
            minimumStock: Number(item.reorder_point ?? 0),
            quantityOnHand: quantityByItemId[item.id] ?? 0,
          }))
          .filter((item) => item.quantityOnHand <= item.minimumStock)
          .sort((left, right) => left.quantityOnHand - right.quantityOnHand)

        setSummary({
          totalSkus: items.length,
          expiringSoon,
          outOfStock,
        })
        setLowStockAlerts(nextLowStockAlerts)
      } catch (caughtError) {
        if (!isActive) {
          return
        }

        setSummary({
          totalSkus: 0,
          expiringSoon: 0,
          outOfStock: 0,
        })
        setLowStockAlerts([])
        setSummaryError(getFriendlySupabaseError(caughtError, 'Inventory summary is temporarily unavailable.'))
      } finally {
        if (isActive) {
          setIsSummaryLoading(false)
        }
      }
    }

    void loadInventorySummary()

    return () => {
      isActive = false
    }
  }, [refreshKey])

  const summaryCards = useMemo(
    () => [
      {
        title: 'Total SKUs',
        value: summary.totalSkus,
        note: 'Distinct items in the master catalog',
        icon: Package2,
        accentClass: 'bg-slate-50 text-slate-700 border-slate-200',
      },
      {
        title: 'Expiring Soon',
        value: summary.expiringSoon,
        note: 'Lots expiring within 90 days',
        icon: TriangleAlert,
        accentClass: 'bg-amber-50 text-amber-800 border-amber-200',
      },
      {
        title: 'Out of Stock',
        value: summary.outOfStock,
        note: 'Items with zero total quantity',
        icon: ShieldAlert,
        accentClass: 'bg-red-50 text-red-700 border-red-200',
      },
    ],
    [summary.expiringSoon, summary.outOfStock, summary.totalSkus],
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

  async function handleExportInventoryReport() {
    setIsPreparingPrint(true)
    setSummaryError(null)

    try {
      const [itemsResult, lotsResult, branding] = await Promise.all([
        supabase
          .from('SUP_Items')
          .select('id, item_code, item_name, uom, is_active')
          .order('item_name', { ascending: true }),
        supabase
          .from('SUP_Item_Lots')
          .select('item_id, quantity_on_hand, unit_cost, status'),
        loadHospitalBrandingSettings(),
      ])

      if (itemsResult.error) {
        throw itemsResult.error
      }

      if (lotsResult.error) {
        throw lotsResult.error
      }

      const lotsByItemId = (lotsResult.data ?? []).reduce<Record<string, { stockOnHand: number; totalValue: number }>>((accumulator, lot) => {
        if (lot.status !== 'ACTIVE') {
          return accumulator
        }

        const stockOnHand = Number(lot.quantity_on_hand ?? 0)
        const totalValue = stockOnHand * Number(lot.unit_cost ?? 0)
        const current = accumulator[lot.item_id] ?? { stockOnHand: 0, totalValue: 0 }

        accumulator[lot.item_id] = {
          stockOnHand: current.stockOnHand + stockOnHand,
          totalValue: current.totalValue + totalValue,
        }

        return accumulator
      }, {})

      const rows = (itemsResult.data ?? [])
        .filter((item) => item.is_active)
        .map((item) => ({
          itemCode: item.item_code,
          itemName: item.item_name,
          uom: item.uom,
          stockOnHand: lotsByItemId[item.id]?.stockOnHand ?? 0,
          totalValue: lotsByItemId[item.id]?.totalValue ?? 0,
        }))

      setPrintDocument({
        branding,
        generatedAt: new Date().toISOString(),
        rows,
        totalInventoryValue: rows.reduce((total, row) => total + row.totalValue, 0),
      })
    } catch (caughtError) {
      setIsPreparingPrint(false)
      setSummaryError(getFriendlySupabaseError(caughtError, 'Unable to prepare inventory stock report.'))
    }
  }

  return (
    <div className="space-y-3">
      <div aria-hidden="true" style={{ position: 'absolute', left: '-100000px', top: 0 }}>
        <div ref={printRef}>
          <InventoryStockReportTemplate document={printDocument} />
        </div>
      </div>

      <section className="erp-card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3.5">
          <h2 className="text-sm font-bold text-slate-900">Inventory Snapshot</h2>
          <p className="mt-1 max-w-3xl text-[11px] leading-5 text-slate-500">
            Live operational summary for item master growth, FEFO risk, and stock availability.
          </p>
        </div>

        <div className="border-b border-slate-100 px-4 py-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex items-center gap-2 text-red-700">
                <TriangleAlert className="h-4 w-4" />
                <h3 className="text-sm font-bold">Low Stock Alerts</h3>
              </div>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">
                Items at or below their configured minimum stock threshold are highlighted here for replenishment planning.
              </p>
            </div>

            <button
              type="button"
              onClick={openLowStockView}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
            >
              Open Low Stock View
            </button>
          </div>

          {isSummaryLoading ? (
            <div className="mt-3 flex items-center text-xs text-slate-500">
              <LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" />
              Loading low stock alerts...
            </div>
          ) : lowStockAlerts.length > 0 ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {lowStockAlerts.map((item) => (
                <div key={item.id} className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-red-600">Low Stock</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{item.item_name}</p>
                      <p className="mt-1 text-[11px] text-slate-500">{item.item_code}</p>
                    </div>
                    <Badge className="rounded bg-red-100 px-2 py-0.5 text-[10px] text-red-700 hover:bg-red-100">
                      Restock
                    </Badge>
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-[11px]">
                    <div>
                      <span className="text-slate-500">On hand</span>
                      <div className="font-bold text-red-700">{new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(item.quantityOnHand)}</div>
                    </div>
                    <div>
                      <span className="text-slate-500">Min stock</span>
                      <div className="font-bold text-slate-900">{new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(item.minimumStock)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[11px] text-emerald-800">
              No low stock alerts right now. All tracked items are above their minimum stock thresholds.
            </div>
          )}
        </div>

        {summaryError ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">Inventory summary is temporarily unavailable.</p>
                <p className="mt-1 text-amber-900/80">{summaryError}</p>
              </div>
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 px-4 py-3 md:grid-cols-3">
          {summaryCards.map((card) => {
            const Icon = card.icon

            return (
              <div key={card.title} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">{card.title}</p>
                    {isSummaryLoading ? (
                      <div className="mt-2 flex items-center text-xs text-slate-500">
                        <LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" />
                        Loading
                      </div>
                    ) : (
                      <p className="mt-2 text-xl font-bold tracking-tight text-slate-900">{card.value}</p>
                    )}
                    <p className="mt-2 text-[11px] leading-5 text-slate-500">{card.note}</p>
                  </div>

                  <div className={`rounded-md border p-2 ${card.accentClass}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="erp-card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2 text-slate-700">
                <Boxes className="h-4 w-4" />
              </div>
              <div>
                <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[10px] font-medium">
                  Inventory Control
                </Badge>
                <h1 className="mt-2 text-base font-bold tracking-tight text-slate-900">
                  Inventory Module
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => { void handleExportInventoryReport() }}
              disabled={isPreparingPrint}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:bg-blue-50 disabled:text-blue-300"
            >
              {isPreparingPrint ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
              {isPreparingPrint ? 'Preparing PDF...' : 'Export PDF'}
            </button>
          </div>
          <p className="mt-3 max-w-3xl text-[11px] leading-5 text-slate-500">
            Manage the clinical item catalog and monitor lot-based stock positions with FEFO-aware visibility.
          </p>
        </div>

        <div className="px-3 py-3">
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
            <TabsList>
              <TabsTrigger value="item-master">Item Master</TabsTrigger>
              <TabsTrigger value="stock-lots">Stock & Lots</TabsTrigger>
              <TabsTrigger value="expiry-watchlist">Expiry Watchlist</TabsTrigger>
            </TabsList>

            <TabsContent value="item-master">
                <ItemMaster
                  refreshKey={refreshKey}
                  onInventoryChanged={() => setRefreshKey((current) => current + 1)}
                  filterMode={isLowStockOnly ? 'low-stock' : 'all'}
                  onFilterModeChange={handleLowStockFilterChange}
                />
            </TabsContent>

            <TabsContent value="stock-lots">
                <StockLots refreshKey={refreshKey} onInventoryChanged={() => setRefreshKey((current) => current + 1)} />
            </TabsContent>

            <TabsContent value="expiry-watchlist">
                <ExpiryWatchlist refreshKey={refreshKey} />
            </TabsContent>
          </Tabs>
        </div>
      </section>
    </div>
  )
}