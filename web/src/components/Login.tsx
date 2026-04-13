import { LogIn, ShieldCheck } from 'lucide-react'
import { useState } from 'react'

import { useAuth } from '@/contexts/AuthContext'

export function Login() {
  const { error, isAuthenticating, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)

    try {
      await signIn(email.trim(), password)
    } catch (caughtError) {
      setSubmitError(caughtError instanceof Error ? caughtError.message : 'Unable to sign in.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="container flex min-h-screen items-center justify-center py-8 sm:py-12">
        <section className="grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm lg:grid-cols-[1.1fr_0.9fr]">
          <div className="hidden border-r border-slate-200 bg-slate-50 p-8 lg:flex lg:flex-col lg:justify-between xl:p-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-slate-600">
                <ShieldCheck className="h-4 w-4" />
                Clinical Administration
              </div>
              <h1 className="mt-6 text-3xl font-semibold tracking-tight text-slate-900 xl:text-4xl">
                Secure hospital ERP access
              </h1>
              <p className="mt-4 max-w-md text-sm leading-7 text-slate-600 xl:text-base">
                Sign in with your enterprise account to manage role permissions, inventory controls, and administrative workflows.
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6">
              <p className="text-sm font-medium text-slate-500">Security model</p>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
                <li>Supabase Auth with role-mapped user profiles</li>
                <li>Strict RLS enforcement on all protected tables</li>
                <li>Granular module and action permission matrix</li>
              </ul>
            </div>
          </div>

          <div className="p-6 sm:p-8 xl:p-10">
            <div className="mx-auto w-full max-w-md">
              <div className="lg:hidden">
                <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-slate-600">
                  <ShieldCheck className="h-4 w-4" />
                  Clinical Administration
                </div>
              </div>

              <h2 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">Sign in</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Use your hospital administrator email and password to continue.
              </p>

              <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
                <div className="space-y-2">
                  <label htmlFor="email" className="text-sm font-medium text-slate-700">
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                    placeholder="admin@hospital.org"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="password" className="text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                    placeholder="Enter your password"
                    required
                  />
                </div>

                {submitError || error ? (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {submitError ?? error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={isAuthenticating}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  <LogIn className="h-4 w-4" />
                  {isAuthenticating ? 'Signing in...' : 'Sign in securely'}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}