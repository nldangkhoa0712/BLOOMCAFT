import { z } from 'zod'

const environmentSchema = z.object({
  VITE_API_BASE_URL: z.string().trim().url().or(z.literal('')).default(''),
  /** Google OAuth Client ID (công khai). Để trống thì ẩn nút "Tiếp tục với Google". */
  VITE_GOOGLE_CLIENT_ID: z.string().trim().default(''),
})

const parsedEnvironment = environmentSchema.parse(import.meta.env)

export const env = Object.freeze({
  apiBaseUrl: parsedEnvironment.VITE_API_BASE_URL.replace(/\/$/, ''),
  googleClientId: parsedEnvironment.VITE_GOOGLE_CLIENT_ID,
})
