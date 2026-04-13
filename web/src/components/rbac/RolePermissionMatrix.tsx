import { Fragment, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertCircle, Boxes, LoaderCircle, Search, Settings, ShieldCheck, ShoppingCart } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/contexts/AuthContext'
import { formatActionLabel, formatModuleLabel } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type RoleConfig = {
  gradient: string
  lightBadge: string
  switchClass: string
  cardText: string
}

const ROLE_CONFIGS: RoleConfig[] = [
  {
    gradient: 'from-blue-700 to-blue-600',
    lightBadge: 'border-blue-200 bg-blue-50 text-blue-700',
    switchClass: 'data-[state=checked]:bg-blue-600',
    cardText: 'text-blue-100',
  },
  {
    gradient: 'from-slate-700 to-slate-600',
    lightBadge: 'border-slate-200 bg-slate-100 text-slate-700',
    switchClass: 'data-[state=checked]:bg-slate-600',
    cardText: 'text-slate-300',
  },
  {
    gradient: 'from-sky-600 to-blue-500',
    lightBadge: 'border-sky-200 bg-sky-50 text-sky-700',
    switchClass: 'data-[state=checked]:bg-sky-500',
    cardText: 'text-sky-100',
  },
  {
    gradient: 'from-blue-500 to-cyan-500',
    lightBadge: 'border-cyan-200 bg-cyan-50 text-cyan-700',
    switchClass: 'data-[state=checked]:bg-cyan-500',
    cardText: 'text-cyan-100',
  },
]

const MODULE_ICONS: Record<string, LucideIcon> = {
  rbac: ShieldCheck,
  inventory: Boxes,
  pos: ShoppingCart,
}

type RoleRecord = {
  id: string
  code: string
  role_name: string
  description: string | null
  is_active: boolean
  is_system: boolean
}

type PermissionRecord = {
  id: string
  module_name: string
  action_name: string
  code: string
  description: string | null
  is_active: boolean
}

type RolePermissionRecord = {
  id: string
  role_id: string
  permission_id: string
  is_allowed: boolean
}

type MatrixState = Record<string, Record<string, RolePermissionRecord | null>>

type MatrixGroupProps = {
  columnCount: number
  moduleName: string
  children: ReactNode
}

function MatrixGroup({ columnCount, moduleName, children }: MatrixGroupProps) {
  const Icon = MODULE_ICONS[moduleName.toLowerCase()] ?? Settings
  return (
    <Fragment>
      <TableRow className="bg-slate-100/80 hover:bg-slate-100/80">
        <TableCell colSpan={columnCount} className="py-2 pl-4">
          <div className="flex items-center gap-2">
            <div className="flex h-5 w-5 items-center justify-center rounded-md bg-slate-300/60 text-slate-600">
              <Icon className="h-3 w-3" />
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              {formatModuleLabel(moduleName)}
            </span>
          </div>
        </TableCell>
      </TableRow>
      {children}
    </Fragment>
  )
}

