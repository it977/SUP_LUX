import { AlertCircle, Building2, LoaderCircle, Save, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  loadHospitalBrandingSettings,
  saveHospitalBrandingSettings,
  type HospitalBrandingSettings,
} from '@/lib/system-settings'

const EMPTY_BRANDING: HospitalBrandingSettings = {
  hospitalName: '',
  hospitalAddress: '',
  logoDataUrl: null,
}

export function SystemSettingsPage() {
  const [branding, setBranding] = useState<HospitalBrandingSettings>(EMPTY_BRANDING)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function loadSettings() {
      setIsLoading(true)
      setError(null)

      try {
        const data = await loadHospitalBrandingSettings()
        if (active) {
          setBranding(data)
        }
      } catch (caughtError) {
        if (active) {
          setError(caughtError instanceof Error ? caughtError.message : 'Failed to load system settings.')
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadSettings()

    return () => {
      active = false
    }
  }, [])

  async function handleLogoSelected(file: File | null) {
    if (!file) {
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      setBranding((current) => ({
        ...current,
        logoDataUrl: typeof reader.result === 'string' ? reader.result : current.logoDataUrl,
      }))
    }

    reader.readAsDataURL(file)
  }

  async function handleSave() {
    setIsSaving(true)

    try {
      const saved = await saveHospitalBrandingSettings(branding)
      setBranding(saved)
      toast.success('System settings updated', {
        description: 'Hospital branding is now available to invoices and print templates.',
      })
    } catch (caughtError) {
      toast.error('Unable to save settings', {
        description: caughtError instanceof Error ? caughtError.message : 'Save failed.',
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-base font-bold text-slate-900">System Settings</h1>
        <p className="mt-0.5 text-[11px] text-slate-500">
          Configure hospital branding used by printed invoices, receipts, and management reports.
        </p>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="erp-card px-4 py-4">
          {isLoading ? (
            <div className="flex min-h-40 items-center justify-center text-xs text-slate-500">
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              Loading system settings...
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  Hospital Name
                </label>
                <input
                  type="text"
                  value={branding.hospitalName}
                  onChange={(event) => setBranding((current) => ({ ...current, hospitalName: event.target.value }))}
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  placeholder="Clinical Admin Suite"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  Hospital Address
                </label>
                <textarea
                  value={branding.hospitalAddress}
                  onChange={(event) => setBranding((current) => ({ ...current, hospitalAddress: event.target.value }))}
                  className="min-h-28 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none transition focus:border-blue-400"
                  placeholder="Street, district, city, phone, and email"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  Hospital Logo
                </label>
                <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 text-xs font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-100">
                  <Upload className="h-3.5 w-3.5" />
                  Upload logo image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => { void handleLogoSelected(event.target.files?.[0] ?? null) }}
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBranding(EMPTY_BRANDING)}
                  className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Reset Form
                </button>
                <button
                  type="button"
                  onClick={() => { void handleSave() }}
                  disabled={isSaving}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
                >
                  {isSaving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {isSaving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="erp-card px-4 py-4">
          <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-blue-200 bg-white text-blue-700">
                {branding.logoDataUrl ? (
                  <img src={branding.logoDataUrl} alt="Hospital logo preview" className="h-full w-full object-contain" />
                ) : (
                  <Building2 className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-blue-600">Print Header Preview</p>
                <h2 className="mt-1 text-sm font-bold text-slate-900">{branding.hospitalName || 'Clinical Admin Suite'}</h2>
              </div>
            </div>
            <p className="mt-4 whitespace-pre-line text-[11px] leading-5 text-slate-600">
              {branding.hospitalAddress || 'Hospital address will appear here after configuration.'}
            </p>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-[11px] leading-5 text-slate-600">
            <p className="font-semibold text-slate-700">Used by the reporting engine</p>
            <p className="mt-2">
              These settings flow into A4 medical invoices, thermal receipts, and the upcoming executive and inventory print layouts.
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}