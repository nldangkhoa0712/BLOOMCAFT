import { Box } from '@chakra-ui/react'
import { Link, useParams } from 'react-router-dom'

import { JourneyView } from '@/features/fulfillment/components/JourneyView'

export function AdminJourneyDetailPage() {
  const { journeyId = '' } = useParams()

  return (
    <Box>
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/journeys"
      >
        ← Hành trình hoa
      </Link>
      <JourneyView journeyId={journeyId} scope="admin" />
    </Box>
  )
}
