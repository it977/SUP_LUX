import { useEffect, useMemo, useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'

import {
  InvoicePrintTemplate,
  type InvoicePrintVariant,
  type PrintableInvoiceDocument,
} from '@/components/print/InvoicePrintTemplate'
import { loadHospitalBrandingSettings } from '@/lib/system-settings'
import { supabase } from '@/lib/supabase'

type InvoiceRow = {
  id: string
  invoice_number: string | number | null
  external_patient_id: string | null
  visit_id: string | null
  status: string
  created_at: string
  posted_at: string | null
  subtotal_amount: number | null
  discount_amount: number | null
  tax_amount: number | null
  total_amount: number | null
  notes: string | null
  location_id: string | null
  created_by: string | null
}

type InvoiceLineRow = {
  id: string
  item_code_snapshot: string | null
  item_name_snapshot: string | null
  quantity: number | null
  unit_price: number | null
  discount_amount: number | null
  tax_amount: number | null
  line_total: number | null
  usage_instructions: string | null
}

export function useInvoicePrint() {
  const printRef = useRef<HTMLDivElement>(null)
  const pendingPrintPromiseRef = useRef<{
    resolve: () => void
    reject: (reason?: unknown) => void
  } | null>(null)
  const [document, setDocument] = useState<PrintableInvoiceDocument | null>(null)
  const [variant, setVariant] = useState<InvoicePrintVariant>('A4')
  const [queuedPrint, setQueuedPrint] = useState(false)
  const [isPreparing, setIsPreparing] = useState(false)

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: document ? `Invoice-${document.invoiceNumber}-${variant === 'A4' ? 'A4' : 'Receipt'}` : 'Invoice',
    onAfterPrint: () => {
      pendingPrintPromiseRef.current?.resolve()
      pendingPrintPromiseRef.current = null
      setQueuedPrint(false)
      setIsPreparing(false)
    },
  })

  useEffect(() => {
    if (!queuedPrint || !document) {
      return
    }

    const frame = window.requestAnimationFrame(() => {
      void Promise.resolve(handlePrint()).catch((error) => {
        pendingPrintPromiseRef.current?.reject(error)
        pendingPrintPromiseRef.current = null
        setQueuedPrint(false)
        setIsPreparing(false)
      })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [document, handlePrint, queuedPrint])

  async function printInvoice(invoiceId: string, nextVariant: InvoicePrintVariant) {
    if (pendingPrintPromiseRef.current) {
      throw new Error('Another invoice print job is already in progress.')
    }

    setIsPreparing(true)

    try {
      const [invoiceResult, linesResult, branding] = await Promise.all([
        supabase
          .from('SUP_Invoices')
          .select('id, invoice_number, external_patient_id, visit_id, status, created_at, posted_at, subtotal_amount, discount_amount, tax_amount, total_amount, notes, location_id, created_by')
          .eq('id', invoiceId)
          .maybeSingle(),
        supabase
          .from('SUP_Invoice_Items')
          .select('id, item_code_snapshot, item_name_snapshot, quantity, unit_price, discount_amount, tax_amount, line_total, usage_instructions')
          .eq('invoice_id', invoiceId)
          .order('id', { ascending: true }),
        loadHospitalBrandingSettings(),
      ])

      if (invoiceResult.error) {
        throw invoiceResult.error
      }

      if (linesResult.error) {
        throw linesResult.error
      }

      if (!invoiceResult.data) {
        throw new Error('Invoice not found.')
      }

      const invoice = invoiceResult.data as InvoiceRow
      const lines = (linesResult.data ?? []) as InvoiceLineRow[]

      const [locationResult, userResult] = await Promise.all([
        invoice.location_id
          ? supabase.from('SUP_Locations').select('location_code, location_name').eq('id', invoice.location_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        invoice.created_by
          ? supabase.from('SUP_User_Profiles').select('full_name, email').eq('user_id', invoice.created_by).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])

      if (locationResult.error) {
        throw locationResult.error
      }

      if (userResult.error) {
        throw userResult.error
      }

      const nextDocument: PrintableInvoiceDocument = {
        invoiceId: invoice.id,
        invoiceNumber: String(invoice.invoice_number ?? invoice.id),
        externalPatientId: invoice.external_patient_id ?? invoice.visit_id,
        status: invoice.status,
        createdAt: invoice.created_at,
        postedAt: invoice.posted_at,
        locationCode: locationResult.data?.location_code ?? null,
        locationName: locationResult.data?.location_name ?? null,
        cashierName: userResult.data?.full_name ?? userResult.data?.email ?? null,
        subtotalAmount: Number(invoice.subtotal_amount ?? 0),
        discountAmount: Number(invoice.discount_amount ?? 0),
        taxAmount: Number(invoice.tax_amount ?? 0),
        totalAmount: Number(invoice.total_amount ?? 0),
        notes: invoice.notes,
        branding,
        lines: lines.map((line) => ({
          id: line.id,
          itemCode: line.item_code_snapshot ?? 'ITEM',
          itemName: line.item_name_snapshot ?? 'Unknown item',
          quantity: Number(line.quantity ?? 0),
          unitPrice: Number(line.unit_price ?? 0),
          discountAmount: Number(line.discount_amount ?? 0),
          taxAmount: Number(line.tax_amount ?? 0),
          totalPrice: Number(line.line_total ?? 0),
          usageInstructions: line.usage_instructions,
        })),
      }

      setVariant(nextVariant)
      setDocument(nextDocument)
      setQueuedPrint(true)

      return await new Promise<void>((resolve, reject) => {
        pendingPrintPromiseRef.current = { resolve, reject }
      })
    } catch (error) {
      pendingPrintPromiseRef.current = null
      setQueuedPrint(false)
      setIsPreparing(false)
      throw error
    }
  }

  const printTemplateNode = useMemo(
    () => (
      <div aria-hidden="true" style={{ position: 'absolute', left: '-100000px', top: 0 }}>
        <div ref={printRef}>
          <InvoicePrintTemplate document={document} variant={variant} />
        </div>
      </div>
    ),
    [document, variant],
  )

  return {
    isPreparing,
    printInvoice,
    printTemplateNode,
  }
}