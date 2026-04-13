import { AlertCircle, LoaderCircle, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { BarcodeLabelDialog } from '@/components/inventory/BarcodeLabelDialog'
import { QuickAdjustDialog } from '@/components/inventory/QuickAdjustDialog'
import { LotWriteOffDialog } from '@/components/inventory/LotWriteOffDialog'
import { StockActions } from '@/components/inventory/StockActions'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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

type LotRecord = {
  id: string
  item_id: string
  location_id: string
  lot_number: string
  expiration_date: string | null
  quantity_on_hand: number
  unit_cost: number
  status: string
}

type ItemNameRecord = {
  id: string
  item_code: string
  item_name: string
  reorder_point: number
}

type ItemOption = {
  id: string
  item_code: string
  item_name: string
}

type LocationOption = {
  id: string
  location_code: string
  location_name: string
}

type InsertedLotRecord = {
  id: string
  item_id: string
  location_id: string
  quantity_on_hand: number
  unit_cost: number
}

type PurchaseOrderItemOption = {
  id: string
  item_id: string
  ordered_qty: number
  received_qty: number
  unit_cost: number
  purchase_order_id: string
  purchase_order_number: number
  destination_location_id: string
}

const initialReceiveForm = {
  purchase_order_item_id: '',
  item_id: '',
  location_id: '',
  lot_number: '',
  expiration_date: '',
  quantity_on_hand: '',
  unit_cost: '',
}

function formatDate(dateValue: string | null) {
  if (!dateValue) {
    return 'No expiry date'
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateValue))
}

function getExpirationPresentation(dateValue: string | null) {
  if (!dateValue) {
    return {
      label: 'No expiry date',
      className: 'border-slate-300 bg-slate-50 text-slate-600',
    }
  }

  const today = new Date()
  const currentDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const expirationDate = new Date(dateValue)
  const expirationDay = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate())
  const millisecondsInDay = 1000 * 60 * 60 * 24
  const daysUntilExpiration = Math.ceil((expirationDay.getTime() - currentDay.getTime()) / millisecondsInDay)

  if (daysUntilExpiration < 0) {
    return {
      label: 'Expired',
      className: 'border-red-200 bg-red-50 text-red-700',
    }
  }

  if (daysUntilExpiration <= 90) {
    return {
      label: `Expiring in ${daysUntilExpiration} day${daysUntilExpiration === 1 ? '' : 's'}`,
      className: 'border-amber-200 bg-amber-50 text-amber-800',
    }
  }

  return {
    label: 'Healthy',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  }
}

