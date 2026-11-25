import { HStack, Text } from '@chakra-ui/react'

import type { PaginationMeta } from '@/features/catalog/types/catalog'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface PaginationProps {
  meta: PaginationMeta
  onPageChange: (page: number) => void
}

export function Pagination({ meta, onPageChange }: PaginationProps) {
  if (meta.totalPages <= 1) return null

  return (
    <HStack aria-label="Phân trang" as="nav" gap="4" justify="center">
      <PrimaryButton
        disabled={!meta.hasPreviousPage}
        onClick={() => onPageChange(meta.page - 1)}
        size="sm"
        variant="outline"
      >
        Trang trước
      </PrimaryButton>
      <Text aria-live="polite" color="text.muted" fontSize="sm">
        Trang {meta.page} / {meta.totalPages}
      </Text>
      <PrimaryButton
        disabled={!meta.hasNextPage}
        onClick={() => onPageChange(meta.page + 1)}
        size="sm"
        variant="outline"
      >
        Trang sau
      </PrimaryButton>
    </HStack>
  )
}
