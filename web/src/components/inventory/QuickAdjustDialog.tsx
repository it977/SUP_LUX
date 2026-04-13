import { LoaderCircle, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type AdjustmentType = 'ADJUSTMENT_OUT' | 'ADJUSTMENT_IN'

type QuickAdjustDialogProps = {
  lot: {
    id: string
    item_id: string
    location_id: string
    lot_number: string
    quantity_on_hand: number
  }
  itemName: string
  onActionCompleted: () => void
}

const ADJUSTMENT_LABELS: Record<AdjustmentType, string> = {
  ADJUSTMENT_OUT: 'Adjustment Out',
  ADJUSTMENT_IN: 'Adjustment In',
}

const ADJUSTMENT_DESCRIPTIONS: Record<AdjustmentType, string> = {
  ADJUSTMENT_OUT: 'Use for wastage, damaged packs, breakage, or count corrections that reduce stock.',
  ADJUSTMENT_IN: 'Use for count corrections that add stock back after a verified recount.',
}

const initialForm = {
  adjustmentType: 'ADJUSTMENT_OUT' as AdjustmentType,
  quantity: '',
  reason: '',
  notes: '',
}

export function QuickAdjustDialog({ lot, itemName, onActionCompleted }: QuickAdjustDialogProps) {
  const { hasPermission, user } = useAuth()
  const canAdjust = hasPermission('inventory.adjust') || hasPermission('inventory.manage')
  const [isOpen, setIsOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [form, setForm] = useState(initialForm)

  if (!canAdjust) {
    return null
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      if (!user?.id) {
        throw new Error('A real authenticated user is required to perform quick adjustments.')
      }

      const quantity = Number(form.quantity)
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('Adjustment quantity must be greater than zero.')
      }

      if (!form.reason.trim()) {
        throw new Error('A reason is required for every quick adjustment.')
      }

      if (form.adjustmentType === 'ADJUSTMENT_OUT' && quantity > lot.quantity_on_hand) {
        throw new Error('Adjustment quantity cannot exceed the current lot quantity on hand.')
      }

      const nextQuantity = form.adjustmentType === 'ADJUSTMENT_IN'
        ? lot.quantity_on_hand + quantity
        : lot.quantity_on_hand - quantity

      const { error: lotUpdateError } = await supabase
        .from('SUP_Item_Lots')
        .update({ quantity_on_hand: nextQuantity })
        .eq('id', lot.id)

      if (lotUpdateError) {
        throw lotUpdateError
      }

      const quantityChange = form.adjustmentType === 'ADJUSTMENT_IN' ? quantity : -quantity
      const notes = `${form.reason.trim()}${form.notes.trim() ? ` · ${form.notes.trim()}` : ''}`

      const { error: ledgerError } = await supabase.from('SUP_Stock_Ledger').insert({
        item_id: lot.item_id,
        location_id: lot.location_id,
        item_lot_id: lot.id,
        movement_type: form.adjustmentType,
        quantity_change: quantityChange,
        reference_type: 'QUICK_ADJUST',
        reference_id: lot.id,
        notes,
        created_by: user.id,
      })

      if (ledgerError) {
        await supabase.from('SUP_Item_Lots').update({ quantity_on_hand: lot.quantity_on_hand }).eq('id', lot.id)
        throw new Error('The stock ledger entry could not be created. The lot quantity has been restored.')
      }

      toast.success('Quick adjustment recorded', {
        description: `${ADJUSTMENT_LABELS[form.adjustmentType]} saved for lot ${lot.lot_number}.`,
      })

      setIsOpen(false)
      setForm(initialForm)
      onActionCompleted()
    } catch (caughtError) {
      toast.error('Unable to record quick adjustment', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Quick Adjust
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-lg rounded-xl p-5 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900">Quick Stock Adjustment</DialogTitle>
          <DialogDescription>
            Record a small correction for lot <strong>{lot.lot_number}</strong> of <strong>{itemName}</strong>. A reason is required for audit tracking.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-700">
            Current lot quantity: <span className="font-semibold">{new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(lot.quantity_on_hand)}</span>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Adjustment Type</p>
            <div className="space-y-2">
              {(Object.keys(ADJUSTMENT_LABELS) as AdjustmentType[]).map((type) => (
                <label
                  key={type}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition',
                    form.adjustmentType === type ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:border-slate-300',
                  )}
                >
                  <input
                    type="radio"
                    name="quick_adjust_type"
                    value={type}
                    checked={form.adjustmentType === type}
                    onChange={() => setForm((current) => ({ ...current, adjustmentType: type }))}
                    className="mt-0.5 h-4 w-4 accent-blue-600"
                  />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{ADJUSTMENT_LABELS[type]}</p>
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-500">{ADJUSTMENT_DESCRIPTIONS[type]}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="quick_adjust_qty" className="text-xs font-semibold text-slate-700">
                Quantity
              </label>
              <input
                id="quick_adjust_qty"
                type="number"
                min="0.001"
                step="0.001"
                value={form.quantity}
                onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))}
                className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                placeholder="0.000"
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="quick_adjust_reason" className="text-xs font-semibold text-slate-700">
                Reason
              </label>
              <input
                id="quick_adjust_reason"
                value={form.reason}
                onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
                className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                placeholder="Damaged blister pack, recount correction..."
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="quick_adjust_notes" className="text-xs font-semibold text-slate-700">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="quick_adjust_notes"
              value={form.notes}
              onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
              rows={3}
              className="min-h-[72px] w-full resize-none rounded border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400"
              placeholder="Add any extra audit detail for this correction..."
            />
          </div>

          <DialogFooter>
            <button type="button" onClick={() => setIsOpen(false)} className="btn-ghost">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
            >
              {isSubmitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
              {isSubmitting ? 'Saving...' : 'Confirm Adjustment'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}