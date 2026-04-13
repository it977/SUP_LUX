import {
  AlertCircle,
  FileStack,
  FileText,
  LoaderCircle,
  Minus,
  Package2,
  Pill,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { useDrugLabelPrint } from '@/components/print/useDrugLabelPrint'
import { useInvoicePrint } from '@/components/print/useInvoicePrint'
import { InvoiceList } from '@/components/pos/InvoiceList'
import { PaymentModal, type PaymentMethodId } from '@/components/pos/PaymentModal'
import { UsagePresetCombobox, type UsagePresetOption } from '@/components/pos/UsagePresetCombobox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type CatalogItemRow = {
  id: string
  item_code: string
  item_name: string
  image_url: string | null
  selling_price: number | null
  uom: string
  item_type: string
  reorder_point: number | null
}

type CatalogItem = CatalogItemRow & {
  reorder_point: number
  selling_price: number
  quantity_on_hand: number
}

type ItemLotQuantityRecord = {
  item_id: string
  location_id: string
  quantity_on_hand: number
  status: string
}

type LocationRecord = {
  id: string
  location_code: string
  location_name: string
}

type CartItem = {
  item_id: string
  item_code: string
  item_name: string
  uom: string
  quantity: number
  unit_price: number
  discount_amount: number
  tax_amount: number
  usage_instructions: string
}

type FefoRpcResponse = {
  invoice_id?: string
  invoice_number?: string
  [key: string]: unknown
}

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatQty(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)
}

function formatCategoryLabel(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase()
}

function sanitizeNumericInput(value: string) {
  const cleaned = value.replace(/[^\d.]/g, '')
  const [whole, ...fractionParts] = cleaned.split('.')

  if (fractionParts.length === 0) {
    return whole
  }

  return `${whole}.${fractionParts.join('').slice(0, 2)}`
}

function ProductPlaceholder({ itemType, imageUrl, itemName }: { itemType: string; imageUrl: string | null; itemName: string }) {
  const isMedicine = itemType === 'MEDICINE'
  const Icon = isMedicine ? Pill : Package2

  if (imageUrl?.trim()) {
    return (
      <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
        <img src={imageUrl} alt={itemName} className="h-full w-full object-cover" />
      </div>
    )
  }

  return (
    <div className={cn(
      'flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-500',
    )}>
      <Icon className="h-6 w-6" />
    </div>
  )
}

