import { AlertCircle, LoaderCircle, Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { BarcodeLabelDialog } from '@/components/inventory/BarcodeLabelDialog'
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
import { Switch } from '@/components/ui/switch'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type ItemRecord = {
  id: string
  item_code: string
  item_name: string
  item_type: string
  uom: string
  barcode: string | null
  reorder_point: number
  quantity_on_hand: number
  track_inventory: boolean
  requires_lot_tracking: boolean
  is_active: boolean
}

type ItemLotQuantityRecord = {
  item_id: string
  quantity_on_hand: number
  status: string
}

type ItemFormState = {
  item_code: string
  item_name: string
  item_type: string
  uom: string
  barcode: string
  reorder_point: string
  track_inventory: boolean
  requires_lot_tracking: boolean
}

function formatItemType(itemType: string) {
  return itemType.charAt(0) + itemType.slice(1).toLowerCase()
}

const initialItemForm: ItemFormState = {
  item_code: '',
  item_name: '',
  item_type: 'SUPPLY',
  uom: '',
  barcode: '',
  reorder_point: '0',
  track_inventory: true,
  requires_lot_tracking: true,
}

type ItemMasterProps = {
  refreshKey: number
  onInventoryChanged: () => void
  filterMode: 'all' | 'low-stock'
  onFilterModeChange: (mode: 'all' | 'low-stock') => void
}

export function ItemMaster({ refreshKey, onInventoryChanged, filterMode, onFilterModeChange }: ItemMasterProps) {
  const navigate = useNavigate()
  const [items, setItems] = useState<ItemRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ItemRecord | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [itemForm, setItemForm] = useState(initialItemForm)
  const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set())

  async function loadItems() {
    setIsLoading(true)
    setError(null)

    try {
      const [itemsResult, lotsResult] = await Promise.all([
        supabase
          .from('SUP_Items')
          .select('id, item_code, item_name, item_type, uom, barcode, reorder_point, track_inventory, requires_lot_tracking, is_active')
          .order('item_name', { ascending: true }),
        supabase
          .from('SUP_Item_Lots')
          .select('item_id, quantity_on_hand, status'),
      ])

      if (itemsResult.error) {
        throw itemsResult.error
      }

      if (lotsResult.error) {
        throw lotsResult.error
      }

      const quantityByItemId = ((lotsResult.data ?? []) as any[]).reduce<Record<string, number>>((totals, lot) => {
        const typedLot = lot as ItemLotQuantityRecord
        if (typedLot.status !== 'ACTIVE') {
          return totals
        }

        totals[typedLot.item_id] = (totals[typedLot.item_id] ?? 0) + Number(typedLot.quantity_on_hand ?? 0)
        return totals
      }, {})

      setItems(((itemsResult.data ?? []) as any[]).map((item) => ({
        ...item,
        reorder_point: Number(item.reorder_point ?? 0),
        quantity_on_hand: quantityByItemId[item.id] ?? 0,
      })))
    } catch (caughtError) {
      setItems([])
      setError(getFriendlySupabaseError(caughtError, 'Item master data is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadItems()
  }, [refreshKey])

  const lowStockCount = useMemo(
    () => items.filter((item) => item.is_active && item.reorder_point > 0 && item.quantity_on_hand <= item.reorder_point).length,
    [items],
  )

  const lowStockItems = useMemo(
    () => items.filter((item) => item.is_active && item.reorder_point > 0 && item.quantity_on_hand <= item.reorder_point),
    [items],
  )

  const visibleItems = useMemo(
    () => filterMode === 'low-stock'
      ? lowStockItems
      : items,
    [filterMode, items, lowStockItems],
  )

  function handleExportShortlist() {
    if (lowStockItems.length === 0) {
      toast.error('No low-stock items are currently available to export.')
      return
    }

    const printWindow = window.open('', '_blank', 'width=960,height=720')

    if (!printWindow) {
      toast.error('Unable to open the export preview window.')
      return
    }

    const rows = lowStockItems
      .map((item) => `
        <tr>
          <td>${item.item_name}</td>
          <td>${item.item_code}</td>
          <td>${item.quantity_on_hand}</td>
          <td>${item.reorder_point}</td>
          <td></td>
        </tr>
      `)
      .join('')

    printWindow.document.write(`
      <html>
        <head>
          <title>Low Stock Shortlist</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: 'Noto Sans Lao', system-ui, sans-serif; font-size: 13px; color: #0f172a; margin: 0; background: #ffffff; }
            .header { margin-bottom: 16px; }
            .eyebrow { color: #2563eb; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }
            h1 { margin: 4px 0 6px; font-size: 20px; }
            p { margin: 0; color: #475569; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 13px; }
            th { background: #eff6ff; color: #1d4ed8; font-weight: 700; }
            tr:nth-child(even) td { background: #f8fafc; }
            .footer { margin-top: 14px; color: #64748b; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="eyebrow">Inventory Replenishment</div>
            <h1>Low Stock Shortlist</h1>
            <p>Prepared from the ERP low-stock filter. Use the final column to record requested reorder quantity.</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>Item Name</th>
                <th>Code</th>
                <th>Current Stock</th>
                <th>Reorder Point</th>
                <th>Requested Qty</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="footer">Generated ${new Date().toLocaleString('en-GB')}</div>
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  function handleCreateLowStockDraft() {
    void (async () => {
      if (lowStockItems.length === 0) {
        toast.error('No low-stock items are available to convert into a purchase requisition.')
        return
      }

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          throw userError ?? new Error('Authenticated user required.')
        }

        const { data: requisition, error: requisitionError } = await supabase
          .from('SUP_Purchase_Requisitions')
          .insert({
            status: 'DRAFT',
            is_low_stock_auto_draft: true,
            requested_by: user.id,
            notes: 'Auto-generated from low stock shortlist',
          })
          .select('id')
          .single()

        if (requisitionError) {
          throw requisitionError
        }

        const { error: lineError } = await supabase.from('SUP_Purchase_Requisition_Items').insert(
          lowStockItems.map((item) => ({
            requisition_id: requisition.id,
            item_id: item.id,
            quantity_requested: Math.max(item.reorder_point - item.quantity_on_hand, 1),
            reason: 'Low stock replenishment',
          })),
        )

        if (lineError) {
          await supabase.from('SUP_Purchase_Requisitions').delete().eq('id', requisition.id)
          throw lineError
        }

        toast.success('Low-stock draft created', {
          description: 'Opening the shared procurement draft for review.',
        })
        navigate(`/procurement?tab=pr&draft=${requisition.id}`)
      } catch (caughtError) {
        toast.error('Unable to create low-stock draft', {
          description: getFriendlySupabaseError(caughtError),
        })
      }
    })()
  }

  async function handleCreateItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      const reorderPoint = Number(itemForm.reorder_point)

      if (!Number.isFinite(reorderPoint) || reorderPoint < 0) {
        throw new Error('Reorder point must be zero or greater.')
      }

      const payload = {
        item_code: itemForm.item_code.trim(),
        item_name: itemForm.item_name.trim(),
        item_type: itemForm.item_type,
        uom: itemForm.uom.trim(),
        barcode: itemForm.barcode.trim() || null,
        reorder_point: reorderPoint,
        track_inventory: itemForm.track_inventory,
        requires_lot_tracking: itemForm.requires_lot_tracking,
      }

      const query = editingItem
        ? supabase.from('SUP_Items').update(payload).eq('id', editingItem.id)
        : supabase.from('SUP_Items').insert(payload)

      const { error: insertError } = await query

      if (insertError) {
        throw insertError
      }

      toast.success(editingItem ? 'Item updated successfully' : 'Item created successfully', {
        description: editingItem
          ? 'The item master has been refreshed with the updated reorder settings.'
          : 'The item master has been refreshed with the new inventory item.',
      })
      setIsDialogOpen(false)
      setEditingItem(null)
      setItemForm(initialItemForm)
      onInventoryChanged()
      await loadItems()
    } catch (caughtError) {
      toast.error('Unable to create item', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleOpenCreateDialog() {
    setEditingItem(null)
    setItemForm(initialItemForm)
    setIsDialogOpen(true)
  }

  function handleOpenEditDialog(item: ItemRecord) {
    setEditingItem(item)
    setItemForm({
      item_code: item.item_code,
      item_name: item.item_name,
      item_type: item.item_type,
      uom: item.uom,
      barcode: item.barcode ?? '',
      reorder_point: String(item.reorder_point),
      track_inventory: item.track_inventory,
      requires_lot_tracking: item.requires_lot_tracking,
    })
    setIsDialogOpen(true)
  }

  async function handleToggleItemStatus(itemId: string, currentIsActive: boolean) {
    setTogglingIds((current) => new Set([...current, itemId]))

    // Optimistic update
    setItems((current) =>
      current.map((item) => (item.id === itemId ? { ...item, is_active: !currentIsActive } : item)),
    )

    try {
      const { error: updateError } = await supabase
        .from('SUP_Items')
        .update({ is_active: !currentIsActive })
        .eq('id', itemId)

      if (updateError) {
        throw updateError
      }

      const label = currentIsActive ? 'deactivated' : 'activated'
      toast.success(`Item ${label}`, {
        description: currentIsActive
          ? 'The item has been deactivated and will no longer appear in active dropdowns.'
          : 'The item has been reactivated and is now available for stock operations.',
      })
      onInventoryChanged()
    } catch (caughtError) {
      // Rollback optimistic update
      setItems((current) =>
        current.map((item) => (item.id === itemId ? { ...item, is_active: currentIsActive } : item)),
      )
      toast.error('Unable to update item status', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setTogglingIds((current) => {
        const next = new Set(current)
        next.delete(itemId)
        return next
      })
    }
  }

  return (
    <section className="erp-card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Item Master</h2>
          <p className="mt-1 max-w-3xl text-[11px] leading-5 text-slate-500">
            Central catalog of inventory items used by pharmacy, warehouse, POS, and supply workflows.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onFilterModeChange(filterMode === 'low-stock' ? 'all' : 'low-stock')}
              className={cn(
                'inline-flex h-7 items-center justify-center rounded-md border px-2.5 text-[11px] font-medium transition',
                filterMode === 'low-stock'
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700',
              )}
            >
              Low Stock
            </button>
            {filterMode === 'low-stock' ? (
              <>
                <button type="button" onClick={handleExportShortlist} className="btn-ghost h-7 px-2.5 text-[11px] text-blue-700 hover:text-blue-700">
                  Export Shortlist
                </button>
                <button type="button" onClick={handleCreateLowStockDraft} className="btn-primary h-7 px-2.5 text-[11px]">
                  Create PR for All Low Stock
                </button>
              </>
            ) : null}
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              {lowStockCount} item{lowStockCount === 1 ? '' : 's'} need reorder
            </span>
          </div>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              onClick={handleOpenCreateDialog}
              className="btn-primary"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New Item
            </button>
          </DialogTrigger>

          <DialogContent className="max-w-2xl rounded-xl p-5 sm:p-5">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold">{editingItem ? 'Edit Item' : 'Add New Item'}</DialogTitle>
              <DialogDescription>
                {editingItem
                  ? 'Update barcode and replenishment settings for this item.'
                  : 'Register a new inventory item for hospital supply, pharmacy, or POS workflows.'}
              </DialogDescription>
            </DialogHeader>

            <form className="space-y-4" onSubmit={handleCreateItem}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="item_code" className="text-xs font-semibold text-slate-700">
                    Item Code
                  </label>
                  <input
                    id="item_code"
                    value={itemForm.item_code}
                    onChange={(event) => setItemForm((current) => ({ ...current, item_code: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="MED-0001"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="uom" className="text-xs font-semibold text-slate-700">
                    UOM
                  </label>
                  <input
                    id="uom"
                    value={itemForm.uom}
                    onChange={(event) => setItemForm((current) => ({ ...current, uom: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="Box, Bottle, Each"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="item_name" className="text-xs font-semibold text-slate-700">
                  Item Name
                </label>
                <input
                  id="item_name"
                  value={itemForm.item_name}
                  onChange={(event) => setItemForm((current) => ({ ...current, item_name: event.target.value }))}
                  className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  placeholder="Paracetamol 500 mg"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-2 sm:col-span-1">
                  <label htmlFor="item_type" className="text-xs font-semibold text-slate-700">
                  Item Type
                  </label>
                  <select
                    id="item_type"
                    value={itemForm.item_type}
                    onChange={(event) => setItemForm((current) => ({ ...current, item_type: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  >
                    <option value="MEDICINE">MEDICINE</option>
                    <option value="SUPPLY">SUPPLY</option>
                    <option value="CONSUMABLE">CONSUMABLE</option>
                    <option value="SERVICE">SERVICE</option>
                  </select>
                </div>

                <div className="space-y-2 sm:col-span-1">
                  <label htmlFor="barcode" className="text-xs font-semibold text-slate-700">
                    Barcode
                  </label>
                  <input
                    id="barcode"
                    value={itemForm.barcode}
                    onChange={(event) => setItemForm((current) => ({ ...current, barcode: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="0123456789012"
                  />
                </div>

                <div className="space-y-2 sm:col-span-1">
                  <label htmlFor="reorder_point" className="text-xs font-semibold text-slate-700">
                    Reorder Point
                  </label>
                  <input
                    id="reorder_point"
                    type="number"
                    min="0"
                    step="0.001"
                    value={itemForm.reorder_point}
                    onChange={(event) => setItemForm((current) => ({ ...current, reorder_point: event.target.value }))}
                    className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Track Inventory</p>
                    <p className="text-[11px] text-slate-500">Enable stock movement tracking for this item.</p>
                  </div>
                  <Switch
                    checked={itemForm.track_inventory}
                    onCheckedChange={(checked) => setItemForm((current) => ({ ...current, track_inventory: checked }))}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">Lot Tracking</p>
                    <p className="text-[11px] text-slate-500">Require lot and expiry control for FEFO workflows.</p>
                  </div>
                  <Switch
                    checked={itemForm.requires_lot_tracking}
                    onCheckedChange={(checked) =>
                      setItemForm((current) => ({ ...current, requires_lot_tracking: checked }))
                    }
                  />
                </div>
              </div>

              <DialogFooter>
                <button
                  type="button"
                  onClick={() => {
                    setIsDialogOpen(false)
                    setEditingItem(null)
                    setItemForm(initialItemForm)
                  }}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? 'Saving item...' : editingItem ? 'Save Changes' : 'Save Item'}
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
              <p className="font-medium">Item master data is temporarily unavailable.</p>
              <p className="mt-1 text-amber-900/80">{error}</p>
            </div>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex min-h-48 items-center justify-center px-4 py-8 text-xs text-slate-500">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          Loading item master...
        </div>
      ) : (
        <div className="px-3 py-3">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Item Code</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Item Name</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Type</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">On Hand</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Reorder</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">UOM</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Status</TableHead>
                <TableHead className="h-9 px-3 text-[10px] font-bold uppercase tracking-[0.08em]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleItems.length > 0 ? (
                visibleItems.map((item) => {
                  const isLowStock = item.is_active && item.reorder_point > 0 && item.quantity_on_hand <= item.reorder_point

                  return (
                  <TableRow key={item.id} className={cn(isLowStock && 'bg-red-50/40 hover:bg-red-50/70')}>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-900">{item.item_code}</TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{item.item_name}</div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <Badge variant="outline" className="rounded border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-700">
                        {formatItemType(item.item_type)}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-700">
                        <span>{new Intl.NumberFormat('en-US', {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 3,
                        }).format(item.quantity_on_hand)}</span>
                        {isLowStock ? (
                          <Badge className="rounded bg-red-50 px-2 py-0.5 text-[10px] text-red-700 hover:bg-red-50">
                            Low Stock
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">{item.reorder_point}</TableCell>
                    <TableCell className="px-3 py-2.5 font-medium text-slate-700">{item.uom}</TableCell>
                    <TableCell className="px-3 py-2.5">
                      <Badge
                        variant={item.is_active ? 'secondary' : 'outline'}
                        className={cn(
                          'rounded px-2 py-0.5 text-[10px] font-medium',
                          item.is_active && 'bg-emerald-50 text-emerald-700 hover:bg-emerald-50',
                        )}
                      >
                        {item.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditDialog(item)}
                          className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <BarcodeLabelDialog
                          title="Item Barcode"
                          barcodeValue={item.barcode?.trim() || item.item_code}
                          primaryLine={item.item_name}
                          secondaryLine={`Code: ${item.item_code}`}
                        />
                        <button
                          type="button"
                          onClick={() => void handleToggleItemStatus(item.id, item.is_active)}
                          disabled={togglingIds.has(item.id)}
                          className={cn(
                            'inline-flex h-7 items-center justify-center rounded-md border px-2.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
                            item.is_active
                              ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
                          )}
                        >
                          {togglingIds.has(item.id)
                            ? 'Saving...'
                            : item.is_active
                              ? 'Deactivate'
                              : 'Activate'}
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                )})
              ) : (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center text-sm text-slate-500">
                    {filterMode === 'low-stock'
                      ? 'No low-stock items found for the current reorder thresholds.'
                      : 'No item records available. The UI is ready even while the backend is unavailable.'}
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