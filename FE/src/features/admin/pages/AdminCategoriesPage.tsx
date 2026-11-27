import { Box, Button, Heading, HStack, Table, Text } from '@chakra-ui/react'
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'

import { ActiveBadge } from '@/features/admin/components/StatusBadge'
import { CategoryFormDialog } from '@/features/admin/components/CategoryFormDialog'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import {
  useAdminCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
} from '@/features/admin/hooks/useAdminCatalog'
import { type CategoryFormValues, toCategoryPayload } from '@/features/admin/schemas/adminSchemas'
import type { AdminCategory } from '@/features/admin/types/admin'
import { normalizeApiError } from '@/shared/api/errors'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type DialogState = { mode: 'closed' } | { mode: 'create' } | { category: AdminCategory; mode: 'edit' }

export function AdminCategoriesPage() {
  const categoriesQuery = useAdminCategoriesQuery()
  const createCategory = useCreateCategoryMutation()
  const updateCategory = useUpdateCategoryMutation()

  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })
  const [toggleTarget, setToggleTarget] = useState<AdminCategory | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const categories = categoriesQuery.data ?? []
  const nameById = new Map(categories.map((category) => [category.id, category.name]))
  const willHide = toggleTarget?.isActive === true

  async function handleSubmit(values: CategoryFormValues) {
    const payload = toCategoryPayload(values)

    if (dialog.mode === 'edit') {
      await updateCategory.mutateAsync({ id: dialog.category.id, payload })
      setNotice(`Đã cập nhật danh mục "${payload.name}".`)
    } else {
      await createCategory.mutateAsync(payload)
      setNotice(`Đã tạo danh mục "${payload.name}".`)
    }

    setDialog({ mode: 'closed' })
  }

  function confirmToggle() {
    if (!toggleTarget) return

    setActionError(null)
    updateCategory.mutate(
      { id: toggleTarget.id, payload: { isActive: !toggleTarget.isActive } },
      {
        onError: (error) => {
          setActionError(normalizeApiError(error).message)
          setToggleTarget(null)
        },
        onSuccess: () => {
          setNotice(
            willHide ? `Đã ẩn danh mục "${toggleTarget.name}".` : `Đã hiển thị danh mục "${toggleTarget.name}".`,
          )
          setToggleTarget(null)
        },
      },
    )
  }

  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Danh mục
          </Heading>
          <Text color="text.muted" mt="1">
            Nhóm sản phẩm theo dịp và loại hoa.
          </Text>
        </Box>
        <PrimaryButton
          onClick={() => {
            setNotice(null)
            setActionError(null)
            setDialog({ mode: 'create' })
          }}
        >
          <Plus aria-hidden size={18} />
          Thêm danh mục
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

      <Box
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {categoriesQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải danh mục…
          </Text>
        ) : categoriesQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {categoriesQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => categoriesQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : categories.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Chưa có danh mục nào. Hãy tạo danh mục đầu tiên.
          </Text>
        ) : (
          <Table.Root size="md">
            <Table.Caption srOnly>Danh sách danh mục</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading">Tên danh mục</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Slug</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Danh mục cha</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Trạng thái</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Thao tác
                </Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {categories.map((category) => (
                <Table.Row bg="transparent" key={category.id}>
                  <Table.Cell color="text.heading" fontWeight="semibold">
                    {category.name}
                  </Table.Cell>
                  <Table.Cell color="text.muted">{category.slug}</Table.Cell>
                  <Table.Cell color="text.body">
                    {category.parentId ? (nameById.get(category.parentId) ?? '—') : '—'}
                  </Table.Cell>
                  <Table.Cell>
                    <ActiveBadge active={category.isActive} />
                  </Table.Cell>
                  <Table.Cell>
                    <HStack gap="2" justify="flex-end">
                      <Button
                        aria-label={`Sửa danh mục ${category.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setActionError(null)
                          setDialog({ category, mode: 'edit' })
                        }}
                        size="sm"
                        variant="outline"
                      >
                        <Pencil aria-hidden size={14} />
                        Sửa
                      </Button>
                      <Button
                        aria-label={`${category.isActive ? 'Ẩn' : 'Hiện'} danh mục ${category.name}`}
                        borderColor="border.default"
                        color="text.body"
                        onClick={() => {
                          setNotice(null)
                          setActionError(null)
                          setToggleTarget(category)
                        }}
                        size="sm"
                        variant="outline"
                      >
                        {category.isActive ? 'Ẩn' : 'Hiện'}
                      </Button>
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      <CategoryFormDialog
        categories={categories}
        category={dialog.mode === 'edit' ? dialog.category : undefined}
        onClose={() => setDialog({ mode: 'closed' })}
        onSubmit={handleSubmit}
        open={dialog.mode !== 'closed'}
      />

      <ConfirmDialog
        confirmLabel={willHide ? 'Ẩn danh mục' : 'Hiển thị danh mục'}
        description={
          willHide
            ? `Danh mục "${toggleTarget?.name ?? ''}" sẽ không còn hiển thị trên cửa hàng. Sản phẩm vẫn giữ nguyên.`
            : `Danh mục "${toggleTarget?.name ?? ''}" sẽ hiển thị trở lại trên cửa hàng.`
        }
        loading={updateCategory.isPending}
        onCancel={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
        open={toggleTarget !== null}
        title={willHide ? 'Ẩn danh mục?' : 'Hiển thị danh mục?'}
      />
    </Box>
  )
}
