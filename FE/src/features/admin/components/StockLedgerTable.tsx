import { Box, Table, Text } from '@chakra-ui/react'
import { Link } from 'react-router-dom'

import type { TransactionType } from '@/features/admin/types/adminInventory'
import { formatSignedQuantity, transactionTypeLabels } from '@/features/admin/utils/adminInventoryHelpers'
import { formatDateTime } from '@/shared/lib/formatDate'

export interface LedgerTableRow {
  createdAt: string
  createdByName: string | null
  id: string
  note: string | null
  /** Mã đơn hàng liên quan (xuất kho khi giao). */
  orderNumber?: string | null
  /** Đơn giá tại thời điểm giao dịch (chỉ có ở nguyên liệu). */
  unitCostSnapshot?: string | null
  quantityDelta: number | string
  transactionType: TransactionType
}

interface StockLedgerTableProps {
  caption: string
  rows: LedgerTableRow[]
  /** Hiện cột đơn giá (nguyên liệu). */
  showUnitCost?: boolean
}

export function StockLedgerTable({ caption, rows, showUnitCost = false }: StockLedgerTableProps) {
  if (rows.length === 0) {
    return (
      <Text color="text.muted" p="8" role="status" textAlign="center">
        Chưa có giao dịch nào.
      </Text>
    )
  }

  return (
    <Box overflowX="auto">
      <Table.Root size="md">
        <Table.Caption srOnly>{caption}</Table.Caption>
        <Table.Header>
          <Table.Row bg="background.secondary">
            <Table.ColumnHeader color="text.heading">Thời gian</Table.ColumnHeader>
            <Table.ColumnHeader color="text.heading">Loại</Table.ColumnHeader>
            <Table.ColumnHeader color="text.heading" textAlign="end">
              Số lượng
            </Table.ColumnHeader>
            {showUnitCost ? (
              <Table.ColumnHeader color="text.heading" textAlign="end">
                Đơn giá
              </Table.ColumnHeader>
            ) : null}
            <Table.ColumnHeader color="text.heading">Ghi chú</Table.ColumnHeader>
            <Table.ColumnHeader color="text.heading">Người thực hiện</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row bg="transparent" key={row.id}>
              <Table.Cell color="text.body" whiteSpace="nowrap">
                {formatDateTime(row.createdAt)}
              </Table.Cell>
              <Table.Cell color="text.body">{transactionTypeLabels[row.transactionType]}</Table.Cell>
              <Table.Cell color="text.heading" fontWeight="semibold" textAlign="end">
                {formatSignedQuantity(row.quantityDelta)}
              </Table.Cell>
              {showUnitCost ? (
                <Table.Cell color="text.muted" textAlign="end">
                  {row.unitCostSnapshot ? Number(row.unitCostSnapshot).toLocaleString('vi-VN') : '—'}
                </Table.Cell>
              ) : null}
              <Table.Cell color="text.body">
                {row.note ?? <Text as="span" color="text.muted">—</Text>}
                {row.orderNumber ? (
                  <Text as="span" color="text.muted" fontSize="sm">
                    {' '}
                    (đơn <Link className="text-primary-main underline" to={`/admin/orders?search=${encodeURIComponent(row.orderNumber)}`}>{row.orderNumber}</Link>)
                  </Text>
                ) : null}
              </Table.Cell>
              <Table.Cell color="text.body">{row.createdByName ?? 'Hệ thống'}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
