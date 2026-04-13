import { useEffect, useMemo, useRef, useState } from 'react'
import { useReactToPrint } from 'react-to-print'

import { DrugLabelTemplate, type DrugLabelDocument } from '@/components/print/DrugLabelTemplate'
import { loadHospitalBrandingSettings } from '@/lib/system-settings'
import { supabase } from '@/lib/supabase'

type InvoiceRow = {
  id: string
  external_patient_id: string | null
  patient_name: string | null
  created_at: string
  posted_at: string | null
}

type InvoiceItemRow = {
  id: string
  item_name_snapshot: string | null
  usage_instructions: string | null
}

type StockLedgerRow = {
  reference_id: string | null
  item_lot_id: string | null
}

type ItemLotRow = {
  id: string
  expiration_date: string | null
}

export function useDrugLabelPrint() {
  const printRef = useRef<HTMLDivElement>(null)
  const pendingPrintPromiseRef = useRef<{
    resolve: () => void
    reject: (reason?: unknown) => void
  } | null>(null)
  const [document, setDocument] = useState<DrugLabelDocument | null>(null)
  const [queuedPrint, setQueuedPrint] = useState(false)
  const [isPreparing, setIsPreparing] = useState(false)

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: 'Drug-Labels',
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

  async function printDrugLabels(invoiceId: string) {
    if (pendingPrintPromiseRef.current) {
      throw new Error('Another drug label print job is already in progress.')
    }

    setIsPreparing(true)

    try {
      const [branding, invoiceResult, invoiceItemsResult, stockLedgerResult] = await Promise.all([
        loadHospitalBrandingSettings(),
        supabase
          .from('SUP_Invoices')
          .select('id, external_patient_id, patient_name, created_at, posted_at')
          .eq('id', invoiceId)
          .maybeSingle(),
        supabase
          .from('SUP_Invoice_Items')
          .select('id, item_name_snapshot, usage_instructions')
          .eq('invoice_id', invoiceId)
          .order('id', { ascending: true }),
        supabase
          .from('SUP_Stock_Ledger')
          .select('reference_id, item_lot_id')
          .eq('invoice_id', invoiceId)
          .eq('reference_type', 'INVOICE_ITEM'),
      ])

      if (invoiceResult.error) throw invoiceResult.error
      if (invoiceItemsResult.error) throw invoiceItemsResult.error
      if (stockLedgerResult.error) throw stockLedgerResult.error
      if (!invoiceResult.data) throw new Error('Invoice not found.')

      const stockLedgerRows = (stockLedgerResult.data ?? []) as StockLedgerRow[]
      const lotIds = [...new Set(stockLedgerRows.map((row) => row.item_lot_id).filter(Boolean))] as string[]

      const lotsResult = lotIds.length > 0
        ? await supabase
          .from('SUP_Item_Lots')
          .select('id, expiration_date')
          .in('id', lotIds)
        : { data: [], error: null }

      if (lotsResult.error) throw lotsResult.error

      const lotLookup = Object.fromEntries(((lotsResult.data ?? []) as ItemLotRow[]).map((lot) => [lot.id, lot]))
      const earliestExpiryByInvoiceItem = stockLedgerRows.reduce<Record<string, string | null>>((accumulator, row) => {
        if (!row.reference_id || !row.item_lot_id) {
          return accumulator
        }

        const expirationDate = lotLookup[row.item_lot_id]?.expiration_date ?? null
        const currentValue = accumulator[row.reference_id]

        if (!currentValue) {
          accumulator[row.reference_id] = expirationDate
          return accumulator
        }

        if (expirationDate && new Date(expirationDate) < new Date(currentValue)) {
          accumulator[row.reference_id] = expirationDate
        }

        return accumulator
      }, {})

      const invoice = invoiceResult.data as InvoiceRow
      const invoiceItems = (invoiceItemsResult.data ?? []) as InvoiceItemRow[]

      setDocument({
        branding,
        labels: invoiceItems.map((item) => ({
          invoiceItemId: item.id,
          drugName: item.item_name_snapshot ?? 'Unknown drug',
          externalPatientId: invoice.external_patient_id,
          patientName: invoice.patient_name,
          usageInstructions: item.usage_instructions,
          dispenseDate: invoice.posted_at ?? invoice.created_at,
          expirationDate: earliestExpiryByInvoiceItem[item.id] ?? null,
        })),
      })
      setQueuedPrint(true)

      await new Promise<void>((resolve, reject) => {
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
          <DrugLabelTemplate document={document} />
        </div>
      </div>
    ),
    [document],
  )

  return {
    isPreparing,
    printDrugLabels,
    printTemplateNode,
  }
}