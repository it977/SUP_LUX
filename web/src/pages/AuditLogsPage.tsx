import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { AlertCircle, LoaderCircle, Search, ShieldCheck, X } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type AuditLogRow = {
  id: string
  user_id: string | null
  action_type: 'INSERT' | 'UPDATE' | 'DELETE'
  table_name: string
  record_id: string
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  changed_at: string
}

type UserProfileRow = {
  user_id: string
  email: string | null
  full_name: string | null
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getActionBadgeClass(actionType: AuditLogRow['action_type']) {
  if (actionType === 'INSERT') return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (actionType === 'DELETE') return 'border-red-200 bg-red-50 text-red-700'
  return 'border-blue-200 bg-blue-50 text-blue-700'
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([])
  const [users, setUsers] = useState<Record<string, UserProfileRow>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [actionFilter, setActionFilter] = useState<'all' | AuditLogRow['action_type']>('all')
  const [tableFilter, setTableFilter] = useState<string>('all')
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null)

  const deferredSearch = useDeferredValue(search)

  useEffect(() => {
    let active = true

    async function loadAuditLogs() {
      setIsLoading(true)
      setError(null)

      try {
        const [logsResult, usersResult] = await Promise.all([
          supabase
            .from('SUP_Audit_Logs')
            .select('id, user_id, action_type, table_name, record_id, old_data, new_data, changed_at')
            .order('changed_at', { ascending: false })
            .limit(500),
          supabase.rpc('sup_admin_list_user_profiles'),
        ])

        if (logsResult.error) throw logsResult.error
        if (usersResult.error) throw usersResult.error
        if (!active) return

        setLogs((logsResult.data ?? []) as AuditLogRow[])

        const nextUsers = Object.fromEntries(
          ((usersResult.data ?? []) as UserProfileRow[]).map((user) => [user.user_id, user]),
        )

        setUsers(nextUsers)
      } catch (caughtError) {
        if (active) {
          setError(caughtError instanceof Error ? caughtError.message : 'Failed to load audit logs.')
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void loadAuditLogs()

    return () => {
      active = false
    }
  }, [])

  const availableTables = useMemo(
    () => Array.from(new Set(logs.map((log) => log.table_name))).sort((left, right) => left.localeCompare(right)),
    [logs],
  )

  const filteredLogs = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()

    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action_type !== actionFilter) return false
      if (tableFilter !== 'all' && log.table_name !== tableFilter) return false

      if (!term) return true

      const user = log.user_id ? users[log.user_id] : undefined
      const haystack = [
        log.table_name,
        log.record_id,
        log.action_type,
        user?.full_name,
        user?.email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      return haystack.includes(term)
    })
  }, [actionFilter, deferredSearch, logs, tableFilter, users])

  const selectedDiffKeys = useMemo(() => {
    if (!selectedLog) return []

    return Array.from(
      new Set([
        ...Object.keys(selectedLog.old_data ?? {}),
        ...Object.keys(selectedLog.new_data ?? {}),
      ]),
    ).sort((left, right) => left.localeCompare(right))
  }, [selectedLog])

  function renderJsonValue(data: Record<string, unknown> | null) {
    if (!data) {
      return <span className="text-slate-300">No data</span>
    }

    return (
      <pre className="overflow-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-700">
        {JSON.stringify(data, null, 2)}
      </pre>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold text-slate-900">Audit Logs</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Review change history for inventory, invoices, and financial records.
          </p>
        </div>
        <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">
          {filteredLogs.length} visible events
        </span>
      </div>

      <div className="erp-card flex flex-wrap items-center gap-2 px-3 py-2.5">
        <div className="relative min-w-[220px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search table, user, record id..."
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
          value={actionFilter}
          onChange={(event) => setActionFilter(event.target.value as typeof actionFilter)}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
        >
          <option value="all">All Actions</option>
          <option value="INSERT">Insert</option>
          <option value="UPDATE">Update</option>
          <option value="DELETE">Delete</option>
        </select>

        <select
          value={tableFilter}
          onChange={(event) => setTableFilter(event.target.value)}
          className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-400"
        >
          <option value="all">All Tables</option>
          {availableTables.map((tableName) => (
            <option key={tableName} value={tableName}>{tableName}</option>
          ))}
        </select>

        <span className="ml-auto text-[10px] text-slate-400">Latest 500 change events</span>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="erp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Timestamp</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">User</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Action</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Table</th>
                <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Record</th>
                <th className="px-4 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Diff</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center">
                    <LoaderCircle className="mx-auto h-4 w-4 animate-spin text-slate-400" />
                    <p className="mt-2 text-[11px] text-slate-400">Loading audit history...</p>
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[11px] text-slate-400">
                    No audit events match the current filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log, index) => {
                  const user = log.user_id ? users[log.user_id] : undefined

                  return (
                    <tr
                      key={log.id}
                      className={cn(
                        'border-b border-slate-50 transition hover:bg-slate-50/70',
                        index % 2 === 0 ? 'bg-white' : 'bg-slate-50/30',
                      )}
                    >
                      <td className="px-4 py-2.5 text-slate-600">{formatTimestamp(log.changed_at)}</td>
                      <td className="px-4 py-2.5">
                        <div className="space-y-0.5">
                          <p className="font-medium text-slate-800">{user?.full_name ?? 'System / Unknown'}</p>
                          <p className="text-[10px] text-slate-500">{user?.email ?? log.user_id ?? 'No actor id'}</p>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={cn('inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold', getActionBadgeClass(log.action_type))}>
                          {log.action_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700">{log.table_name}</td>
                      <td className="px-4 py-2.5 text-slate-500">{log.record_id}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex h-7 items-center justify-center rounded border border-blue-200 bg-blue-50 px-2.5 text-[10px] font-semibold text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
                        >
                          View Diff
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={Boolean(selectedLog)} onOpenChange={(isOpen) => { if (!isOpen) setSelectedLog(null) }}>
        <DialogContent className="max-w-5xl rounded-xl p-5 sm:p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              Audit Diff Viewer
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Side-by-side JSON comparison for the selected audited record.
            </DialogDescription>
          </DialogHeader>

          {selectedLog ? (
            <div className="space-y-3">
              <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] text-slate-600 md:grid-cols-4">
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Action</p>
                  <p className="mt-1 text-slate-800">{selectedLog.action_type}</p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Table</p>
                  <p className="mt-1 text-slate-800">{selectedLog.table_name}</p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Record</p>
                  <p className="mt-1 text-slate-800">{selectedLog.record_id}</p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-[0.08em] text-slate-500">Changed At</p>
                  <p className="mt-1 text-slate-800">{formatTimestamp(selectedLog.changed_at)}</p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Changed Keys</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedDiffKeys.length > 0 ? selectedDiffKeys.map((key) => {
                    const oldValue = selectedLog.old_data?.[key]
                    const newValue = selectedLog.new_data?.[key]
                    const hasChanged = JSON.stringify(oldValue ?? null) !== JSON.stringify(newValue ?? null)

                    return (
                      <span
                        key={key}
                        className={cn(
                          'rounded border px-2 py-0.5 text-[10px] font-semibold',
                          hasChanged
                            ? 'border-blue-200 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-slate-50 text-slate-500',
                        )}
                      >
                        {key}
                      </span>
                    )
                  }) : <span className="text-[10px] text-slate-400">No comparable keys in this event.</span>}
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600">Old Data</h2>
                    <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-500">Before</span>
                  </div>
                  <div className="max-h-[420px] rounded border border-slate-200 bg-white p-3">
                    {renderJsonValue(selectedLog.old_data)}
                  </div>
                </section>

                <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600">New Data</h2>
                    <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700">After</span>
                  </div>
                  <div className="max-h-[420px] rounded border border-slate-200 bg-white p-3">
                    {renderJsonValue(selectedLog.new_data)}
                  </div>
                </section>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}