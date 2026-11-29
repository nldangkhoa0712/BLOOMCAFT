import { Field, Input, Text, VStack } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { identityService } from '@/features/identity/api/identityService'
import { AuthLayout } from '@/features/identity/components/AuthLayout'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { PasswordField } from '@/features/identity/components/PasswordField'
import { PasswordRequirements } from '@/features/identity/components/PasswordRequirements'
import {
  type ForgotPasswordFormValues,
  type ResetPasswordFormValues,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@/features/identity/schemas/identitySchemas'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

/** Khoảng chờ trước khi cho gửi lại mã, khớp giới hạn 60 giây của BE. */
const RESEND_SECONDS = 60

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _invalid: { borderColor: 'primary.main' },
} as const

function RequestOtpForm({ onSent }: { onSent: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<ForgotPasswordFormValues>({
    defaultValues: { email: '' },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(forgotPasswordSchema),
  })

  const submit = async (values: ForgotPasswordFormValues) => {
    setFormError(null)
    try {
      await identityService.forgotPassword(values.email)
      onSent(values.email)
    } catch (error) {
      setFormError(normalizeApiError(error).message)
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      <VStack align="stretch" gap="5">
        {formError ? <FormErrorAlert message={formError} /> : null}
        <Field.Root invalid={Boolean(errors.email)}>
          <Field.Label color="text.body" fontWeight="semibold">
            Email
          </Field.Label>
          <Input
            {...register('email')}
            {...inputStyle}
            aria-describedby={errors.email ? 'forgot-email-error' : undefined}
            autoComplete="email"
            id="forgot-email"
            inputMode="email"
            placeholder="ban@example.com"
            type="email"
          />
          {errors.email ? (
            <Field.ErrorText color="primary.main" id="forgot-email-error">
              {errors.email.message}
            </Field.ErrorText>
          ) : null}
        </Field.Root>
        <PrimaryButton
          disabled={isSubmitting}
          loading={isSubmitting}
          loadingText="Đang gửi mã…"
          size="lg"
          type="submit"
          width="full"
        >
          Gửi mã OTP
        </PrimaryButton>
      </VStack>
    </form>
  )
}

function ResetPasswordForm({ email, onChangeEmail }: { email: string; onChangeEmail: () => void }) {
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(RESEND_SECONDS)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    watch,
  } = useForm<ResetPasswordFormValues>({
    defaultValues: { confirmPassword: '', otp: '', password: '' },
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(resetPasswordSchema),
  })
  const password = watch('password')

  useEffect(() => {
    if (resendIn <= 0) return
    const timer = window.setTimeout(() => setResendIn((seconds) => seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [resendIn])

  const submit = async (values: ResetPasswordFormValues) => {
    setFormError(null)
    try {
      await identityService.resetPassword({ email, newPassword: values.password, otp: values.otp })
      navigate('/login', { replace: true, state: { email, passwordReset: true } })
    } catch (error) {
      setFormError(normalizeApiError(error).message)
    }
  }

  const resend = async () => {
    setFormError(null)
    setResendMessage(null)
    try {
      await identityService.forgotPassword(email)
      setResendIn(RESEND_SECONDS)
      setResendMessage('Nếu email đã đăng ký, mã OTP mới đã được gửi.')
    } catch (error) {
      setFormError(normalizeApiError(error).message)
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      <VStack align="stretch" gap="5">
        <Text
          aria-live="polite"
          bg="background.secondary"
          borderColor="border.default"
          borderRadius="lg"
          borderWidth="1px"
          color="text.body"
          fontSize="sm"
          p="3"
          role="status"
        >
          Nếu <strong>{email}</strong> đã đăng ký, chúng tôi đã gửi mã OTP gồm 6 chữ số (hiệu lực 10 phút).{' '}
          <button
            className="font-semibold text-primary-main underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
            onClick={onChangeEmail}
            type="button"
          >
            Đổi email
          </button>
        </Text>

        {formError ? <FormErrorAlert message={formError} /> : null}

        <Field.Root invalid={Boolean(errors.otp)}>
          <Field.Label color="text.body" fontWeight="semibold">
            Mã OTP
          </Field.Label>
          <Input
            {...register('otp')}
            {...inputStyle}
            aria-describedby={errors.otp ? 'reset-otp-error' : undefined}
            autoComplete="one-time-code"
            id="reset-otp"
            inputMode="numeric"
            letterSpacing="0.3em"
            maxLength={6}
            placeholder="000000"
          />
          {errors.otp ? (
            <Field.ErrorText color="primary.main" id="reset-otp-error">
              {errors.otp.message}
            </Field.ErrorText>
          ) : null}
        </Field.Root>

        <PasswordField
          autoComplete="new-password"
          error={errors.password?.message}
          id="reset-password"
          label="Mật khẩu mới"
          onValueChange={() => setFormError(null)}
          placeholder="Tạo mật khẩu mới"
          registration={register('password')}
        />
        {password.length > 0 ? <PasswordRequirements password={password} /> : null}

        <PasswordField
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          id="reset-confirm-password"
          label="Xác nhận mật khẩu mới"
          onValueChange={() => setFormError(null)}
          placeholder="Nhập lại mật khẩu mới"
          registration={register('confirmPassword')}
        />

        <PrimaryButton
          disabled={isSubmitting}
          loading={isSubmitting}
          loadingText="Đang đổi mật khẩu…"
          size="lg"
          type="submit"
          width="full"
        >
          Đổi mật khẩu
        </PrimaryButton>

        <Text color="text.muted" fontSize="sm" textAlign="center">
          Chưa nhận được mã?{' '}
          <button
            className="font-semibold text-primary-main underline underline-offset-4 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
            disabled={resendIn > 0 || isSubmitting}
            onClick={() => void resend()}
            type="button"
          >
            {resendIn > 0 ? `Gửi lại sau ${resendIn}s` : 'Gửi lại mã'}
          </button>
        </Text>
        {resendMessage ? (
          <Text aria-live="polite" color="text.muted" fontSize="sm" role="status" textAlign="center">
            {resendMessage}
          </Text>
        ) : null}
      </VStack>
    </form>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState<string | null>(null)

  return (
    <AuthLayout
      description={
        email
          ? 'Nhập mã OTP trong email và đặt mật khẩu mới. Sau khi đổi, bạn cần đăng nhập lại trên mọi thiết bị.'
          : 'Nhập email đã đăng ký, chúng tôi sẽ gửi mã OTP để bạn đặt lại mật khẩu.'
      }
      eyebrow="Khôi phục tài khoản"
      footer={
        <Text color="text.muted" textAlign="center">
          Nhớ mật khẩu rồi?{' '}
          <Link className="font-semibold text-primary-main underline-offset-4 hover:underline" to="/login">
            Đăng nhập
          </Link>
        </Text>
      }
      title="Quên mật khẩu"
    >
      {email ? (
        <ResetPasswordForm email={email} onChangeEmail={() => setEmail(null)} />
      ) : (
        <RequestOtpForm onSent={setEmail} />
      )}
    </AuthLayout>
  )
}
