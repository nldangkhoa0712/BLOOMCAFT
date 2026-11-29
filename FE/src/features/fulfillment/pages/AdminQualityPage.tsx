import { Box, Heading, Text } from '@chakra-ui/react'

import { JourneyList } from '@/features/fulfillment/components/JourneyList'

const params = { limit: 50, status: 'QC_PENDING' } as const

/** Hàng chờ kiểm tra chất lượng: các bó hoa đã cắm xong. Mở một bó để duyệt hoặc từ chối kèm ghi chú. */
export function AdminQualityPage() {
  return (
    <Box as="section">
      <Heading as="h1" color="text.heading" size="2xl">
        Kiểm tra chất lượng
      </Heading>
      <Text color="text.muted" mt="1">
        Các bó hoa florist đã cắm xong và đang chờ bạn kiểm tra. Từ chối bắt buộc có ghi chú và bó hoa sẽ quay lại bước cắm hoa.
      </Text>
      <Box mt="6">
        <JourneyList emptyText="Không có bó hoa nào đang chờ kiểm tra." params={params} scope="admin" />
      </Box>
    </Box>
  )
}
