import {
  Banknote,
  ClipboardList,
  LoaderCircle,
  QrCode,
  Wallet,
} from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type PaymentMethodId = 'cash' | 'transfer' | 'debt'

type PaymentModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  paymentMethod: PaymentMethodId
  onPaymentMethodChange: (method: PaymentMethodId) => void
  receivedAmount: string
  onReceivedAmountChange: (value: string) => void
  onAppendDigit: (digit: string) => void
  onBackspace: () => void
  onClear: () => void
  onQuickAmount: (amount: number) => void
  subtotal: number
  discount: number
  tax: number
  total: number
  changeDue: number
  transferReference: string
  onTransferReferenceChange: (value: string) => void
  debtAllowed: boolean
  debtRequirementMessage: string
  isSubmitting: boolean
  canComplete: boolean
  onComplete: () => void
}

const PAYMENT_METHODS: Array<{
  id: PaymentMethodId
  label: string
  description: string
  icon: typeof Banknote
}> = [
  {
    id: 'cash',
    label: 'CASH',
    description: 'ເງິນສົດ / Counter cash collection',
    icon: Banknote,
  },
  {
    id: 'transfer',
    label: 'TRANSFER',
    description: 'ໂອນ / QR transfer confirmation',
    icon: QrCode,
  },
  {
    id: 'debt',
    label: 'DEBT',
    description: 'ຕິດໜີ້ / Save as unpaid member balance',
    icon: ClipboardList,
  },
]

const KEYPAD_LAYOUT = [
  '7', '8', '9',
  '4', '5', '6',
  '1', '2', '3',
  '00', '0', 'C',
] as const

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatLak(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(value)
}

