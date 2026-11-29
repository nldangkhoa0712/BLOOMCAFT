import axios, { type InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'

import { createIdentityService } from '@/features/identity/api/identityService'

describe('identityService', () => {
  it('đăng ký đúng endpoint mà không gửi confirmPassword', async () => {
    const requests: InternalAxiosRequestConfig[] = []
    const client = axios.create({
      adapter: async (config) => {
        requests.push(config)
        return {
          config,
          data: { success: true },
          headers: {},
          status: 201,
          statusText: 'Created',
        }
      },
    })
    const service = createIdentityService(client)

    await service.register({
      confirmPassword: 'Valid@123',
      email: 'customer@example.com',
      fullName: 'Bloom Customer',
      password: 'Valid@123',
    })

    expect(requests[0]?.url).toBe('/api/v1/identity/register')
    expect(JSON.parse(String(requests[0]?.data))).toEqual({
      email: 'customer@example.com',
      fullName: 'Bloom Customer',
      password: 'Valid@123',
    })
  })

  it('parse response đăng nhập thành domain result', async () => {
    const client = axios.create({
      adapter: async (config) => ({
        config,
        data: {
          success: true,
          data: {
            accessToken: 'access-token',
            profile: {
              avatarUrl: null,
              email: 'customer@example.com',
              fullName: 'Bloom Customer',
              id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
              phone: null,
              roles: ['CUSTOMER'],
            },
          },
        },
        headers: {},
        status: 200,
        statusText: 'OK',
      }),
    })
    const service = createIdentityService(client)

    const result = await service.login({
      email: 'customer@example.com',
      password: 'Valid@123',
    })

    expect(result).toEqual({
      accessToken: 'access-token',
      profile: {
        avatarUrl: null,
        email: 'customer@example.com',
        fullName: 'Bloom Customer',
        id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
        phone: null,
        roles: ['CUSTOMER'],
      },
    })
  })

  it('gửi rememberMe lên API đăng nhập', async () => {
    const bodies: unknown[] = []
    const client = axios.create({
      adapter: async (config) => {
        bodies.push(JSON.parse(String(config.data)))
        return {
          config,
          data: {
            data: {
              accessToken: 'access-token',
              profile: {
                avatarUrl: null,
                email: 'customer@example.com',
                fullName: 'Bloom Customer',
                id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
                phone: null,
                roles: ['CUSTOMER'],
              },
            },
            success: true,
          },
          headers: {},
          status: 200,
          statusText: 'OK',
        }
      },
    })

    await createIdentityService(client).login({
      email: 'customer@example.com',
      password: 'Valid@123',
      rememberMe: true,
    })

    expect(bodies[0]).toMatchObject({ rememberMe: true })
  })

  it('quên mật khẩu và đặt lại mật khẩu gọi đúng đường dẫn, không gửi token cũ', async () => {
    const requests: Array<{ url?: string; body: unknown; skipAuth?: boolean }> = []
    const client = axios.create({
      adapter: async (config) => {
        requests.push({ body: JSON.parse(String(config.data)), skipAuth: config.skipAuth, url: config.url })
        return { config, data: { success: true }, headers: {}, status: 200, statusText: 'OK' }
      },
    })
    const service = createIdentityService(client)

    await service.forgotPassword('customer@example.com')
    await service.resetPassword({ email: 'customer@example.com', newPassword: 'Valid@Test123', otp: '123456' })

    expect(requests[0]).toMatchObject({
      body: { email: 'customer@example.com' },
      skipAuth: true,
      url: '/api/v1/identity/forgot-password',
    })
    expect(requests[1]).toMatchObject({
      body: { email: 'customer@example.com', newPassword: 'Valid@Test123', otp: '123456' },
      url: '/api/v1/identity/reset-password',
    })
  })

  it('giữ mã lỗi INVALID_OTP khi đặt lại mật khẩu thất bại', async () => {
    const client = axios.create({
      adapter: async (config) => {
        throw new axios.AxiosError('failed', 'ERR_BAD_REQUEST', config, null, {
          config,
          data: { error: { code: 'INVALID_OTP', message: 'Mã OTP không đúng hoặc đã hết hạn' }, success: false },
          headers: {},
          status: 400,
          statusText: 'Bad Request',
        })
      },
    })

    await expect(
      createIdentityService(client).resetPassword({ email: 'a@b.co', newPassword: 'Valid@Test123', otp: '000000' }),
    ).rejects.toMatchObject({ code: 'INVALID_OTP', status: 400 })
  })

  it('đăng nhập Google gửi idToken tới /identity/google và trả phiên đăng nhập', async () => {
    const requests: Array<{ url?: string; body: unknown }> = []
    const client = axios.create({
      adapter: async (config) => {
        requests.push({ body: JSON.parse(String(config.data)), url: config.url })
        return {
          config,
          data: {
            data: {
              accessToken: 'access-token',
              profile: {
                avatarUrl: 'https://example.com/a.png',
                email: 'customer@example.com',
                fullName: 'Bloom Customer',
                id: 'b75659a2-2a83-47a5-93ad-37ebfd2224cf',
                phone: null,
                roles: ['CUSTOMER'],
              },
            },
            success: true,
          },
          headers: {},
          status: 200,
          statusText: 'OK',
        }
      },
    })

    const result = await createIdentityService(client).loginWithGoogle({ idToken: 'google-id-token', rememberMe: false })

    expect(result.accessToken).toBe('access-token')
    expect(requests[0]).toMatchObject({
      body: { idToken: 'google-id-token', rememberMe: false },
      url: '/api/v1/identity/google',
    })
  })

  it('từ chối response đăng nhập sai contract', async () => {
    const client = axios.create({
      adapter: async (config) => ({
        config,
        data: { success: true, data: { profile: null } },
        headers: {},
        status: 200,
        statusText: 'OK',
      }),
    })
    const service = createIdentityService(client)

    await expect(
      service.login({ email: 'customer@example.com', password: 'Valid@123' }),
    ).rejects.toMatchObject({ code: 'UNKNOWN_ERROR' })
  })
})
