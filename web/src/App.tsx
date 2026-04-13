import { AlertCircle, LoaderCircle, RotateCcw } from 'lucide-react'
import { lazy, Suspense, type ReactElement } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'

import { AdminLayout } from '@/components/AdminLayout'
import { Login } from '@/components/Login'
import { useAuth } from '@/contexts/AuthContext'
import type { SupPermissionCode } from '@/lib/permissions'

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })))
const AuditLogsPage = lazy(() => import('@/pages/AuditLogsPage').then((module) => ({ default: module.AuditLogsPage })))
const ExpenseLoggingPage = lazy(() => import('@/pages/ExpenseLoggingPage').then((module) => ({ default: module.ExpenseLoggingPage })))
const InventoryHistoryPage = lazy(() => import('@/pages/InventoryHistoryPage').then((module) => ({ default: module.InventoryHistoryPage })))
const InventoryPage = lazy(() => import('@/pages/InventoryPage').then((module) => ({ default: module.InventoryPage })))
const PosPage = lazy(() => import('@/pages/PosPage').then((module) => ({ default: module.PosPage })))
const SalesHistoryPage = lazy(() => import('@/pages/SalesHistoryPage').then((module) => ({ default: module.SalesHistoryPage })))
const ProcurementPage = lazy(() => import('@/pages/ProcurementPage').then((module) => ({ default: module.ProcurementPage })))
const SecurityPage = lazy(() => import('@/pages/SecurityPage').then((module) => ({ default: module.SecurityPage })))
const StockTransferPage = lazy(() => import('@/pages/StockTransferPage').then((module) => ({ default: module.StockTransferPage })))
const SystemSettingsPage = lazy(() => import('@/pages/SystemSettingsPage').then((module) => ({ default: module.SystemSettingsPage })))
const UserManagementPage = lazy(() => import('@/pages/UserManagementPage').then((module) => ({ default: module.UserManagementPage })))

function RouteFallback() {
  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-6 py-8">
      <div className="rounded-3xl border border-slate-200 bg-white px-8 py-10 text-center shadow-sm">
        <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-slate-500" />
        <p className="mt-4 text-sm font-medium text-slate-700">Loading module...</p>
        <p className="mt-2 text-sm text-slate-500">Preparing the selected workspace view.</p>
      </div>
    </div>
  )
}

function LazyPage({ children }: { children: ReactElement }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>
}

function SystemUnavailableFallback() {
  const { error, isLoading, retryConnection } = useAuth()

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-8">
      <section className="w-full max-w-2xl rounded-[2rem] border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-8 py-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            System Unavailable
          </h1>
          <p className="mt-3 text-sm leading-7 text-slate-600 sm:text-base">
            The secure workspace could not complete its initial Supabase connection check. The application has stopped loading so you can retry once the backend is available.
          </p>
        </div>

        <div className="px-8 py-6">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <p className="font-medium">Connection diagnostic</p>
            <p className="mt-2 leading-6 text-amber-900/80">
              {error ?? 'Database unavailable. Please retry when Supabase is ready.'}
            </p>
          </div>

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => {
                void retryConnection()
              }}
              disabled={isLoading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              {isLoading ? 'Retrying...' : 'Retry Connection'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

function RequireAuth() {
  const { isLoading, session } = useAuth()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="rounded-3xl border border-slate-200 bg-white px-8 py-10 text-center shadow-sm">
          <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-slate-500" />
          <p className="mt-4 text-sm font-medium text-slate-700">Loading secure workspace...</p>
          <p className="mt-2 text-sm text-slate-500">Checking your session and effective permissions.</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <AdminLayout />
}

function RequirePermission({ permission, children }: { permission: SupPermissionCode; children: ReactElement }) {
  const { isLoading, hasPermission } = useAuth()

  if (isLoading) {
    return <RouteFallback />
  }

  if (!hasPermission(permission)) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

function PublicLoginRoute() {
  const { isLoading, session } = useAuth()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="rounded-3xl border border-slate-200 bg-white px-8 py-10 text-center shadow-sm">
          <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-slate-500" />
          <p className="mt-4 text-sm font-medium text-slate-700">Loading secure workspace...</p>
          <p className="mt-2 text-sm text-slate-500">Checking your session and effective permissions.</p>
        </div>
      </div>
    )
  }

  if (session) {
    return <Navigate to="/dashboard" replace />
  }

  return <Login />
}

function App() {
  const { connectionError } = useAuth()

  if (connectionError) {
    return <SystemUnavailableFallback />
  }

  return (
    <Routes>
      <Route path="/login" element={<PublicLoginRoute />} />
      <Route element={<RequireAuth />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<LazyPage><DashboardPage /></LazyPage>} />
        <Route path="/analytics" element={<LazyPage><AnalyticsPage /></LazyPage>} />
        <Route path="/security" element={<LazyPage><SecurityPage /></LazyPage>} />
        <Route
          path="/admin/users"
          element={<RequirePermission permission="rbac.manage"><LazyPage><UserManagementPage /></LazyPage></RequirePermission>}
        />
        <Route
          path="/admin/audit"
          element={<RequirePermission permission="rbac.manage"><LazyPage><AuditLogsPage /></LazyPage></RequirePermission>}
        />
        <Route
          path="/admin/settings"
          element={<RequirePermission permission="rbac.manage"><LazyPage><SystemSettingsPage /></LazyPage></RequirePermission>}
        />
        <Route path="/security/users" element={<Navigate to="/admin/users" replace />} />
        <Route path="/users" element={<Navigate to="/admin/users" replace />} />
        <Route path="/procurement" element={<LazyPage><ProcurementPage /></LazyPage>} />
        <Route
          path="/finance/expenses"
          element={<RequirePermission permission="procurement.manage"><LazyPage><ExpenseLoggingPage /></LazyPage></RequirePermission>}
        />
        <Route path="/inventory" element={<LazyPage><InventoryPage /></LazyPage>} />
        <Route path="/inventory/items" element={<LazyPage><InventoryPage /></LazyPage>} />
        <Route path="/inventory/history" element={<LazyPage><InventoryHistoryPage /></LazyPage>} />
        <Route path="/logistics/transfers" element={<LazyPage><StockTransferPage /></LazyPage>} />
        <Route path="/pos" element={<LazyPage><PosPage /></LazyPage>} />
        <Route
          path="/pos/history"
          element={<RequirePermission permission="pos.manage"><LazyPage><SalesHistoryPage /></LazyPage></RequirePermission>}
        />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}

export default App
