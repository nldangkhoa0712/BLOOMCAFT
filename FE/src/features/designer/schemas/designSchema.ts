import type { CreateDesignPayload } from '@/features/designer/types/design'
import { formatVnd } from '@/shared/lib/formatPrice'
import { z } from '@/shared/forms/schema'

export const PROMPT_MIN_LENGTH = 10
export const PROMPT_MAX_LENGTH = 1000
export const MAX_COLORS = 6
export const MAX_BUDGET_VND = 100_000_000
/** Giá thấp nhất BE có thể bán (công 50.000đ x 1,3). Ngân sách thấp hơn không thể tạo được phương án. */
export const MIN_BUDGET_VND = 65_000

/**
 * Đọc ô ngân sách: chấp nhận dấu chấm, phẩy, khoảng trắng và chữ "đ" làm phân cách (ví dụ `500.000đ`).
 * Trả `null` khi để trống, `NaN` khi có ký tự lạ.
 */
export function parseBudgetInput(text: string): number | null {
  const cleaned = text.trim().replace(/[\s.,]/g, '').replace(/(đ|vnd|vnđ)$/i, '')
  if (cleaned === '') return null
  return /^\d+$/.test(cleaned) ? Number(cleaned) : Number.NaN
}

export const designFormSchema = z.object({
  budget: z.string().superRefine((text, context) => {
    const value = parseBudgetInput(text)
    if (value === null) return
    if (Number.isNaN(value)) {
      context.addIssue({ code: 'custom', message: 'Ngân sách chỉ gồm chữ số, ví dụ 500000' })
    } else if (value < MIN_BUDGET_VND) {
      context.addIssue({
        code: 'custom',
        message: `Ngân sách tối thiểu là ${formatVnd(String(MIN_BUDGET_VND))} để tạo được một bó hoa`,
      })
    } else if (value > MAX_BUDGET_VND) {
      context.addIssue({ code: 'custom', message: `Ngân sách tối đa là ${formatVnd(String(MAX_BUDGET_VND))}` })
    }
  }),
  colors: z.array(z.string()).max(MAX_COLORS, `Chọn tối đa ${MAX_COLORS} màu`),
  occasion: z.string(),
  prompt: z
    .string()
    .trim()
    .min(PROMPT_MIN_LENGTH, `Hãy mô tả bó hoa bạn muốn (ít nhất ${PROMPT_MIN_LENGTH} ký tự)`)
    .max(PROMPT_MAX_LENGTH, `Tối đa ${PROMPT_MAX_LENGTH} ký tự`),
  recipientType: z.string(),
  style: z.string(),
})

export type DesignFormValues = z.infer<typeof designFormSchema>

export const defaultDesignValues: DesignFormValues = {
  budget: '',
  colors: [],
  occasion: '',
  prompt: '',
  recipientType: '',
  style: '',
}

/** Bỏ các ô trống để không gửi chuỗi rỗng lên BE. */
export function toCreateDesignPayload(values: DesignFormValues): CreateDesignPayload {
  const budget = parseBudgetInput(values.budget)
  const occasion = values.occasion.trim()
  const recipientType = values.recipientType.trim()
  const style = values.style.trim()

  return {
    colors: values.colors,
    prompt: values.prompt.trim(),
    ...(budget === null || Number.isNaN(budget) ? {} : { budget }),
    ...(occasion === '' ? {} : { occasion }),
    ...(recipientType === '' ? {} : { recipientType }),
    ...(style === '' ? {} : { style }),
  }
}

/** Gợi ý chọn nhanh. Người dùng vẫn có thể bỏ trống. */
export const occasionOptions = ['Sinh nhật', 'Kỷ niệm', 'Cảm ơn', 'Chúc mừng', 'Xin lỗi', 'Khai trương', 'Tình yêu']
export const recipientOptions = ['Mẹ', 'Người yêu', 'Bạn bè', 'Đồng nghiệp', 'Thầy cô', 'Đối tác']
export const styleOptions = ['Nhẹ nhàng', 'Sang trọng', 'Hiện đại', 'Tối giản', 'Cổ điển', 'Mộc mạc']
export const colorOptions = ['Hồng', 'Đỏ', 'Trắng', 'Vàng', 'Cam', 'Tím', 'Xanh', 'Kem']
