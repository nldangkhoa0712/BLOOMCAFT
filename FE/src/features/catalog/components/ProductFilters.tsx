import { Box, Button, chakra, HStack, Input } from '@chakra-ui/react'
import { useState, type FormEvent } from 'react'

import type { Category, ProductSort } from '@/features/catalog/types/catalog'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const SortSelect = chakra('select')

const sortLabels: Record<ProductSort, string> = {
  newest: 'Mới nhất',
  price_asc: 'Giá tăng dần',
  price_desc: 'Giá giảm dần',
}

interface ProductFiltersProps {
  categories: Category[]
  category: string | undefined
  onCategoryChange: (slug: string | undefined) => void
  onSearchChange: (search: string) => void
  onSortChange: (sort: ProductSort) => void
  search: string
  sort: ProductSort
}

export function ProductFilters({
  categories,
  category,
  onCategoryChange,
  onSearchChange,
  onSortChange,
  search,
  sort,
}: ProductFiltersProps) {
  const [draft, setDraft] = useState(search)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSearchChange(draft.trim())
  }

  return (
    <Box display="flex" flexDirection="column" gap="4">
      <Box
        alignItems={{ base: 'stretch', md: 'center' }}
        display="flex"
        flexDirection={{ base: 'column', md: 'row' }}
        gap="3"
      >
        <form className="flex flex-1 gap-2" onSubmit={handleSubmit} role="search">
          <Input
            aria-label="Tìm kiếm sản phẩm"
            bg="surface.card"
            borderColor="border.default"
            _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Tìm bó hoa theo tên hoặc mô tả"
            value={draft}
          />
          <PrimaryButton type="submit">Tìm</PrimaryButton>
        </form>

        <SortSelect
          aria-label="Sắp xếp sản phẩm"
          bg="surface.card"
          borderColor="border.default"
          borderRadius="md"
          borderWidth="1px"
          color="text.body"
          h="10"
          px="3"
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
          onChange={(event) => onSortChange(event.currentTarget.value as ProductSort)}
          value={sort}
        >
          {(Object.keys(sortLabels) as ProductSort[]).map((key) => (
            <option key={key} value={key}>
              {sortLabels[key]}
            </option>
          ))}
        </SortSelect>
      </Box>

      <HStack aria-label="Lọc theo danh mục" flexWrap="wrap" gap="2" role="group">
        <CategoryChip active={!category} onClick={() => onCategoryChange(undefined)}>
          Tất cả
        </CategoryChip>
        {categories.map((item) => (
          <CategoryChip
            active={category === item.slug}
            key={item.id}
            onClick={() => onCategoryChange(item.slug)}
          >
            {item.name}
          </CategoryChip>
        ))}
      </HStack>
    </Box>
  )
}

function CategoryChip({
  active,
  children,
  onClick,
}: {
  active: boolean
  children: string
  onClick: () => void
}) {
  return (
    <Button
      aria-pressed={active}
      bg={active ? 'primary.soft' : 'surface.card'}
      borderColor={active ? 'primary.main' : 'border.default'}
      borderRadius="full"
      borderWidth="1px"
      color={active ? 'primary.onSoft' : 'text.body'}
      onClick={onClick}
      size="sm"
      _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
    >
      {children}
    </Button>
  )
}
