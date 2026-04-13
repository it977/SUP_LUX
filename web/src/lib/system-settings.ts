import { supabase } from '@/lib/supabase'

export const HOSPITAL_BRANDING_KEY = 'hospital_branding'

export type HospitalBrandingSettings = {
  hospitalName: string
  hospitalAddress: string
  logoDataUrl: string | null
}

const DEFAULT_HOSPITAL_BRANDING: HospitalBrandingSettings = {
  hospitalName: 'Clinical Admin Suite',
  hospitalAddress: '',
  logoDataUrl: null,
}

export function normalizeHospitalBrandingSettings(value: unknown): HospitalBrandingSettings {
  if (!value || typeof value !== 'object') {
    return DEFAULT_HOSPITAL_BRANDING
  }

  const candidate = value as Record<string, unknown>

  return {
    hospitalName: typeof candidate.hospitalName === 'string' && candidate.hospitalName.trim()
      ? candidate.hospitalName.trim()
      : DEFAULT_HOSPITAL_BRANDING.hospitalName,
    hospitalAddress: typeof candidate.hospitalAddress === 'string'
      ? candidate.hospitalAddress
      : DEFAULT_HOSPITAL_BRANDING.hospitalAddress,
    logoDataUrl: typeof candidate.logoDataUrl === 'string' && candidate.logoDataUrl.trim()
      ? candidate.logoDataUrl
      : null,
  }
}

export async function loadHospitalBrandingSettings() {
  const { data, error } = await supabase
    .from('SUP_System_Settings')
    .select('setting_value')
    .eq('setting_key', HOSPITAL_BRANDING_KEY)
    .maybeSingle()

  if (error) {
    throw error
  }

  return normalizeHospitalBrandingSettings(data?.setting_value)
}

export async function saveHospitalBrandingSettings(settings: HospitalBrandingSettings) {
  const normalized = normalizeHospitalBrandingSettings(settings)

  const { error } = await supabase
    .from('SUP_System_Settings')
    .upsert({
      setting_key: HOSPITAL_BRANDING_KEY,
      setting_label: 'Hospital Branding',
      setting_value: normalized,
      updated_at: new Date().toISOString(),
    }, {
      onConflict: 'setting_key',
    })

  if (error) {
    throw error
  }

  return normalized
}