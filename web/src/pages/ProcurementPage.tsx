import { AlertCircle, Check, LoaderCircle, PackageCheck, Printer, ShoppingBag, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/contexts/AuthContext'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type ItemOption = { id: string; item_code: string; item_name: string; uom: string }
type VendorOption = { id: string; vendor_code: string; vendor_name: string }
type LocationOption = { id: string; location_code: string; location_name: string }

type PurchaseRequisitionRow = {
  id: string
  pr_number: number
  status: 'DRAFT' | 'PENDING' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CONVERTED'
  is_low_stock_auto_draft: boolean
  notes: string | null
  created_at: string
}

type PurchaseRequisitionItemRow = {
  id: string
  requisition_id: string
  item_id: string
  quantity_requested: number
  reason: string | null
}

type PurchaseOrderRow = {
  id: string
  po_number: number
  requisition_id: string | null
  vendor_id: string
  destination_location_id: string
  status: 'DRAFT' | 'OPEN' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED'
  expected_delivery_date: string | null
  notes: string | null
  created_at: string
}

type PurchaseOrderItemRow = {
  id: string
  purchase_order_id: string
  item_id: string
  ordered_qty: number
  received_qty: number
  unit_cost: number
}

type PrefilledDraftItem = {
  id: string
  item_id: string
  item_code: string
  item_name: string
  quantity_requested: string
  reason: string
}

const initialPrForm = {
  item_id: '',
  quantity_requested: '',
  reason: '',
  notes: '',
}

const initialPoForm = {
  requisition_id: '',
  vendor_id: '',
  destination_location_id: '',
  expected_delivery_date: '',
  notes: '',
}

const initialReceiveForm = {
  purchase_order_item_id: '',
  lot_number: '',
  expiration_date: '',
  quantity: '',
  unit_cost: '',
}

function formatDate(dateValue: string | null) {
  if (!dateValue) {
    return '—'
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateValue))
}

