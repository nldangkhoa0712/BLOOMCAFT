export interface LoginCommand {
  email: string
  password: string
  /** Chọn thì phiên đăng nhập được giữ 30 ngày; không chọn thì hết khi đóng trình duyệt (tối đa 1 ngày). */
  rememberMe?: boolean
}

export interface GoogleLoginCommand {
  /** ID token (JWT) do Google Identity Services trả về. */
  idToken: string
  rememberMe?: boolean
}

export interface ResetPasswordCommand {
  email: string
  newPassword: string
  otp: string
}

export interface IdentityProfile {
  avatarUrl: string | null
  email: string
  fullName: string
  id: string
  phone: string | null
  roles: Array<'ADMIN' | 'CUSTOMER' | 'FLORIST'>
}

export interface LoginResult {
  accessToken: string
  profile: IdentityProfile
}

export interface UpdateProfileCommand {
  fullName: string
  phone: string
}

export interface RegisterCommand {
  confirmPassword: string
  email: string
  fullName: string
  password: string
}
