import { LoaderCircle, ReceiptText } from 'lucide-react'
import { useMemo, useState } from 'react'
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

type WriteOffReason = 'EXPIRED' | 'DAMAGED' | 'OTHER'

type LotWriteOffDialogProps = {
  lot: {
    id: string
    lot_number: string
    quantity_on_hand: number
    unit_cost: number
    expiration_date: string | null
  }
  itemName: string
  onActionCompleted: () => void
}

function getDefaultReason(expirationDate: string | null): WriteOffReason {
  if (!expirationDate) {
    return 'DAMAGED'
  }

  const today = new Date()
  const currentDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const expiry = new Date(expirationDate)
  const expiryDay = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate())

  return expiryDay < currentDay ? 'EXPIRED' : 'DAMAGED'
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(amount)
}

export function LotWriteOffDialog({ lot, itemName, onActionCompleted }: LotWriteOffDialogProps) {
  const { hasPermission } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [quantity, setQuantity] = useState('')
  const [reasonCode, setReasonCode] = useState<WriteOffReason>(getDefaultReason(lot.expiration_date))
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const estimatedLoss = useMemo(() => {
    const numericQuantity = Number(quantity)
    if (!Number.isFinite(numericQuantity) || numericQuantity <= 0) {
      return 0
    }

    return numericQuantity * lot.unit_cost
  }, [lot.unit_cost, quantity])

  const canApproveImmediately = hasPermission('inventory.manage')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)

    try {
      const numericQuantity = Number(quantity)

      if (!Number.isFinite(numericQuantity) || numericQuantity <= 0) {
        throw new Error('Write-off quantity must be greater than zero.')
      }

      if (numericQuantity > lot.quantity_on_hand) {
        throw new Error('Write-off quantity cannot exceed the current lot quantity on hand.')
      }

      const { data, error } = await supabase.rpc('sup_write_off_stock', {
        p_item_lot_id: lot.id,
        p_quantity: numericQuantity,
        p_reason_code: reasonCode,
        p_notes: notes.trim() || null,
      })

      if (error) {
        throw error
      }

      const outcome = Array.isArray(data) ? data[0] : null
      const actionStatus = outcome?.action_status ?? (canApproveImmediately ? 'APPROVED' : 'PENDING_APPROVAL')

      toast.success(actionStatus === 'PENDING_APPROVAL' ? 'Write-off submitted for approval' : 'Write-off recorded', {
        description:
          actionStatus === 'PENDING_APPROVAL'
            ? `${numericQuantity} unit(s) from lot ${lot.lot_number} are pending manager approval before any stock is deducted.`
            : `${numericQuantity} unit(s) from lot ${lot.lot_number} were written off and logged as financial loss.`,
      })
      setIsOpen(false)
      setQuantity('')
      setReasonCode(getDefaultReason(lot.expiration_date))
      setNotes('')
      onActionCompleted()
    } catch (caughtError) {
      toast.error('Unable to complete write-off', {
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
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700 transition hover:bg-red-100"
        >
          <ReceiptText className="h-3.5 w-3.5" />
          Write-off
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-lg rounded-xl p-5 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900">Write-off Stock</DialogTitle>
          <DialogDescription>
            {canApproveImmediately
              ? <>Remove expired or damaged quantity from lot <strong>{lot.lot_number}</strong> for <strong>{itemName}</strong> and log the loss financially.</>
              : <>Submit expired or damaged quantity from lot <strong>{lot.lot_number}</strong> for <strong>{itemName}</strong> to manager approval before any deduction is posted.</>}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2.5 text-[11px] text-red-800">
            Current lot quantity: <span className="font-semibold">{new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(lot.quantity_on_hand)}</span>
            {' · '}
            Unit cost: <span className="font-semibold">{formatCurrency(lot.unit_cost)}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="writeoff_quantity" className="text-xs font-semibold text-slate-700">
                Quantity to Write-off
              </label>
              <input
                id="writeoff_quantity"
                type="number"
                min="0.001"
                step="0.001"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                placeholder="0.000"
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="writeoff_reason" className="text-xs font-semibold text-slate-700">
                Reason
              </label>
              <select
                id="writeoff_reason"
                value={reasonCode}
                onChange={(event) => setReasonCode(event.target.value as WriteOffReason)}
                className="h-9 w-full rounded border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-blue-400"
              >
                <option value="EXPIRED">Expired</option>
                <option value="DAMAGED">Damaged</option>
                <option value="OTHER">Other Loss</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5 text-[11px] text-blue-800">
            Estimated loss value: <span className="font-semibold">{formatCurrency(estimatedLoss)}</span>
          </div>

          <div className="space-y-2">
            <label htmlFor="writeoff_notes" className="text-xs font-semibold text-slate-700">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="writeoff_notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              className="min-h-[72px] w-full resize-none rounded border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400"
              placeholder="Document damage details, disposal batch, or approval note..."
            />
          </div>

          <DialogFooter>
            <button type="button" onClick={() => setIsOpen(false)} className="btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={isSubmitting} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300">
              {isSubmitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
              {isSubmitting ? 'Recording...' : canApproveImmediately ? 'Confirm Write-off' : 'Submit for Approval'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}