export function VisualPosPage() {
  const { hasPermission } = useAuth()
  const [activeTab, setActiveTab] = useState('visual-sale')
  const [invoiceRefreshKey, setInvoiceRefreshKey] = useState(0)
  const [catalogRows, setCatalogRows] = useState<CatalogItemRow[]>([])
  const [lots, setLots] = useState<ItemLotQuantityRecord[]>([])
  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [usagePresets, setUsagePresets] = useState<UsagePresetOption[]>([])
  const [isCreatingPreset, setIsCreatingPreset] = useState(false)
  const [isRefLoading, setIsRefLoading] = useState(true)
  const [refError, setRefError] = useState<string | null>(null)

  const [locationId, setLocationId] = useState('')
  const [externalPatientId, setExternalPatientId] = useState('')
  const [patientName, setPatientName] = useState('')
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | string>('ALL')
  const [cart, setCart] = useState<CartItem[]>([])
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('cash')
  const [receivedAmount, setReceivedAmount] = useState('')
  const [transferReference, setTransferReference] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [lastInvoiceId, setLastInvoiceId] = useState<string | null>(null)
  const [lastInvoiceNumber, setLastInvoiceNumber] = useState<string | null>(null)

  const searchInputRef = useRef<HTMLInputElement>(null)

  const { isPreparing: isPreparingInvoicePrint, printInvoice, printTemplateNode } = useInvoicePrint()
  const { isPreparing: isPreparingLabelPrint, printDrugLabels, printTemplateNode: drugLabelTemplateNode } = useDrugLabelPrint()
  const canOverridePrice = hasPermission('pos.manage')

  useEffect(() => {
    let isMounted = true

    async function loadRefData() {
      setIsRefLoading(true)
      setRefError(null)

      try {
        const [itemsResult, lotsResult, locationsResult, presetsResult] = await Promise.all([
          supabase
            .from('SUP_Items')
            .select('id, item_code, item_name, image_url, selling_price, uom, item_type, reorder_point')
            .eq('is_active', true)
            .order('item_name', { ascending: true }),
          supabase
            .from('SUP_Item_Lots')
            .select('item_id, location_id, quantity_on_hand, status')
            .eq('status', 'ACTIVE'),
          supabase
            .from('SUP_Locations')
            .select('id, location_code, location_name')
            .eq('is_active', true)
            .order('location_name', { ascending: true }),
          supabase
            .from('SUP_Usage_Presets')
            .select('id, instruction_text')
            .eq('is_active', true)
            .order('instruction_text', { ascending: true }),
        ])

        if (itemsResult.error) throw itemsResult.error
        if (lotsResult.error) throw lotsResult.error
        if (locationsResult.error) throw locationsResult.error
        if (presetsResult.error) throw presetsResult.error
        if (!isMounted) return

        setCatalogRows((itemsResult.data ?? []) as CatalogItemRow[])
        setLots(((lotsResult.data ?? []) as ItemLotQuantityRecord[]).map((lot) => ({
          ...lot,
          quantity_on_hand: Number(lot.quantity_on_hand ?? 0),
        })))
        setLocations((locationsResult.data ?? []) as LocationRecord[])
        setUsagePresets((presetsResult.data ?? []) as UsagePresetOption[])
      } catch (caughtError) {
        if (!isMounted) return
        setRefError(getFriendlySupabaseError(caughtError, 'Could not load the visual POS workspace.'))
      } finally {
        if (isMounted) {
          setIsRefLoading(false)
        }
      }
    }

    void loadRefData()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!locationId && locations.length === 1) {
      setLocationId(locations[0].id)
    }
  }, [locationId, locations])

  const quantityByItemId = useMemo(() => {
    return lots.reduce<Record<string, number>>((accumulator, lot) => {
      const matchesLocation = locationId ? lot.location_id === locationId : true
      if (!matchesLocation) {
        return accumulator
      }

      accumulator[lot.item_id] = (accumulator[lot.item_id] ?? 0) + Number(lot.quantity_on_hand ?? 0)
      return accumulator
    }, {})
  }, [locationId, lots])

  const catalogItems = useMemo<CatalogItem[]>(() => {
    return catalogRows.map((row) => ({
      ...row,
      reorder_point: Number(row.reorder_point ?? 0),
      selling_price: Number(row.selling_price ?? 0),
      quantity_on_hand: quantityByItemId[row.id] ?? 0,
    }))
  }, [catalogRows, quantityByItemId])

  const categoryOptions = useMemo(() => {
    const dynamicCategories = Array.from(new Set(catalogItems.map((item) => item.item_type))).sort()
    return ['ALL', ...dynamicCategories]
  }, [catalogItems])

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()

    return catalogItems.filter((item) => {
      const matchesCategory = selectedCategory === 'ALL' || item.item_type === selectedCategory
      const matchesSearch = !normalizedSearch
        || item.item_name.toLowerCase().includes(normalizedSearch)
        || item.item_code.toLowerCase().includes(normalizedSearch)

      return matchesCategory && matchesSearch
    })
  }, [catalogItems, search, selectedCategory])

  const cartItemIds = useMemo(() => new Set(cart.map((item) => item.item_id)), [cart])
  const selectedLocation = useMemo(
    () => locations.find((location) => location.id === locationId) ?? null,
    [locationId, locations],
  )

  const cartSubtotal = useMemo(() => cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0), [cart])
  const cartDiscount = useMemo(() => cart.reduce((sum, item) => sum + item.discount_amount, 0), [cart])
  const cartTax = useMemo(() => cart.reduce((sum, item) => sum + item.tax_amount, 0), [cart])
  const cartTotal = cartSubtotal - cartDiscount + cartTax
  const numericReceivedAmount = Number(receivedAmount || 0)
  const changeDue = numericReceivedAmount - cartTotal
  const isDebtAllowed = externalPatientId.trim() !== '' && patientName.trim() !== ''
  const debtRequirementMessage = isDebtAllowed
    ? 'The invoice will be saved as unpaid under this member record.'
    : 'Debt sales require both Member ID / HN and patient name before checkout.'

  function addToCart(item: CatalogItem) {
    setCart((current) => {
      const existing = current.find((entry) => entry.item_id === item.id)
      if (existing) {
        return current.map((entry) => (
          entry.item_id === item.id
            ? { ...entry, quantity: entry.quantity + 1 }
            : entry
        ))
      }

      return [
        ...current,
        {
          item_id: item.id,
          item_code: item.item_code,
          item_name: item.item_name,
          uom: item.uom,
          quantity: 1,
          unit_price: item.selling_price,
          discount_amount: 0,
          tax_amount: 0,
          usage_instructions: '',
        },
      ]
    })
  }

  function updateCartItem(itemId: string, patch: Partial<CartItem>) {
    setCart((current) => current.map((item) => (item.item_id === itemId ? { ...item, ...patch } : item)))
  }

  function removeFromCart(itemId: string) {
    setCart((current) => current.filter((item) => item.item_id !== itemId))
  }

  function clearSale() {
    setCart([])
    setExternalPatientId('')
    setPatientName('')
    setSearch('')
    setReceivedAmount('')
    setTransferReference('')
    setPaymentMethod('cash')
    setIsPaymentModalOpen(false)
    setLastInvoiceId(null)
    setLastInvoiceNumber(null)
  }

  function openPaymentModal() {
    if (!locationId) {
      toast.error('Location required', {
        description: 'Select the dispensing location before continuing to payment.',
      })
      return
    }

    if (cart.length === 0) {
      toast.error('Cart is empty', {
        description: 'Add at least one item before opening checkout.',
      })
      return
    }

    setIsPaymentModalOpen(true)
    if (paymentMethod === 'transfer') {
      setReceivedAmount(String(cartTotal))
    } else if (paymentMethod === 'debt') {
      setReceivedAmount('0')
    }
  }

  function handlePaymentMethodChange(method: PaymentMethodId) {
    if (method === 'debt' && !isDebtAllowed) {
      toast.error('Member information required', {
        description: 'Debt payment is only available when Member ID / HN and patient name are both provided.',
      })
      return
    }

    setPaymentMethod(method)
    if (method === 'transfer') {
      setReceivedAmount(String(cartTotal))
    } else if (method === 'debt') {
      setReceivedAmount('0')
    } else {
      setReceivedAmount('')
    }
  }

  function handleQuickAmount(amount: number) {
    setReceivedAmount(String(amount))
  }

  function appendDigit(value: string) {
    if (paymentMethod !== 'cash' && !receivedAmount) {
      setPaymentMethod('cash')
    }

    setReceivedAmount((current) => sanitizeNumericInput(`${current}${value}`))
  }

  function backspaceDigit() {
    setReceivedAmount((current) => current.slice(0, -1))
  }

  function clearReceivedAmount() {
    setReceivedAmount('')
  }

  async function handleCreatePreset(instructionText: string) {
    const normalized = instructionText.trim()
    if (!normalized) {
      return
    }

    if (usagePresets.some((preset) => preset.instruction_text.trim().toLowerCase() === normalized.toLowerCase())) {
      return
    }

    setIsCreatingPreset(true)

    try {
      const { data, error } = await supabase
        .from('SUP_Usage_Presets')
        .insert({
          instruction_text: normalized,
          is_active: true,
        })
        .select('id, instruction_text')
        .single()

      if (error) {
        throw error
      }

      setUsagePresets((current) => [...current, data as UsagePresetOption].sort((left, right) => (
        left.instruction_text.localeCompare(right.instruction_text)
      )))
      toast.success('Usage preset saved', {
        description: 'The new dispensing instruction is now available in the searchable list.',
      })
    } catch (caughtError) {
      toast.error('Could not save preset', {
        description: getFriendlySupabaseError(caughtError, 'The instruction can still be used as custom text for this sale.'),
      })
    } finally {
      setIsCreatingPreset(false)
    }
  }

  async function handleCompleteSale() {
    if (!locationId) {
      toast.error('Location required', {
        description: 'Please select a POS location before completing the sale.',
      })
      return
    }

    if (cart.length === 0) {
      toast.error('Empty cart', {
        description: 'Add at least one item before completing the sale.',
      })
      return
    }

    const invalidPrices = cart.filter((item) => !Number.isFinite(item.unit_price) || item.unit_price < 0)
    if (invalidPrices.length > 0) {
      toast.error('Invalid price', {
        description: `${invalidPrices[0].item_name} has an invalid unit price. All prices must be zero or greater.`,
      })
      return
    }

    const invalidQty = cart.filter((item) => !Number.isInteger(item.quantity) || item.quantity <= 0)
    if (invalidQty.length > 0) {
      toast.error('Invalid quantity', {
        description: 'All cart items must have a whole, positive quantity.',
      })
      return
    }

    if (paymentMethod === 'cash' && numericReceivedAmount < cartTotal) {
      toast.error('Insufficient cash received', {
        description: 'The received amount must cover the total before the sale can be completed.',
      })
      return
    }

    if (paymentMethod === 'debt' && !isDebtAllowed) {
      toast.error('Member information required', {
        description: 'Debt sales require Member ID / HN and patient name.',
      })
      return
    }

    setIsSubmitting(true)

    try {
      const invoicePaymentMethod = paymentMethod === 'cash'
        ? 'CASH'
        : paymentMethod === 'transfer'
          ? 'TRANSFER'
          : 'DEBT'
      const invoicePaymentStatus = paymentMethod === 'debt' ? 'UNPAID' : 'PAID'
      const invoiceAmountReceived = paymentMethod === 'cash'
        ? numericReceivedAmount
        : paymentMethod === 'transfer'
          ? cartTotal
          : 0
      const invoiceChangeAmount = paymentMethod === 'cash' ? Math.max(changeDue, 0) : 0
      const invoiceNotes = paymentMethod === 'transfer' && transferReference.trim()
        ? `TRANSFER REF: ${transferReference.trim()}`
        : null

      const pItems = cart.map((item) => ({
        item_id: item.item_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount_amount: item.discount_amount,
        tax_amount: item.tax_amount,
        usage_instructions: item.usage_instructions.trim() || null,
      }))

      const { data, error } = await supabase.rpc('sup_create_invoice_with_fefo', {
        p_visit_id: externalPatientId.trim() || null,
        p_location_id: locationId,
        p_items: pItems,
        p_notes: invoiceNotes,
        p_patient_name: patientName.trim() || null,
        p_payment_method: invoicePaymentMethod,
        p_payment_status: invoicePaymentStatus,
        p_amount_received: invoiceAmountReceived,
        p_change_amount: invoiceChangeAmount,
      })

      if (error) {
        throw error
      }

      const rpcData = data as FefoRpcResponse | null
      const invoiceNumber = rpcData?.invoice_number ?? rpcData?.invoice_id ?? String(data ?? 'Generated')
      const createdInvoiceId = typeof rpcData?.invoice_id === 'string' ? rpcData.invoice_id : null

      setLastInvoiceId(createdInvoiceId)
      setLastInvoiceNumber(String(invoiceNumber))
      setInvoiceRefreshKey((current) => current + 1)
      setIsPaymentModalOpen(false)
      setReceivedAmount('')
      setTransferReference('')
      setPaymentMethod('cash')

      toast.success('Sale completed', {
        description: `Invoice ${invoiceNumber} created. Stock deducted via FEFO.`,
      })

      setCart([])
      setExternalPatientId('')
      setPatientName('')
      setSearch('')

      if (createdInvoiceId) {
        try {
          await printInvoice(createdInvoiceId, 'THERMAL_80MM')
        } catch (caughtError) {
          toast.error('Receipt print unavailable', {
            description: getFriendlySupabaseError(caughtError, 'The invoice was created, but the receipt prompt could not be opened.'),
          })
        }

        try {
          await printDrugLabels(createdInvoiceId)
        } catch (caughtError) {
          toast.error('Sticker print unavailable', {
            description: getFriendlySupabaseError(caughtError, 'The invoice was created, but the label prompt could not be opened.'),
          })
        }
      }
    } catch (caughtError) {
      toast.error('Sale failed', {
        description: getFriendlySupabaseError(caughtError),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex h-screen min-h-0 flex-col overflow-hidden lg:h-[calc(100vh-5.5rem)]">
      {printTemplateNode}
      {drugLabelTemplateNode}

      {refError ? (
        <div className="mb-3 shrink-0 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-[13px] text-red-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Could not load the visual POS workspace</p>
              <p className="mt-1 text-red-900/80">{refError}</p>
            </div>
          </div>
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TabsList className="shrink-0 self-start">
          <TabsTrigger value="visual-sale">
            <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
            Visual POS
          </TabsTrigger>
          <TabsTrigger value="invoices">
            <Receipt className="mr-1.5 h-3.5 w-3.5" />
            Recent Invoices
          </TabsTrigger>
        </TabsList>

        <TabsContent value="visual-sale" className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
          {lastInvoiceNumber ? (
            <div className="mb-3 shrink-0 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-white text-emerald-700">
                  <Receipt className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[13px] font-bold text-emerald-900">Sale completed</p>
                  <p className="text-[12px] text-emerald-700">Invoice {lastInvoiceNumber} is ready for reprint.</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {lastInvoiceId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void printInvoice(lastInvoiceId, 'THERMAL_80MM').catch((caughtError) => {
                          toast.error('Receipt print unavailable', {
                            description: getFriendlySupabaseError(caughtError),
                          })
                        })
                      }}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 text-[12px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Print Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void printInvoice(lastInvoiceId, 'A4').catch((caughtError) => {
                          toast.error('Invoice print unavailable', {
                            description: getFriendlySupabaseError(caughtError),
                          })
                        })
                      }}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-[12px] font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Print Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void printDrugLabels(lastInvoiceId).catch((caughtError) => {
                          toast.error('Drug label print unavailable', {
                            description: getFriendlySupabaseError(caughtError),
                          })
                        })
                      }}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <FileStack className="h-3.5 w-3.5" />
                      Print Stickers
                    </button>
                  </>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setLastInvoiceId(null)
                    setLastInvoiceNumber(null)
                  }}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-emerald-500 transition hover:bg-white hover:text-emerald-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}

          <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(340px,1fr)]">
            <section className="flex min-h-0 flex-col overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-sm">
              <div className="shrink-0 border-b border-slate-100 bg-gradient-to-r from-white to-slate-50 px-4 py-3">
                <div className="relative w-full">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="h-10 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-10 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                      placeholder="Search drug by name or code"
                    />
                    {search ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('')
                          searchInputRef.current?.focus()
                        }}
                        className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                </div>

                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {categoryOptions.map((category) => {
                    const isActive = selectedCategory === category

                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setSelectedCategory(category)}
                        className={cn(
                          'whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition',
                          isActive
                            ? 'border-blue-200 bg-blue-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
                        )}
                      >
                        {category === 'ALL' ? 'All' : formatCategoryLabel(category)}
                      </button>
                    )
                  })}
                </div>
              </div>

              {isRefLoading ? (
                <div className="flex flex-1 items-center justify-center text-slate-500">
                  <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                  <span className="text-[13px]">Loading drug catalog...</span>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {filteredItems.length > 0 ? (
                    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {filteredItems.map((item) => {
                        const inCart = cartItemIds.has(item.id)
                        const isLowStock = item.reorder_point > 0 && item.quantity_on_hand <= item.reorder_point

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => addToCart(item)}
                            className={cn(
                              'group flex min-h-[12.25rem] h-full flex-col rounded-[1.25rem] border p-3 text-left transition',
                              inCart
                                ? 'border-blue-200 bg-blue-50 shadow-[0_12px_30px_-24px_rgba(37,99,235,0.75)]'
                                : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50 hover:shadow-[0_16px_36px_-28px_rgba(15,23,42,0.35)]',
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <ProductPlaceholder itemType={item.item_type} imageUrl={item.image_url} itemName={item.item_name} />
                              <div className="flex flex-col items-end gap-1">
                                <div className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">
                                  {formatCategoryLabel(item.item_type)}
                                </div>
                                <div className={cn(
                                  'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em]',
                                  isLowStock ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600',
                                )}>
                                  Stock {formatQty(item.quantity_on_hand)}
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 flex-1">
                              <div className="text-[13px] font-bold leading-5 text-slate-950">{item.item_name}</div>
                              <div className="mt-0.5 text-[10px] text-slate-400">{item.item_code} · {item.uom}</div>
                            </div>

                            <div className="mt-3 flex items-end justify-between gap-3">
                              <div>
                                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Selling Price</div>
                                <div className="mt-1 inline-flex items-center rounded-xl bg-blue-50 px-2.5 py-1 text-[16px] font-bold tracking-tight text-blue-800">
                                  {formatAmount(item.selling_price)}
                                </div>
                              </div>

                              <div className="text-right">
                                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Status</div>
                                <div className={cn(
                                  'mt-1 text-[13px] font-bold',
                                  isLowStock ? 'text-red-600' : 'text-slate-900',
                                )}>
                                  {isLowStock ? 'Low' : 'Ready'}
                                </div>
                                <div className={cn(
                                  'mt-1 text-[10px]',
                                  isLowStock ? 'text-red-500' : 'text-slate-400',
                                )}>
                                  {isLowStock ? 'Low stock' : inCart ? 'In cart' : 'Add'}
                                </div>
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="flex min-h-full flex-col items-center justify-center rounded-[1.5rem] border border-dashed border-slate-200 bg-slate-50 text-center">
                      <Package2 className="h-8 w-8 text-slate-300" />
                      <p className="mt-3 text-[13px] font-semibold text-slate-700">No catalog results</p>
                      <p className="mt-1 text-[12px] text-slate-500">Adjust the category or search term to find a drug.</p>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="flex min-h-0 flex-col overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-sm">
              <div className="shrink-0 border-b border-slate-100 bg-slate-50 px-4 py-4">
                <div className="rounded-[1.5rem] border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-blue-200 bg-white text-blue-700">
                      <UserRound className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-700">Member / Patient</div>
                      <div className="mt-1 text-[14px] font-bold tracking-tight text-slate-950">Patient & Dispensing Context</div>
                      <p className="mt-1 text-[12px] leading-5 text-slate-500">Identify the patient, select the dispensing location, and prepare the cart.</p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="visual_pos_location" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                        Dispense From <span className="text-red-500">*</span>
                      </label>
                      <select
                        id="visual_pos_location"
                        value={locationId}
                        onChange={(event) => setLocationId(event.target.value)}
                        disabled={isRefLoading}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="">Select location</option>
                        {locations.map((location) => (
                          <option key={location.id} value={location.id}>
                            {location.location_code} · {location.location_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="visual_pos_external_patient_id" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                          Member ID / HN
                        </label>
                        <input
                          id="visual_pos_external_patient_id"
                          type="text"
                          value={externalPatientId}
                          onChange={(event) => setExternalPatientId(event.target.value)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          placeholder="Enter external patient ID"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="visual_pos_patient_name" className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                          Patient Name
                        </label>
                        <input
                          id="visual_pos_patient_name"
                          type="text"
                          value={patientName}
                          onChange={(event) => setPatientName(event.target.value)}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          placeholder="Enter patient name"
                        />
                      </div>
                    </div>

                    {selectedLocation ? (
                      <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-[12px] text-slate-600">
                        Using stock from <span className="font-semibold text-slate-900">{selectedLocation.location_name}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-b border-slate-100 px-4 py-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-bold tracking-tight text-slate-950">Active Cart</h2>
                    <p className="mt-1 text-[12px] text-slate-500">
                      {cart.length === 0 ? 'Tap a product to begin the sale.' : `${cart.length} item${cart.length === 1 ? '' : 's'} ready for checkout.`}
                    </p>
                  </div>
                  <div className="flex h-10 min-w-10 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-3 text-[13px] font-bold text-slate-900">
                    {cart.length}
                  </div>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {cart.length === 0 ? (
                  <div className="flex h-full min-h-full flex-col items-center justify-center rounded-[1.5rem] border border-dashed border-slate-200 bg-slate-50 text-center">
                    <ShoppingCart className="h-8 w-8 text-slate-300" />
                    <p className="mt-3 text-[13px] font-semibold text-slate-700">Cart is empty</p>
                    <p className="mt-1 max-w-xs text-[12px] leading-5 text-slate-500">Select medicines from the catalog and configure the usage instructions before checkout.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.item_id} className="rounded-[1.35rem] border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-[13px] font-bold text-slate-950">{item.item_name}</div>
                            <div className="mt-1 text-[11px] text-slate-400">{item.item_code} · {item.uom}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.item_id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,0.72fr)_minmax(0,0.88fr)]">
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Quantity</div>
                            <div className="flex h-10 items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                              <button
                                type="button"
                                onClick={() => {
                                  if (item.quantity > 1) {
                                    updateCartItem(item.item_id, { quantity: item.quantity - 1 })
                                    return
                                  }

                                  removeFromCart(item.item_id)
                                }}
                                className="flex h-full w-10 items-center justify-center text-slate-600 transition hover:bg-slate-200"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <div className="flex-1 text-center text-[13px] font-bold text-slate-950">{item.quantity}</div>
                              <button
                                type="button"
                                onClick={() => updateCartItem(item.item_id, { quantity: item.quantity + 1 })}
                                className="flex h-full w-10 items-center justify-center text-slate-600 transition hover:bg-slate-200"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Unit Price</div>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unit_price === 0 ? '' : item.unit_price}
                              onChange={(event) => updateCartItem(item.item_id, {
                                unit_price: event.target.value === '' ? 0 : Number(event.target.value),
                              })}
                              disabled={!canOverridePrice}
                              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                              placeholder="0.00"
                            />
                            <div className="text-[10px] text-slate-400">
                              {canOverridePrice ? 'Price override allowed for POS managers.' : 'Price uses catalog selling price.'}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Usage Instructions</div>
                            <div className="text-[10px] text-slate-400">Printed on receipt and sticker</div>
                          </div>
                          <UsagePresetCombobox
                            value={item.usage_instructions}
                            presets={usagePresets}
                            isCreating={isCreatingPreset}
                            onChange={(value) => updateCartItem(item.item_id, { usage_instructions: value })}
                            onCreatePreset={handleCreatePreset}
                            placeholder="Search preset or type custom Lao instructions"
                          />
                        </div>

                        <div className="mt-3 flex justify-between text-[12px] text-slate-500">
                          <span>Line Total</span>
                          <span className="font-bold text-slate-900">{formatAmount(item.quantity * item.unit_price)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-4 py-4">
                <div className="space-y-2 rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex justify-between text-[13px] text-slate-500">
                    <span>Subtotal</span>
                    <span className="font-semibold text-slate-900">{formatAmount(cartSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[13px] text-slate-500">
                    <span>Discount</span>
                    <span className="font-semibold text-slate-900">{formatAmount(cartDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-[13px] text-slate-500">
                    <span>Tax</span>
                    <span className="font-semibold text-slate-900">{formatAmount(cartTax)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-3 text-[16px] font-bold tracking-tight text-slate-950">
                    <span>Grand Total</span>
                    <span>{formatAmount(cartTotal)}</span>
                  </div>
                </div>

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={clearSale}
                    disabled={cart.length === 0 && !externalPatientId && !patientName && !locationId}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={openPaymentModal}
                    disabled={isSubmitting || isPreparingInvoicePrint || isPreparingLabelPrint || cart.length === 0 || !locationId}
                    className="inline-flex h-11 flex-[1.8] items-center justify-center gap-2 rounded-2xl bg-slate-950 text-[13px] font-bold uppercase tracking-[0.16em] text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:bg-slate-400"
                  >
                    {isSubmitting ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" />
                        Processing...
                      </>
                    ) : isPreparingInvoicePrint || isPreparingLabelPrint ? (
                      <>
                        <Receipt className="h-4 w-4" />
                        Preparing Prints
                      </>
                    ) : (
                      <>
                        <Receipt className="h-4 w-4" />
                        Pay Now
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>
          </div>

          <PaymentModal
            open={isPaymentModalOpen}
            onOpenChange={setIsPaymentModalOpen}
            paymentMethod={paymentMethod}
            onPaymentMethodChange={handlePaymentMethodChange}
            receivedAmount={receivedAmount}
            onReceivedAmountChange={(value) => setReceivedAmount(sanitizeNumericInput(value))}
            onAppendDigit={appendDigit}
            onBackspace={backspaceDigit}
            onClear={clearReceivedAmount}
            onQuickAmount={handleQuickAmount}
            subtotal={cartSubtotal}
            discount={cartDiscount}
            tax={cartTax}
            total={cartTotal}
            changeDue={changeDue}
            transferReference={transferReference}
            onTransferReferenceChange={setTransferReference}
            debtAllowed={isDebtAllowed}
            debtRequirementMessage={debtRequirementMessage}
            isSubmitting={isSubmitting}
            canComplete={
              cart.length > 0
              && locationId !== ''
              && (paymentMethod !== 'cash' || numericReceivedAmount >= cartTotal)
              && (paymentMethod !== 'debt' || isDebtAllowed)
            }
            onComplete={() => {
              void handleCompleteSale()
            }}
          />
        </TabsContent>

        <TabsContent value="invoices" className="mt-3 min-h-0 flex-1 overflow-auto">
          <InvoiceList refreshKey={invoiceRefreshKey} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
