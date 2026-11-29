import { Badge } from '@chakra-ui/react'

import type { OrderStatus } from '@/features/orders/types/order'
import { orderStatusLabels, orderStatusStyles } from '@/features/orders/utils/orderStatus'

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge borderRadius="full" borderWidth="1px" px="2.5" py="0.5" {...orderStatusStyles[status]}>
      {orderStatusLabels[status]}
    </Badge>
  )
}
