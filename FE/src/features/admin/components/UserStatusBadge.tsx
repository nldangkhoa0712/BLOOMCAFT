import { Badge } from '@chakra-ui/react'

import type { UserStatus } from '@/features/admin/types/adminUser'
import { userStatusLabels, userStatusStyles } from '@/features/admin/utils/adminUserHelpers'

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...userStatusStyles[status]}>
      {userStatusLabels[status]}
    </Badge>
  )
}
