import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { AlertCircle, Clock3, LoaderCircle, Search, Shield, Users, X } from 'lucide-react'
import { toast } from 'sonner'

import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type UserRow = {
  userId: string
  email: string | null
  fullName: string | null
  roleId: string | null
  roleName: string | null
  roleCode: string | null
  isActive: boolean
  lastSignIn: string | null
  createdAt: string | null
  updatedAt: string | null
}

type AdminUserProfileRow = {
  user_id: string
  email: string | null
  full_name: string | null
  role_id: string | null
  role_name: string | null
  role_code: string | null
  is_active: boolean
  last_sign_in_at: string | null
  created_at: string | null
  updated_at: string | null
}

type RoleOption = { id: string; code: string; role_name: string }

export function UserManagementPage() {
  const { hasPermission } = useAuth()
  const [users, setUsers] = useState<UserRow[]>([])
  const [roles, setRoles] = useState<RoleOption[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // filters
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [filterRole, setFilterRole] = useState<string>('all')

  const deferredSearch = useDeferredValue(search)

  const canManage = hasPermission('rbac.manage')

  useEffect(() => {
    let active = true

    async function load() {
      setIsLoading(true)
      setError(null)

      try {
        const [profilesResult, rolesResult] = await Promise.all([
          supabase.rpc('sup_admin_list_user_profiles'),
          supabase
            .from('SUP_Roles')
            .select('id, code, role_name')
            .eq('is_active', true)
            .order('role_name'),
        ])

        if (profilesResult.error) throw profilesResult.error
        if (rolesResult.error) throw rolesResult.error
        if (!active) return

        const rolesMap = new Map(rolesResult.data.map((r) => [r.id, r]))

        const rows: UserRow[] = ((profilesResult.data ?? []) as AdminUserProfileRow[]).map((p) => {
          const r = p.role_id ? rolesMap.get(p.role_id) : undefined
          return {
            userId: p.user_id,
            email: p.email,
            fullName: p.full_name,
            roleId: p.role_id,
            roleName: r?.role_name ?? null,
            roleCode: r?.code ?? null,
            isActive: p.is_active,
            lastSignIn: p.last_sign_in_at,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
          }
        })

        setUsers(rows)
        setRoles(rolesResult.data)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load users.')
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void load()
    return () => { active = false }
  }, [])

  async function handleRoleChange(userId: string, newRoleId: string) {
    if (!canManage) return
    const prev = users.find((u) => u.userId === userId)
    const role = roles.find((r) => r.id === newRoleId)

    setUsers((cur) => cur.map((u) => u.userId === userId ? { ...u, roleId: newRoleId, roleName: role?.role_name ?? null, roleCode: role?.code ?? null } : u))

    const { error: err } = await supabase
      .from('SUP_User_Profiles')
      .update({ role_id: newRoleId })
      .eq('user_id', userId)

    if (err) {
      toast.error('Role update failed', { description: err.message })
      if (prev) setUsers((cur) => cur.map((u) => u.userId === userId ? prev : u))
    } else {
      toast.success('Role updated')
    }
  }

  async function handleToggleStatus(userId: string, currentActive: boolean) {
    if (!canManage) return
    const next = !currentActive

    setUsers((cur) => cur.map((u) => u.userId === userId ? { ...u, isActive: next } : u))

    const { error: err } = await supabase
      .from('SUP_User_Profiles')
      .update({ is_active: next })
      .eq('user_id', userId)

    if (err) {
      toast.error('Status update failed', { description: err.message })
      setUsers((cur) => cur.map((u) => u.userId === userId ? { ...u, isActive: currentActive } : u))
    } else {
      toast.success(next ? 'User activated' : 'User deactivated')
    }
  }

  const filtered = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()
    return users.filter((u) => {
      if (filterStatus === 'active' && !u.isActive) return false
      if (filterStatus === 'inactive' && u.isActive) return false
      if (filterRole !== 'all' && u.roleId !== filterRole) return false
      if (term) {
        const hay = [u.email, u.fullName, u.roleName, u.roleCode].join(' ').toLowerCase()
        if (!hay.includes(term)) return false
      }
      return true
    })
  }, [users, deferredSearch, filterStatus, filterRole])

  const stats = useMemo(() => {
    const activeUsers = users.filter((user) => user.isActive).length
    const recentlySeenUsers = users.filter((user) => {
      if (!user.lastSignIn) return false
      return Date.now() - new Date(user.lastSignIn).getTime() <= 1000 * 60 * 60 * 24 * 30
    }).length

    return {
      total: users.length,
      active: activeUsers,
      inactive: users.length - activeUsers,
      recentlySeen: recentlySeenUsers,
    }
  }, [users])

  function formatDateTime(value: string | null) {
    if (!value) return '—'
    return new Date(value).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">User Management</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Assign roles, control account status, and review recent staff access activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-500">
            {users.length} users
          </span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="erp-card px-3 py-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            <Users className="h-3.5 w-3.5 text-blue-600" />
            Staff Directory
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">{stats.total}</p>
          <p className="text-[11px] text-slate-500">Profiles provisioned in the ERP.</p>
        </div>
        <div className="erp-card px-3 py-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            <Shield className="h-3.5 w-3.5 text-blue-600" />
            Active Users
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">{stats.active}</p>
          <p className="text-[11px] text-slate-500">Accounts currently allowed to sign in.</p>
        </div>
        <div className="erp-card px-3 py-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            <Shield className="h-3.5 w-3.5 text-blue-600" />
            Inactive Users
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">{stats.inactive}</p>
          <p className="text-[11px] text-slate-500">Temporarily blocked staff accounts.</p>
        </div>
        <div className="erp-card px-3 py-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            <Clock3 className="h-3.5 w-3.5 text-blue-600" />
            Recent Sign-ins
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">{stats.recentlySeen}</p>
          <p className="text-[11px] text-slate-500">Users active in the last 30 days.</p>
        </div>
      </div>

      <div className="erp-card flex flex-wrap items-center gap-2 px-3 py-2.5">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email…"
            className="h-7 w-full rounded border border-slate-200 bg-transparent pl-7 pr-7 text-xs text-slate-900 outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
        >
          <option value="all">All Roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>{r.role_name}</option>
          ))}
        </select>

        <span className="ml-auto text-[10px] text-slate-400">{filtered.length} of {users.length}</span>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="erp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Staff Member
                </th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Contact
                </th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Role
                </th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Last Login
                </th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Profile Updated
                </th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                  Status
                </th>
                {canManage ? (
                  <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    Actions
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="px-4 py-10 text-center">
                    <LoaderCircle className="mx-auto h-4 w-4 animate-spin text-slate-400" />
                    <p className="mt-2 text-[11px] text-slate-400">Loading users…</p>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="px-4 py-10 text-center text-[11px] text-slate-400">
                    {search || filterRole !== 'all' || filterStatus !== 'all'
                      ? 'No users match the current filters.'
                      : 'No user profiles found in the database.'}
                  </td>
                </tr>
              ) : (
                filtered.map((u, idx) => (
                  <tr
                    key={u.userId}
                    className={cn(
                      'border-b border-slate-50 transition hover:bg-slate-50/60',
                      idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30',
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-800">{u.fullName ?? 'Unassigned Name'}</p>
                        <p className="text-[10px] text-slate-500">ID {u.userId.slice(0, 8)}</p>
                      </div>
                    </td>

                    <td className="px-4 py-2.5 text-slate-600">
                      {u.email ?? <span className="text-slate-300">—</span>}
                    </td>

                    <td className="px-4 py-2.5">
                      {canManage ? (
                        <select
                          value={u.roleId ?? ''}
                          onChange={(e) => { void handleRoleChange(u.userId, e.target.value) }}
                          className="h-6 rounded border border-blue-200 bg-blue-50 px-1.5 text-[10px] font-semibold text-blue-700 outline-none transition focus:border-blue-400"
                        >
                          <option value="">— No role —</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{r.role_name}</option>
                          ))}
                        </select>
                      ) : u.roleName ? (
                        <span className="inline-block rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          {u.roleName}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>

                    <td className="px-4 py-2.5 text-slate-400">
                      {formatDateTime(u.lastSignIn)}
                    </td>

                    <td className="px-4 py-2.5 text-slate-400">
                      {formatDateTime(u.updatedAt ?? u.createdAt)}
                    </td>

                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-semibold',
                          u.isActive ? 'text-emerald-600' : 'text-slate-400',
                        )}
                      >
                        <span
                          className={cn(
                            'inline-block h-1.5 w-1.5 rounded-full',
                            u.isActive ? 'bg-emerald-500' : 'bg-slate-300',
                          )}
                        />
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {canManage ? (
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => { void handleToggleStatus(u.userId, u.isActive) }}
                            title={u.isActive ? 'Deactivate user' : 'Activate user'}
                            className={cn(
                              'inline-flex h-6 w-6 items-center justify-center rounded border transition',
                              u.isActive
                                ? 'border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600'
                                : 'border-slate-200 text-slate-400 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-600',
                            )}
                          >
                            <Shield className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {!isLoading && filtered.length > 0 ? (
          <div className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400">
            Showing {filtered.length} of {users.length} users
          </div>
        ) : null}
      </div>
    </div>
  )
}
