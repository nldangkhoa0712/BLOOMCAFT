import { Box, Heading, HStack, Text } from '@chakra-ui/react'

import { JourneyStatusBadge, StepStatusBadge } from '@/features/fulfillment/components/JourneyBadges'
import { customerStepLabels } from '@/features/fulfillment/utils/journeyHelpers'
import type { OrderJourney } from '@/features/orders/types/order'
import { formatDateTime } from '@/shared/lib/formatDate'

/** Hành trình làm hoa cho khách: chỉ hiện khi đơn đã có hành trình. Ảnh là ảnh florist đã chọn công khai. */
export function CustomerJourneyTimeline({ journeys }: { journeys: OrderJourney[] }) {
  if (journeys.length === 0) return null

  return (
    <Box
      aria-labelledby="order-journey-heading"
      as="section"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      p={{ base: '4', md: '6' }}
    >
      <Heading as="h2" color="text.heading" id="order-journey-heading" size="lg">
        Hành trình bó hoa của bạn
      </Heading>
      <Text color="text.muted" fontSize="sm" mt="1">
        Theo dõi từng bước florist chuẩn bị và cắm hoa cho bạn.
      </Text>

      <Box display="grid" gap="6" mt="4">
        {journeys.map((journey) => (
          <Box key={journey.id}>
            <HStack flexWrap="wrap" gap="3" justify="space-between">
              <Text color="text.heading" fontWeight="semibold">
                {journeys.length > 1 ? `Bó ${journey.unitNumber}: ` : ''}
                {journey.itemName}
              </Text>
              <JourneyStatusBadge status={journey.status} />
            </HStack>

            <Box as="ol" display="grid" gap="4" listStyleType="none" m="0" mt="3" p="0">
              {journey.steps
                .filter((step) => step.code !== 'QC')
                .map((step) => (
                  <Box
                    as="li"
                    borderColor={step.status === 'COMPLETED' ? 'accent.sage' : step.status === 'PENDING' ? 'border.default' : 'primary.main'}
                    borderLeftWidth="3px"
                    key={step.code}
                    pl="3"
                  >
                    <HStack flexWrap="wrap" gap="2" justify="space-between">
                      <Text color="text.heading" fontSize="sm" fontWeight="medium">
                        {customerStepLabels[step.code]}
                      </Text>
                      <StepStatusBadge status={step.status} />
                    </HStack>
                    {step.completedAt ? (
                      <Text color="text.muted" fontSize="xs">
                        {formatDateTime(step.completedAt)}
                      </Text>
                    ) : null}
                    {step.photos.length > 0 ? (
                      <Box display="grid" gap="2" gridTemplateColumns="repeat(auto-fill, minmax(6rem, 1fr))" mt="2">
                        {step.photos.map((photo) => (
                          <Box as="figure" key={photo.secureUrl} m="0">
                            <img
                              alt={photo.caption ?? `Ảnh bước ${customerStepLabels[step.code]}`}
                              className="aspect-square w-full rounded-lg object-cover"
                              loading="lazy"
                              src={photo.secureUrl}
                            />
                            {photo.caption ? (
                              <Text as="figcaption" color="text.muted" fontSize="xs" mt="1">
                                {photo.caption}
                              </Text>
                            ) : null}
                          </Box>
                        ))}
                      </Box>
                    ) : null}
                  </Box>
                ))}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
