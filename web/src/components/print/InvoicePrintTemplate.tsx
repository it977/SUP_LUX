import type { HospitalBrandingSettings } from '@/lib/system-settings'

export type PrintableInvoiceLine = {
  id: string
  itemCode: string
  itemName: string
  quantity: number
  unitPrice: number
  discountAmount: number
  taxAmount: number
  totalPrice: number
  usageInstructions: string | null
}

export type PrintableInvoiceDocument = {
  invoiceId: string
  invoiceNumber: string
  externalPatientId: string | null
  status: string
  createdAt: string
  postedAt: string | null
  locationName: string | null
  locationCode: string | null
  cashierName: string | null
  subtotalAmount: number
  discountAmount: number
  taxAmount: number
  totalAmount: number
  notes: string | null
  lines: PrintableInvoiceLine[]
  branding: HospitalBrandingSettings
}

export type InvoicePrintVariant = 'A4' | 'THERMAL_80MM'

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatDateTime(value: string | null) {
  if (!value) {
    return '—'
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function InvoicePrintTemplate({
  document,
  variant,
}: {
  document: PrintableInvoiceDocument | null
  variant: InvoicePrintVariant
}) {
  if (!document) {
    return <div />
  }

  if (variant === 'THERMAL_80MM') {
    return <ThermalReceiptTemplate document={document} />
  }

  return <A4InvoiceTemplate document={document} />
}

function A4InvoiceTemplate({ document }: { document: PrintableInvoiceDocument }) {
  const hospitalName = document.branding.hospitalName || 'Clinical Admin Suite'
  const patientReference = document.externalPatientId ? document.externalPatientId : 'Walk-in / Counter Patient'

  return (
    <div className="invoice-print-a4 bg-white text-slate-900">
      <style>
        {`
          @page { size: A4 portrait; margin: 12mm; }
          @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
          .invoice-print-a4 {
            font-family: 'Segoe UI', 'Noto Sans Lao', sans-serif;
            font-size: 13px;
            color: #0f172a;
          }
          .invoice-print-a4 * { box-sizing: border-box; }
          .invoice-print-a4 .page { display: flex; flex-direction: column; gap: 16px; }
          .invoice-print-a4 .header {
            border: 1px solid #bfdbfe;
            background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%);
            padding: 18px 20px;
            page-break-inside: avoid;
          }
          .invoice-print-a4 .header-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
          .invoice-print-a4 .brand { display: flex; align-items: flex-start; gap: 14px; }
          .invoice-print-a4 .logo {
            width: 64px;
            height: 64px;
            border: 1px solid #93c5fd;
            border-radius: 14px;
            background: #dbeafe;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            color: #1d4ed8;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .invoice-print-a4 .logo img { width: 100%; height: 100%; object-fit: contain; background: #ffffff; }
          .invoice-print-a4 .eyebrow {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #2563eb;
          }
          .invoice-print-a4 h1 { margin: 5px 0 4px; font-size: 28px; line-height: 1.1; }
          .invoice-print-a4 .muted { color: #475569; line-height: 1.5; }
          .invoice-print-a4 .invoice-pill {
            border: 1px solid #bfdbfe;
            background: #eff6ff;
            padding: 10px 12px;
            border-radius: 12px;
            min-width: 180px;
          }
          .invoice-print-a4 .invoice-pill-label {
            font-size: 10px;
            font-weight: 700;
            color: #2563eb;
            text-transform: uppercase;
            letter-spacing: 0.08em;
          }
          .invoice-print-a4 .invoice-pill-value { margin-top: 4px; font-size: 18px; font-weight: 700; }
          .invoice-print-a4 .meta-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 14px;
          }
          .invoice-print-a4 .meta-card {
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            padding: 14px 16px;
            background: #ffffff;
            page-break-inside: avoid;
          }
          .invoice-print-a4 .section-title {
            margin: 0 0 10px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #475569;
          }
          .invoice-print-a4 .meta-list {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px 18px;
          }
          .invoice-print-a4 .meta-item { display: flex; flex-direction: column; gap: 3px; }
          .invoice-print-a4 .meta-label {
            font-size: 10px;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.06em;
          }
          .invoice-print-a4 .meta-value { font-size: 13px; color: #0f172a; }
          .invoice-print-a4 table { width: 100%; border-collapse: collapse; }
          .invoice-print-a4 thead { display: table-header-group; }
          .invoice-print-a4 tr { break-inside: avoid; page-break-inside: avoid; }
          .invoice-print-a4 th,
          .invoice-print-a4 td {
            border: 1px solid #cbd5e1;
            padding: 9px 10px;
            vertical-align: top;
          }
          .invoice-print-a4 th {
            background: #eff6ff;
            color: #1d4ed8;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            text-align: left;
          }
          .invoice-print-a4 tbody tr:nth-child(even) td { background: #f8fafc; }
          .invoice-print-a4 .text-right { text-align: right; }
          .invoice-print-a4 .totals {
            margin-left: auto;
            width: 320px;
            border: 1px solid #cbd5e1;
            border-radius: 14px;
            overflow: hidden;
            page-break-inside: avoid;
          }
          .invoice-print-a4 .totals-row {
            display: flex;
            justify-content: space-between;
            gap: 12px;
            padding: 10px 14px;
            border-top: 1px solid #e2e8f0;
          }
          .invoice-print-a4 .totals-row:first-child { border-top: 0; }
          .invoice-print-a4 .totals-row.total {
            background: #eff6ff;
            color: #1d4ed8;
            font-weight: 700;
          }
          .invoice-print-a4 .signatures {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 18px;
          }
          .invoice-print-a4 .signature-box {
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            padding: 14px 16px;
            min-height: 110px;
            page-break-inside: avoid;
          }
          .invoice-print-a4 .signature-line {
            margin-top: 42px;
            border-top: 1px solid #94a3b8;
            padding-top: 8px;
            font-size: 11px;
            color: #475569;
          }
        `}
      </style>

      <div className="page">
        <section className="header">
          <div className="header-row">
            <div className="brand">
              <div className="logo">
                {document.branding.logoDataUrl ? <img src={document.branding.logoDataUrl} alt="Hospital logo" /> : 'Logo'}
              </div>
              <div>
                <p className="eyebrow">Medical Billing Document</p>
                <h1>{hospitalName}</h1>
                <p className="muted">
                  {document.branding.hospitalAddress || 'Hospital address not configured in System Settings.'}
                </p>
              </div>
            </div>

            <div className="invoice-pill">
              <div className="invoice-pill-label">Invoice Number</div>
              <div className="invoice-pill-value">#{document.invoiceNumber}</div>
              <div className="muted">Issued {formatDateTime(document.postedAt ?? document.createdAt)}</div>
            </div>
          </div>
        </section>

        <section className="meta-grid">
          <div className="meta-card">
            <h2 className="section-title">Patient Information</h2>
            <div className="meta-list">
              <div className="meta-item">
                <span className="meta-label">External Patient ID / HN</span>
                <span className="meta-value">{patientReference}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Invoice Status</span>
                <span className="meta-value">{document.status}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Location</span>
                <span className="meta-value">{document.locationName ?? document.locationCode ?? '—'}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Cashier / Clerk</span>
                <span className="meta-value">{document.cashierName ?? '—'}</span>
              </div>
            </div>
          </div>

          <div className="meta-card">
            <h2 className="section-title">Billing Metadata</h2>
            <div className="meta-list">
              <div className="meta-item">
                <span className="meta-label">Created At</span>
                <span className="meta-value">{formatDateTime(document.createdAt)}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Posted At</span>
                <span className="meta-value">{formatDateTime(document.postedAt)}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Line Items</span>
                <span className="meta-value">{document.lines.length}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Notes</span>
                <span className="meta-value">{document.notes?.trim() || '—'}</span>
              </div>
            </div>
          </div>
        </section>

        <section>
          <table>
            <thead>
              <tr>
                <th style={{ width: '12%' }}>Code</th>
                <th>Item / Service</th>
                <th style={{ width: '8%' }}>Qty</th>
                <th style={{ width: '14%' }}>Unit Price</th>
                <th style={{ width: '12%' }}>Tax</th>
                <th style={{ width: '16%' }}>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {document.lines.map((line) => (
                <tr key={line.id}>
                  <td>{line.itemCode}</td>
                  <td>
                    <div>{line.itemName}</div>
                    <div className="muted" style={{ fontSize: '11px' }}>
                      {line.usageInstructions?.trim() || 'Usage instructions not provided'}
                    </div>
                  </td>
                  <td className="text-right">{line.quantity}</td>
                  <td className="text-right">{formatCurrency(line.unitPrice)}</td>
                  <td className="text-right">{formatCurrency(line.taxAmount)}</td>
                  <td className="text-right">{formatCurrency(line.totalPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="totals">
          <div className="totals-row">
            <span>Subtotal</span>
            <strong>{formatCurrency(document.subtotalAmount)}</strong>
          </div>
          <div className="totals-row">
            <span>Discount</span>
            <strong>{formatCurrency(document.discountAmount)}</strong>
          </div>
          <div className="totals-row">
            <span>Tax</span>
            <strong>{formatCurrency(document.taxAmount)}</strong>
          </div>
          <div className="totals-row total">
            <span>Total Due</span>
            <strong>{formatCurrency(document.totalAmount)}</strong>
          </div>
        </section>

        <section className="signatures">
          <div className="signature-box">
            <p className="section-title">Patient / Relative</p>
            <p className="muted">Confirm receipt of medicines, supplies, and billed services.</p>
            <div className="signature-line">Signature & Date</div>
          </div>
          <div className="signature-box">
            <p className="section-title">Billing Officer</p>
            <p className="muted">Authorized cashier or ward billing officer validation.</p>
            <div className="signature-line">Signature & Stamp</div>
          </div>
        </section>
      </div>
    </div>
  )
}

function ThermalReceiptTemplate({ document }: { document: PrintableInvoiceDocument }) {
  const hospitalName = document.branding.hospitalName || 'Clinical Admin Suite'

  return (
    <div className="invoice-print-receipt bg-white text-slate-900">
      <style>
        {`
          @page { size: 80mm auto; margin: 4mm; }
          @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
          .invoice-print-receipt {
            width: 72mm;
            font-family: 'Segoe UI', 'Noto Sans Lao', sans-serif;
            font-size: 11px;
            color: #0f172a;
          }
          .invoice-print-receipt * { box-sizing: border-box; }
          .invoice-print-receipt .center { text-align: center; }
          .invoice-print-receipt .logo {
            width: 42px;
            height: 42px;
            border: 1px solid #93c5fd;
            border-radius: 10px;
            overflow: hidden;
            background: #eff6ff;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 0 auto 8px;
            color: #2563eb;
            font-size: 9px;
            font-weight: 700;
          }
          .invoice-print-receipt .logo img { width: 100%; height: 100%; object-fit: contain; background: #ffffff; }
          .invoice-print-receipt h1 { margin: 0; font-size: 16px; line-height: 1.2; }
          .invoice-print-receipt p { margin: 0; }
          .invoice-print-receipt .muted { color: #475569; }
          .invoice-print-receipt .divider { border-top: 1px dashed #94a3b8; margin: 9px 0; }
          .invoice-print-receipt .row {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            margin-top: 4px;
          }
          .invoice-print-receipt .line-item { padding: 6px 0; border-bottom: 1px dashed #cbd5e1; }
          .invoice-print-receipt .line-name { font-weight: 600; }
          .invoice-print-receipt .totals { margin-top: 8px; }
          .invoice-print-receipt .total-row { display: flex; justify-content: space-between; gap: 10px; margin-top: 4px; }
          .invoice-print-receipt .grand { font-size: 13px; font-weight: 700; color: #1d4ed8; }
        `}
      </style>

      <div className="center">
        <div className="logo">
          {document.branding.logoDataUrl ? <img src={document.branding.logoDataUrl} alt="Hospital logo" /> : 'Logo'}
        </div>
        <h1>{hospitalName}</h1>
        <p className="muted">{document.branding.hospitalAddress || 'Address not configured'}</p>
        <div className="divider" />
        <p><strong>Receipt #{document.invoiceNumber}</strong></p>
        <p className="muted">{formatDateTime(document.postedAt ?? document.createdAt)}</p>
        <p className="muted">{document.externalPatientId ? `HN ${document.externalPatientId}` : 'Walk-in / Counter Sale'}</p>
      </div>

      <div className="divider" />
      {document.lines.map((line) => (
        <div key={line.id} className="line-item">
          <div className="line-name">{line.itemName}</div>
          <div className="row muted">
            <span>{line.quantity} x {formatCurrency(line.unitPrice)}</span>
            <span>{formatCurrency(line.totalPrice)}</span>
          </div>
          {line.usageInstructions?.trim() ? (
            <p className="muted" style={{ marginTop: '4px' }}>{line.usageInstructions}</p>
          ) : null}
        </div>
      ))}

      <div className="totals">
        <div className="total-row"><span>Subtotal</span><strong>{formatCurrency(document.subtotalAmount)}</strong></div>
        <div className="total-row"><span>Tax</span><strong>{formatCurrency(document.taxAmount)}</strong></div>
        <div className="total-row grand"><span>Total</span><strong>{formatCurrency(document.totalAmount)}</strong></div>
      </div>

      <div className="divider" />
      <div className="center muted">
        <p>Cashier: {document.cashierName ?? '—'}</p>
        <p>Thank you for choosing our hospital.</p>
      </div>
    </div>
  )
}