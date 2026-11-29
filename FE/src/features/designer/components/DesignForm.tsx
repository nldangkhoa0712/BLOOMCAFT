import { Box, Field, Input, Text, Textarea, VStack } from '@chakra-ui/react'
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { ChoiceChips } from '@/features/designer/components/ChoiceChips'
import { GeneratingPanel } from '@/features/designer/components/GeneratingPanel'
import {
  MAX_COLORS,
  PROMPT_MAX_LENGTH,
  colorOptions,
  defaultDesignValues,
  designFormSchema,
  occasionOptions,
  recipientOptions,
  styleOptions,
  toCreateDesignPayload,
  type DesignFormValues,
} from '@/features/designer/schemas/designSchema'
import type { CreateDesignPayload } from '@/features/designer/types/design'
import { designErrorMessage, extractDesignId } from '@/features/designer/utils/designHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useForm, zodResolver } from '@/shared/forms/schema'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

interface DesignFormProps {
  /** Ném lỗi nếu tạo thất bại; form tự hiển thị lỗi. */
  onSubmit: (payload: CreateDesignPayload) => Promise<void>
}

interface FormFailure {
  designId: string | null
  message: string
}

export function DesignForm({ onSubmit }: DesignFormProps) {
  const [failure, setFailure] = useState<FormFailure | null>(null)

  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = useForm<DesignFormValues>({
    defaultValues: defaultDesignValues,
    mode: 'onBlur',
    resolver: zodResolver(designFormSchema),
    reValidateMode: 'onChange',
  })

  const promptLength = watch('prompt').length
  const colors = watch('colors')
  const occasion = watch('occasion')
  const recipientType = watch('recipientType')
  const style = watch('style')

  async function submit(values: DesignFormValues) {
    setFailure(null)

    try {
      await onSubmit(toCreateDesignPayload(values))
    } catch (error) {
      const apiError = normalizeApiError(error)

      if (apiError.code === 'BUDGET_TOO_LOW') {
        setError('budget', { message: apiError.message, type: 'server' })
        return
      }
      if (apiError.fieldIssues?.budget) {
        setError('budget', { message: apiError.fieldIssues.budget, type: 'server' })
        return
      }
      setFailure({
        designId: extractDesignId(apiError.details),
        message:
          apiError.code === 'DESIGN_RATE_LIMITED' ? apiError.message : designErrorMessage(apiError.code, apiError.message),
      })
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      <VStack align="stretch" gap="6">
        {failure ? (
          <Box display="grid" gap="2">
            <FormErrorAlert message={failure.message} />
            {failure.designId ? (
              <Text color="text.body" fontSize="sm">
                Yêu cầu của bạn đã được lưu.{' '}
                <Link className="text-primary-main underline" to={`/designer/${failure.designId}`}>
                  Mở thiết kế để thử lại
                </Link>
              </Text>
            ) : null}
          </Box>
        ) : null}

        <Field.Root invalid={Boolean(errors.prompt)} required>
          <Field.Label color="text.body" fontWeight="semibold">
            Bạn muốn bó hoa như thế nào? <Field.RequiredIndicator />
          </Field.Label>
          <Textarea
            {...register('prompt')}
            {...inputStyle}
            disabled={isSubmitting}
            id="designer-prompt"
            maxLength={PROMPT_MAX_LENGTH}
            placeholder="Ví dụ: Bó hoa tặng mẹ nhân dịp 8/3, tông hồng pastel nhẹ nhàng, có thêm chút xanh lá"
            rows={5}
          />
          {errors.prompt ? <Field.ErrorText color="primary.main">{errors.prompt.message}</Field.ErrorText> : null}
          <Field.HelperText color="text.muted">
            {promptLength}/{PROMPT_MAX_LENGTH} ký tự. Đừng nhập thông tin cá nhân như số điện thoại hoặc địa chỉ.
          </Field.HelperText>
        </Field.Root>

        <Field.Root invalid={Boolean(errors.budget)}>
          <Field.Label color="text.body" fontWeight="semibold">
            Ngân sách tối đa (VNĐ) <Field.RequiredIndicator fallback="(không bắt buộc)" />
          </Field.Label>
          <Input
            {...register('budget')}
            {...inputStyle}
            disabled={isSubmitting}
            id="designer-budget"
            inputMode="numeric"
            placeholder="Ví dụ: 500000"
          />
          {errors.budget ? <Field.ErrorText color="primary.main">{errors.budget.message}</Field.ErrorText> : null}
          <Field.HelperText color="text.muted">
            Mọi phương án sẽ không vượt quá mức này. Để trống nếu bạn chưa có ngân sách cụ thể.
          </Field.HelperText>
        </Field.Root>

        <ChoiceChips
          disabled={isSubmitting}
          label="Màu chủ đạo (không bắt buộc)"
          max={MAX_COLORS}
          multiple
          onChange={(next) => setValue('colors', next, { shouldValidate: true })}
          options={colorOptions}
          value={colors}
        />

        <ChoiceChips
          disabled={isSubmitting}
          label="Dịp tặng (không bắt buộc)"
          onChange={(next) => setValue('occasion', next[0] ?? '')}
          options={occasionOptions}
          value={occasion ? [occasion] : []}
        />

        <ChoiceChips
          disabled={isSubmitting}
          label="Người nhận (không bắt buộc)"
          onChange={(next) => setValue('recipientType', next[0] ?? '')}
          options={recipientOptions}
          value={recipientType ? [recipientType] : []}
        />

        <ChoiceChips
          disabled={isSubmitting}
          label="Phong cách (không bắt buộc)"
          onChange={(next) => setValue('style', next[0] ?? '')}
          options={styleOptions}
          value={style ? [style] : []}
        />

        {isSubmitting ? (
          <GeneratingPanel />
        ) : (
          <PrimaryButton size="lg" type="submit" w={{ base: 'full', md: 'auto' }}>
            <Sparkles aria-hidden size={18} />
            Thiết kế bó hoa
          </PrimaryButton>
        )}
      </VStack>
    </form>
  )
}
