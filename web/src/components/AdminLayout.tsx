import {
  ArrowRightLeft,
  Boxes,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  PieChart,
  LogOut,
  Menu,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useMemo, useState, type ElementType } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/contexts/AuthContext'
import type { SupPermissionCode } from '@/lib/permissions'
import { cn } from '@/lib/utils'

type NavItem = { label: string; to: string; icon: ElementType; end?: boolean; section?: string; permission?: SupPermissionCode }

type CollapsibleNavGroup = {
  label: string
  icon: ElementType
  permission: 'rbac.manage'
  items: Array<Pick<NavItem, 'label' | 'to' | 'icon' | 'end'>>
}

const navigationItems: NavItem[] = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, section: 'main' },
  { label: 'Analytics', to: '/analytics', icon: PieChart, section: 'main' },
  { label: 'RBAC Matrix', to: '/security', icon: ShieldCheck, section: 'security' },
  { label: 'Procurement', to: '/procurement', icon: ClipboardList, section: 'operations' },
  { label: 'Expense Logging', to: '/finance/expenses', icon: Wallet, section: 'operations', permission: 'procurement.manage' },
  { label: 'Inventory', to: '/inventory', icon: Boxes, end: true, section: 'operations' },
  { label: 'Stock Transfer', to: '/logistics/transfers', icon: ArrowRightLeft, section: 'operations' },
  { label: 'Stock History', to: '/inventory/history', icon: ScrollText, section: 'operations' },
  { label: 'POS', to: '/pos', icon: ShoppingCart, section: 'operations' },
  { label: 'Sales History', to: '/pos/history', icon: Receipt, section: 'operations', permission: 'pos.manage' },
]

const COLLAPSIBLE_GROUPS: CollapsibleNavGroup[] = [
  {
    label: 'System Admin',
    icon: ShieldCheck,
    permission: 'rbac.manage',
    items: [
      { label: 'User Management', to: '/admin/users', icon: Users },
      { label: 'Audit Logs', to: '/admin/audit', icon: ShieldCheck },
      { label: 'System Settings', to: '/admin/settings', icon: Settings },
    ],
  },
]

const SECTIONS: { key: string; label: string }[] = [
  { key: 'main', label: 'Main' },
  { key: 'security', label: 'Security' },
  { key: 'operations', label: 'Operations' },
]

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { hasPermission, profile, role, user } = useAuth()
  const location = useLocation()
  const defaultAdminOpen = useMemo(
    () => location.pathname.startsWith('/admin'),
    [location.pathname],
  )
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ 'System Admin': defaultAdminOpen })

  function toggleGroup(label: string, shouldOpen: boolean) {
    setOpenGroups((current) => ({ ...current, [label]: shouldOpen }))
  }

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="border-b border-white/[0.06] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 shadow-md shadow-blue-900/40">
            <ShieldCheck className="h-4 w-4 text-white" />
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-slate-500">Hospital ERP</p>
            <h1 className="text-xs font-bold leading-tight text-white">Clinical Admin Suite</h1>
          </div>
        </div>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {SECTIONS.map((section) => {
          const items = navigationItems.filter((item) => item.section === section.key && (!item.permission || hasPermission(item.permission)))
          return (
            <div key={section.key} className="mb-4">
              <p className="mb-1 px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-slate-600">
                {section.label}
              </p>
              <nav className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-all duration-100',
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200',
                        )
                      }
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                })}
              </nav>
            </div>
          )
        })}

        {COLLAPSIBLE_GROUPS.filter((group) => hasPermission(group.permission)).map((group) => {
          const GroupIcon = group.icon
          const isOpen = openGroups[group.label] ?? defaultAdminOpen

          return (
            <div key={group.label} className="mb-4">
              <p className="mb-1 px-2.5 text-[9px] font-bold uppercase tracking-[0.15em] text-slate-600">
                Administration
              </p>
              <button
                type="button"
                onClick={() => toggleGroup(group.label, !isOpen)}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <GroupIcon className="h-3.5 w-3.5 shrink-0" />
                  {group.label}
                </span>
                <ChevronDown className={cn('h-3.5 w-3.5 transition', isOpen ? 'rotate-180 text-blue-300' : 'text-slate-500')} />
              </button>

              {isOpen ? (
                <nav className="mt-1 space-y-0.5 pl-2">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-all duration-100',
                            isActive
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200',
                          )
                        }
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </NavLink>
                    )
                  })}
                </nav>
              ) : null}
            </div>
          )
        })}
      </div>

      {/* User */}
      <div className="border-t border-white/[0.06] p-2.5">
        <div className="rounded-md border border-white/[0.07] bg-white/[0.04] px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-slate-600">Signed in as</p>
          <p className="mt-1 truncate text-xs font-semibold text-white">
            {profile?.fullName ?? user?.email ?? 'Unknown account'}
          </p>
          <p className="truncate text-[10px] text-slate-500">{role?.roleName ?? role?.code ?? 'Authenticated'}</p>
        </div>
      </div>
    </div>
  )
}

export function AdminLayout() {
  const { isAuthenticating, profile, role, signOut, user } = useAuth()
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)

  async function handleSignOut() {
    await signOut()
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#f1f5f9' }}>
      <div className="flex min-h-screen">
        {/* Desktop sidebar */}
        <aside className="hidden w-56 shrink-0 bg-[#0f172a] lg:flex lg:flex-col">
          <SidebarContent />
        </aside>

        {/* Mobile overlay */}
        {isMobileSidebarOpen ? (
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        ) : null}

        {/* Mobile sidebar */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 w-56 bg-[#0f172a] transition-transform duration-200 lg:hidden',
            isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="absolute right-3 top-3">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 text-slate-400 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <SidebarContent onNavigate={() => setIsMobileSidebarOpen(false)} />
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-4 px-5 py-2.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 lg:hidden"
                >
                  <Menu className="h-3.5 w-3.5" />
                </button>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-slate-400">Hospital ERP</p>
                  <h2 className="text-xs font-bold text-slate-800">Enterprise Control Panel</h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="hidden items-center gap-1.5 sm:flex">
                  <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                    {role?.roleName ?? role?.code ?? 'User'}
                  </span>
                  <span className="max-w-[140px] truncate rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-500">
                    {profile?.fullName ?? user?.email ?? '—'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => { void handleSignOut() }}
                  disabled={isAuthenticating}
                  className="btn-ghost h-7 text-[11px]"
                >
                  <LogOut className="h-3 w-3" />
                  {isAuthenticating ? 'Signing out...' : 'Log out'}
                </button>
              </div>
            </div>
          </header>

          <div className="px-5 py-4">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  )
}