import {
  useCallback,
  createContext,
  startTransition,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'

import {
  SUP_PERMISSION_CODES,
  createEmptyPermissionMap,
  type PermissionMap,
  type SupPermissionCode,
} from '@/lib/permissions'
import { getFriendlySupabaseError } from '@/lib/supabase-error'
import { supabase } from '@/lib/supabase'

type UserProfile = {
  userId: string
  email: string | null
  fullName: string | null
  roleId: string | null
  isActive: boolean
}

type UserRole = {
  id: string
  code: string | null
  roleName: string | null
}

type AuthContextValue = {
  session: Session | null
  user: User | null
  profile: UserProfile | null
  role: UserRole | null
  permissions: PermissionMap
  isLoading: boolean
  isAuthenticating: boolean
  connectionError: boolean
  needsAdminSetup: boolean
  error: string | null
  refreshAuth: () => Promise<void>
  retryConnection: () => Promise<void>
  setupAdminAccount: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  hasPermission: (permissionCode: SupPermissionCode) => boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function isSessionMissingError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  const normalizedMessage = error.message.toLowerCase()

  return (
    normalizedMessage.includes('auth session missing')
    || normalizedMessage.includes('invalid jwt')
    || normalizedMessage.includes('jwt expired')
    || normalizedMessage.includes('refresh token not found')
    || normalizedMessage.includes('session from session_id claim in jwt does not exist')
  )
}

async function loadPermissionMap() {
  const permissionEntries = await Promise.all(
    SUP_PERMISSION_CODES.map(async (permissionCode) => {
      const { data, error } = await supabase.rpc('sup_has_permission', {
        p_permission_code: permissionCode,
      })

      if (error) {
        throw error
      }

      return [permissionCode, Boolean(data)] as const
    }),
  )

  const permissionMap = createEmptyPermissionMap()

  for (const [permissionCode, isAllowed] of permissionEntries) {
    permissionMap[permissionCode] = isAllowed
  }

  return permissionMap
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [permissions, setPermissions] = useState<PermissionMap>(createEmptyPermissionMap)
  const [isLoading, setIsLoading] = useState(true)
  const [isAuthenticating, setIsAuthenticating] = useState(false)
  const [connectionError, setConnectionError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const backgroundChecksBlockedRef = useRef(false)
  const isMountedRef = useRef(true)

  const clearAuthState = useCallback(() => {
    startTransition(() => {
      setSession(null)
      setUser(null)
      setProfile(null)
      setRole(null)
      setPermissions(createEmptyPermissionMap())
    })
  }, [])

  const hydrateAuthState = useCallback(async (nextSession: Session | null) => {
    setIsLoading(true)
    setConnectionError(false)
    setError(null)
    backgroundChecksBlockedRef.current = false

    try {
      if (!nextSession?.user) {
        clearAuthState()
        return
      }

      const [{ data: profileData, error: profileError }, permissionMap] = await Promise.all([
        supabase
          .from('SUP_User_Profiles')
          .select('user_id, email, full_name, role_id, is_active')
          .eq('user_id', nextSession.user.id)
          .maybeSingle(),
        loadPermissionMap(),
      ])

      if (profileError) {
        throw profileError
      }

      let nextRole: UserRole | null = null

      if (profileData?.role_id) {
        const { data: roleData } = await supabase
          .from('SUP_Roles')
          .select('id, code, role_name')
          .eq('id', profileData.role_id)
          .maybeSingle()

        nextRole = {
          id: profileData.role_id,
          code: roleData?.code ?? null,
          roleName: roleData?.role_name ?? null,
        }
      }

      startTransition(() => {
        setSession(nextSession)
        setUser(nextSession.user)
        setProfile(
          profileData
            ? {
                userId: profileData.user_id,
                email: profileData.email,
                fullName: profileData.full_name,
                roleId: profileData.role_id,
                isActive: profileData.is_active,
              }
            : null,
        )
        setRole(nextRole)
        setPermissions(permissionMap)
      })
    } catch (caughtError) {
      if (isSessionMissingError(caughtError)) {
        clearAuthState()
        return
      }

      const message = getFriendlySupabaseError(
        caughtError,
        'System unavailable. Supabase could not be reached during the security check.',
      )
      backgroundChecksBlockedRef.current = true

      startTransition(() => {
        clearAuthState()
        setConnectionError(true)
        setError(message)
      })
    } finally {
      startTransition(() => {
        setIsLoading(false)
      })
    }
  }, [])

  const initializeAuth = useCallback(async () => {
    setIsLoading(true)
    setConnectionError(false)
    setError(null)
    backgroundChecksBlockedRef.current = false

    try {
      const { data, error: sessionError } = await supabase.auth.getSession()

      if (sessionError) {
        throw sessionError
      }

      if (!data.session) {
        clearAuthState()
        return
      }

      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (userError) {
        throw userError
      }

      if (!userData.user) {
        clearAuthState()
        return
      }

      await hydrateAuthState({
        ...data.session,
        user: userData.user,
      })
    } catch (caughtError) {
      if (isSessionMissingError(caughtError)) {
        clearAuthState()
        return
      }

      const message = getFriendlySupabaseError(
        caughtError,
        'System unavailable. Supabase could not be reached during the security check.',
      )
      backgroundChecksBlockedRef.current = true

      startTransition(() => {
        clearAuthState()
        setConnectionError(true)
        setError(message)
      })
    } finally {
      startTransition(() => {
        setIsLoading(false)
      })
    }
  }, [clearAuthState, hydrateAuthState])

  useEffect(() => {
    isMountedRef.current = true

    void initializeAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (backgroundChecksBlockedRef.current || !isMountedRef.current) {
        return
      }

      void hydrateAuthState(nextSession)
    })

    return () => {
      isMountedRef.current = false
      subscription.unsubscribe()
    }
  }, [hydrateAuthState, initializeAuth])

  async function refreshAuth() {
    await initializeAuth()
  }

  async function retryConnection() {
    await initializeAuth()
  }

  async function signIn(email: string, password: string) {
    setIsAuthenticating(true)
    setConnectionError(false)
    setError(null)
    backgroundChecksBlockedRef.current = false

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) {
        throw signInError
      }
    } catch (caughtError) {
      const message = getFriendlySupabaseError(caughtError)
      setError(message)
      throw new Error(message)
    } finally {
      setIsAuthenticating(false)
    }
  }

  async function signOut() {
    setIsAuthenticating(true)
    setError(null)

    const { error: signOutError } = await supabase.auth.signOut()

    setIsAuthenticating(false)

    if (signOutError) {
      setError(signOutError.message)
      throw new Error(signOutError.message)
    }

    clearAuthState()
  }

  async function setupAdminAccount() {
    if (!user) {
      throw new Error('A real authenticated user is required.')
    }

    setIsAuthenticating(true)
    setError(null)

    try {
      const { error: bootstrapError } = await supabase.rpc('sup_bootstrap_current_user_profile', {
        p_role_code: 'super_admin',
      })

      if (bootstrapError) {
        throw bootstrapError
      }

      await initializeAuth()
    } catch (caughtError) {
      const message = getFriendlySupabaseError(caughtError)
      setError(message)
      throw new Error(message)
    } finally {
      setIsAuthenticating(false)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        role,
        permissions,
        isLoading,
        isAuthenticating,
        connectionError,
        needsAdminSetup: Boolean(user && (!profile || !profile.roleId)),
        error,
        refreshAuth,
        retryConnection,
        setupAdminAccount,
        signIn,
        signOut,
        hasPermission: (permissionCode) => permissions[permissionCode],
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.')
  }

  return context
}