function formatStatus(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

type StockLotsProps = {
  refreshKey: number
  onInventoryChanged: () => void
}

export function StockLots({ refreshKey, onInventoryChanged }: StockLotsProps) {
  const { user } = useAuth()
  const [lots, setLots] = useState<LotRecord[]>([])
  const [itemNames, setItemNames] = useState<Record<string, ItemNameRecord>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isReferenceLoading, setIsReferenceLoading] = useState(false)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [items, setItems] = useState<ItemOption[]>([])
  const [locations, setLocations] = useState<LocationOption[]>([])
  const [purchaseOrderItems, setPurchaseOrderItems] = useState<PurchaseOrderItemOption[]>([])
  const [receiveForm, setReceiveForm] = useState(initialReceiveForm)

  async function loadLots() {
    setIsLoading(true)
    setError(null)

    try {
      const { data: lotsData, error: lotsError } = await supabase
        .from('SUP_Item_Lots')
        .select('id, item_id, location_id, lot_number, expiration_date, quantity_on_hand, unit_cost, status')
        .order('expiration_date', { ascending: true })

      if (lotsError) {
        throw lotsError
      }

      const nextLots = ((lotsData ?? []) as any[]).map((lot) => ({
        ...lot,
        quantity_on_hand: Number(lot.quantity_on_hand ?? 0),
        unit_cost: Number(lot.unit_cost ?? 0),
      })) as LotRecord[]
      const uniqueItemIds = [...new Set(nextLots.map((lot) => lot.item_id))]

      let nextItemNames: Record<string, ItemNameRecord> = {}

      if (uniqueItemIds.length > 0) {
        const { data: itemData, error: itemsError } = await supabase
          .from('SUP_Items')
          .select('id, item_code, item_name, reorder_point')
          .in('id', uniqueItemIds)

        if (itemsError) {
          throw itemsError
        }

        nextItemNames = (itemData ?? []).reduce<Record<string, ItemNameRecord>>((lookup, item: ItemNameRecord) => {
          lookup[item.id] = {
            ...item,
            reorder_point: Number(item.reorder_point ?? 0),
          }
          return lookup
        }, {})
      }

      setLots(nextLots)
      setItemNames(nextItemNames)
    } catch (caughtError) {
      setLots([])
      setItemNames({})
      setError(getFriendlySupabaseError(caughtError, 'Stock and lot data is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadLots()
  }, [refreshKey])

  useEffect(() => {
    if (!isDialogOpen) {
      return
    }

    let isMounted = true

    async function loadReferenceData() {
      setIsReferenceLoading(true)
      setReferenceError(null)

      try {
        const [itemsResult, locationsResult, purchaseOrdersResult] = await Promise.all([
          supabase
            .from('SUP_Items')
            .select('id, item_code, item_name')
            .eq('is_active', true)
            .order('item_name', { ascending: true }),
          supabase
            .from('SUP_Locations')
            .select('id, location_code, location_name')
            .eq('is_active', true)
            .order('location_name', { ascending: true }),
          supabase
            .from('SUP_Purchase_Order_Items')
            .select('id, item_id, ordered_qty, received_qty, unit_cost, purchase_order_id, SUP_Purchase_Orders!inner(id, po_number, destination_location_id, status)')
            .order('created_at', { ascending: false }),
        ])

        if (itemsResult.error) {
          throw itemsResult.error
        }

        if (locationsResult.error) {
          throw locationsResult.error
        }

        if (purchaseOrdersResult.error) {
          throw purchaseOrdersResult.error
        }

        if (!isMounted) {
          return
        }

        setItems(itemsResult.data ?? [])
        setLocations(locationsResult.data ?? [])
        setPurchaseOrderItems(
          (purchaseOrdersResult.data ?? [])
            .filter((row) => {
              const purchaseOrder = Array.isArray(row.SUP_Purchase_Orders)
                ? row.SUP_Purchase_Orders[0]
                : row.SUP_Purchase_Orders
              return purchaseOrder && ['OPEN', 'PARTIAL'].includes(purchaseOrder.status)
            })
            .map((row) => {
              const purchaseOrder = Array.isArray(row.SUP_Purchase_Orders)
                ? row.SUP_Purchase_Orders[0]
                : row.SUP_Purchase_Orders
              return {
                id: row.id,
                item_id: row.item_id,
                ordered_qty: Number(row.ordered_qty),
                received_qty: Number(row.received_qty),
                unit_cost: Number(row.unit_cost),
                purchase_order_id: purchaseOrder.id,
                purchase_order_number: purchaseOrder.po_number,
                destination_location_id: purchaseOrder.destination_location_id,
              }
            }),
        )
      } catch (caughtError) {
        if (!isMounted) {
          return
        }

        setItems([])
        setLocations([])
        setPurchaseOrderItems([])
        setReferenceError(
          getFriendlySupabaseError(caughtError, 'Database unavailable. Reference data could not be loaded.'),
        )
      } finally {
        if (isMounted) {
          setIsReferenceLoading(false)
        }
      }
    }

    void loadReferenceData()

    return () => {
      isMounted = false
    }
  }, [isDialogOpen])

  const formattedLots = useMemo(
    () =>
      lots.map((lot) => ({
        ...lot,
        itemName: itemNames[lot.item_id]?.item_name ?? 'Unknown item',
        itemCode: itemNames[lot.item_id]?.item_code ?? 'UNKNOWN',
        reorderPoint: itemNames[lot.item_id]?.reorder_point ?? 0,
        isLowStock: lot.status === 'ACTIVE' && (itemNames[lot.item_id]?.reorder_point ?? 0) > 0 && lot.quantity_on_hand <= (itemNames[lot.item_id]?.reorder_point ?? 0),
        expirationPresentation: getExpirationPresentation(lot.expiration_date),
      })),
    [itemNames, lots],
  )

  async function handleReceiveStock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      if (!user?.id) {
        throw new Error('A real authenticated user is required to receive stock.')
      }

      const quantityOnHand = Number(receiveForm.quantity_on_hand)
      const unitCost = Number(receiveForm.unit_cost)

      if (!receiveForm.item_id || !receiveForm.location_id) {
        throw new Error('Please select an item and location.')
      }

      if (!Number.isFinite(quantityOnHand) || quantityOnHand <= 0) {
        throw new Error('Quantity on hand must be greater than zero.')
      }

      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error('Unit cost must be zero or greater.')
      }

      if (!receiveForm.lot_number.trim()) {
        throw new Error('Lot number is required.')
      }

      if (receiveForm.purchase_order_item_id) {
        const selectedPurchaseOrderItem = purchaseOrderItems.find(
          (purchaseOrderItem) => purchaseOrderItem.id === receiveForm.purchase_order_item_id,
        )

        if (!selectedPurchaseOrderItem) {
          throw new Error('The selected purchase order line is no longer available.')
        }

        const { error: receiveError } = await supabase.rpc('sup_receive_stock', {
          p_purchase_order_item_id: receiveForm.purchase_order_item_id,
          p_lot_number: receiveForm.lot_number.trim(),
          p_expiration_date: receiveForm.expiration_date || null,
          p_quantity: quantityOnHand,
          p_unit_cost: unitCost || selectedPurchaseOrderItem.unit_cost,
          p_notes: 'Stock received via linked purchase order',
        })

        if (receiveError) {
          throw receiveError
        }

        toast.success('Goods received successfully', {
          description: 'The purchase order receipt, inventory lot, and ledger entries were posted successfully.',
        })
        setIsDialogOpen(false)
        setReceiveForm(initialReceiveForm)
        onInventoryChanged()
        await loadLots()
        return
      }

      const payload = {
        item_id: receiveForm.item_id,
        location_id: receiveForm.location_id,
        lot_number: receiveForm.lot_number.trim(),
        expiration_date: receiveForm.expiration_date || null,
        quantity_on_hand: quantityOnHand,
        unit_cost: unitCost,
      }

      const { data: insertedLot, error: insertError } = await supabase
        .from('SUP_Item_Lots')
        .insert(payload)
        .select('id, item_id, location_id, quantity_on_hand, unit_cost')
        .single()

      if (insertError) {
        throw insertError
      }

      const { error: ledgerError } = await supabase.from('SUP_Stock_Ledger').insert({
        item_id: (insertedLot as InsertedLotRecord).item_id,
        location_id: (insertedLot as InsertedLotRecord).location_id,
        item_lot_id: (insertedLot as InsertedLotRecord).id,
        movement_type: 'RECEIPT',
        quantity_change: (insertedLot as InsertedLotRecord).quantity_on_hand,
        unit_cost: (insertedLot as InsertedLotRecord).unit_cost,
        reference_type: 'ITEM_LOT',
        reference_id: (insertedLot as InsertedLotRecord).id,
        notes: 'Stock received via Inventory module',
        created_by: user.id,
      })

      if (ledgerError) {
        await supabase.from('SUP_Item_Lots').delete().eq('id', (insertedLot as InsertedLotRecord).id)
        throw new Error('Receipt could not be posted to the stock ledger. No stock was saved.')
      }

      toast.success('Stock received successfully', {
        description: 'The new lot and receipt ledger entry have been recorded successfully.',
      })
      setIsDialogOpen(false)
      setReceiveForm(initialReceiveForm)
      onInventoryChanged()
      await loadLots()
    } catch (caughtError) {
      toast.error('Unable to receive stock', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="erp-card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Stock & Lots</h2>
          <p className="mt-1 max-w-3xl text-[11px] leading-5 text-slate-500">
            FEFO-focused lot monitoring with clear visibility into expiry risk, quantity on hand, and operational status.
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              className="btn-primary"
            >
              <Plus className="h-3.5 w-3.5" />
              Receive Stock
            </button>
          </DialogTrigger>

          <DialogContent className="max-w-2xl rounded-xl p-5 sm:p-5">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold">Receive Stock</DialogTitle>
              <DialogDescription>
                Register a new lot at an active location to update FEFO-managed stock availability.
              </DialogDescription>
            </DialogHeader>

            <form className="space-y-4" onSubmit={handleReceiveStock}>
              <div className="space-y-2">
                <label htmlFor="purchase_order_item_id" className="text-xs font-semibold text-slate-700">
                  Purchase Order Line <span className="text-slate-400">(optional)</span>
                </label>
                <select
                  id="purchase_order_item_id"
                  value={receiveForm.purchase_order_item_id}
                  onChange={(event) => {
                    const selectedPurchaseOrderItem = purchaseOrderItems.find(
                      (purchaseOrderItem) => purchaseOrderItem.id === event.target.value,
                    )

                    setReceiveForm((current) => ({
                      ...current,
                      purchase_order_item_id: event.target.value,
                      item_id: selectedPurchaseOrderItem?.item_id ?? current.item_id,
                      location_id: selectedPurchaseOrderItem?.destination_location_id ?? current.location_id,
                      unit_cost:
                        selectedPurchaseOrderItem && selectedPurchaseOrderItem.unit_cost > 0
                          ? String(selectedPurchaseOrderItem.unit_cost)
                          : current.unit_cost,
                    }))
                  }}
                  className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  disabled={isReferenceLoading}
                >
                  <option value="">Manual receipt (not linked to PO)</option>
                  {purchaseOrderItems.map((purchaseOrderItem) => {
                    const itemOption = items.find((item) => item.id === purchaseOrderItem.item_id)
                    const remainingQty = purchaseOrderItem.ordered_qty - purchaseOrderItem.received_qty

                    return (
                      <option key={purchaseOrderItem.id} value={purchaseOrderItem.id}>
                        {`PO-${purchaseOrderItem.purchase_order_number} | ${itemOption?.item_code ?? 'ITEM'} | Remaining ${remainingQty}`}
                      </option>
                    )
                  })}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="item_id" className="text-xs font-semibold text-slate-700">
                    Item
                  </label>
                  <select
                    id="item_id"
                    value={receiveForm.item_id}
                    onChange={(event) => setReceiveForm((current) => ({ ...current, item_id: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    disabled={isReferenceLoading || Boolean(receiveForm.purchase_order_item_id)}
                    required
                  >
                    <option value="">Select active item</option>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.item_code} - {item.item_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="location_id" className="text-xs font-semibold text-slate-700">
                    Location
                  </label>
                  <select
                    id="location_id"
                    value={receiveForm.location_id}
                    onChange={(event) =>
                      setReceiveForm((current) => ({ ...current, location_id: event.target.value }))
                    }
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    disabled={isReferenceLoading || Boolean(receiveForm.purchase_order_item_id)}
                    required
                  >
                    <option value="">Select active location</option>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.location_code} - {location.location_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="lot_number" className="text-xs font-semibold text-slate-700">
                    Lot Number
                  </label>
                  <input
                    id="lot_number"
                    value={receiveForm.lot_number}
                    onChange={(event) => setReceiveForm((current) => ({ ...current, lot_number: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="LOT-2026-001"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="expiration_date" className="text-xs font-semibold text-slate-700">
                    Expiration Date
                  </label>
                  <input
                    id="expiration_date"
                    type="date"
                    value={receiveForm.expiration_date}
                    onChange={(event) =>
                      setReceiveForm((current) => ({ ...current, expiration_date: event.target.value }))
                    }
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="quantity_on_hand" className="text-xs font-semibold text-slate-700">
                    Quantity on Hand
                  </label>
                  <input
                    id="quantity_on_hand"
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={receiveForm.quantity_on_hand}
                    onChange={(event) =>
                      setReceiveForm((current) => ({ ...current, quantity_on_hand: event.target.value }))
                    }
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="100"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="unit_cost" className="text-xs font-semibold text-slate-700">
                    Unit Cost
                  </label>
                  <input
                    id="unit_cost"
                    type="number"
                    min="0"
                    step="0.0001"
                    value={receiveForm.unit_cost}
                    onChange={(event) => setReceiveForm((current) => ({ ...current, unit_cost: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="0.0000"
                    required
                  />
                </div>
              </div>

              {referenceError ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  {referenceError}
                </div>
              ) : null}

              <DialogFooter>
                <button
                  type="button"
                  onClick={() => setIsDialogOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isReferenceLoading}
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? 'Saving lot...' : 'Receive Stock'}
                </button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {error ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Stock and lot data is temporarily unavailable.</p>
              <p className="mt-1 text-amber-900/80">{error}</p>
            </div>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex min-h-48 items-center justify-center px-4 py-8 text-xs text-slate-500">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          Loading stock lots...
        </div>
      ) : (
        <div className="px-3 py-3">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Item Name</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Lot Number</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Expiration Date</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Quantity on Hand</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Status</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formattedLots.length > 0 ? (
                formattedLots.map((lot) => (
                  <TableRow key={lot.id} className={cn('border-b border-slate-50', lot.isLowStock && 'bg-red-50/40 hover:bg-red-50/70')}>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        {lot.isLowStock ? <TriangleAlert className="h-3.5 w-3.5 text-red-600" /> : null}
                        <span>{lot.itemName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">{lot.lot_number}</TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex flex-col gap-2">
                        <span className="font-medium text-slate-900">{formatDate(lot.expiration_date)}</span>
                        <Badge
                          variant="outline"
                          className={cn('w-fit rounded px-2 py-0.5 text-[10px] font-medium', lot.expirationPresentation.className)}
                        >
                          {lot.expirationPresentation.label}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{new Intl.NumberFormat('en-US', {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 3,
                        }).format(lot.quantity_on_hand)}</span>
                        {lot.isLowStock ? (
                          <Badge className="rounded bg-red-50 px-2 py-0.5 text-[10px] text-red-700 hover:bg-red-50">
                            {`Reorder <= ${lot.reorderPoint}`}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <Badge variant="outline" className="rounded border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-700">
                        {formatStatus(lot.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <BarcodeLabelDialog
                          title="Lot Barcode"
                          barcodeValue={`${lot.itemCode}-${lot.lot_number}`}
                          primaryLine={lot.itemName}
                          secondaryLine={`Code: ${lot.itemCode} · Lot: ${lot.lot_number}`}
                        />
                        <QuickAdjustDialog
                          lot={{
                            id: lot.id,
                            item_id: lot.item_id,
                            location_id: lot.location_id,
                            lot_number: lot.lot_number,
                            quantity_on_hand: lot.quantity_on_hand,
                          }}
                          itemName={lot.itemName}
                          onActionCompleted={() => {
                            onInventoryChanged()
                            void loadLots()
                          }}
                        />
                        <LotWriteOffDialog
                          lot={{
                            id: lot.id,
                            lot_number: lot.lot_number,
                            quantity_on_hand: lot.quantity_on_hand,
                            unit_cost: lot.unit_cost,
                            expiration_date: lot.expiration_date,
                          }}
                          itemName={lot.itemName}
                          onActionCompleted={() => {
                            onInventoryChanged()
                            void loadLots()
                          }}
                        />
                        <StockActions
                          lot={{
                            id: lot.id,
                            item_id: lot.item_id,
                            location_id: lot.location_id,
                            lot_number: lot.lot_number,
                            quantity_on_hand: lot.quantity_on_hand,
                          }}
                          itemName={lot.itemName}
                          onActionCompleted={() => {
                            onInventoryChanged()
                            void loadLots()
                          }}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    No lot records available. The FEFO view remains usable even when the API is unavailable.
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