import { Printer } from 'lucide-react'
import { useId, useRef } from 'react'
import Barcode from 'react-barcode'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

type BarcodeLabelDialogProps = {
  triggerLabel?: string
  title: string
  barcodeValue: string
  primaryLine: string
  secondaryLine?: string | null
}

export function BarcodeLabelDialog({
  triggerLabel = 'Print Barcode',
  title,
  barcodeValue,
  primaryLine,
  secondaryLine,
}: BarcodeLabelDialogProps) {
  const labelId = useId()
  const labelRef = useRef<HTMLDivElement | null>(null)

  function handlePrint() {
    if (!labelRef.current) {
      return
    }

    const printWindow = window.open('', '_blank', 'width=420,height=320')

    if (!printWindow) {
      return
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>${title}</title>
          <style>
            @page { size: 50mm 30mm; margin: 0; }
            body {
              margin: 0;
              font-family: 'Noto Sans Lao', system-ui, sans-serif;
              background: #ffffff;
            }
            .label {
              width: 50mm;
              height: 30mm;
              box-sizing: border-box;
              padding: 2.5mm;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              color: #0f172a;
            }
            .line-1 {
              font-size: 9px;
              font-weight: 700;
              line-height: 1.2;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .line-2 {
              font-size: 8px;
              color: #475569;
              line-height: 1.2;
            }
            .barcode-wrap {
              display: flex;
              justify-content: center;
              align-items: center;
            }
            svg {
              max-width: 100%;
              height: auto;
            }
            .code {
              margin-top: 1mm;
              text-align: center;
              font-size: 8px;
              font-weight: 700;
              letter-spacing: 0.04em;
            }
          </style>
        </head>
        <body>
          ${labelRef.current.innerHTML}
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
        >
          <Printer className="h-3 w-3" />
          {triggerLabel}
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-md rounded-xl p-5 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold">{title}</DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Thermal label preview sized for 50mm x 30mm printing.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div ref={labelRef} id={labelId}>
            <div className="label">
              <div>
                <div className="line-1">{primaryLine}</div>
                {secondaryLine ? <div className="line-2">{secondaryLine}</div> : null}
              </div>

              <div>
                <div className="barcode-wrap">
                  <Barcode
                    value={barcodeValue}
                    format="CODE128"
                    width={1.1}
                    height={28}
                    margin={0}
                    displayValue={false}
                    background="#ffffff"
                    lineColor="#0f172a"
                  />
                </div>
                <div className="code">{barcodeValue}</div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <button type="button" onClick={handlePrint} className="btn-primary">
            <Printer className="h-3.5 w-3.5" />
            Print Label
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}