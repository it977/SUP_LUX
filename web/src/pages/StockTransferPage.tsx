import { AlertCircle, ArrowRightLeft, LoaderCircle, Printer, Send } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'

type LocationOption = { id: string; location_code: string; location_name: string }
type LotOption = {
  id: string
  item_id: string
  item_code: string
  item_name: string
  location_id: string
  lot_number: string
  expiration_date: string | null
  quantity_on_hand: number
}
type TransferRow = {
  id: string
  transfer_number: number
  source_location_id: string
  destination_location_id: string
  status: string
  notes: string | null
  created_at: string
}
type TransferItemRow = {
  transfer_id: string
  item_id: string
  source_lot_id: string
  quantity: number
}

const initialTransferForm = {
  source_location_id: '',
  destination_location_id: '',
  source_lot_id: '',
  quantity: '',
  notes: '',
}

function formatDate(dateValue: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateValue))
}

export function StockTransferPage() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('logistics.manage') || hasPermission('inventory.manage')
  const canView = hasPermission('logistics.view') || canManage

  const [locations, setLocations] = useState<LocationOption[]>([])
  const [lots, setLots] = useState<LotOption[]>([])
  const [transfers, setTransfers] = useState<TransferRow[]>([])
  const [transferItems, setTransferItems] = useState<TransferItemRow[]>([])
  const [itemLookup, setItemLookup] = useState<Record<string, { item_code: string; item_name: string }>>({})
  const [form, setForm] = useState(initialTransferForm)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadData() {
    if (!canView) {
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const [locationsResult, lotsResult, itemsResult, transfersResult, transferItemsResult] = await Promise.all([
        supabase.from('SUP_Locations').select('id, location_code, location_name').eq('is_active', true).order('location_name'),
        supabase.from('SUP_Item_Lots').select('id, item_id, location_id, lot_number, expiration_date, quantity_on_hand').eq('status', 'ACTIVE').gt('quantity_on_hand', 0).order('received_at', { ascending: false }),
        supabase.from('SUP_Items').select('id, item_code, item_name'),
        supabase.from('SUP_Stock_Transfers').select('id, transfer_number, source_location_id, destination_location_id, status, notes, created_at').order('created_at', { ascending: false }).limit(20),
        supabase.from('SUP_Stock_Transfer_Items').select('transfer_id, item_id, source_lot_id, quantity'),
      ])

      for (const result of [locationsResult, lotsResult, itemsResult, transfersResult, transferItemsResult]) {
        if (result.error) {
          throw result.error
        }
      }

      const nextItemLookup = Object.fromEntries((itemsResult.data ?? []).map((item) => [item.id, item]))

      setLocations((locationsResult.data ?? []) as LocationOption[])
      setLots(((lotsResult.data ?? []) as any[]).map((row) => ({
        ...row,
        quantity_on_hand: Number(row.quantity_on_hand),
        item_code: nextItemLookup[row.item_id]?.item_code ?? 'ITEM',
        item_name: nextItemLookup[row.item_id]?.item_name ?? 'Unknown item',
      })))
      setTransfers((transfersResult.data ?? []) as TransferRow[])
      setTransferItems(((transferItemsResult.data ?? []) as any[]).map((row) => ({
        ...row,
        quantity: Number(row.quantity ?? 0),
      })))
      setItemLookup(nextItemLookup)
    } catch (caughtError) {
      setError(getFriendlySupabaseError(caughtError, 'Stock transfer data is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [canView])

  const locationLookup = useMemo(() => Object.fromEntries(locations.map((location) => [location.id, location])), [locations])
  const lotLookup = useMemo(() => Object.fromEntries(lots.map((lot) => [lot.id, lot])), [lots])
  const availableLots = useMemo(
    () => lots.filter((lot) => !form.source_location_id || lot.location_id === form.source_location_id),
    [form.source_location_id, lots],
  )

  async function handlePrintTransfer(transfer: TransferRow) {
    const { openTabularPrintDocument } = await import('@/lib/print-documents')
    const rows = transferItems.filter((row) => row.transfer_id === transfer.id)

    openTabularPrintDocument({
      title: `Stock Transfer TR-${transfer.transfer_number}`,
      eyebrow: 'Internal Logistics',
      subtitle: 'Inter-location movement slip for warehouse confirmation and filing.',
      meta: [
        { label: 'Transfer Number', value: `TR-${transfer.transfer_number}` },
        { label: 'Source', value: locationLookup[transfer.source_location_id]?.location_name ?? '—' },
        { label: 'Destination', value: locationLookup[transfer.destination_location_id]?.location_name ?? '—' },
        { label: 'Status', value: transfer.status },
        { label: 'Created', value: formatDate(transfer.created_at) },
        { label: 'Notes', value: transfer.notes ?? '—' },
      ],
      columns: [
        { header: 'Item Code' },
        { header: 'Item Name' },
        { header: 'Lot Number' },
        { header: 'Quantity', align: 'right' },
      ],
      rows: rows.map((row) => [
        itemLookup[row.item_id]?.item_code ?? 'ITEM',
        itemLookup[row.item_id]?.item_name ?? 'Unknown item',
        lotLookup[row.source_lot_id]?.lot_number ?? '—',
        String(row.quantity),
      ]),
      footer: 'Generated from the SUP stock transfer workflow.',
    })
  }

  async function handlePostTransfer() {
    const quantity = Number(form.quantity)
    const selectedLot = lots.find((lot) => lot.id === form.source_lot_id)

    if (!form.source_location_id || !form.destination_location_id || !form.source_lot_id || !Number.isFinite(quantity) || quantity <= 0) {
      toast.error('Select source, destination, lot, and a valid quantity.')
      return
    }

    if (form.source_location_id === form.destination_location_id) {
      toast.error('Source and destination locations must be different.')
      return
    }

    if (!selectedLot || selectedLot.location_id !== form.source_location_id) {
      toast.error('The selected source lot is no longer available at that location.')
      return
    }

    if (quantity > selectedLot.quantity_on_hand) {
      toast.error('Transfer quantity exceeds the quantity available on the selected lot.')
      return
    }

    setIsSubmitting(true)

    try {
      const { error: transferError } = await supabase.rpc('sup_post_stock_transfer', {
        p_source_location_id: form.source_location_id,
        p_destination_location_id: form.destination_location_id,
        p_items: [{ source_lot_id: form.source_lot_id, quantity }],
        p_notes: form.notes.trim() || null,
      })

      if (transferError) {
        throw transferError
      }

      toast.success('Stock transfer posted', {
        description: 'TRANSFER_OUT and TRANSFER_IN ledger entries were created successfully.',
      })
      setForm(initialTransferForm)
      await loadData()
    } catch (caughtError) {
      toast.error('Unable to post stock transfer', { description: getFriendlySupabaseError(caughtError) })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!canView) {
    return (
      <section className="erp-card px-5 py-6">
        <div className="flex items-start gap-3 text-amber-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <h1 className="text-sm font-bold text-slate-900">Logistics access required</h1>
            <p className="mt-1 text-xs text-slate-500">Grant `logistics.view` or `logistics.manage` to open stock transfers.</p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Stock Transfer</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">Move FEFO lots between locations with balanced TRANSFER_OUT and TRANSFER_IN ledger entries.</p>
        </div>
        <div className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">Logistics</div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}

      <section className="erp-card px-4 py-4">
        <div className="mb-3 flex items-center gap-2">
          <ArrowRightLeft className="h-4 w-4 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">Post Transfer</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-5">
          <select value={form.source_location_id} onChange={(event) => setForm((current) => ({ ...current, source_location_id: event.target.value, source_lot_id: '' }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
            <option value="">Source location</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>{location.location_code} - {location.location_name}</option>
            ))}
          </select>
          <select value={form.destination_location_id} onChange={(event) => setForm((current) => ({ ...current, destination_location_id: event.target.value }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
            <option value="">Destination location</option>
            {locations.filter((location) => location.id !== form.source_location_id).map((location) => (
              <option key={location.id} value={location.id}>{location.location_code} - {location.location_name}</option>
            ))}
          </select>
          <select value={form.source_lot_id} onChange={(event) => setForm((current) => ({ ...current, source_lot_id: event.target.value }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
            <option value="">Source lot</option>
            {availableLots.map((lot) => (
              <option key={lot.id} value={lot.id}>{`${lot.item_code} · ${lot.lot_number} · Qty ${lot.quantity_on_hand}`}</option>
            ))}
          </select>
          <input value={form.quantity} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))} type="number" min="0.001" step="0.001" placeholder="Qty" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
          <input value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Transfer notes" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
        </div>
        {canManage ? (
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => void handlePostTransfer()} disabled={isSubmitting} className="btn-primary">
              <Send className="h-3 w-3" />
              Post Transfer
            </button>
          </div>
        ) : null}
      </section>

      <section className="erp-card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Recent Transfers</div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                <th className="px-3 py-2 text-left">Transfer No</th>
                <th className="px-3 py-2 text-left">Source</th>
                <th className="px-3 py-2 text-left">Destination</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Notes</th>
                <th className="px-3 py-2 text-left">Created</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400"><LoaderCircle className="mx-auto h-4 w-4 animate-spin" /></td></tr>
              ) : transfers.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No stock transfers have been posted yet.</td></tr>
              ) : transfers.map((transfer) => (
                <tr key={transfer.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                  <td className="px-3 py-2.5 font-semibold text-slate-800">TR-{transfer.transfer_number}</td>
                  <td className="px-3 py-2.5 text-slate-700">{locationLookup[transfer.source_location_id]?.location_name ?? '—'}</td>
                  <td className="px-3 py-2.5 text-slate-700">{locationLookup[transfer.destination_location_id]?.location_name ?? '—'}</td>
                  <td className="px-3 py-2.5"><Badge className="rounded bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700">{transfer.status}</Badge></td>
                  <td className="px-3 py-2.5 text-slate-500">{transfer.notes ?? '—'}</td>
                  <td className="px-3 py-2.5 text-slate-500">{formatDate(transfer.created_at)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => handlePrintTransfer(transfer)} className="btn-ghost h-7 px-2.5 text-[11px] text-blue-700 hover:text-blue-700">
                        <Printer className="h-3 w-3" />
                        Print Slip
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}