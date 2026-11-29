import { Badge, Box, Button, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { formatAddressLine } from '@/features/addresses/utils/formatAddress'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { UserStatusBadge } from '@/features/admin/components/UserStatusBadge'
import { useAdminUserQuery, useChangeUserStatusMutation } from '@/features/admin/hooks/useAdminUsers'
import { roleLabel } from '@/features/admin/utils/adminUserHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { formatDateTime } from '@/shared/lib/formatDate'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const cardProps = {
  bg: 'surface.card',
  borderColor: 'border.default',
  borderRadius: 'xl',
  borderWidth: '1px',
} as const

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Text color="text.muted" fontSize="sm">
        {label}
      </Text>
      <Text color="text.body">{value}</Text>
    </Box>
  )
}

export function AdminUserDetailPage() {
  const { userId = '' } = useParams()
  const userQuery = useAdminUserQuery(userId)
  const changeStatus = useChangeUserStatusMutation(userId)
  const [confirm, setConfirm] = useState<'lock' | 'unlock' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (userQuery.isPending) {
    return (
      <Text color="text.muted" py="16" role="status" textAlign="center">
        Đang tải thông tin người dùng…
      </Text>
    )
  }

  if (userQuery.isError) {
    const notFound = normalizeApiError(userQuery.error).code === 'USER_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy người dùng' : 'Không tải được thông tin người dùng'}
        </Heading>
        <Text color="text.muted" mt="2">
          {userQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/admin/users">Về danh sách người dùng</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => userQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  const user = userQuery.data
  if (!user) return null

  const busy = changeStatus.isPending

  function submit(action: 'lock' | 'unlock') {
    if (!user) return

    changeStatus.mutate(action, {
      onSettled: () => setConfirm(null),
      onSuccess: () =>
        setNotice(
          action === 'lock'
            ? `Đã khóa tài khoản ${user.email}. Người dùng đã bị đăng xuất khỏi mọi thiết bị.`
            : `Đã mở khóa tài khoản ${user.email}. Người dùng cần đăng nhập lại.`,
        ),
    })
  }

  return (
    <Box as="section">
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/users"
      >
        ← Danh sách người dùng
      </Link>

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            {user.fullName}
          </Heading>
          <Text color="text.muted" fontSize="sm" mt="1">
            {user.email}
          </Text>
        </Box>
        <UserStatusBadge status={user.status} />
      </HStack>

      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
      </Box>
      {changeStatus.error ? (
        <Box mb="4">
          <FormErrorAlert message={changeStatus.error.message} />
        </Box>
      ) : null}

      <Box
        alignItems="start"
        display="grid"
        gap={{ base: '6', lg: '8' }}
        gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 22rem' }}
      >
        <Box display="grid" gap="6">
          <Box {...cardProps} aria-labelledby="admin-user-info" as="section" p={{ base: '4', md: '6' }}>
            <Heading as="h2" color="text.heading" id="admin-user-info" size="lg">
              Thông tin tài khoản
            </Heading>
            <Box display="grid" gap="3" gridTemplateColumns={{ base: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }} mt="4">
              <InfoRow label="Họ và tên" value={user.fullName} />
              <InfoRow label="Email" value={user.email} />
              <InfoRow label="Số điện thoại" value={user.phone ?? 'Chưa cập nhật'} />
              <InfoRow label="Số đơn hàng" value={String(user.orderCount)} />
              <InfoRow label="Ngày tạo" value={formatDateTime(user.createdAt)} />
              <InfoRow
                label="Đăng nhập gần nhất"
                value={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Chưa đăng nhập'}
              />
            </Box>
          </Box>

          <Box {...cardProps} aria-labelledby="admin-user-addresses" as="section" p={{ base: '4', md: '6' }}>
            <Heading as="h2" color="text.heading" id="admin-user-addresses" size="lg">
              Địa chỉ ({user.addresses.length})
            </Heading>
            {user.addresses.length === 0 ? (
              <Text color="text.muted" mt="3">
                Người dùng chưa lưu địa chỉ nào.
              </Text>
            ) : (
              <Box as="ul" display="grid" gap="4" listStyleType="none" m="0" mt="4" p="0">
                {user.addresses.map((address) => (
                  <Box as="li" borderColor="border.default" borderTopWidth="1px" key={address.id} pt="4" _first={{ borderTopWidth: '0', pt: '0' }}>
                    <HStack flexWrap="wrap" gap="2">
                      <Text color="text.heading" fontWeight="semibold">
                        {address.recipientName}
                      </Text>
                      <Text color="text.muted" fontSize="sm">
                        {address.recipientPhone}
                      </Text>
                      {address.label ? (
                        <Badge
                          bg="background.secondary"
                          borderColor="border.default"
                          borderRadius="full"
                          borderWidth="1px"
                          color="text.muted"
                          px="2.5"
                        >
                          {address.label}
                        </Badge>
                      ) : null}
                      {address.isDefault ? (
                        <Badge
                          bg="primary.soft"
                          borderColor="primary.main"
                          borderRadius="full"
                          borderWidth="1px"
                          color="primary.onSoft"
                          px="2.5"
                        >
                          Mặc định
                        </Badge>
                      ) : null}
                    </HStack>
                    <Text color="text.body" fontSize="sm" mt="1">
                      {formatAddressLine(address)}
                    </Text>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        </Box>

        <Box display="grid" gap="6">
          <Box {...cardProps} aria-labelledby="admin-user-roles" as="section" p="5">
            <Heading as="h2" color="text.heading" id="admin-user-roles" size="lg">
              Vai trò
            </Heading>
            <HStack flexWrap="wrap" gap="2" mt="4">
              {user.roles.length === 0 ? (
                <Text color="text.muted">Chưa có vai trò.</Text>
              ) : (
                user.roles.map((role) => (
                  <Badge
                    bg="primary.soft"
                    borderColor="primary.main"
                    borderRadius="full"
                    borderWidth="1px"
                    color="primary.onSoft"
                    key={role}
                    px="2.5"
                    py="0.5"
                  >
                    {roleLabel(role)}
                  </Badge>
                ))
              )}
            </HStack>
            <Button
              aria-describedby="admin-user-roles-soon"
              borderColor="border.default"
              color="text.muted"
              disabled
              mt="4"
              variant="outline"
              w="full"
            >
              Sửa vai trò
            </Button>
            <HStack gap="2" id="admin-user-roles-soon" mt="2">
              <Badge
                bg="accent.peach"
                borderColor="accent.peach"
                borderRadius="full"
                borderWidth="1px"
                color="accent.onPeach"
                px="2"
              >
                Coming soon
              </Badge>
              <Text color="text.muted" fontSize="xs">
                Chức năng đổi vai trò đang được phát triển.
              </Text>
            </HStack>
          </Box>

          <Box {...cardProps} aria-labelledby="admin-user-status" as="section" p="5">
            <Heading as="h2" color="text.heading" id="admin-user-status" size="lg">
              Trạng thái tài khoản
            </Heading>
            {user.isSelf ? (
              <Text color="text.muted" fontSize="sm" mt="3">
                Đây là tài khoản của bạn, nên bạn không thể tự khóa chính mình.
              </Text>
            ) : user.actions.canLock || user.actions.canUnlock ? (
              <Box display="grid" gap="2" mt="4">
                {user.actions.canLock ? (
                  <Button
                    borderColor="border.default"
                    color="text.body"
                    disabled={busy}
                    onClick={() => {
                      changeStatus.reset()
                      setNotice(null)
                      setConfirm('lock')
                    }}
                    variant="outline"
                    w="full"
                    _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                  >
                    Khóa tài khoản
                  </Button>
                ) : null}
                {user.actions.canUnlock ? (
                  <PrimaryButton
                    disabled={busy}
                    onClick={() => {
                      changeStatus.reset()
                      setNotice(null)
                      setConfirm('unlock')
                    }}
                    w="full"
                  >
                    Mở khóa tài khoản
                  </PrimaryButton>
                ) : null}
              </Box>
            ) : (
              <Text color="text.muted" fontSize="sm" mt="3">
                Không có thao tác nào cho trạng thái này.
              </Text>
            )}
          </Box>
        </Box>
      </Box>

      <ConfirmDialog
        confirmLabel="Khóa tài khoản"
        description="Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho tới khi được mở khóa. Dữ liệu và đơn hàng của họ được giữ nguyên."
        loading={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => submit('lock')}
        open={confirm === 'lock'}
        title={`Khóa tài khoản ${user.email}?`}
      />
      <ConfirmDialog
        confirmLabel="Mở khóa tài khoản"
        description="Tài khoản sẽ hoạt động trở lại và người dùng cần đăng nhập lại."
        loading={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => submit('unlock')}
        open={confirm === 'unlock'}
        title={`Mở khóa tài khoản ${user.email}?`}
      />
    </Box>
  )
}
