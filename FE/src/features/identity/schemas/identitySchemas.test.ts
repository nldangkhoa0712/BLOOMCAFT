import { describe, expect, it } from 'vitest'

import { forgotPasswordSchema, resetPasswordSchema } from '@/features/identity/schemas/identitySchemas'

describe('forgotPasswordSchema', () => {
  it('chuẩn hoá email và từ chối email sai định dạng', () => {
    expect(forgotPasswordSchema.parse({ email: ' Khach@Example.COM ' }).email).toBe('khach@example.com')
    expect(forgotPasswordSchema.safeParse({ email: 'khong-phai-email' }).success).toBe(false)
  })
})

describe('resetPasswordSchema', () => {
  const valid = { confirmPassword: 'Valid@Test123', otp: '123456', password: 'Valid@Test123' }

  it('chấp nhận OTP 6 chữ số và mật khẩu đúng policy', () => {
    expect(resetPasswordSchema.safeParse(valid).success).toBe(true)
  })

  it('từ chối OTP sai định dạng', () => {
    expect(resetPasswordSchema.safeParse({ ...valid, otp: '12345' }).success).toBe(false)
    expect(resetPasswordSchema.safeParse({ ...valid, otp: '12a456' }).success).toBe(false)
  })

  it('từ chối mật khẩu yếu hoặc xác nhận không khớp', () => {
    expect(resetPasswordSchema.safeParse({ ...valid, confirmPassword: 'yeu', password: 'yeu' }).success).toBe(false)
    expect(resetPasswordSchema.safeParse({ ...valid, confirmPassword: 'Valid@Test124' }).success).toBe(false)
  })
})
