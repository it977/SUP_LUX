type PrintColumn = {
  header: string
  align?: 'left' | 'right' | 'center'
}

type PrintDocumentOptions = {
  title: string
  eyebrow: string
  subtitle: string
  meta: Array<{ label: string; value: string }>
  columns: PrintColumn[]
  rows: string[][]
  footer?: string
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function openTabularPrintDocument({
  title,
  eyebrow,
  subtitle,
  meta,
  columns,
  rows,
  footer,
}: PrintDocumentOptions) {
  const printWindow = window.open('', '_blank', 'width=1080,height=720')

  if (!printWindow) {
    return false
  }

  const metaMarkup = meta
    .map(({ label, value }) => `<div class="meta-item"><span class="meta-label">${escapeHtml(label)}</span><span class="meta-value">${escapeHtml(value)}</span></div>`)
    .join('')

  const headerMarkup = columns
    .map((column) => `<th class="${column.align === 'right' ? 'right' : column.align === 'center' ? 'center' : 'left'}">${escapeHtml(column.header)}</th>`)
    .join('')

  const bodyMarkup = rows
    .map(
      (row) => `<tr>${row
        .map((cell, index) => `<td class="${columns[index]?.align === 'right' ? 'right' : columns[index]?.align === 'center' ? 'center' : 'left'}">${escapeHtml(cell)}</td>`)
        .join('')}</tr>`,
    )
    .join('')

  printWindow.document.write(`
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body {
            margin: 0;
            font-family: 'Noto Sans Lao', system-ui, sans-serif;
            font-size: 13px;
            color: #0f172a;
            background: #ffffff;
          }
          .page {
            display: flex;
            flex-direction: column;
            gap: 16px;
          }
          .header {
            border: 1px solid #dbeafe;
            background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%);
            padding: 14px 16px;
          }
          .eyebrow {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #2563eb;
          }
          h1 {
            margin: 6px 0 4px;
            font-size: 22px;
            line-height: 1.2;
          }
          .subtitle {
            margin: 0;
            color: #475569;
            line-height: 1.5;
          }
          .meta {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px 18px;
            border: 1px solid #e2e8f0;
            padding: 12px 14px;
            background: #ffffff;
          }
          .meta-item {
            display: flex;
            flex-direction: column;
            gap: 2px;
          }
          .meta-label {
            font-size: 11px;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.06em;
          }
          .meta-value {
            font-size: 13px;
            color: #0f172a;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          th, td {
            border: 1px solid #cbd5e1;
            padding: 8px 10px;
            vertical-align: top;
            font-size: 13px;
          }
          th {
            background: #eff6ff;
            color: #1d4ed8;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
          }
          tbody tr:nth-child(even) td {
            background: #f8fafc;
          }
          .left { text-align: left; }
          .right { text-align: right; }
          .center { text-align: center; }
          .footer {
            border-top: 1px solid #dbeafe;
            padding-top: 12px;
            color: #64748b;
            font-size: 12px;
          }
        </style>
      </head>
      <body>
        <div class="page">
          <section class="header">
            <div class="eyebrow">${escapeHtml(eyebrow)}</div>
            <h1>${escapeHtml(title)}</h1>
            <p class="subtitle">${escapeHtml(subtitle)}</p>
          </section>
          <section class="meta">${metaMarkup}</section>
          <section>
            <table>
              <thead>
                <tr>${headerMarkup}</tr>
              </thead>
              <tbody>${bodyMarkup}</tbody>
            </table>
          </section>
          ${footer ? `<section class="footer">${escapeHtml(footer)}</section>` : ''}
        </div>
      </body>
    </html>
  `)
  printWindow.document.close()
  printWindow.focus()
  printWindow.print()
  return true
}