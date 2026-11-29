import { Box, Checkbox, Input, Text } from '@chakra-ui/react'
import { Camera } from 'lucide-react'
import { useRef, useState } from 'react'

import { ALLOWED_PHOTO_TYPES, validatePhotoFile } from '@/features/fulfillment/utils/photo'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface PhotoUploaderProps {
  disabled?: boolean
  /** Ném lỗi nếu tải thất bại; component hiển thị lỗi. */
  onUpload: (input: { caption?: string; file: File; isPublic: boolean }) => Promise<void>
  stepLabel: string
}

export function PhotoUploader({ disabled, onUpload, stepLabel }: PhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [caption, setCaption] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) return
    const problem = validatePhotoFile(file)
    if (problem) return setError(problem)

    setError(null)
    setUploading(true)
    try {
      await onUpload({ ...(caption.trim() ? { caption: caption.trim() } : {}), file, isPublic })
      setCaption('')
    } catch (failure) {
      setError(normalizeApiError(failure).message)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <Box borderColor="border.default" borderRadius="lg" borderStyle="dashed" borderWidth="1px" mt="3" p="3">
      {error ? <FormErrorAlert message={error} /> : null}
      <Box alignItems="center" display="flex" flexWrap="wrap" gap="3" mt={error ? '2' : '0'}>
        <Input
          aria-label={`Chú thích ảnh bước ${stepLabel}`}
          bg="surface.card"
          borderColor="border.default"
          disabled={disabled || uploading}
          flex="1"
          maxLength={300}
          minW="12rem"
          onChange={(event) => setCaption(event.target.value)}
          placeholder="Chú thích (không bắt buộc)"
          size="sm"
          value={caption}
        />
        <Checkbox.Root checked={isPublic} disabled={disabled || uploading} onCheckedChange={(event) => setIsPublic(event.checked === true)}>
          <Checkbox.HiddenInput />
          <Checkbox.Control borderColor="border.default" color="primary.onSoft" _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}>
            <Checkbox.Indicator />
          </Checkbox.Control>
          <Checkbox.Label color="text.body" fontSize="sm">
            Hiện cho khách
          </Checkbox.Label>
        </Checkbox.Root>
        <PrimaryButton disabled={disabled} loading={uploading} loadingText="Đang tải…" onClick={() => inputRef.current?.click()} size="sm" type="button">
          <Camera aria-hidden size={16} />
          Thêm ảnh
        </PrimaryButton>
        <input
          accept={ALLOWED_PHOTO_TYPES.join(',')}
          aria-label={`Chọn ảnh cho bước ${stepLabel}`}
          className="sr-only"
          onChange={(event) => void handleFile(event.target.files?.[0])}
          ref={inputRef}
          type="file"
        />
      </Box>
      <Text color="text.muted" fontSize="xs" mt="2">
        JPG, PNG hoặc WebP, tối đa 5MB. Ảnh mặc định chỉ nội bộ; chọn "Hiện cho khách" để khách xem ở đơn hàng.
      </Text>
    </Box>
  )
}
