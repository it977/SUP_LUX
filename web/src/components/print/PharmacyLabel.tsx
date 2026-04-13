import type { HospitalBrandingSettings } from '@/lib/system-settings'

export type PharmacyLabelLine = {
  invoiceItemId: string
  drugName: string
  externalPatientId: string | null
  patientName: string | null
  usageInstructions: string | null
  dispenseDate: string
  expirationDate: string | null
}

export type PharmacyLabelDocument = {
  branding: HospitalBrandingSettings
  labels: PharmacyLabelLine[]
}

export type PharmacyLabelSize = '80x50' | '50x30'

function formatDate(value: string | null) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value))
}

function fallbackInstructions(value: string | null) {
  if (value?.trim()) {
    return value.trim()
  }

  return 'ໃຊ້ຕາມຄໍາແນະນໍາຂອງຜູ້ຈ່າຍຢາ'
}

export function PharmacyLabel({
  document,
  size = '80x50',
}: {
  document: PharmacyLabelDocument | null
  size?: PharmacyLabelSize
}) {
  if (!document) {
    return <div />
  }

  const hospitalName = document.branding.hospitalName || 'Clinical Admin Suite'
  const pageSize = size === '50x30' ? '50mm 30mm' : '80mm 50mm'

  return (
    <div className="pharmacy-label-sheet bg-white text-slate-900" data-size={size}>
      <style>
        {`
          @page { size: ${pageSize}; margin: 0; }
          @media print {
            html, body {
              margin: 0;
              padding: 0;
              background: #ffffff;
            }
            body {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
          .pharmacy-label-sheet {
            font-family: 'Noto Sans Lao', 'Phetsarath OT', 'Lao UI', 'Segoe UI', sans-serif;
            color: #0f172a;
          }
          .pharmacy-label-sheet * {
            box-sizing: border-box;
          }
          .pharmacy-label-sheet[data-size='80x50'] {
            --label-width: 80mm;
            --label-height: 50mm;
            --pad-x: 3.2mm;
            --pad-y: 2.8mm;
            --logo-size: 8.5mm;
            --header-gap: 2.5mm;
            --eyebrow-size: 8px;
            --hospital-size: 12px;
            --patient-label-size: 8px;
            --patient-value-size: 10.5px;
            --drug-size: 16px;
            --usage-size: 13.5px;
            --footer-label-size: 8px;
            --footer-value-size: 10px;
            --usage-min-height: 15mm;
          }
          .pharmacy-label-sheet[data-size='50x30'] {
            --label-width: 50mm;
            --label-height: 30mm;
            --pad-x: 2.2mm;
            --pad-y: 1.8mm;
            --logo-size: 6.2mm;
            --header-gap: 1.6mm;
            --eyebrow-size: 6px;
            --hospital-size: 8.5px;
            --patient-label-size: 6px;
            --patient-value-size: 7.5px;
            --drug-size: 11px;
            --usage-size: 9px;
            --footer-label-size: 6px;
            --footer-value-size: 7px;
            --usage-min-height: 8mm;
          }
          .pharmacy-label-sheet .label {
            width: var(--label-width);
            min-height: var(--label-height);
            padding: var(--pad-y) var(--pad-x);
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            gap: 2mm;
            border: 0.25mm solid #cbd5e1;
            background:
              linear-gradient(180deg, #eff6ff 0 11mm, #ffffff 11mm 100%);
            page-break-after: always;
            break-after: page;
            overflow: hidden;
          }
          .pharmacy-label-sheet .label:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .pharmacy-label-sheet .header {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
            gap: var(--header-gap);
            align-items: start;
          }
          .pharmacy-label-sheet .logo {
            width: var(--logo-size);
            height: var(--logo-size);
            border: 0.25mm solid #93c5fd;
            border-radius: 2.2mm;
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            font-size: calc(var(--hospital-size) - 2px);
            font-weight: 700;
            color: #1d4ed8;
            text-transform: uppercase;
          }
          .pharmacy-label-sheet .logo img {
            width: 100%;
            height: 100%;
            object-fit: contain;
            background: #ffffff;
          }
          .pharmacy-label-sheet .header-copy {
            min-width: 0;
          }
          .pharmacy-label-sheet .eyebrow {
            font-size: var(--eyebrow-size);
            line-height: 1.1;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #2563eb;
          }
          .pharmacy-label-sheet .hospital {
            margin-top: 0.6mm;
            font-size: var(--hospital-size);
            line-height: 1.15;
            font-weight: 800;
            color: #0f172a;
            word-break: break-word;
          }
          .pharmacy-label-sheet .patient-grid {
            display: grid;
            grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
            gap: 1.6mm;
          }
          .pharmacy-label-sheet .patient-card {
            border: 0.25mm solid #dbeafe;
            background: rgba(255, 255, 255, 0.92);
            border-radius: 2mm;
            padding: 1.4mm 1.6mm;
            min-width: 0;
          }
          .pharmacy-label-sheet .field-label {
            font-size: var(--patient-label-size);
            line-height: 1.1;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #475569;
          }
          .pharmacy-label-sheet .field-value {
            margin-top: 0.5mm;
            font-size: var(--patient-value-size);
            line-height: 1.2;
            font-weight: 700;
            color: #0f172a;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .pharmacy-label-sheet .drug-name {
            font-size: var(--drug-size);
            line-height: 1.15;
            font-weight: 800;
            color: #0f172a;
            word-break: break-word;
          }
          .pharmacy-label-sheet .instructions {
            border: 0.25mm solid #bfdbfe;
            border-radius: 2.4mm;
            background: #eff6ff;
            padding: 1.8mm 2mm;
            min-height: var(--usage-min-height);
          }
          .pharmacy-label-sheet .instructions-label {
            font-size: var(--patient-label-size);
            line-height: 1.1;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #2563eb;
          }
          .pharmacy-label-sheet .instructions-value {
            margin-top: 0.7mm;
            font-size: var(--usage-size);
            line-height: 1.3;
            font-weight: 700;
            color: #0f172a;
            word-break: break-word;
            overflow-wrap: anywhere;
          }
          .pharmacy-label-sheet .footer {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 1.6mm;
          }
          .pharmacy-label-sheet .footer-card {
            border-top: 0.25mm solid #cbd5e1;
            padding-top: 1.2mm;
            min-width: 0;
          }
          .pharmacy-label-sheet .footer-label {
            font-size: var(--footer-label-size);
            line-height: 1.1;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #64748b;
          }
          .pharmacy-label-sheet .footer-value {
            margin-top: 0.5mm;
            font-size: var(--footer-value-size);
            line-height: 1.2;
            font-weight: 700;
            color: #0f172a;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
        `}
      </style>

      {document.labels.map((label) => (
        <section key={label.invoiceItemId} className="label">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.8mm' }}>
            <header className="header">
              <div className="logo">
                {document.branding.logoDataUrl ? (
                  <img src={document.branding.logoDataUrl} alt={hospitalName} />
                ) : (
                  <span>Rx</span>
                )}
              </div>

              <div className="header-copy">
                <div className="eyebrow">Pharmacy Label</div>
                <div className="hospital">{hospitalName}</div>
              </div>
            </header>

            <div className="patient-grid">
              <div className="patient-card">
                <div className="field-label">HN</div>
                <div className="field-value">{label.externalPatientId?.trim() || '—'}</div>
              </div>

              <div className="patient-card">
                <div className="field-label">Name</div>
                <div className="field-value">{label.patientName?.trim() || '—'}</div>
              </div>
            </div>

            <div className="drug-name">{label.drugName}</div>

            <div className="instructions">
              <div className="instructions-label">Instructions</div>
              <div className="instructions-value">{fallbackInstructions(label.usageInstructions)}</div>
            </div>
          </div>

          <footer className="footer">
            <div className="footer-card">
              <div className="footer-label">Dispensed</div>
              <div className="footer-value">{formatDate(label.dispenseDate)}</div>
            </div>

            <div className="footer-card">
              <div className="footer-label">EXP</div>
              <div className="footer-value">{formatDate(label.expirationDate)}</div>
            </div>
          </footer>
        </section>
      ))}
    </div>
  )
}