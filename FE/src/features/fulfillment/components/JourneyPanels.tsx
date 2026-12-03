import { Badge, Box, Heading, HStack, Text } from '@chakra-ui/react'

import { useAssignmentsQuery } from '@/features/fulfillment/hooks/useJourneys'
import type { ItemType, JourneyDetail } from '@/features/fulfillment/types/journey'
import { cardProps } from '@/features/fulfillment/utils/cardStyles'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateTime } from '@/shared/lib/formatDate'

/** Nhãn phân biệt bó hoa thiết kế bằng AI với sản phẩm có sẵn. */
export function ItemTypeBadge({ itemType }: { itemType: ItemType }) {
  if (itemType !== 'CUSTOM') return null
  return (
    <Badge bg="primary.soft" borderColor="primary.main" borderRadius="full" borderWidth="1px" color="primary.onSoft" px="2.5" py="0.5">
      Thiết kế AI
    </Badge>
  )
}

/**
 * Công thức, nguyên liệu và hướng dẫn cho người làm hoa. Đọc từ bản chụp lúc đặt nên không đổi
 * dù công thức gốc hay giá nguyên liệu được sửa sau đó.
 */
export function RecipePanel({ journey }: { journey: Pick<JourneyDetail, 'deliveryNote' | 'recipe'> }) {
  const { deliveryNote, recipe } = journey
  if (!recipe && !deliveryNote) return null

  return (
    <Box {...cardProps}>
      <Heading as="h2" color="text.heading" size="lg">
        Công thức và hướng dẫn
      </Heading>

      {recipe ? (
        <>
          {recipe.name ? (
            <Text color="text.muted" fontSize="sm" mt="1">
              {recipe.name}
            </Text>
          ) : null}
          <Box as="table" aria-label="Nguyên liệu cần dùng" mt="4" textAlign="left" width="100%">
            <Box as="thead">
              <Box as="tr" borderBottomWidth="1px" borderColor="border.default">
                <Text as="th" color="text.muted" fontSize="sm" fontWeight="medium" pb="2">
                  Nguyên liệu
                </Text>
                <Text as="th" color="text.muted" fontSize="sm" fontWeight="medium" pb="2" textAlign="right">
                  Định lượng
                </Text>
              </Box>
            </Box>
            <Box as="tbody">
              {recipe.ingredients.map((ingredient, index) => (
                <Box as="tr" borderBottomWidth="1px" borderColor="border.default" key={`${ingredient.ingredientId ?? ingredient.name}-${index}`}>
                  <Text as="td" color="text.body" py="2">
                    {ingredient.name}
                  </Text>
                  <Text as="td" color="text.heading" fontWeight="semibold" py="2" textAlign="right">
                    {Number(ingredient.quantity)} {ingredient.unit}
                  </Text>
                </Box>
              ))}
            </Box>
          </Box>
        </>
      ) : null}

      {recipe?.instructions ? (
        <Box mt="4">
          <Text color="text.heading" fontWeight="semibold">
            Hướng dẫn thiết kế
          </Text>
          <Text color="text.body" mt="1" whiteSpace="pre-wrap">
            {recipe.instructions}
          </Text>
        </Box>
      ) : null}

      {deliveryNote ? (
        <Box mt="4">
          <Text color="text.heading" fontWeight="semibold">
            Ghi chú của khách
          </Text>
          <Text color="text.body" mt="1" whiteSpace="pre-wrap">
            {deliveryNote}
          </Text>
        </Box>
      ) : null}
    </Box>
  )
}

/** Lịch sử phân công của một hành trình (admin): ai được giao, bởi ai, từ lúc nào đến lúc nào. */
export function AssignmentHistoryPanel({ journeyId }: { journeyId: string }) {
  const query = useAssignmentsQuery(journeyId)

  return (
    <Box {...cardProps}>
      <Heading as="h2" color="text.heading" size="lg">
        Lịch sử phân công
      </Heading>
      {query.isPending ? (
        <Text color="text.muted" mt="3" role="status">
          Đang tải...
        </Text>
      ) : query.isError ? (
        <Text color="text.muted" mt="3" role="alert">
          {normalizeApiError(query.error).message}
        </Text>
      ) : query.data.length === 0 ? (
        <Text color="text.muted" mt="3">
          Chưa từng phân công florist cho bó hoa này.
        </Text>
      ) : (
        <Box as="ol" display="grid" gap="4" listStyleType="none" m="0" mt="4" p="0">
          {[...query.data].reverse().map((entry) => (
            <Box
              as="li"
              borderColor={entry.unassignedAt === null ? 'primary.main' : 'border.default'}
              borderLeftWidth="3px"
              key={entry.id}
              pl="4"
            >
              <HStack flexWrap="wrap" gap="2" justify="space-between">
                <Text color="text.heading" fontWeight="semibold">
                  {entry.floristName}
                </Text>
                {entry.unassignedAt === null ? (
                  <Badge bg="primary.soft" borderColor="primary.main" borderRadius="full" borderWidth="1px" color="primary.onSoft" px="2.5" py="0.5">
                    Đang phụ trách
                  </Badge>
                ) : null}
              </HStack>
              <Text color="text.muted" fontSize="sm">
                Giao {formatDateTime(entry.assignedAt)}
                {entry.assignedByName ? ` bởi ${entry.assignedByName}` : ''}
                {entry.unassignedAt ? ` · đến ${formatDateTime(entry.unassignedAt)}` : ''}
              </Text>
              {entry.note ? (
                <Text color="text.body" fontSize="sm">
                  Ghi chú: {entry.note}
                </Text>
              ) : null}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}
