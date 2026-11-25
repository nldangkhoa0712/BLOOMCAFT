import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAppSelector } from '@/app/store/hooks'
import { ForbiddenPage } from '@/features/errors/pages/ForbiddenPage'
import { useProfileQuery } from '@/features/identity/hooks/useProfileQuery'
import type { IdentityProfile } from '@/features/identity/types/identity'

type Role = IdentityProfile['roles'][number]

interface ProtectedRouteProps {
  /** Nếu bỏ trống, chỉ cần đăng nhập. Phân quyền thật sự vẫn do backend kiểm tra. */
  allowedRoles?: Role[]
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const location = useLocation()
  const status = useAppSelector((state) => state.auth.status)

  if (status !== 'authenticated') {
    const returnTo = `${location.pathname}${location.search}${location.hash}`
    return <Navigate replace state={{ returnTo }} to="/login" />
  }

  return allowedRoles ? <RoleGate allowedRoles={allowedRoles} /> : <Outlet />
}

function RoleGate({ allowedRoles }: { allowedRoles: Role[] }) {
  const profileQuery = useProfileQuery()

  if (profileQuery.isPending) return null
  if (profileQuery.isError) return <ForbiddenPage />

  const hasRole = profileQuery.data.roles.some((role) => allowedRoles.includes(role))
  return hasRole ? <Outlet /> : <ForbiddenPage />
}
