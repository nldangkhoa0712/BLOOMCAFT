import { Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import {
  useDeleteImageMutation,
  useReorderImagesMutation,
  useUpdateImageMutation,
  useUploadImageMutation,
} from '@/features/admin/hooks/useAdminCatalog'
import type { AdminProductImage } from '@/features/admin/types/admin'
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_PRODUCT_IMAGES,
  moveItem,
  validateImageFile,
} from '@/features/admin/utils/adminHelpers'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface ProductImageManagerProps {
  images: AdminProductImage[]
  productId: string
  productName: string
}

export function ProductImageManager({ images, productId, productName }: ProductImageManagerProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminProductImage | null>(null)

  const upload = useUploadImageMutation(productId)
  const update = useUpdateImageMutation(productId)
  const reorder = useReorderImagesMutation(productId)
  const remove = useDeleteImageMutation(productId)

  // Hiển thị theo sort_order để nút lên/xuống phản ánh đúng thứ tự lưu.
  const ordered = [...images].sort((a, b) => a.sortOrder - b.sortOrder)
  const remainingSlots = MAX_PRODUCT_IMAGES - images.length
  const busy = uploading || update.isPending || reorder.isPending || remove.isPending

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length === 0) return

    setError(null)
    const messages: string[] = []
    const accepted = files.slice(0, remainingSlots)
    if (files.length > accepted.length) {
      messages.push(`Chỉ còn ${remainingSlots} vị trí ảnh, các ảnh vượt quá đã bị bỏ qua.`)
    }

    setUploading(true)
    for (const file of accepted) {
      const invalid = validateImageFile(file)
      if (invalid) {
        messages.push(`${file.name}: ${invalid}`)
        continue
      }

      try {
        await upload.mutateAsync({ altText: productName, file })
      } catch (uploadError) {
        messages.push(`${file.name}: ${normalizeApiError(uploadError).message}`)
        break
      }
    }
    setUploading(false)

    if (messages.length > 0) setError(messages.join(' '))
  }

  function run<T>(action: Promise<T>) {
    setError(null)
    action.catch((actionError: unknown) => setError(normalizeApiError(actionError).message))
  }

  function confirmDelete() {
    if (!deleteTarget) return

    setError(null)
    remove.mutate(deleteTarget.id, {
      onError: (deleteError) => setError(normalizeApiError(deleteError).message),
      onSettled: () => setDeleteTarget(null),
    })
  }

  return (
    <Box
      as="section"
      aria-labelledby="product-images-heading"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="xl"
      borderWidth="1px"
      p={{ base: '4', md: '6' }}
    >
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="4">
        <Box>
          <Heading as="h2" color="text.heading" id="product-images-heading" size="lg">
            Hình ảnh sản phẩm
          </Heading>
          <Text color="text.muted" fontSize="sm">
            {images.length}/{MAX_PRODUCT_IMAGES} ảnh · JPG, PNG hoặc WebP, tối đa 5MB mỗi ảnh. Ảnh đầu tiên được dùng làm
            ảnh chính.
          </Text>
        </Box>
        <PrimaryButton
          disabled={busy || remainingSlots <= 0}
          loading={uploading}
          loadingText="Đang tải lên…"
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus aria-hidden size={18} />
          Tải ảnh lên
        </PrimaryButton>
        <input
          accept={ACCEPTED_IMAGE_TYPES.join(',')}
          aria-label="Chọn ảnh sản phẩm"
          className="sr-only"
          multiple
          onChange={(event) => void handleFiles(event)}
          ref={fileInput}
          tabIndex={-1}
          type="file"
        />
      </HStack>

      {error ? (
        <Text
          borderColor="primary.main"
          borderRadius="lg"
          borderWidth="1px"
          color="text.body"
          fontSize="sm"
          mb="4"
          p="3"
          role="alert"
        >
          {error}
        </Text>
      ) : null}

      {ordered.length === 0 ? (
        <Text color="text.muted" role="status" textAlign="center" py="8">
          Sản phẩm chưa có ảnh. Hãy tải ảnh đầu tiên lên.
        </Text>
      ) : (
        <Box
          as="ul"
          display="grid"
          gap="4"
          gridTemplateColumns={{ base: 'repeat(1, minmax(0, 1fr))', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }}
          listStyleType="none"
          m="0"
          p="0"
        >
          {ordered.map((image, index) => (
            <Box
              as="li"
              borderColor={image.isPrimary ? 'primary.main' : 'border.default'}
              borderRadius="lg"
              borderWidth="1px"
              key={image.id}
              overflow="hidden"
            >
              <Box bg="background.secondary" position="relative">
                <img
                  alt={image.altText ?? productName}
                  className="aspect-square w-full object-cover"
                  loading="lazy"
                  src={image.secureUrl}
                />
                {image.isPrimary ? (
                  <Text
                    bg="primary.soft"
                    borderRadius="full"
                    color="primary.onSoft"
                    fontSize="xs"
                    fontWeight="semibold"
                    left="2"
                    position="absolute"
                    px="2.5"
                    py="0.5"
                    top="2"
                  >
                    Ảnh chính
                  </Text>
                ) : null}
              </Box>
              <HStack gap="1" justify="space-between" p="2">
                <HStack gap="1">
                  <Button
                    aria-label={`Chuyển ảnh ${index + 1} lên trước`}
                    disabled={busy || index === 0}
                    onClick={() =>
                      run(reorder.mutateAsync(moveItem(ordered, index, -1).map((item) => item.id)))
                    }
                    size="xs"
                    variant="ghost"
                  >
                    <ArrowUp aria-hidden size={16} />
                  </Button>
                  <Button
                    aria-label={`Chuyển ảnh ${index + 1} ra sau`}
                    disabled={busy || index === ordered.length - 1}
                    onClick={() =>
                      run(reorder.mutateAsync(moveItem(ordered, index, 1).map((item) => item.id)))
                    }
                    size="xs"
                    variant="ghost"
                  >
                    <ArrowDown aria-hidden size={16} />
                  </Button>
                </HStack>
                <HStack gap="1">
                  <Button
                    aria-label={`Đặt ảnh ${index + 1} làm ảnh chính`}
                    disabled={busy || image.isPrimary}
                    onClick={() =>
                      run(update.mutateAsync({ imageId: image.id, payload: { isPrimary: true } }))
                    }
                    size="xs"
                    variant="ghost"
                  >
                    <Star aria-hidden size={16} />
                  </Button>
                  <Button
                    aria-label={`Xóa ảnh ${index + 1}`}
                    disabled={busy}
                    onClick={() => setDeleteTarget(image)}
                    size="xs"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden size={16} />
                  </Button>
                </HStack>
              </HStack>
            </Box>
          ))}
        </Box>
      )}

      <ConfirmDialog
        confirmLabel="Xóa ảnh"
        description="Ảnh sẽ bị xóa khỏi sản phẩm và khỏi dịch vụ lưu trữ. Thao tác này không thể hoàn tác."
        loading={remove.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        open={deleteTarget !== null}
        title="Xóa ảnh sản phẩm?"
      />
    </Box>
  )
}
