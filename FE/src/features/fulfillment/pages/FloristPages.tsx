import { Box, Heading, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { JourneyList } from '@/features/fulfillment/components/JourneyList'
import { JourneyView } from '@/features/fulfillment/components/JourneyView'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type Tab = 'done' | 'open'

const tabParams = {
  done: { limit: 50, status: 'READY' },
  open: { limit: 50, open: true },
} as const

/** Việc của tôi: các bó hoa được phân công cho florist đang đăng nhập (BE tự giới hạn theo người dùng). */
export function FloristTasksPage() {
  const [tab, setTab] = useState<Tab>('open')

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
        Công việc của tôi
      </Heading>
      <Text color="text.muted" mt="2">
        Các bó hoa được giao cho bạn. Mở một bó để bắt đầu, báo xong từng bước và thêm ảnh.
      </Text>

      <Box aria-label="Lọc công việc" display="flex" gap="2" my="6" role="group">
        {(['open', 'done'] as const).map((value) => (
          <PrimaryButton
            aria-pressed={tab === value}
            key={value}
            onClick={() => setTab(value)}
            size="sm"
            variant={tab === value ? 'solid' : 'outline'}
          >
            {value === 'open' ? 'Đang làm' : 'Đã sẵn sàng'}
          </PrimaryButton>
        ))}
      </Box>

      <JourneyList
        emptyText={tab === 'open' ? 'Bạn chưa có bó hoa nào cần làm.' : 'Chưa có bó hoa nào ở trạng thái sẵn sàng.'}
        params={tabParams[tab]}
        scope="florist"
      />
    </Box>
  )
}

export function FloristJourneyPage() {
  const { journeyId = '' } = useParams()

  return (
    <Box py={{ base: '8', md: '12' }}>
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/florist"
      >
        ← Công việc của tôi
      </Link>
      <JourneyView journeyId={journeyId} scope="florist" />
    </Box>
  )
}
