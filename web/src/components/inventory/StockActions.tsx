import { ClipboardList, LoaderCircle } from 'lucide-react'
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

type StockActionType = 'ADJUSTMENT_OUT' | 'ISSUE'

type StockActionsProps = {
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

const ACTION_LABELS: Record<StockActionType, string> = {
  ADJUSTMENT_OUT: 'Adjustment (Out)',
  ISSUE: 'Issue',
}

const ACTION_DESCRIPTIONS: Record<StockActionType, string> = {
  ADJUSTMENT_OUT: 'Reduce stock due to count discrepancy or non-financial stock correction.',
  ISSUE: 'Issue stock for internal clinic use (e.g., ward supplies or procedures).',
}

const initialForm = {
  action_type: 'ADJUSTMENT_OUT' as StockActionType,
  quantity: '',
  notes: '',
}

export function StockActions({ lot, itemName, onActionCompleted }: StockActionsProps) {
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [form, setForm] = useState(initialForm)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      if (!user?.id) {
        throw new Error('A real authenticated user is required to perform stock actions.')
      }

      const qty = Number(form.quantity)

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Quantity must be a positive number.')
      }

      if (qty > lot.quantity_on_hand) {
        throw new Error(
          `Quantity cannot exceed the current stock on hand (${new Intl.NumberFormat('en-US').format(lot.quantity_on_hand)}).`,
        )
      }

      const newQty = lot.quantity_on_hand - qty

      // Step 1: Update the lot quantity
      const { error: updateError } = await supabase
        .from('SUP_Item_Lots')
        .update({ quantity_on_hand: newQty })
        .eq('id', lot.id)

      if (updateError) {
        throw updateError
      }

      // Step 2: Post the ledger entry
      const { error: ledgerError } = await supabase.from('SUP_Stock_Ledger').insert({
        item_id: lot.item_id,
        location_id: lot.location_id,
        item_lot_id: lot.id,
        movement_type: form.action_type,
        quantity_change: -qty,
        reference_type: 'STOCK_ACTION',
        reference_id: lot.id,
        notes: form.notes.trim() || `${ACTION_LABELS[form.action_type]} via Inventory module`,
        created_by: user.id,
      })

      if (ledgerError) {
        // Rollback: restore original quantity
        await supabase.from('SUP_Item_Lots').update({ quantity_on_hand: lot.quantity_on_hand }).eq('id', lot.id)
        throw new Error('Action could not be posted to the stock ledger. The lot quantity has been restored.')
      }

      const label = ACTION_LABELS[form.action_type]
      toast.success(`${label} recorded`, {
        description: `${new Intl.NumberFormat('en-US').format(qty)} unit(s) removed from lot ${lot.lot_number}. Ledger entry posted.`,
      })
      setIsOpen(false)
      setForm(initialForm)
      onActionCompleted()
    } catch (caughtError) {
      toast.error('Stock action failed', {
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
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <ClipboardList className="h-3.5 w-3.5" />
          Action
        </button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stock Action</DialogTitle>
          <DialogDescription>
            Record an adjustment or issue against lot <strong>{lot.lot_number}</strong> of{' '}
            <strong>{itemName}</strong>.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Action Type</p>
            <div className="space-y-2">
              {(Object.keys(ACTION_LABELS) as StockActionType[]).map((type) => (
                <label
                  key={type}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition',
                    form.action_type === type
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 hover:border-slate-300',
                  )}
                >
                  <input
                    type="radio"
                    name="action_type"
                    value={type}
                    checked={form.action_type === type}
                    onChange={() => setForm((current) => ({ ...current, action_type: type }))}
                    className="mt-0.5 h-4 w-4 accent-slate-900"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900">{ACTION_LABELS[type]}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{ACTION_DESCRIPTIONS[type]}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Current stock on hand:{' '}
            <span className="font-semibold text-slate-900">
              {new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(lot.quantity_on_hand)}
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="action_quantity" className="text-sm font-medium text-slate-700">
              Quantity to Remove
            </label>
            <input
              id="action_quantity"
              type="number"
              min="0.001"
              step="0.001"
              value={form.quantity}
              onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))}
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
              placeholder="Enter quantity"
              required
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="action_notes" className="text-sm font-medium text-slate-700">
              Notes{' '}
              <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="action_notes"
              value={form.notes}
              onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
              className="min-h-[72px] w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
              placeholder="Reason for adjustment or issue..."
              rows={3}
            />
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                'Confirm Action'
              )}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
