import { Box, Text } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'

import { env } from '@/shared/config/env'

interface GoogleIdentity {
  accounts: {
    id: {
      initialize: (config: { callback: (response: { credential?: string }) => void; client_id: string }) => void
      renderButton: (
        parent: HTMLElement,
        options: { locale?: string; shape?: string; size?: string; text?: string; theme?: string; width?: number },
      ) => void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

const GSI_SRC = 'https://accounts.google.com/gsi/client'

let scriptPromise: Promise<void> | null = null

/** Tải thư viện Google Identity Services một lần cho cả ứng dụng. */
function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()

  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GSI_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      scriptPromise = null
      reject(new Error('Không tải được Google'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

interface GoogleSignInButtonProps {
  /** Nhận ID token của Google; ném lỗi nếu BE từ chối để nút hiển thị thông báo. */
  onCredential: (idToken: string) => Promise<void>
}

/** Nút "Tiếp tục với Google". Không có `VITE_GOOGLE_CLIENT_ID` thì không hiển thị gì. */
export function GoogleSignInButton({ onCredential }: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const handlerRef = useRef(onCredential)
  const [error, setError] = useState<string | null>(null)
  const clientId = env.googleClientId

  useEffect(() => {
    handlerRef.current = onCredential
  })

  useEffect(() => {
    if (!clientId) return
    let cancelled = false

    loadGoogleScript()
      .then(() => {
        const container = containerRef.current
        if (cancelled || !container || !window.google) return

        window.google.accounts.id.initialize({
          callback: ({ credential }) => {
            if (!credential) return
            setError(null)
            handlerRef.current(credential).catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : 'Đăng nhập Google thất bại')
            })
          },
          client_id: clientId,
        })
        window.google.accounts.id.renderButton(container, {
          locale: 'vi',
          shape: 'pill',
          size: 'large',
          text: 'continue_with',
          theme: 'outline',
          width: Math.min(Math.round(container.clientWidth) || 320, 400),
        })
      })
      .catch(() => {
        if (!cancelled) setError('Không tải được nút đăng nhập Google. Vui lòng thử lại sau.')
      })

    return () => {
      cancelled = true
    }
  }, [clientId])

  if (!clientId) return null

  return (
    <Box>
      <Box display="flex" justifyContent="center" ref={containerRef} w="full" />
      {error ? (
        <Text aria-live="polite" color="primary.main" fontSize="sm" mt="2" role="alert" textAlign="center">
          {error}
        </Text>
      ) : null}
    </Box>
  )
}
