import { Box, Heading, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { JourneyList } from '@/features/fulfillment/components/JourneyList'
import { JourneyView } from '@/features/fulfillment/components/JourneyView'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

type Tab = 'doing' | 'done' | 'new'

const tabs: ReadonlyArray<{ emptyText: string; label: string; value: Tab }> = [
  { emptyText: 'Chưa có bó hoa mới nào được giao cho bạn.', label: 'Công việc mới', value: 'new' },
  { emptyText: 'Bạn chưa có bó hoa nào đang làm.', label: 'Đang làm', value: 'doing' },
  { emptyText: 'Chưa có bó hoa nào hoàn thành.', label: 'Hoàn thành', value: 'done' },
]

// Mới: chưa bắt đầu. Đang làm: đang thực hiện hoặc chờ kiểm tra. Hoàn thành: sẵn sàng giao hoặc đã bàn giao.
const tabParams = {
  doing: { group: 'DOING', limit: 50 },
  done: { group: 'DONE', limit: 50 },
  new: { group: 'NEW', limit: 50 },
} as const

/** Việc của tôi: các bó hoa được phân công cho florist đang đăng nhập (BE tự giới hạn theo người dùng). */
export function FloristTasksPage() {
  const [tab, setTab] = useState<Tab>('new')
  const activeTab = tabs.find((entry) => entry.value === tab) ?? tabs[0]!

  return (
    <Box as="section" py={{ base: '8', md: '12' }}>
      <Heading as="h1" color="text.heading" size={{ base: '3xl', md: '4xl' }}>
        Công việc của tôi
      </Heading>
      <Text color="text.muted" mt="2">
        Các bó hoa được giao cho bạn. Mở một bó để bắt đầu, báo xong từng bước và thêm ảnh.
      </Text>

      <Box aria-label="Lọc công việc" display="flex" gap="2" my="6" role="group">
        {tabs.map((entry) => (
          <PrimaryButton
            aria-pressed={tab === entry.value}
            key={entry.value}
            onClick={() => setTab(entry.value)}
            size="sm"
            variant={tab === entry.value ? 'solid' : 'outline'}
          >
            {entry.label}
          </PrimaryButton>
        ))}
      </Box>

      <JourneyList
        emptyText={activeTab.emptyText}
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
