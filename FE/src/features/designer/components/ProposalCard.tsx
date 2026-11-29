import { Badge, Box, Heading, HStack, Text } from '@chakra-ui/react'
import { AlertTriangle, Check, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BouquetIllustration } from '@/features/designer/components/BouquetIllustration'
import type { DesignVersion, DesignVersionItem } from '@/features/designer/types/design'
import { formatQuantity, ingredientTypeLabels } from '@/features/designer/utils/designHelpers'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface ProposalCardProps {
  /** Ngân sách khách đặt (chuỗi từ BE) để cảnh báo nếu giá vượt. */
  budget: string | null
  designConfirmed: boolean
  designId: string
  onSelect: () => void
  version: DesignVersion
}

function shortageText(item: DesignVersionItem): string {
  if (!item.active) return `${item.name}: không còn được dùng`
  return `${item.name}: cần ${formatQuantity(item.quantity)} ${item.unit}, hiện chỉ còn ${formatQuantity(item.availableQty)}`
}

export function ProposalCard({ budget, designConfirmed, designId, onSelect, version }: ProposalCardProps) {
  const selected = version.status === 'SELECTED'
  const rejected = version.status === 'REJECTED'
  const shortages = version.items.filter((item) => !item.enough)
  const hasWarning = version.overBudget || version.stockWarning

  return (
    <Box
      as="li"
      bg="surface.card"
      borderColor={selected ? 'primary.main' : 'border.default'}
      borderRadius="2xl"
      borderWidth={selected ? '2px' : '1px'}
      display="flex"
      flexDirection="column"
      listStyleType="none"
      opacity={rejected ? 0.7 : 1}
      overflow="hidden"
    >
      <Box aspectRatio="4 / 3" bg="background.secondary">
        <BouquetIllustration items={version.items} />
      </Box>

      <Box display="flex" flex="1" flexDirection="column" gap="3" p={{ base: '4', md: '5' }}>
        <HStack align="start" gap="3" justify="space-between">
          <Box minW="0">
            <Text color="text.muted" fontSize="sm">
              Phương án {version.versionNumber}
            </Text>
            <Heading as="h3" color="text.heading" size="lg">
              {version.recipeName ?? `Phương án ${version.versionNumber}`}
            </Heading>
          </Box>
          {selected ? (
            <Badge
              bg="accent.sage"
              borderColor="accent.sage"
              borderRadius="full"
              borderWidth="1px"
              color="accent.onSage"
              display="inline-flex"
              gap="1"
              px="2.5"
            >
              <Check aria-hidden size={12} />
              Đã chọn
            </Badge>
          ) : null}
          {rejected ? (
            <Badge
              bg="background.secondary"
              borderColor="border.default"
              borderRadius="full"
              borderWidth="1px"
              color="text.muted"
              px="2.5"
            >
              Không chọn
            </Badge>
          ) : null}
        </HStack>

        <Text color="primary.main" fontSize="xl" fontWeight="semibold">
          {formatVnd(version.estimatedPrice)}
          <Text as="span" color="text.muted" fontSize="xs" fontWeight="normal" ml="2">
            giá dự kiến
          </Text>
        </Text>

        {version.explanation ? <Text color="text.body">{version.explanation}</Text> : null}

        <Box as="ul" display="grid" gap="1" listStyleType="none" m="0" p="0">
          {version.items.map((item) => (
            <HStack as="li" color="text.body" fontSize="sm" gap="3" justify="space-between" key={item.ingredientId}>
              <Text as="span" minW="0">
                {item.name}
                <Text as="span" color="text.muted" fontSize="xs" ml="2">
                  {ingredientTypeLabels[item.ingredientType]}
                </Text>
              </Text>
              <Text as="span" flexShrink={0} fontWeight="medium">
                {formatQuantity(item.quantity)} {item.unit}
              </Text>
            </HStack>
          ))}
        </Box>

        {hasWarning ? (
          <Box
            bg="background.secondary"
            borderColor="primary.main"
            borderRadius="lg"
            borderWidth="1px"
            color="text.body"
            display="flex"
            gap="2"
            p="3"
            role="alert"
          >
            <AlertTriangle aria-hidden className="mt-0.5 shrink-0 text-primary-main" size={16} />
            <Box fontSize="sm">
              {version.overBudget ? (
                <Text>Giá dự kiến vượt ngân sách{budget ? ` ${formatVnd(budget)}` : ''} của bạn.</Text>
              ) : null}
              {version.stockWarning ? (
                <>
                  <Text>Một số nguyên liệu không còn đủ tồn kho, phương án này tạm thời không thể chọn:</Text>
                  <Box as="ul" m="0" pl="4">
                    {shortages.map((item) => (
                      <li key={item.ingredientId}>{shortageText(item)}</li>
                    ))}
                  </Box>
                </>
              ) : null}
            </Box>
          </Box>
        ) : null}

        <Box flex="1" />
        {selected && version.order ? (
          <Text color="text.body" fontSize="sm" textAlign="center">
            Bạn đã đặt mua phương án này ·{' '}
            <Link className="font-semibold text-primary-main underline" to={`/account/orders/${version.order.id}`}>
              Đơn {version.order.orderNumber}
            </Link>
          </Text>
        ) : null}
        {selected && !version.order ? (
          <PrimaryButton asChild size="lg" w="full">
            <Link to={`/designer/${designId}/order/${version.id}`}>
              <ShoppingBag aria-hidden size={18} />
              Đặt mua bó hoa này
            </Link>
          </PrimaryButton>
        ) : null}
        {!selected && !rejected && !designConfirmed ? (
          <PrimaryButton disabled={!version.canSelect} onClick={onSelect} size="lg" w="full">
            Chọn phương án này
          </PrimaryButton>
        ) : null}
      </Box>
    </Box>
  )
}
