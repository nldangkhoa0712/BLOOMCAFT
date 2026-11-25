import { ChakraProvider } from '@chakra-ui/react'
import { configureStore } from '@reduxjs/toolkit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToString } from 'react-dom/server'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { bloomCraftSystem } from '@/app/theme/system'
import { identityKeys } from '@/features/identity/hooks/identityKeys'
import { ProtectedRoute } from '@/features/identity/routes/ProtectedRoute'
import authReducer, {
  sessionAuthenticated,
  sessionCleared,
} from '@/features/identity/store/authSlice'
import type { IdentityProfile } from '@/features/identity/types/identity'

function renderRoute(options: {
  allowedRoles?: IdentityProfile['roles']
  authenticated: boolean
  roles?: IdentityProfile['roles']
}) {
  const store = configureStore({ reducer: { auth: authReducer } })
  store.dispatch(options.authenticated ? sessionAuthenticated('token') : sessionCleared())

  const queryClient = new QueryClient()
  if (options.roles) {
    queryClient.setQueryData<IdentityProfile>(identityKeys.profile(), {
      avatarUrl: null,
      email: 'user@example.com',
      fullName: 'Người dùng',
      id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
      phone: null,
      roles: options.roles,
    })
  }

  return renderToString(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <ChakraProvider value={bloomCraftSystem}>
          <MemoryRouter initialEntries={['/khu-vuc']}>
            <Routes>
              <Route element={<ProtectedRoute allowedRoles={options.allowedRoles} />}>
                <Route element={<p>NOI-DUNG-BAO-VE</p>} path="/khu-vuc" />
              </Route>
              <Route element={<p>TRANG-DANG-NHAP</p>} path="/login" />
            </Routes>
          </MemoryRouter>
        </ChakraProvider>
      </QueryClientProvider>
    </Provider>,
  )
}

describe('ProtectedRoute', () => {
  it('cho phép người đã đăng nhập khi không yêu cầu role', () => {
    const html = renderRoute({ authenticated: true, roles: ['CUSTOMER'] })

    expect(html).toContain('NOI-DUNG-BAO-VE')
  })

  it('cho phép khi người dùng có role được phép', () => {
    const html = renderRoute({
      allowedRoles: ['ADMIN'],
      authenticated: true,
      roles: ['ADMIN'],
    })

    expect(html).toContain('NOI-DUNG-BAO-VE')
  })

  it('hiển thị trang 403 khi thiếu role', () => {
    const html = renderRoute({
      allowedRoles: ['ADMIN'],
      authenticated: true,
      roles: ['CUSTOMER'],
    })

    expect(html).not.toContain('NOI-DUNG-BAO-VE')
    expect(html).toContain('403')
  })
})
