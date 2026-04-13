import {
  PharmacyLabel,
  type PharmacyLabelDocument,
  type PharmacyLabelLine,
} from '@/components/print/PharmacyLabel'

export type DrugLabelLine = PharmacyLabelLine

export type DrugLabelDocument = PharmacyLabelDocument

export function DrugLabelTemplate({ document }: { document: DrugLabelDocument | null }) {
  return <PharmacyLabel document={document} />
}