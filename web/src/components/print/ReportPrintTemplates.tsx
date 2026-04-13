import type { HospitalBrandingSettings } from '@/lib/system-settings'

type InventoryStockReportRow = {
  itemCode: string
  itemName: string
  uom: string
  stockOnHand: number
  totalValue: number
}

type ExecutiveTrendPoint = {
  period: string
  revenue: number
  expense: number
}

type ExecutiveCategoryPoint = {
  name: string
  value: number
  color: string
}

type ExecutiveExpiringItem = {
  itemCode: string
  itemName: string
  daysUntilExpiry: number
  valueAtRisk: number
}

export type InventoryStockReportDocument = {
  branding: HospitalBrandingSettings
  generatedAt: string
  rows: InventoryStockReportRow[]
  totalInventoryValue: number
}

export type ExecutiveSummaryDocument = {
  branding: HospitalBrandingSettings
  generatedAt: string
  rangeLabel: string
  totalInventoryValue: number
  spendInRange: number
  revenueInRange: number
  expiryRiskValue: number
  revenueVsExpense: ExecutiveTrendPoint[]
  inventoryByCategory: ExecutiveCategoryPoint[]
  topExpiringItems: ExecutiveExpiringItem[]
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function InventoryStockReportTemplate({ document }: { document: InventoryStockReportDocument | null }) {
  if (!document) {
    return <div />
  }

  return (
    <div className="inventory-stock-report bg-white text-slate-900">
      <style>
        {`
          @page { size: A4 landscape; margin: 10mm; }
          @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
          .inventory-stock-report { font-family: 'Segoe UI', 'Noto Sans Lao', sans-serif; font-size: 13px; color: #0f172a; }
          .inventory-stock-report * { box-sizing: border-box; }
          .inventory-stock-report .header { border: 1px solid #bfdbfe; background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%); padding: 16px 18px; border-radius: 16px; }
          .inventory-stock-report .row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
          .inventory-stock-report .eyebrow { font-size: 11px; font-weight: 700; color: #2563eb; text-transform: uppercase; letter-spacing: 0.08em; }
          .inventory-stock-report h1 { margin: 6px 0 4px; font-size: 24px; }
          .inventory-stock-report .muted { color: #475569; }
          .inventory-stock-report .pill { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 12px; padding: 10px 12px; min-width: 200px; }
          .inventory-stock-report .pill-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #2563eb; }
          .inventory-stock-report .pill-value { margin-top: 4px; font-size: 18px; font-weight: 700; }
          .inventory-stock-report table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          .inventory-stock-report thead { display: table-header-group; }
          .inventory-stock-report tr { break-inside: avoid; page-break-inside: avoid; }
          .inventory-stock-report th, .inventory-stock-report td { border: 1px solid #cbd5e1; padding: 8px 10px; }
          .inventory-stock-report th { background: #eff6ff; color: #1d4ed8; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; text-align: left; }
          .inventory-stock-report tbody tr:nth-child(even) td { background: #f8fafc; }
          .inventory-stock-report .text-right { text-align: right; }
          .inventory-stock-report .footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 14px; color: #64748b; font-size: 11px; }
        `}
      </style>

      <section className="header">
        <div className="row">
          <div>
            <div className="eyebrow">Inventory Reporting</div>
            <h1>{document.branding.hospitalName}</h1>
            <p className="muted">{document.branding.hospitalAddress || 'Hospital address not configured in System Settings.'}</p>
          </div>
          <div className="pill">
            <div className="pill-label">Total Inventory Value</div>
            <div className="pill-value">{formatCurrency(document.totalInventoryValue)}</div>
            <div className="muted">Generated {formatDateTime(document.generatedAt)}</div>
          </div>
        </div>
      </section>

      <table>
        <thead>
          <tr>
            <th style={{ width: '12%' }}>Code</th>
            <th>Item Name</th>
            <th style={{ width: '10%' }}>UOM</th>
            <th style={{ width: '14%' }}>Current Stock-on-hand</th>
            <th style={{ width: '16%' }}>Total Value</th>
          </tr>
        </thead>
        <tbody>
          {document.rows.map((row) => (
            <tr key={`${row.itemCode}-${row.itemName}`}>
              <td>{row.itemCode}</td>
              <td>{row.itemName}</td>
              <td>{row.uom}</td>
              <td className="text-right">{row.stockOnHand.toFixed(3)}</td>
              <td className="text-right">{formatCurrency(row.totalValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="footer">
        <span>{document.rows.length} line items included in the current stock valuation report.</span>
        <span>Prepared by ERP Reporting Engine</span>
      </div>
    </div>
  )
}

export function ExecutiveSummaryTemplate({ document }: { document: ExecutiveSummaryDocument | null }) {
  if (!document) {
    return <div />
  }

  const maxTrendValue = Math.max(1, ...document.revenueVsExpense.flatMap((point) => [point.revenue, point.expense]))
  const maxCategoryValue = Math.max(1, ...document.inventoryByCategory.map((point) => point.value))

  return (
    <div className="executive-summary-report bg-white text-slate-900">
      <style>
        {`
          @page { size: A4 portrait; margin: 10mm; }
          @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
          .executive-summary-report { font-family: 'Segoe UI', 'Noto Sans Lao', sans-serif; font-size: 12px; color: #0f172a; }
          .executive-summary-report * { box-sizing: border-box; }
          .executive-summary-report .page { display: flex; flex-direction: column; gap: 12px; }
          .executive-summary-report .header { border: 1px solid #bfdbfe; background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%); border-radius: 16px; padding: 16px 18px; }
          .executive-summary-report .header-row { display: flex; justify-content: space-between; gap: 16px; }
          .executive-summary-report .eyebrow { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #2563eb; }
          .executive-summary-report h1 { margin: 5px 0 4px; font-size: 24px; }
          .executive-summary-report .muted { color: #475569; }
          .executive-summary-report .range-pill { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 12px; padding: 10px 12px; min-width: 170px; }
          .executive-summary-report .range-pill strong { display: block; font-size: 18px; color: #1d4ed8; }
          .executive-summary-report .grid { display: grid; gap: 12px; }
          .executive-summary-report .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .executive-summary-report .two-col { grid-template-columns: 1.2fr 0.8fr; }
          .executive-summary-report .card { border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; break-inside: avoid; page-break-inside: avoid; }
          .executive-summary-report .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
          .executive-summary-report .value { margin-top: 6px; font-size: 20px; font-weight: 700; }
          .executive-summary-report .bars { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
          .executive-summary-report .bar-row { display: grid; grid-template-columns: 70px 1fr; gap: 10px; align-items: center; }
          .executive-summary-report .bar-track { height: 10px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
          .executive-summary-report .bar-fill { height: 100%; border-radius: 999px; }
          .executive-summary-report table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          .executive-summary-report th, .executive-summary-report td { border: 1px solid #cbd5e1; padding: 7px 8px; }
          .executive-summary-report th { background: #eff6ff; color: #1d4ed8; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; text-align: left; }
          .executive-summary-report .text-right { text-align: right; }
        `}
      </style>

      <div className="page">
        <section className="header">
          <div className="header-row">
            <div>
              <div className="eyebrow">Executive Analytics</div>
              <h1>{document.branding.hospitalName}</h1>
              <p className="muted">One-page operational summary for finance, inventory value, and expiry risk.</p>
            </div>
            <div className="range-pill">
              <div className="label">Active Range</div>
              <strong>{document.rangeLabel}</strong>
              <span className="muted">Generated {formatDateTime(document.generatedAt)}</span>
            </div>
          </div>
        </section>

        <section className="grid kpis">
          <div className="card"><div className="label">Inventory Value</div><div className="value">{formatCurrency(document.totalInventoryValue)}</div></div>
          <div className="card"><div className="label">Revenue in Range</div><div className="value">{formatCurrency(document.revenueInRange)}</div></div>
          <div className="card"><div className="label">Spend in Range</div><div className="value">{formatCurrency(document.spendInRange)}</div></div>
          <div className="card"><div className="label">Expiry Risk</div><div className="value">{formatCurrency(document.expiryRiskValue)}</div></div>
        </section>

        <section className="grid two-col">
          <div className="card">
            <div className="label">Revenue vs Expense Trend</div>
            <div className="bars">
              {document.revenueVsExpense.slice(0, 8).map((point) => (
                <div key={point.period} className="bar-row">
                  <span className="muted">{point.period}</span>
                  <div>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(point.revenue / maxTrendValue) * 100}%`, background: '#2563eb' }} /></div>
                    <div className="bar-track" style={{ marginTop: '4px' }}><div className="bar-fill" style={{ width: `${(point.expense / maxTrendValue) * 100}%`, background: '#0f172a' }} /></div></div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="label">Inventory Mix</div>
            <div className="bars">
              {document.inventoryByCategory.slice(0, 6).map((point) => (
                <div key={point.name} className="bar-row">
                  <span className="muted">{point.name}</span>
                  <div>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(point.value / maxCategoryValue) * 100}%`, background: point.color }} /></div>
                    <div className="muted" style={{ marginTop: '4px' }}>{formatCurrency(point.value)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="label">Top Expiring Items</div>
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Code</th>
                <th>Days Left</th>
                <th className="text-right">Value at Risk</th>
              </tr>
            </thead>
            <tbody>
              {document.topExpiringItems.map((item) => (
                <tr key={`${item.itemCode}-${item.itemName}`}>
                  <td>{item.itemName}</td>
                  <td>{item.itemCode}</td>
                  <td>{item.daysUntilExpiry}</td>
                  <td className="text-right">{formatCurrency(item.valueAtRisk)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}