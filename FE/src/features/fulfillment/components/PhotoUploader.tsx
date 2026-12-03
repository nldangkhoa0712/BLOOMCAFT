import { Box, Checkbox, Input, Text } from '@chakra-ui/react'
import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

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

/** Chọn ảnh, xem trước rồi mới tải lên để tránh đăng nhầm ảnh. */
export function PhotoUploader({ disabled, onUpload, stepLabel }: PhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [caption, setCaption] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState<{ file: File; url: string } | null>(null)

  useEffect(() => {
    if (!pending) return undefined
    return () => URL.revokeObjectURL(pending.url)
  }, [pending])

  function resetInput() {
    if (inputRef.current) inputRef.current.value = ''
  }

  function handleSelect(file: File | undefined) {
    if (!file) return
    const problem = validatePhotoFile(file)
    resetInput()
    if (problem) {
      setPending(null)
      return setError(problem)
    }
    setError(null)
    setPending({ file, url: URL.createObjectURL(file) })
  }

  function cancel() {
    setPending(null)
    setError(null)
    resetInput()
  }

  async function confirm() {
    if (!pending) return
    setError(null)
    setUploading(true)
    try {
      await onUpload({ ...(caption.trim() ? { caption: caption.trim() } : {}), file: pending.file, isPublic })
      setCaption('')
      setPending(null)
    } catch (failure) {
      setError(normalizeApiError(failure).message)
    } finally {
      setUploading(false)
      resetInput()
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
        <PrimaryButton
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          size="sm"
          type="button"
          variant={pending ? 'outline' : 'solid'}
        >
          <Camera aria-hidden size={16} />
          {pending ? 'Chọn ảnh khác' : 'Chọn ảnh'}
        </PrimaryButton>
        <input
          accept={ALLOWED_PHOTO_TYPES.join(',')}
          aria-label={`Chọn ảnh cho bước ${stepLabel}`}
          className="sr-only"
          onChange={(event) => handleSelect(event.target.files?.[0])}
          ref={inputRef}
          type="file"
        />
      </Box>

      {pending ? (
        <Box alignItems="center" display="flex" flexWrap="wrap" gap="3" mt="3">
          <img
            alt={`Xem trước ảnh bước ${stepLabel}`}
            className="h-24 w-24 rounded-lg object-cover"
            src={pending.url}
          />
          <Box display="grid" gap="1">
            <Text color="text.body" fontSize="sm">
              {pending.file.name}
            </Text>
            <Text color="text.muted" fontSize="xs">
              {isPublic ? 'Khách sẽ xem được ảnh này.' : 'Ảnh chỉ hiển thị nội bộ.'}
            </Text>
            <Box display="flex" gap="2" mt="1">
              <PrimaryButton disabled={disabled} loading={uploading} loadingText="Đang tải…" onClick={() => void confirm()} size="sm" type="button">
                Tải lên
              </PrimaryButton>
              <PrimaryButton disabled={uploading} onClick={cancel} size="sm" type="button" variant="outline">
                Huỷ
              </PrimaryButton>
            </Box>
          </Box>
        </Box>
      ) : null}

      <Text color="text.muted" fontSize="xs" mt="2">
        JPG, PNG hoặc WebP, tối đa 5MB. Ảnh mặc định chỉ nội bộ; chọn "Hiện cho khách" để khách xem ở đơn hàng.
      </Text>
    </Box>
  )
}