export function ProcurementPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('procurement.manage') || hasPermission('inventory.manage')
  const canView = hasPermission('procurement.view') || canManage

  const [items, setItems] = useState<ItemOption[]>([])
  const [vendors, setVendors] = useState<VendorOption[]>([])
  const [locations, setLocations] = useState<LocationOption[]>([])
  const [requisitions, setRequisitions] = useState<PurchaseRequisitionRow[]>([])
  const [requisitionItems, setRequisitionItems] = useState<PurchaseRequisitionItemRow[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRow[]>([])
  const [purchaseOrderItems, setPurchaseOrderItems] = useState<PurchaseOrderItemRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'po' ? 'po' : searchParams.get('tab') === 'gr' ? 'gr' : 'pr')
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null)
  const [prefilledDraftItems, setPrefilledDraftItems] = useState<PrefilledDraftItem[]>([])
  const [prForm, setPrForm] = useState(initialPrForm)
  const [poForm, setPoForm] = useState(initialPoForm)
  const [receiveForm, setReceiveForm] = useState(initialReceiveForm)

  async function loadData() {
    if (!canView) {
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const [itemsResult, vendorsResult, locationsResult, requisitionsResult, requisitionItemsResult, purchaseOrdersResult, purchaseOrderItemsResult] = await Promise.all([
        supabase.from('SUP_Items').select('id, item_code, item_name, uom').eq('is_active', true).order('item_name'),
        supabase.from('SUP_Vendors').select('id, vendor_code, vendor_name').eq('is_active', true).order('vendor_name'),
        supabase.from('SUP_Locations').select('id, location_code, location_name').eq('is_active', true).order('location_name'),
        supabase.from('SUP_Purchase_Requisitions').select('id, pr_number, status, is_low_stock_auto_draft, notes, created_at').order('created_at', { ascending: false }),
        supabase.from('SUP_Purchase_Requisition_Items').select('id, requisition_id, item_id, quantity_requested, reason').order('created_at', { ascending: false }),
        supabase.from('SUP_Purchase_Orders').select('id, po_number, requisition_id, vendor_id, destination_location_id, status, expected_delivery_date, notes, created_at').order('created_at', { ascending: false }),
        supabase.from('SUP_Purchase_Order_Items').select('id, purchase_order_id, item_id, ordered_qty, received_qty, unit_cost').order('created_at', { ascending: false }),
      ])

      for (const result of [itemsResult, vendorsResult, locationsResult, requisitionsResult, requisitionItemsResult, purchaseOrdersResult, purchaseOrderItemsResult]) {
        if (result.error) {
          throw result.error
        }
      }

      setItems((itemsResult.data ?? []) as ItemOption[])
      setVendors((vendorsResult.data ?? []) as VendorOption[])
      setLocations((locationsResult.data ?? []) as LocationOption[])
      setRequisitions((requisitionsResult.data ?? []) as PurchaseRequisitionRow[])
      setRequisitionItems(((requisitionItemsResult.data ?? []) as any[]).map((row) => ({ ...row, quantity_requested: Number(row.quantity_requested) })))
      setPurchaseOrders((purchaseOrdersResult.data ?? []) as PurchaseOrderRow[])
      setPurchaseOrderItems(((purchaseOrderItemsResult.data ?? []) as any[]).map((row) => ({
        ...row,
        ordered_qty: Number(row.ordered_qty),
        received_qty: Number(row.received_qty),
        unit_cost: Number(row.unit_cost),
      })))
    } catch (caughtError) {
      setError(getFriendlySupabaseError(caughtError, 'Procurement data is temporarily unavailable.'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [canView])

  useEffect(() => {
    if (!canView) {
      return
    }

    const channel = supabase
      .channel('procurement-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Purchase_Requisitions' }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Purchase_Requisition_Items' }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Purchase_Orders' }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'SUP_Purchase_Order_Items' }, () => { void loadData() })
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [canView])

  const itemLookup = useMemo(() => Object.fromEntries(items.map((item) => [item.id, item])), [items])
  const vendorLookup = useMemo(() => Object.fromEntries(vendors.map((vendor) => [vendor.id, vendor])), [vendors])
  const locationLookup = useMemo(() => Object.fromEntries(locations.map((location) => [location.id, location])), [locations])

  useEffect(() => {
    const requestedTab = searchParams.get('tab')
    setActiveTab(requestedTab === 'po' ? 'po' : requestedTab === 'gr' ? 'gr' : 'pr')

    const requestedDraftId = searchParams.get('draft')

    if (!requestedDraftId) {
      setEditingDraftId(null)
      setPrefilledDraftItems([])
      return
    }

    let isActive = true

    async function loadPersistedDraft() {
      try {
        const { data: requisition, error: requisitionError } = await supabase
          .from('SUP_Purchase_Requisitions')
          .select('id, status, is_low_stock_auto_draft')
          .eq('id', requestedDraftId)
          .maybeSingle()

        if (requisitionError) {
          throw requisitionError
        }

        if (!requisition || requisition.status !== 'DRAFT' || !requisition.is_low_stock_auto_draft) {
          if (isActive) {
            setEditingDraftId(null)
            setPrefilledDraftItems([])
          }
          return
        }

        const { data: draftItems, error: draftItemsError } = await supabase
          .from('SUP_Purchase_Requisition_Items')
          .select('id, item_id, quantity_requested, reason')
          .eq('requisition_id', requestedDraftId)
          .order('created_at', { ascending: true })

        if (draftItemsError) {
          throw draftItemsError
        }

        if (!isActive) {
          return
        }

        setEditingDraftId(requestedDraftId)
        setPrefilledDraftItems(
          ((draftItems ?? []) as any[]).map((item) => ({
            id: item.id,
            item_id: item.item_id,
            item_code: itemLookup[item.item_id]?.item_code ?? 'ITEM',
            item_name: itemLookup[item.item_id]?.item_name ?? 'Unknown item',
            quantity_requested: String(Number(item.quantity_requested ?? 0)),
            reason: item.reason ?? 'Low stock replenishment',
          })),
        )
        setActiveTab('pr')
      } catch (caughtError) {
        if (!isActive) {
          return
        }

        setEditingDraftId(null)
        setPrefilledDraftItems([])
        setError(getFriendlySupabaseError(caughtError, 'Unable to load the selected low-stock draft.'))
      }
    }

    void loadPersistedDraft()

    return () => {
      isActive = false
    }
  }, [itemLookup, searchParams])

  const requisitionsWithItems = useMemo(
    () => requisitions.map((requisition) => ({
      ...requisition,
      items: requisitionItems.filter((item) => item.requisition_id === requisition.id),
    })),
    [requisitionItems, requisitions],
  )

  const openGoodsReceiveItems = useMemo(
    () => purchaseOrderItems
      .map((purchaseOrderItem) => {
        const purchaseOrder = purchaseOrders.find((row) => row.id === purchaseOrderItem.purchase_order_id)
        return purchaseOrder ? { ...purchaseOrderItem, purchaseOrder } : null
      })
      .filter((row): row is PurchaseOrderItemRow & { purchaseOrder: PurchaseOrderRow } => Boolean(row))
      .filter((row) => ['OPEN', 'PARTIAL'].includes(row.purchaseOrder.status) && row.received_qty < row.ordered_qty),
    [purchaseOrderItems, purchaseOrders],
  )

  function handleQueueCreatePo(requisitionId: string) {
    setPoForm((current) => ({ ...current, requisition_id: requisitionId }))
    handleTabChange('po')
  }

  async function handlePrintPurchaseOrder(purchaseOrder: PurchaseOrderRow) {
    const { openTabularPrintDocument } = await import('@/lib/print-documents')
    const orderItems = purchaseOrderItems.filter((item) => item.purchase_order_id === purchaseOrder.id)
    openTabularPrintDocument({
      title: `Purchase Order PO-${purchaseOrder.po_number}`,
      eyebrow: 'Vendor Document',
      subtitle: 'Formal purchase order for vendor fulfillment.',
      meta: [
        { label: 'PO Number', value: `PO-${purchaseOrder.po_number}` },
        { label: 'Vendor', value: vendorLookup[purchaseOrder.vendor_id]?.vendor_name ?? '—' },
        { label: 'Destination', value: locationLookup[purchaseOrder.destination_location_id]?.location_name ?? '—' },
        { label: 'Expected Delivery', value: formatDate(purchaseOrder.expected_delivery_date) },
        { label: 'Status', value: purchaseOrder.status },
        { label: 'Notes', value: purchaseOrder.notes ?? '—' },
      ],
      columns: [
        { header: 'Item Code' },
        { header: 'Item Name' },
        { header: 'Ordered Qty', align: 'right' },
        { header: 'Received Qty', align: 'right' },
        { header: 'Unit Cost', align: 'right' },
      ],
      rows: orderItems.map((item) => [
        itemLookup[item.item_id]?.item_code ?? 'ITEM',
        itemLookup[item.item_id]?.item_name ?? 'Unknown item',
        String(item.ordered_qty),
        String(item.received_qty),
        new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(item.unit_cost),
      ]),
      footer: 'Prepared from the SUP procurement module.',
    })
  }

  async function handlePrintGoodsReceiveNote(purchaseOrder: PurchaseOrderRow) {
    const receivedItems = purchaseOrderItems.filter((item) => item.purchase_order_id === purchaseOrder.id && item.received_qty > 0)

    if (receivedItems.length === 0) {
      toast.error('No received items are available for this purchase order yet.')
      return
    }

    const { openTabularPrintDocument } = await import('@/lib/print-documents')

    openTabularPrintDocument({
      title: `Goods Receive Note GRN-PO-${purchaseOrder.po_number}`,
      eyebrow: 'Warehouse Receipt',
      subtitle: 'Receipt note for inventory posted against the purchase order.',
      meta: [
        { label: 'PO Number', value: `PO-${purchaseOrder.po_number}` },
        { label: 'Vendor', value: vendorLookup[purchaseOrder.vendor_id]?.vendor_name ?? '—' },
        { label: 'Destination', value: locationLookup[purchaseOrder.destination_location_id]?.location_name ?? '—' },
        { label: 'Status', value: purchaseOrder.status },
        { label: 'Recorded', value: formatDate(purchaseOrder.created_at) },
        { label: 'Notes', value: purchaseOrder.notes ?? '—' },
      ],
      columns: [
        { header: 'Item Code' },
        { header: 'Item Name' },
        { header: 'Ordered Qty', align: 'right' },
        { header: 'Received Qty', align: 'right' },
        { header: 'Remaining Qty', align: 'right' },
      ],
      rows: receivedItems.map((item) => [
        itemLookup[item.item_id]?.item_code ?? 'ITEM',
        itemLookup[item.item_id]?.item_name ?? 'Unknown item',
        String(item.ordered_qty),
        String(item.received_qty),
        String(item.ordered_qty - item.received_qty),
      ]),
      footer: 'Goods received through the procurement receive workflow.',
    })
  }

  function handleTabChange(value: string) {
    const next = new URLSearchParams(searchParams)
    next.set('tab', value)
    setActiveTab(value)
    setSearchParams(next, { replace: true })
  }

  function handleDraftItemChange(index: number, field: 'quantity_requested' | 'reason', value: string) {
    setPrefilledDraftItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)))
  }

  function handleRemoveDraftItem(index: number) {
    setPrefilledDraftItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  function clearLowStockDraft() {
    if (!editingDraftId) {
      setPrefilledDraftItems([])
      const next = new URLSearchParams(searchParams)
      next.delete('draft')
      setSearchParams(next, { replace: true })
      return
    }

    void (async () => {
      try {
        const { error: deleteItemsError } = await supabase
          .from('SUP_Purchase_Requisition_Items')
          .delete()
          .eq('requisition_id', editingDraftId)

        if (deleteItemsError) {
          throw deleteItemsError
        }

        const { error: deleteDraftError } = await supabase
          .from('SUP_Purchase_Requisitions')
          .delete()
          .eq('id', editingDraftId)

        if (deleteDraftError) {
          throw deleteDraftError
        }

        toast.success('Low-stock draft cleared')
        setEditingDraftId(null)
        setPrefilledDraftItems([])
        const next = new URLSearchParams(searchParams)
        next.delete('draft')
        setSearchParams(next, { replace: true })
        await loadData()
      } catch (caughtError) {
        toast.error('Unable to clear low-stock draft', { description: getFriendlySupabaseError(caughtError) })
      }
    })()
  }

  async function handleCreatePurchaseRequisition(nextStatus: 'DRAFT' | 'PENDING_APPROVAL') {
    const quantityRequested = Number(prForm.quantity_requested)
    const requisitionLines = prefilledDraftItems.length > 0
      ? prefilledDraftItems.map((item) => ({
        id: item.id,
        item_id: item.item_id,
        quantity_requested: Number(item.quantity_requested),
        reason: item.reason.trim() || null,
      }))
      : [{
        id: null,
        item_id: prForm.item_id,
        quantity_requested: quantityRequested,
        reason: prForm.reason.trim() || null,
      }]

    if (requisitionLines.some((line) => !line.item_id || !Number.isFinite(line.quantity_requested) || line.quantity_requested <= 0)) {
      toast.error('Enter valid requisition quantities greater than zero.')
      return
    }

    setIsSubmitting(true)

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError || !user) {
        throw userError ?? new Error('Authenticated user required.')
      }

      const requisitionPayload = {
        status: nextStatus,
        requested_by: user.id,
        notes: prForm.notes.trim() || null,
        is_low_stock_auto_draft: Boolean(editingDraftId),
      }

      const requisitionResult = editingDraftId
        ? await supabase
          .from('SUP_Purchase_Requisitions')
          .update(requisitionPayload)
          .eq('id', editingDraftId)
          .select('id')
          .single()
        : await supabase
          .from('SUP_Purchase_Requisitions')
          .insert(requisitionPayload)
          .select('id')
          .single()

      const { data: requisition, error: requisitionError } = requisitionResult

      if (requisitionError) {
        throw requisitionError
      }

      if (editingDraftId) {
        const { error: deleteItemsError } = await supabase
          .from('SUP_Purchase_Requisition_Items')
          .delete()
          .eq('requisition_id', editingDraftId)

        if (deleteItemsError) {
          throw deleteItemsError
        }
      }

      const { error: requisitionItemError } = await supabase.from('SUP_Purchase_Requisition_Items').insert(
        requisitionLines.map((line) => ({
          requisition_id: requisition.id,
          item_id: line.item_id,
          quantity_requested: line.quantity_requested,
          reason: line.reason,
        })),
      )

      if (requisitionItemError) {
        throw requisitionItemError
      }

      toast.success(nextStatus === 'PENDING_APPROVAL' ? 'Purchase requisition submitted for approval' : 'Purchase requisition saved')
      setPrForm(initialPrForm)
      setEditingDraftId(null)
      setPrefilledDraftItems([])
      const next = new URLSearchParams(searchParams)
      next.delete('draft')
      setSearchParams(next, { replace: true })
      await loadData()
    } catch (caughtError) {
      toast.error('Unable to save purchase requisition', { description: getFriendlySupabaseError(caughtError) })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleApproveRequisition(requisitionId: string) {
    setIsSubmitting(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        throw new Error('Authenticated user required.')
      }

      const { error: updateError } = await supabase
        .from('SUP_Purchase_Requisitions')
        .update({ status: 'APPROVED', approved_by: user.id, approved_at: new Date().toISOString() })
        .eq('id', requisitionId)

      if (updateError) {
        throw updateError
      }

      toast.success('Purchase requisition approved')
      await loadData()
    } catch (caughtError) {
      toast.error('Unable to approve requisition', { description: getFriendlySupabaseError(caughtError) })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleCreatePurchaseOrder() {
    if (!poForm.requisition_id || !poForm.vendor_id || !poForm.destination_location_id) {
      toast.error('Select an approved requisition, vendor, and destination location.')
      return
    }

    const sourceRequisition = requisitionsWithItems.find((requisition) => requisition.id === poForm.requisition_id)

    if (!sourceRequisition || sourceRequisition.items.length === 0) {
      toast.error('The selected requisition has no line items.')
      return
    }

    if (sourceRequisition.status !== 'APPROVED') {
      toast.error('Only approved requisitions can be converted into purchase orders.')
      return
    }

    if (purchaseOrders.some((purchaseOrder) => purchaseOrder.requisition_id === sourceRequisition.id && purchaseOrder.status !== 'CANCELLED')) {
      toast.error('This requisition has already been converted into a purchase order.')
      return
    }

    setIsSubmitting(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        throw new Error('Authenticated user required.')
      }

      const { data: purchaseOrder, error: purchaseOrderError } = await supabase
        .from('SUP_Purchase_Orders')
        .insert({
          requisition_id: sourceRequisition.id,
          vendor_id: poForm.vendor_id,
          destination_location_id: poForm.destination_location_id,
          status: 'OPEN',
          expected_delivery_date: poForm.expected_delivery_date || null,
          notes: poForm.notes.trim() || sourceRequisition.notes,
          created_by: user.id,
          posted_by: user.id,
          posted_at: new Date().toISOString(),
        })
        .select('id')
        .single()

      if (purchaseOrderError) {
        throw purchaseOrderError
      }

      const { error: purchaseOrderItemsError } = await supabase.from('SUP_Purchase_Order_Items').insert(
        sourceRequisition.items.map((item) => ({
          purchase_order_id: purchaseOrder.id,
          requisition_item_id: item.id,
          item_id: item.item_id,
          ordered_qty: item.quantity_requested,
          unit_cost: 0,
        })),
      )

      if (purchaseOrderItemsError) {
        throw purchaseOrderItemsError
      }

      const { error: requisitionStatusError } = await supabase
        .from('SUP_Purchase_Requisitions')
        .update({ status: 'CONVERTED' })
        .eq('id', sourceRequisition.id)

      if (requisitionStatusError) {
        throw requisitionStatusError
      }

      toast.success('Purchase order created from approved requisition')
      setPoForm(initialPoForm)
      await loadData()
    } catch (caughtError) {
      toast.error('Unable to create purchase order', { description: getFriendlySupabaseError(caughtError) })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleReceiveGoods() {
    const quantity = Number(receiveForm.quantity)
    const unitCost = Number(receiveForm.unit_cost)
    const selectedRow = openGoodsReceiveItems.find((item) => item.id === receiveForm.purchase_order_item_id)

    if (!receiveForm.purchase_order_item_id || !Number.isFinite(quantity) || quantity <= 0) {
      toast.error('Select a purchase order line and enter a valid receive quantity.')
      return
    }

    if (!receiveForm.lot_number.trim()) {
      toast.error('Enter a lot number before posting goods receive.')
      return
    }

    if (!selectedRow) {
      toast.error('The selected purchase order line is no longer available.')
      return
    }

    if (quantity > selectedRow.ordered_qty - selectedRow.received_qty) {
      toast.error('Receive quantity exceeds the remaining quantity on the selected PO line.')
      return
    }

    setIsSubmitting(true)

    try {
      const { error: receiveError } = await supabase.rpc('sup_receive_stock', {
        p_purchase_order_item_id: receiveForm.purchase_order_item_id,
        p_lot_number: receiveForm.lot_number.trim(),
        p_expiration_date: receiveForm.expiration_date || null,
        p_quantity: quantity,
        p_unit_cost: Number.isFinite(unitCost) ? unitCost : null,
        p_notes: 'Goods received via Procurement module',
      })

      if (receiveError) {
        throw receiveError
      }

      toast.success('Goods received successfully')
      setReceiveForm(initialReceiveForm)
      await loadData()
    } catch (caughtError) {
      toast.error('Unable to receive goods', { description: getFriendlySupabaseError(caughtError) })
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
            <h1 className="text-sm font-bold text-slate-900">Procurement access required</h1>
            <p className="mt-1 text-xs text-slate-500">Grant `procurement.view` or `procurement.manage` to open this workspace.</p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Procurement</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">Draft PRs, convert approved requests into POs, and receive goods into inventory.</p>
        </div>
        <div className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">
          PR · PO · GR
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList>
          <TabsTrigger value="pr">Purchase Requisition</TabsTrigger>
          <TabsTrigger value="po">Purchase Order</TabsTrigger>
          <TabsTrigger value="gr">Goods Receive</TabsTrigger>
        </TabsList>

        <TabsContent value="pr" className="space-y-3">
          {prefilledDraftItems.length > 0 ? (
            <section className="erp-card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Low-Stock PR Draft</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">Shared auto-draft loaded from Supabase. Review quantities before saving or submitting.</p>
                </div>
                <button type="button" onClick={clearLowStockDraft} className="btn-ghost h-7 px-2.5 text-[11px]">Clear Draft</button>
              </div>
              <div className="overflow-x-auto px-3 py-3">
                <table className="w-full min-w-[780px] text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                      <th className="px-3 py-2 text-left">Item</th>
                      <th className="px-3 py-2 text-left">Code</th>
                      <th className="px-3 py-2 text-left">Requested Qty</th>
                      <th className="px-3 py-2 text-left">Reason</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prefilledDraftItems.map((item, index) => (
                      <tr key={`${item.item_id}-${index}`} className="border-b border-slate-50">
                        <td className="px-3 py-2.5 font-medium text-slate-900">{item.item_name}</td>
                        <td className="px-3 py-2.5 text-slate-700">{item.item_code}</td>
                        <td className="px-3 py-2.5">
                          <input
                            value={item.quantity_requested}
                            onChange={(event) => handleDraftItemChange(index, 'quantity_requested', event.target.value)}
                            type="number"
                            min="0.001"
                            step="0.001"
                            className="h-8 w-28 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            value={item.reason}
                            onChange={(event) => handleDraftItemChange(index, 'reason', event.target.value)}
                            className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button type="button" onClick={() => handleRemoveDraftItem(index)} className="btn-ghost h-7 px-2.5 text-[11px]">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-100 px-4 py-3">
                <input value={prForm.notes} onChange={(event) => setPrForm((current) => ({ ...current, notes: event.target.value }))} placeholder="PR notes" className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
                {canManage ? (
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => void handleCreatePurchaseRequisition('DRAFT')} disabled={isSubmitting} className="btn-ghost">Save Draft</button>
                    <button type="button" onClick={() => void handleCreatePurchaseRequisition('PENDING_APPROVAL')} disabled={isSubmitting} className="btn-primary">Submit PR</button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className="erp-card px-4 py-4">
            <div className="mb-3 flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Create Purchase Requisition</h2>
            </div>
            {prefilledDraftItems.length > 0 ? (
              <div className="mb-3 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-700">
                Low-stock draft mode is active. Clear the imported draft above to return to manual single-line entry.
              </div>
            ) : null}
            <div className="grid gap-3 md:grid-cols-4">
              <select value={prForm.item_id} onChange={(event) => setPrForm((current) => ({ ...current, item_id: event.target.value }))} disabled={prefilledDraftItems.length > 0} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400">
                <option value="">Select item</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>{item.item_code} - {item.item_name}</option>
                ))}
              </select>
              <input value={prForm.quantity_requested} onChange={(event) => setPrForm((current) => ({ ...current, quantity_requested: event.target.value }))} disabled={prefilledDraftItems.length > 0} type="number" min="0.001" step="0.001" placeholder="Qty" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" />
              <input value={prForm.reason} onChange={(event) => setPrForm((current) => ({ ...current, reason: event.target.value }))} disabled={prefilledDraftItems.length > 0} placeholder="Reason" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" />
              <input value={prForm.notes} onChange={(event) => setPrForm((current) => ({ ...current, notes: event.target.value }))} placeholder="PR notes" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
            </div>
            {canManage ? (
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => void handleCreatePurchaseRequisition('DRAFT')} disabled={isSubmitting || prefilledDraftItems.length > 0} className="btn-ghost disabled:cursor-not-allowed disabled:opacity-60">Save Draft</button>
                <button type="button" onClick={() => void handleCreatePurchaseRequisition('PENDING_APPROVAL')} disabled={isSubmitting || prefilledDraftItems.length > 0} className="btn-primary disabled:cursor-not-allowed disabled:opacity-60">Submit PR</button>
              </div>
            ) : null}
          </section>

          <section className="erp-card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Requisition Queue</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-3 py-2 text-left">PR No</th>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-left">Qty</th>
                    <th className="px-3 py-2 text-left">Reason</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-left">Created</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400"><LoaderCircle className="mx-auto h-4 w-4 animate-spin" /></td></tr>
                  ) : requisitionsWithItems.length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No purchase requisitions created yet.</td></tr>
                  ) : requisitionsWithItems.map((requisition) => {
                    const firstLine = requisition.items[0]
                    const item = firstLine ? itemLookup[firstLine.item_id] : null
                    return (
                      <tr key={requisition.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                        <td className="px-3 py-2.5 font-semibold text-slate-800">PR-{requisition.pr_number}</td>
                        <td className="px-3 py-2.5 text-slate-700">{item ? `${item.item_code} · ${item.item_name}${requisition.items.length > 1 ? ` +${requisition.items.length - 1} more` : ''}` : '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700">{requisition.items.reduce((total, current) => total + current.quantity_requested, 0) || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-500">{firstLine?.reason ?? requisition.notes ?? '—'}</td>
                        <td className="px-3 py-2.5">
                          <Badge className={cn('rounded px-2 py-0.5 text-[10px]', requisition.status === 'APPROVED' ? 'bg-blue-50 text-blue-700' : requisition.status === 'PENDING' || requisition.status === 'PENDING_APPROVAL' ? 'bg-amber-50 text-amber-700' : requisition.status === 'CONVERTED' ? 'bg-emerald-50 text-emerald-700' : requisition.is_low_stock_auto_draft ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700')}>{requisition.status}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{formatDate(requisition.created_at)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex justify-end gap-1.5">
                            {canManage && (requisition.status === 'PENDING' || requisition.status === 'PENDING_APPROVAL') ? (
                              <button type="button" onClick={() => void handleApproveRequisition(requisition.id)} className="btn-primary h-7 px-2.5">
                                <Check className="h-3 w-3" />
                                Approve
                              </button>
                            ) : null}
                            {canManage && requisition.status === 'DRAFT' && requisition.is_low_stock_auto_draft ? (
                              <button type="button" onClick={() => setSearchParams(new URLSearchParams({ tab: 'pr', draft: requisition.id }), { replace: true })} className="btn-ghost h-7 px-2.5">
                                Open Draft
                              </button>
                            ) : null}
                            {canManage && requisition.status === 'APPROVED' ? (
                              <button type="button" onClick={() => handleQueueCreatePo(requisition.id)} className="btn-ghost h-7 px-2.5">
                                Create PO
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="po" className="space-y-3">
          <section className="erp-card px-4 py-4">
            <div className="mb-3 flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Create Purchase Order</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-5">
              <select value={poForm.requisition_id} onChange={(event) => setPoForm((current) => ({ ...current, requisition_id: event.target.value }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
                <option value="">Approved PR</option>
                {requisitionsWithItems.filter((row) => row.status === 'APPROVED').map((row) => (
                  <option key={row.id} value={row.id}>PR-{row.pr_number}</option>
                ))}
              </select>
              <select value={poForm.vendor_id} onChange={(event) => setPoForm((current) => ({ ...current, vendor_id: event.target.value }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
                <option value="">Vendor</option>
                {vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>{vendor.vendor_name}</option>
                ))}
              </select>
              <select value={poForm.destination_location_id} onChange={(event) => setPoForm((current) => ({ ...current, destination_location_id: event.target.value }))} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
                <option value="">Destination</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>{location.location_code} - {location.location_name}</option>
                ))}
              </select>
              <input value={poForm.expected_delivery_date} onChange={(event) => setPoForm((current) => ({ ...current, expected_delivery_date: event.target.value }))} type="date" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
              <input value={poForm.notes} onChange={(event) => setPoForm((current) => ({ ...current, notes: event.target.value }))} placeholder="PO notes" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
            </div>
            {canManage ? (
              <div className="mt-3 flex justify-end">
                <button type="button" onClick={() => void handleCreatePurchaseOrder()} disabled={isSubmitting} className="btn-primary">Create PO</button>
              </div>
            ) : null}
          </section>

          <section className="erp-card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Purchase Orders</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-3 py-2 text-left">PO No</th>
                    <th className="px-3 py-2 text-left">Vendor</th>
                    <th className="px-3 py-2 text-left">Destination</th>
                    <th className="px-3 py-2 text-left">Expected</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-left">Items</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseOrders.length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No purchase orders created yet.</td></tr>
                  ) : purchaseOrders.map((purchaseOrder) => {
                    const orderItems = purchaseOrderItems.filter((item) => item.purchase_order_id === purchaseOrder.id)
                    return (
                      <tr key={purchaseOrder.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                        <td className="px-3 py-2.5 font-semibold text-slate-800">PO-{purchaseOrder.po_number}</td>
                        <td className="px-3 py-2.5 text-slate-700">{vendorLookup[purchaseOrder.vendor_id]?.vendor_name ?? '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700">{locationLookup[purchaseOrder.destination_location_id]?.location_name ?? '—'}</td>
                        <td className="px-3 py-2.5 text-slate-500">{formatDate(purchaseOrder.expected_delivery_date)}</td>
                        <td className="px-3 py-2.5"><Badge className={cn('rounded px-2 py-0.5 text-[10px]', purchaseOrder.status === 'RECEIVED' ? 'bg-emerald-50 text-emerald-700' : purchaseOrder.status === 'PARTIAL' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700')}>{purchaseOrder.status}</Badge></td>
                        <td className="px-3 py-2.5 text-slate-500">{orderItems.map((item) => itemLookup[item.item_id]?.item_code).filter(Boolean).join(', ') || '—'}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex justify-end gap-1.5">
                            <button type="button" onClick={() => handlePrintPurchaseOrder(purchaseOrder)} className="btn-ghost h-7 px-2.5 text-[11px] text-blue-700 hover:text-blue-700">
                              <Printer className="h-3 w-3" />
                              Print PO
                            </button>
                            {orderItems.some((item) => item.received_qty > 0) ? (
                              <button type="button" onClick={() => handlePrintGoodsReceiveNote(purchaseOrder)} className="btn-ghost h-7 px-2.5 text-[11px] text-blue-700 hover:text-blue-700">
                                <Printer className="h-3 w-3" />
                                Print GRN
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="gr" className="space-y-3">
          <section className="erp-card px-4 py-4">
            <div className="mb-3 flex items-center gap-2">
              <Truck className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">Goods Receive</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-5">
              <select value={receiveForm.purchase_order_item_id} onChange={(event) => {
                const row = openGoodsReceiveItems.find((item) => item.id === event.target.value)
                setReceiveForm((current) => ({
                  ...current,
                  purchase_order_item_id: event.target.value,
                  unit_cost: row?.unit_cost ? String(row.unit_cost) : current.unit_cost,
                }))
              }} className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400">
                <option value="">PO line</option>
                {openGoodsReceiveItems.map((row) => (
                  <option key={row.id} value={row.id}>{`PO-${row.purchaseOrder.po_number} · ${itemLookup[row.item_id]?.item_code ?? 'ITEM'} · Remaining ${row.ordered_qty - row.received_qty}`}</option>
                ))}
              </select>
              <input value={receiveForm.lot_number} onChange={(event) => setReceiveForm((current) => ({ ...current, lot_number: event.target.value }))} placeholder="Lot number" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
              <input value={receiveForm.expiration_date} onChange={(event) => setReceiveForm((current) => ({ ...current, expiration_date: event.target.value }))} type="date" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
              <input value={receiveForm.quantity} onChange={(event) => setReceiveForm((current) => ({ ...current, quantity: event.target.value }))} type="number" min="0.001" step="0.001" placeholder="Qty" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
              <input value={receiveForm.unit_cost} onChange={(event) => setReceiveForm((current) => ({ ...current, unit_cost: event.target.value }))} type="number" min="0" step="0.0001" placeholder="Unit cost" className="h-8 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400" />
            </div>
            {canManage ? (
              <div className="mt-3 flex justify-end">
                <button type="button" onClick={() => void handleReceiveGoods()} disabled={isSubmitting} className="btn-primary">Post Goods Receive</button>
              </div>
            ) : null}
          </section>

          <section className="erp-card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Open PO Receipts</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-xs">
                <thead>
                  <tr className="bg-slate-50 text-[10px] uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-3 py-2 text-left">PO</th>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-left">Ordered</th>
                    <th className="px-3 py-2 text-left">Received</th>
                    <th className="px-3 py-2 text-left">Remaining</th>
                    <th className="px-3 py-2 text-left">Destination</th>
                  </tr>
                </thead>
                <tbody>
                  {openGoodsReceiveItems.length === 0 ? (
                    <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">No open goods-receive lines pending.</td></tr>
                  ) : openGoodsReceiveItems.map((row) => (
                    <tr key={row.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                      <td className="px-3 py-2.5 font-semibold text-slate-800">PO-{row.purchaseOrder.po_number}</td>
                      <td className="px-3 py-2.5 text-slate-700">{itemLookup[row.item_id] ? `${itemLookup[row.item_id].item_code} · ${itemLookup[row.item_id].item_name}` : '—'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{row.ordered_qty}</td>
                      <td className="px-3 py-2.5 text-slate-700">{row.received_qty}</td>
                      <td className="px-3 py-2.5 text-blue-700">{row.ordered_qty - row.received_qty}</td>
                      <td className="px-3 py-2.5 text-slate-500">{locationLookup[row.purchaseOrder.destination_location_id]?.location_name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  )
}