export function RolePermissionMatrix() {
  const { hasPermission, isAuthenticating, needsAdminSetup, profile, refreshAuth, session, setupAdminAccount } = useAuth()
  const [roles, setRoles] = useState<RoleRecord[]>([])
  const [permissions, setPermissions] = useState<PermissionRecord[]>([])
  const [matrix, setMatrix] = useState<MatrixState>({})
  const [pendingKeys, setPendingKeys] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')

  const canViewMatrix = hasPermission('rbac.view')
  const canManageMatrix = hasPermission('rbac.manage')
  const deferredSearchTerm = useDeferredValue(searchTerm)

  const rolePermissionCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const role of roles) counts[role.id] = 0
    for (const permId of Object.keys(matrix)) {
      for (const roleId of Object.keys(matrix[permId] ?? {})) {
        if (matrix[permId][roleId]?.is_allowed) {
          counts[roleId] = (counts[roleId] ?? 0) + 1
        }
      }
    }
    return counts
  }, [matrix, roles])

  useEffect(() => {
    let isActive = true

    async function loadMatrixData() {
      if (!session?.user?.id || !canViewMatrix) {
        if (!isActive) {
          return
        }

        setRoles([])
        setPermissions([])
        setMatrix({})
        setIsLoading(false)
        return
      }

      setIsLoading(true)
      setError(null)

      try {
        const [rolesResult, permissionsResult, rolePermissionsResult] = await Promise.all([
          supabase
            .from('SUP_Roles')
            .select('id, code, role_name, description, is_active, is_system')
            .order('is_system', { ascending: false })
            .order('role_name', { ascending: true }),
          supabase
            .from('SUP_Permissions')
            .select('id, module_name, action_name, code, description, is_active')
            .order('module_name', { ascending: true })
            .order('action_name', { ascending: true }),
          supabase
            .from('SUP_Role_Permissions')
            .select('id, role_id, permission_id, is_allowed'),
        ])

        if (rolesResult.error) {
          throw rolesResult.error
        }

        if (permissionsResult.error) {
          throw permissionsResult.error
        }

        if (rolePermissionsResult.error) {
          throw rolePermissionsResult.error
        }

        if (!isActive) {
          return
        }

        const nextMatrix: MatrixState = {}

        for (const permission of permissionsResult.data) {
          nextMatrix[permission.id] = {}

          for (const role of rolesResult.data) {
            nextMatrix[permission.id][role.id] = null
          }
        }

        for (const record of rolePermissionsResult.data) {
          if (!nextMatrix[record.permission_id]) {
            nextMatrix[record.permission_id] = {}
          }

          nextMatrix[record.permission_id][record.role_id] = record
        }

        setRoles(rolesResult.data)
        setPermissions(permissionsResult.data)
        setMatrix(nextMatrix)
      } catch (caughtError) {
        if (!isActive) {
          return
        }

        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load RBAC matrix.')
      } finally {
        if (isActive) {
          setIsLoading(false)
        }
      }
    }

    void loadMatrixData()

    return () => {
      isActive = false
    }
  }, [canViewMatrix, session?.user?.id])

  async function handlePermissionToggle(roleId: string, permissionId: string, nextValue: boolean) {
    if (!canManageMatrix) {
      return
    }

    const pendingKey = `${roleId}:${permissionId}`
    const previousRecord = matrix[permissionId]?.[roleId] ?? null

    setPendingKeys((currentKeys) => [...new Set([...currentKeys, pendingKey])])
    setError(null)
    setMatrix((currentMatrix) => ({
      ...currentMatrix,
      [permissionId]: {
        ...currentMatrix[permissionId],
        [roleId]: previousRecord
          ? { ...previousRecord, is_allowed: nextValue }
          : {
              id: pendingKey,
              role_id: roleId,
              permission_id: permissionId,
              is_allowed: nextValue,
            },
      },
    }))

    const { data, error: upsertError } = await supabase
      .from('SUP_Role_Permissions')
      .upsert(
        {
          role_id: roleId,
          permission_id: permissionId,
          is_allowed: nextValue,
        },
        {
          onConflict: 'role_id,permission_id',
        },
      )
      .select('id, role_id, permission_id, is_allowed')
      .single()

    if (upsertError) {
      setMatrix((currentMatrix) => ({
        ...currentMatrix,
        [permissionId]: {
          ...currentMatrix[permissionId],
          [roleId]: previousRecord,
        },
      }))
      setError(upsertError.message)
      toast.error('Permission update failed', {
        description: upsertError.message,
      })
      setPendingKeys((currentKeys) => currentKeys.filter((key) => key !== pendingKey))
      return
    }

    setMatrix((currentMatrix) => ({
      ...currentMatrix,
      [permissionId]: {
        ...currentMatrix[permissionId],
        [roleId]: data,
      },
    }))
    setPendingKeys((currentKeys) => currentKeys.filter((key) => key !== pendingKey))
    toast.success('Permission updated successfully', {
      description: 'The role permission matrix has been saved to Supabase.',
    })

    if (profile?.roleId === roleId) {
      await refreshAuth()
    }
  }

  async function handleCheckAll(roleId: string, grantAll: boolean) {
    if (!canManageMatrix || permissions.length === 0) return

    setMatrix((current) => {
      const next = { ...current }
      for (const permId of Object.keys(next)) {
        next[permId] = {
          ...next[permId],
          [roleId]: {
            id: `${roleId}:${permId}`,
            role_id: roleId,
            permission_id: permId,
            is_allowed: grantAll,
          },
        }
      }
      return next
    })

    try {
      const { error: bulkError } = await supabase.from('SUP_Role_Permissions').upsert(
        permissions.map((p) => ({ role_id: roleId, permission_id: p.id, is_allowed: grantAll })),
        { onConflict: 'role_id,permission_id' },
      )
      if (bulkError) throw bulkError
      const roleName = roles.find((r) => r.id === roleId)?.role_name ?? 'Role'
      toast.success(grantAll ? `All permissions granted to ${roleName}` : `All permissions revoked for ${roleName}`)
      if (profile?.roleId === roleId) await refreshAuth()
    } catch (err) {
      toast.error('Bulk update failed', {
        description: err instanceof Error ? err.message : 'Unknown error',
      })
    }
  }

  if (!canViewMatrix) {
    // First-time bootstrap: user has no role yet — offer self-assignment of super_admin
    if (needsAdminSetup) {
      return (
        <section className="erp-card px-6 py-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 shadow-md shadow-blue-200">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <h2 className="text-sm font-bold text-slate-900">First-Time Setup</h2>
          <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">
            Your account has no role assigned. Click below to bootstrap yourself as <span className="font-semibold text-blue-700">Super Admin</span> and unlock the full RBAC matrix.
          </p>
          {error ? (
            <p className="mt-3 text-xs font-medium text-red-600">{error}</p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              void (async () => {
                try {
                  await setupAdminAccount()
                  toast.success('Super Admin role assigned — reloading permissions…')
                } catch (err) {
                  toast.error('Setup failed', { description: err instanceof Error ? err.message : 'Unknown error' })
                }
              })()
            }}
            disabled={isAuthenticating}
            className="btn-primary mt-5"
          >
            {isAuthenticating ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {isAuthenticating ? 'Configuring…' : 'Setup Super Admin'}
          </button>
        </section>
      )
    }

    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 px-6 py-6 text-amber-950 shadow-sm">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h2 className="text-sm font-bold">RBAC access required</h2>
            <p className="mt-1 text-xs leading-5 text-amber-900/80">
              The current account does not have <code className="rounded bg-amber-100 px-1 font-mono text-[11px]">rbac.view</code>. Ask a Super Admin to grant it.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const filteredPermissions = useMemo(() => {
    const normalizedSearchTerm = deferredSearchTerm.trim().toLowerCase()

    if (!normalizedSearchTerm) {
      return permissions
    }

    return permissions.filter((permission) => {
      const searchHaystack = [
        permission.module_name,
        permission.action_name,
        permission.code,
        permission.description ?? '',
      ]
        .join(' ')
        .toLowerCase()

      return searchHaystack.includes(normalizedSearchTerm)
    })
  }, [deferredSearchTerm, permissions])

  const groupedPermissions = useMemo(
    () =>
      filteredPermissions.reduce<Record<string, PermissionRecord[]>>((groups, permission) => {
        const moduleName = permission.module_name

        if (!groups[moduleName]) {
          groups[moduleName] = []
        }

        groups[moduleName].push(permission)
        return groups
      }, {}),
    [filteredPermissions],
  )

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      {!isLoading && roles.length > 0 ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(roles.length, 4)}, minmax(0,1fr))` }}>
          {roles.slice(0, 4).map((role, idx) => {
            const cfg = ROLE_CONFIGS[idx % ROLE_CONFIGS.length]
            const count = rolePermissionCounts[role.id] ?? 0
            return (
              <div
                key={role.id}
                className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${cfg.gradient} p-4 text-white shadow-md`}
              >
                <div className="absolute -right-4 -top-4 h-20 w-20 rounded-full bg-white/10" />
                <p className={`text-[10px] font-bold uppercase tracking-widest ${cfg.cardText}`}>{role.code}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{count}</p>
                <p className={`text-[11px] ${cfg.cardText}`}>of {permissions.length} permissions</p>
                <p className="mt-2 truncate text-xs font-semibold text-white">{role.role_name}</p>
              </div>
            )
          })}
        </div>
      ) : null}

      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-slate-600" />
            <h2 className="text-base font-bold text-slate-900">Role Permission Matrix</h2>
          </div>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Toggle permissions by role. Grouped by module. Updates write directly to Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
            {roles.length} roles
          </Badge>
          <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
            {filteredPermissions.length} / {permissions.length} perms
          </Badge>
          <Badge
            variant={canManageMatrix ? 'default' : 'outline'}
            className={cn('rounded px-2 py-0.5 text-[10px] font-semibold', canManageMatrix && 'bg-blue-600 text-white')}
          >
            {canManageMatrix ? 'Editable' : 'Read only'}
          </Badge>
        </div>
      </div>

      {error ? (
        <div className="border-b border-red-200 bg-red-50 px-6 py-4 text-sm text-red-700 sm:px-8">{error}</div>
      ) : null}

      <div className="border-b border-slate-200 px-5 py-3 sm:px-6">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search by module, action, or code"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-4 text-xs text-slate-900 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex min-h-64 items-center justify-center px-6 py-10 text-slate-500">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          <span className="text-sm">Loading matrix...</span>
        </div>
      ) : filteredPermissions.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No matching permissions</p>
          <p className="mt-1 text-xs text-slate-500">Refine the search to find module actions.</p>
        </div>
      ) : (
        <div className="overflow-x-auto px-3 py-3 sm:px-4">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="sticky left-0 z-10 min-w-[200px] bg-slate-50 text-xs text-slate-600">
                  Permission
                </TableHead>
                {roles.map((role, roleIdx) => {
                  const cfg = ROLE_CONFIGS[roleIdx % ROLE_CONFIGS.length]
                  const count = rolePermissionCounts[role.id] ?? 0
                  return (
                    <TableHead key={role.id} className="min-w-[140px] px-2 text-center">
                      <div className="flex flex-col items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">{role.role_name}</span>
                        <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', cfg.lightBadge)}>
                          {count} / {permissions.length}
                        </span>
                        {canManageMatrix ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCheckAll(role.id, true)}
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                            >
                              All ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCheckAll(role.id, false)}
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            >
                              Clear
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </TableHead>
                  )
                })}
              </TableRow>
            </TableHeader>

            <TableBody>
              {Object.entries(groupedPermissions).map(([moduleName, modulePermissions]) => (
                <MatrixGroup key={moduleName} moduleName={moduleName} columnCount={roles.length + 1}>
                  {modulePermissions.map((permission) => (
                    <TableRow key={permission.id} className="border-slate-100">
                      <TableCell className="sticky left-0 bg-white align-top py-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-semibold text-slate-800">{formatActionLabel(permission.action_name)}</div>
                          <div className="text-[10px] text-slate-400">{permission.code}</div>
                          {permission.description ? (
                            <div className="max-w-[200px] text-[10px] leading-4 text-slate-400">{permission.description}</div>
                          ) : null}
                        </div>
                      </TableCell>

                      {roles.map((role, roleIdx) => {
                        const record = matrix[permission.id]?.[role.id] ?? null
                        const pendingKey = `${role.id}:${permission.id}`
                        const isPending = pendingKeys.includes(pendingKey)
                        const isChecked = record?.is_allowed ?? false
                        const cfg = ROLE_CONFIGS[roleIdx % ROLE_CONFIGS.length]

                        return (
                          <TableCell key={role.id} className="py-2 text-center">
                            <Switch
                              checked={isChecked}
                              disabled={!canManageMatrix || isPending || !role.is_active || !permission.is_active}
                              onCheckedChange={(nextChecked) => {
                                void handlePermissionToggle(role.id, permission.id, nextChecked)
                              }}
                              className={cfg.switchClass}
                              aria-label={`Toggle ${permission.code} for ${role.role_name}`}
                            />
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </MatrixGroup>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
    </div>
  )
}