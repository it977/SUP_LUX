export const SUP_PERMISSION_CODES = [
  'rbac.view',
  'rbac.manage',
  'inventory.view',
  'inventory.manage',
  'inventory.issue',
  'inventory.receive',
  'inventory.adjust',
  'procurement.view',
  'procurement.manage',
  'logistics.view',
  'logistics.manage',
  'pos.view',
  'pos.create',
  'pos.manage',
] as const

export type SupPermissionCode = (typeof SUP_PERMISSION_CODES)[number]

export type PermissionMap = Record<SupPermissionCode, boolean>

export const EMPTY_PERMISSION_MAP: PermissionMap = {
  'rbac.view': false,
  'rbac.manage': false,
  'inventory.view': false,
  'inventory.manage': false,
  'inventory.issue': false,
  'inventory.receive': false,
  'inventory.adjust': false,
  'procurement.view': false,
  'procurement.manage': false,
  'logistics.view': false,
  'logistics.manage': false,
  'pos.view': false,
  'pos.create': false,
  'pos.manage': false,
}

export function createEmptyPermissionMap(): PermissionMap {
  return { ...EMPTY_PERMISSION_MAP }
}

export function formatModuleLabel(moduleName: string) {
  return moduleName
    .split('_')
    .join(' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export function formatActionLabel(actionName: string) {
  return actionName
    .split('_')
    .join(' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}