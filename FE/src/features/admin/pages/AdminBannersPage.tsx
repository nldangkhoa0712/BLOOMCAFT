import { Box, Button, Heading, HStack, Text, VStack } from '@chakra-ui/react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { BannerFormDialog } from '@/features/admin/components/BannerFormDialog'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { ActiveBadge } from '@/features/admin/components/StatusBadge'
import {
  useAdminBannersQuery,
  useCreateBannerMutation,
  useDeleteBannerMutation,
  useReorderBannersMutation,
  useReplaceBannerImageMutation,
  useUpdateBannerMutation,
} from '@/features/admin/hooks/useAdminBanners'
import { type BannerFormValues, MAX_ACTIVE_BANNERS } from '@/features/admin/schemas/bannerSchemas'
import { moveItem } from '@/features/admin/utils/adminHelpers'
import type { AdminBanner } from '@/features/banners/types/banner'
import { optimizeBannerImage } from '@/features/banners/utils/bannerImage'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type DialogState = { mode: 'closed' } | { mode: 'create' } | { banner: AdminBanner; mode: 'edit' }

export function AdminBannersPage() {
  const bannersQuery = useAdminBannersQuery()
  const createBanner = useCreateBannerMutation()
  const updateBanner = useUpdateBannerMutation()
  const replaceImage = useReplaceBannerImageMutation()
  const reorderBanners = useReorderBannersMutation()
  const deleteBanner = useDeleteBannerMutation()

  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })
  const [deleteTarget, setDeleteTarget] = useState<AdminBanner | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const banners = [...(bannersQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
  const activeCount = banners.filter((banner) => banner.isActive).length
  const busy = updateBanner.isPending || reorderBanners.isPending || deleteBanner.isPending

  function resetMessages() {
    setNotice(null)
    setActionError(null)
  }

  async function handleSubmit(values: BannerFormValues, file: File | null) {
    if (dialog.mode === 'edit') {
      const { banner } = dialog
      const subtitle = values.subtitle === '' ? null : values.subtitle
      const changed =
        values.title !== banner.title || subtitle !== banner.subtitle || values.isActive !== banner.isActive

      if (changed) {
        await updateBanner.mutateAsync({
          id: banner.id,
          payload: { isActive: values.isActive, subtitle, title: values.title },
        })
      }
      if (file) await replaceImage.mutateAsync({ file, id: banner.id })

      setNotice(`Đã cập nhật banner "${values.title}".`)
    } else if (file) {
      await createBanner.mutateAsync({
        file,
        isActive: values.isActive,
        subtitle: values.subtitle,
        title: values.title,
      })
      setNotice(`Đã tạo banner "${values.title}".`)
    }

    setDialog({ mode: 'closed' })
  }

  function toggleActive(banner: AdminBanner) {
    resetMessages()
    updateBanner.mutate(
      { id: banner.id, payload: { isActive: !banner.isActive } },
      {
        onError: (error) => setActionError(normalizeApiError(error).message),
        onSuccess: () =>
          setNotice(banner.isActive ? `Đã ẩn banner "${banner.title}".` : `Đã hiển thị banner "${banner.title}".`),
      },
    )
  }

  function move(index: number, offset: -1 | 1) {
    resetMessages()
    reorderBanners.mutate(
      moveItem(banners, index, offset).map((banner) => banner.id),
      { onError: (error) => setActionError(normalizeApiError(error).message) },
    )
  }

  function confirmDelete() {
    if (!deleteTarget) return

    resetMessages()
    deleteBanner.mutate(deleteTarget.id, {
      onError: (error) => setActionError(normalizeApiError(error).message),
      onSettled: () => setDeleteTarget(null),
      onSuccess: () => setNotice(`Đã xóa banner "${deleteTarget.title}".`),
    })
  }

  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Banner trang chủ
          </Heading>
          <Text color="text.muted" mt="1">
            Đang bật {activeCount}/{MAX_ACTIVE_BANNERS} banner. Banner đang bật hiển thị theo thứ tự trong danh sách.
          </Text>
        </Box>
        <PrimaryButton
          onClick={() => {
            resetMessages()
            setDialog({ mode: 'create' })
          }}
        >
          <Plus aria-hidden size={18} />
          Thêm banner
        </PrimaryButton>
      </HStack>

      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
        {actionError ? (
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
            {actionError}
          </Text>
        ) : null}
      </Box>

      {bannersQuery.isPending ? (
        <Text color="text.muted" p="8" role="status" textAlign="center">
          Đang tải banner…
        </Text>
      ) : bannersQuery.isError ? (
        <Box p="8" textAlign="center">
          <Text color="text.body" mb="4">
            {bannersQuery.error.message}
          </Text>
          <PrimaryButton onClick={() => bannersQuery.refetch()}>Thử lại</PrimaryButton>
        </Box>
      ) : banners.length === 0 ? (
        <Text
          bg="surface.card"
          borderColor="border.default"
          borderRadius="xl"
          borderWidth="1px"
          color="text.muted"
          p="8"
          role="status"
          textAlign="center"
        >
          Chưa có banner nào. Trang chủ đang dùng nội dung mặc định. Hãy thêm banner đầu tiên.
        </Text>
      ) : (
        <VStack align="stretch" as="ul" gap="3" listStyleType="none" m="0" p="0">
          {banners.map((banner, index) => (
            <Box
              as="li"
              bg="surface.card"
              borderColor="border.default"
              borderRadius="xl"
              borderWidth="1px"
              display="flex"
              flexDirection={{ base: 'column', md: 'row' }}
              gap="4"
              key={banner.id}
              p="4"
            >
              <Box
                bg="background.secondary"
                borderRadius="lg"
                flexShrink={0}
                overflow="hidden"
                w={{ base: 'full', md: '14rem' }}
              >
                <img
                  alt={`Ảnh nền banner ${banner.title}`}
                  className="aspect-[21/9] w-full object-cover"
                  loading="lazy"
                  src={optimizeBannerImage(banner.imageUrl, 600)}
                />
              </Box>

              <VStack align="start" flex="1" gap="1" minW="0">
                <HStack gap="2">
                  <Text color="text.muted" fontSize="sm">
                    #{index + 1}
                  </Text>
                  <ActiveBadge active={banner.isActive} />
                </HStack>
                <Text color="text.heading" fontFamily="heading" fontSize="lg" fontWeight="semibold">
                  {banner.title}
                </Text>
                {banner.subtitle ? (
                  <Text color="text.muted" fontSize="sm">
                    {banner.subtitle}
                  </Text>
                ) : null}
              </VStack>

              <HStack alignSelf={{ base: 'stretch', md: 'center' }} flexWrap="wrap" gap="2" justify="flex-end">
                <Button
                  aria-label={`Chuyển banner ${banner.title} lên trước`}
                  borderColor="border.default"
                  color="text.body"
                  disabled={busy || index === 0}
                  onClick={() => move(index, -1)}
                  size="sm"
                  variant="outline"
                >
                  <ArrowUp aria-hidden size={14} />
                </Button>
                <Button
                  aria-label={`Chuyển banner ${banner.title} ra sau`}
                  borderColor="border.default"
                  color="text.body"
                  disabled={busy || index === banners.length - 1}
                  onClick={() => move(index, 1)}
                  size="sm"
                  variant="outline"
                >
                  <ArrowDown aria-hidden size={14} />
                </Button>
                <Button
                  aria-label={`${banner.isActive ? 'Ẩn' : 'Hiện'} banner ${banner.title}`}
                  borderColor="border.default"
                  color="text.body"
                  disabled={busy}
                  onClick={() => toggleActive(banner)}
                  size="sm"
                  variant="outline"
                >
                  {banner.isActive ? 'Ẩn' : 'Hiện'}
                </Button>
                <Button
                  aria-label={`Sửa banner ${banner.title}`}
                  borderColor="border.default"
                  color="text.body"
                  onClick={() => {
                    resetMessages()
                    setDialog({ banner, mode: 'edit' })
                  }}
                  size="sm"
                  variant="outline"
                >
                  <Pencil aria-hidden size={14} />
                  Sửa
                </Button>
                <Button
                  aria-label={`Xóa banner ${banner.title}`}
                  borderColor="border.default"
                  color="text.body"
                  disabled={busy}
                  onClick={() => {
                    resetMessages()
                    setDeleteTarget(banner)
                  }}
                  size="sm"
                  variant="outline"
                >
                  <Trash2 aria-hidden size={14} />
                </Button>
              </HStack>
            </Box>
          ))}
        </VStack>
      )}

      <BannerFormDialog
        banner={dialog.mode === 'edit' ? dialog.banner : undefined}
        onClose={() => setDialog({ mode: 'closed' })}
        onSubmit={handleSubmit}
        open={dialog.mode !== 'closed'}
      />

      <ConfirmDialog
        confirmLabel="Xóa banner"
        description={`Banner "${deleteTarget?.title ?? ''}" sẽ bị xóa khỏi trang chủ và khỏi dịch vụ lưu trữ ảnh. Thao tác này không thể hoàn tác.`}
        loading={deleteBanner.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        open={deleteTarget !== null}
        title="Xóa banner?"
      />
    </Box>
  )
}
