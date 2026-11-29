import { Box, Heading, HStack, Input, Table, Text } from '@chakra-ui/react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { UserStatusBadge } from '@/features/admin/components/UserStatusBadge'
import { useAdminUsersQuery } from '@/features/admin/hooks/useAdminUsers'
import { useUrlSearchField } from '@/features/admin/hooks/useUrlSearchField'
import { readUserParams, roleLabel, userStatusLabels, userStatusValues } from '@/features/admin/utils/adminUserHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { formatDateTime } from '@/shared/lib/formatDate'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function AdminUsersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readUserParams(searchParams)
  const usersQuery = useAdminUsersQuery(params)
  const [searchDraft, setSearchDraft] = useUrlSearchField(searchParams, setSearchParams)

  function updateParams(changes: Partial<Record<'page' | 'status', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  const users = usersQuery.data?.users ?? []
  const filtered = Boolean(params.search || params.status)

  return (
    <Box as="section">
      <Box mb="6">
        <Heading as="h1" color="text.heading" size="2xl">
          Người dùng
        </Heading>
        <Text color="text.muted" mt="1">
          Xem tài khoản, vai trò và số đơn hàng; khóa hoặc mở khóa tài khoản khi cần.
        </Text>
      </Box>

      <Box
        alignItems={{ base: 'stretch', md: 'center' }}
        display="flex"
        flexDirection={{ base: 'column', md: 'row' }}
        gap="3"
        mb="4"
      >
        <Input
          aria-label="Tìm người dùng theo email, tên hoặc số điện thoại"
          bg="surface.card"
          borderColor="border.default"
          flex="1"
          onChange={(event) => setSearchDraft(event.target.value)}
          placeholder="Tìm theo email, tên hoặc số điện thoại"
          type="search"
          value={searchDraft}
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
        />
        <Box w={{ base: 'full', md: '14rem' }}>
          <AdminSelect
            aria-label="Lọc theo trạng thái tài khoản"
            onChange={(event) => updateParams({ status: event.currentTarget.value })}
            value={params.status ?? ''}
          >
            <option value="">Tất cả trạng thái</option>
            {userStatusValues.map((status) => (
              <option key={status} value={status}>
                {userStatusLabels[status]}
              </option>
            ))}
          </AdminSelect>
        </Box>
      </Box>

      <Box
        aria-busy={usersQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {usersQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải danh sách người dùng…
          </Text>
        ) : usersQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {usersQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => usersQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : users.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            {filtered ? 'Không có người dùng phù hợp.' : 'Chưa có người dùng nào.'}
          </Text>
        ) : (
          <Table.Root opacity={usersQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Danh sách người dùng</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading">Người dùng</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Vai trò</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Số đơn
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Đăng nhập gần nhất</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Trạng thái</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {users.map((user) => (
                <Table.Row bg="transparent" key={user.id}>
                  <Table.Cell>
                    <Link
                      className="font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
                      to={`/admin/users/${user.id}`}
                    >
                      {user.fullName}
                    </Link>
                    <Text color="text.muted" fontSize="xs">
                      {user.email}
                      {user.phone ? ` · ${user.phone}` : ''}
                    </Text>
                  </Table.Cell>
                  <Table.Cell color="text.body">
                    <HStack flexWrap="wrap" gap="1">
                      {user.roles.length === 0 ? (
                        <Text color="text.muted">—</Text>
                      ) : (
                        user.roles.map((role) => (
                          <Text as="span" key={role}>
                            {roleLabel(role)}
                          </Text>
                        ))
                      )}
                    </HStack>
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {user.orderCount}
                  </Table.Cell>
                  <Table.Cell color="text.muted" whiteSpace="nowrap">
                    {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Chưa đăng nhập'}
                  </Table.Cell>
                  <Table.Cell>
                    <UserStatusBadge status={user.status} />
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {usersQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={usersQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}
    </Box>
  )
}