export function PaymentModal({
  open,
  onOpenChange,
  paymentMethod,
  onPaymentMethodChange,
  receivedAmount,
  onReceivedAmountChange,
  onAppendDigit,
  onBackspace,
  onClear,
  onQuickAmount,
  subtotal,
  discount,
  tax,
  total,
  changeDue,
  transferReference,
  onTransferReferenceChange,
  debtAllowed,
  debtRequirementMessage,
  isSubmitting,
  canComplete,
  onComplete,
}: PaymentModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl gap-5 rounded-[2rem] border border-slate-200 bg-white p-0 shadow-2xl sm:p-0">
        <div className="grid min-h-[36rem] gap-0 lg:grid-cols-[minmax(280px,0.95fr)_minmax(360px,1.05fr)]">
          <section className="border-b border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 px-6 py-6 text-white lg:border-b-0 lg:border-r lg:border-slate-800">
            <DialogHeader className="space-y-2">
              <DialogTitle className="text-lg font-bold text-white">Checkout</DialogTitle>
              <DialogDescription className="max-w-sm text-[13px] leading-6 text-slate-200">
                Select the payment method, confirm the amount received, and complete the pharmacy sale.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6 grid gap-3">
              {PAYMENT_METHODS.map((method) => {
                const Icon = method.icon
                const isActive = paymentMethod === method.id
                const isDisabled = method.id === 'debt' && !debtAllowed

                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => {
                      if (!isDisabled) {
                        onPaymentMethodChange(method.id)
                      }
                    }}
                    disabled={isDisabled}
                    className={cn(
                      'flex items-start gap-3 rounded-2xl border px-4 py-4 text-left transition disabled:cursor-not-allowed disabled:opacity-55',
                      isActive
                        ? 'border-blue-300 bg-blue-500/15 text-white shadow-[0_0_0_1px_rgba(147,197,253,0.35)]'
                        : 'border-slate-700 bg-white/5 text-slate-200 hover:border-slate-600 hover:bg-white/10',
                    )}
                  >
                    <div className={cn(
                      'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border',
                      isActive ? 'border-blue-200 bg-blue-400/15 text-blue-100' : 'border-slate-700 bg-slate-900/50 text-slate-300',
                    )}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-[13px] font-bold tracking-tight">{method.label}</div>
                      <div className="mt-1 text-[11px] leading-5 text-slate-300">{method.description}</div>
                      {isDisabled ? <div className="mt-1 text-[10px] text-amber-300">Member ID and patient name required</div> : null}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="mt-6 rounded-3xl border border-slate-700 bg-white/5 p-4">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
                <Wallet className="h-3.5 w-3.5" />
                Payment Summary
              </div>
              <div className="mt-4 space-y-2 text-[13px]">
                <div className="flex justify-between text-slate-300">
                  <span>Subtotal</span>
                  <span className="font-semibold text-white">{formatAmount(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Discount</span>
                  <span className="font-semibold text-white">{formatAmount(discount)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Tax</span>
                  <span className="font-semibold text-white">{formatAmount(tax)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-700 pt-3 text-base font-bold text-white">
                  <span>Grand Total</span>
                  <span>{formatAmount(total)}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col bg-slate-50 px-5 py-5 sm:px-6 sm:py-6">
            <div className="mt-5 grid flex-1 gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(240px,0.7fr)]">
              <div className="flex flex-col gap-4">
                {paymentMethod === 'cash' ? (
                  <>
                    <div className="rounded-[1.75rem] border border-blue-100 bg-white p-5 shadow-sm">
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">Amount Received</div>
                      <div className="mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Input</div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={receivedAmount}
                          onChange={(event) => onReceivedAmountChange(event.target.value)}
                          className="h-12 w-full bg-transparent text-right text-3xl font-bold tracking-tight text-slate-950 outline-none"
                          placeholder="0.00"
                        />
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        {[50000, 100000, 500000].map((amount) => (
                          <button
                            key={amount}
                            type="button"
                            onClick={() => onQuickAmount(amount)}
                            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-blue-300 hover:bg-blue-50"
                          >
                            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Quick Cash</div>
                            <div className="mt-1 text-lg font-bold tracking-tight text-slate-900">{formatLak(amount)} LAK</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {KEYPAD_LAYOUT.map((keyValue) => (
                        <button
                          key={keyValue}
                          type="button"
                          onClick={() => {
                            if (keyValue === 'C') {
                              onClear()
                              return
                            }

                            onAppendDigit(keyValue)
                          }}
                          className={cn(
                            'flex min-h-[4.75rem] items-center justify-center rounded-[1.35rem] border text-xl font-bold transition',
                            keyValue === 'C'
                              ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border-slate-200 bg-white text-slate-900 hover:border-blue-300 hover:bg-blue-50',
                          )}
                        >
                          {keyValue}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={onBackspace}
                        className="col-span-3 flex min-h-[3.8rem] items-center justify-center rounded-[1.35rem] border border-slate-200 bg-white text-[13px] font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50"
                      >
                        Backspace
                      </button>
                    </div>
                  </>
                ) : null}

                {paymentMethod === 'transfer' ? (
                  <div className="flex flex-1 flex-col rounded-[1.75rem] border border-blue-100 bg-white p-5 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">QR Transfer</div>
                    <div className="mt-3 flex flex-1 flex-col gap-4 lg:flex-row">
                      <div className="flex min-h-[15rem] flex-1 items-center justify-center rounded-[1.5rem] border border-dashed border-blue-200 bg-blue-50">
                        <div className="text-center text-blue-800">
                          <QrCode className="mx-auto h-16 w-16" />
                          <div className="mt-3 text-[13px] font-bold">QR Placeholder</div>
                          <div className="mt-1 text-[11px] text-blue-700">Display hospital transfer QR here</div>
                        </div>
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col gap-3">
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-600">
                          <div className="font-semibold text-slate-900">Transfer amount</div>
                          <div className="mt-1 text-2xl font-bold tracking-tight text-blue-900">{formatAmount(total)}</div>
                          <div className="mt-1 text-[11px] text-slate-500">Marked as fully paid once the transfer is confirmed.</div>
                        </div>

                        <label className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500" htmlFor="transfer_reference">
                          Transfer Reference / Note
                        </label>
                        <textarea
                          id="transfer_reference"
                          value={transferReference}
                          onChange={(event) => onTransferReferenceChange(event.target.value)}
                          className="min-h-[10rem] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          placeholder="Enter bank reference, payer name, or confirmation note"
                        />
                      </div>
                    </div>
                  </div>
                ) : null}

                {paymentMethod === 'debt' ? (
                  <div className="flex flex-1 flex-col rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">Debt Sale</div>
                    <div className="mt-3 rounded-[1.5rem] border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
                      <div className="font-bold">ຕິດໜີ້ / Save as unpaid member invoice</div>
                      <div className="mt-2 leading-6 text-amber-900/85">
                        {debtRequirementMessage}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Payment Status</div>
                        <div className="mt-1 text-lg font-bold tracking-tight text-amber-700">UNPAID</div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Amount Due</div>
                        <div className="mt-1 text-lg font-bold tracking-tight text-slate-950">{formatAmount(total)}</div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-4 rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    {paymentMethod === 'cash' ? 'ເງິນທອນ / Change Due' : 'Payment State'}
                  </div>
                  <div className={cn(
                    'mt-2 text-3xl font-bold tracking-tight',
                    paymentMethod === 'cash'
                      ? (changeDue >= 0 ? 'text-emerald-600' : 'text-red-600')
                      : paymentMethod === 'debt'
                        ? 'text-amber-600'
                        : 'text-blue-700',
                  )}>
                    {paymentMethod === 'cash'
                      ? formatAmount(changeDue)
                      : paymentMethod === 'debt'
                        ? 'UNPAID'
                        : 'PAID'}
                  </div>
                  <p className="mt-2 text-[12px] leading-5 text-slate-500">
                    {paymentMethod === 'cash'
                      ? (changeDue >= 0 ? 'Ready to complete the sale.' : 'Received amount is below the grand total.')
                      : paymentMethod === 'transfer'
                        ? 'Transfer sales are saved as paid once confirmed.'
                        : debtRequirementMessage}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-600">
                  <div className="flex justify-between">
                    <span>Method</span>
                    <span className="font-semibold text-slate-900">
                      {PAYMENT_METHODS.find((method) => method.id === paymentMethod)?.label ?? 'Cash'}
                    </span>
                  </div>
                  <div className="mt-2 flex justify-between">
                    <span>{paymentMethod === 'debt' ? 'Outstanding' : 'Collected'}</span>
                    <span className="font-semibold text-slate-900">
                      {formatAmount(
                        paymentMethod === 'cash'
                          ? Number(receivedAmount || 0)
                          : paymentMethod === 'transfer'
                            ? total
                            : total,
                      )}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onComplete}
                  disabled={!canComplete || isSubmitting}
                  className="mt-auto inline-flex h-14 items-center justify-center gap-2 rounded-[1.35rem] bg-slate-950 text-[13px] font-bold uppercase tracking-[0.18em] text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {isSubmitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                  {isSubmitting ? 'Completing Sale...' : 'Complete Sale'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}