import { Box, Button, Checkbox, Heading, HStack, Input, Text } from '@chakra-ui/react'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'

import { useAdminProductsQuery } from '@/features/admin/hooks/useAdminCatalog'
import type { RecipeProductLink } from '@/features/admin/types/adminRecipe'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface DraftLink {
  isDefault: boolean
  name: string
  productId: string
  sku: string
}

interface RecipeProductsCardProps {
  /** Các sản phẩm đang dùng công thức này (từ server). Đổi `key` của thẻ khi dữ liệu này đổi để đặt lại bản nháp. */
  links: RecipeProductLink[]
  onSave: (links: Array<{ isDefault: boolean; productId: string }>) => Promise<void>
}

const toDraft = (links: RecipeProductLink[]): DraftLink[] =>
  links.map(({ isDefault, name, productId, sku }) => ({ isDefault, name, productId, sku }))

/** Gắn công thức cho sản phẩm: tìm sản phẩm, thêm, chọn công thức mặc định, gỡ. Lưu một lần cho cả danh sách. */
export function RecipeProductsCard({ links, onSave }: RecipeProductsCardProps) {
  const [draft, setDraft] = useState<DraftLink[]>(() => toDraft(links))
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const searchTerm = search.trim()
  const productsQuery = useAdminProductsQuery({ limit: 8, page: 1, search: searchTerm || undefined })

  const linkedIds = new Set(draft.map((link) => link.productId))
  const candidates = (productsQuery.data?.products ?? []).filter((product) => !linkedIds.has(product.id))

  const original = JSON.stringify(
    toDraft(links)
      .map(({ isDefault, productId }) => ({ isDefault, productId }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
  )
  const current = JSON.stringify(
    draft
      .map(({ isDefault, productId }) => ({ isDefault, productId }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
  )
  const dirty = original !== current

  async function save() {
    setSaving(true)
    setError(null)
    setSaved(false)

    try {
      await onSave(draft.map(({ isDefault, productId }) => ({ isDefault, productId })))
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không lưu được liên kết sản phẩm.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box
      aria-labelledby="recipe-products-heading"
      as="section"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="xl"
      borderWidth="1px"
      p={{ base: '4', md: '6' }}
    >
      <Heading as="h2" color="text.heading" id="recipe-products-heading" size="lg">
        Sản phẩm dùng công thức này
      </Heading>
      <Text color="text.muted" fontSize="sm" mt="1">
        Mỗi sản phẩm chỉ có một công thức mặc định: chọn mặc định ở đây sẽ thay công thức mặc định cũ của sản phẩm đó.
      </Text>

      {error ? (
        <Box mt="3">
          <FormErrorAlert message={error} />
        </Box>
      ) : null}
      {saved && !dirty ? (
        <Text aria-live="polite" bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mt="3" p="3">
          Đã lưu liên kết sản phẩm.
        </Text>
      ) : null}

      {draft.length === 0 ? (
        <Text color="text.muted" mt="4">
          Chưa gắn với sản phẩm nào.
        </Text>
      ) : (
        <Box as="ul" display="grid" gap="2" listStyleType="none" m="0" mt="4" p="0">
          {draft.map((link) => (
            <Box
              alignItems="center"
              as="li"
              borderColor="border.default"
              borderRadius="lg"
              borderWidth="1px"
              display="flex"
              flexWrap="wrap"
              gap="3"
              justifyContent="space-between"
              key={link.productId}
              px="3"
              py="2"
            >
              <Box minW="0">
                <Text color="text.heading" fontWeight="medium">
                  {link.name}
                </Text>
                <Text color="text.muted" fontSize="xs">
                  {link.sku}
                </Text>
              </Box>
              <HStack gap="3">
                <Checkbox.Root
                  checked={link.isDefault}
                  onCheckedChange={(event) =>
                    setDraft((current) =>
                      current.map((item) =>
                        item.productId === link.productId ? { ...item, isDefault: event.checked === true } : item,
                      ),
                    )
                  }
                >
                  <Checkbox.HiddenInput aria-label={`Đặt làm công thức mặc định của ${link.name}`} />
                  <Checkbox.Control
                    borderColor="border.default"
                    color="primary.onSoft"
                    _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
                  >
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Checkbox.Label color="text.body">Mặc định</Checkbox.Label>
                </Checkbox.Root>
                <Button
                  aria-label={`Gỡ ${link.name} khỏi công thức`}
                  color="text.muted"
                  onClick={() => setDraft((current) => current.filter((item) => item.productId !== link.productId))}
                  size="xs"
                  variant="ghost"
                  _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                >
                  <X aria-hidden size={14} />
                  Gỡ
                </Button>
              </HStack>
            </Box>
          ))}
        </Box>
      )}

      <Box borderColor="border.default" borderTopWidth="1px" mt="5" pt="4">
        <Input
          aria-label="Tìm sản phẩm để gắn công thức"
          bg="surface.card"
          borderColor="border.default"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm sản phẩm theo tên hoặc SKU"
          type="search"
          value={search}
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
        />
        <Box aria-busy={productsQuery.isFetching} mt="3">
          {productsQuery.isError ? (
            <Text color="text.muted" fontSize="sm" role="alert">
              Không tải được danh sách sản phẩm.
            </Text>
          ) : candidates.length === 0 ? (
            <Text color="text.muted" fontSize="sm">
              {productsQuery.isPending ? 'Đang tìm…' : 'Không có sản phẩm nào để thêm.'}
            </Text>
          ) : (
            <Box as="ul" display="grid" gap="2" listStyleType="none" m="0" p="0">
              {candidates.map((product) => (
                <Box
                  alignItems="center"
                  as="li"
                  display="flex"
                  gap="3"
                  justifyContent="space-between"
                  key={product.id}
                >
                  <Box minW="0">
                    <Text color="text.body">{product.name}</Text>
                    <Text color="text.muted" fontSize="xs">
                      {product.sku}
                    </Text>
                  </Box>
                  <Button
                    aria-label={`Thêm ${product.name} vào công thức`}
                    borderColor="border.default"
                    color="text.body"
                    onClick={() =>
                      setDraft((current) => [
                        ...current,
                        { isDefault: false, name: product.name, productId: product.id, sku: product.sku },
                      ])
                    }
                    size="sm"
                    variant="outline"
                  >
                    <Plus aria-hidden size={14} />
                    Thêm
                  </Button>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      </Box>

      <HStack justify="flex-end" mt="5">
        <PrimaryButton disabled={!dirty || saving} loading={saving} loadingText="Đang lưu…" onClick={save}>
          Lưu liên kết sản phẩm
        </PrimaryButton>
      </HStack>
    </Box>
  )
}
