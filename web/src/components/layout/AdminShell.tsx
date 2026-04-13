import { LogOut, ShieldCheck } from 'lucide-react'
import type { PropsWithChildren } from 'react'

import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/contexts/AuthContext'

export function AdminShell({ children }: PropsWithChildren) {
  const { isAuthenticating, profile, role, signOut, user } = useAuth()

  async function handleSignOut() {
    await signOut()
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="container flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-slate-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500">Admin Dashboard</p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Enterprise RBAC Administration</h1>
              <p className="mt-1 text-sm text-slate-600">Manage access control for POS, SCM, and hospital operations.</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="rounded-full px-3 py-1 font-medium">
                {role?.roleName ?? role?.code ?? 'Authenticated user'}
              </Badge>
              <Badge variant="outline" className="rounded-full px-3 py-1 font-medium text-slate-600">
                {profile?.fullName ?? user?.email ?? 'Unknown account'}
              </Badge>
            </div>

            <button
              type="button"
              onClick={() => {
                void handleSignOut()
              }}
              disabled={isAuthenticating}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
            >
              <LogOut className="h-4 w-4" />
              {isAuthenticating ? 'Signing out...' : 'Log out'}
            </button>
          </div>
        </div>
      </header>

      <main className="container py-6 sm:py-8 lg:py-10">{children}</main>
    </div>
  )
}