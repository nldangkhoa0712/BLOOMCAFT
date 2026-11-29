import { Badge, Box, Checkbox, Heading, HStack, Text } from '@chakra-ui/react'
import { useState } from 'react'

import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { useUpdateUserRolesMutation } from '@/features/admin/hooks/useAdminUsers'
import type { AdminUserDetail, AssignableRole } from '@/features/admin/types/adminUser'
import {
  assignableRoleValues,
  currentAssignableRoles,
  roleChangeSummary,
  roleLabel,
  sameRoles,
} from '@/features/admin/utils/adminUserHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const roleHints: Record<AssignableRole, string> = {
  ADMIN: 'Toàn quyền quản trị cửa hàng.',
  FLORIST: 'Nhận việc làm hoa được phân công và cập nhật từng bước.',
}

interface RoleEditorProps {
  onChanged: (message: string) => void
  user: AdminUserDetail
}

/** Sửa vai trò. `CUSTOMER` luôn được giữ. Lỗi từ BE (tự gỡ admin, admin cuối cùng, florist còn việc) hiện ngay dưới nút. */
export function RoleEditor({ onChanged, user }: RoleEditorProps) {
  const current = currentAssignableRoles(user.roles)
  const [draft, setDraft] = useState<AssignableRole[]>(current)
  const [confirming, setConfirming] = useState(false)
  const update = useUpdateUserRolesMutation(user.id)
  const changed = !sameRoles(draft, current)

  function toggle(role: AssignableRole, checked: boolean) {
    update.reset()
    setDraft((roles) => (checked ? [...roles, role] : roles.filter((item) => item !== role)))
  }

  function save() {
    update.mutate(draft, {
      onSettled: () => setConfirming(false),
      onSuccess: (saved) => {
        setDraft(currentAssignableRoles(saved.roles))
        onChanged(`Đã cập nhật vai trò của ${user.email}.`)
      },
    })
  }

  return (
    <Box
      aria-labelledby="admin-user-roles"
      as="section"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="xl"
      borderWidth="1px"
      p="5"
    >
      <Heading as="h2" color="text.heading" id="admin-user-roles" size="lg">
        Vai trò
      </Heading>

      <HStack flexWrap="wrap" gap="2" mt="4">
        <Badge bg="background.secondary" borderColor="border.default" borderRadius="full" borderWidth="1px" color="text.body" px="2.5" py="0.5">
          {roleLabel('CUSTOMER')} (luôn có)
        </Badge>
        {user.roles
          .filter((role) => role !== 'CUSTOMER')
          .map((role) => (
            <Badge bg="primary.soft" borderColor="primary.main" borderRadius="full" borderWidth="1px" color="primary.onSoft" key={role} px="2.5" py="0.5">
              {roleLabel(role)}
            </Badge>
          ))}
      </HStack>

      <Box display="grid" gap="3" mt="5">
        {assignableRoleValues.map((role) => {
          const lockedSelfAdmin = user.isSelf && role === 'ADMIN'

          return (
            <Checkbox.Root
              checked={draft.includes(role)}
              disabled={update.isPending || lockedSelfAdmin}
              key={role}
              onCheckedChange={(event) => toggle(role, event.checked === true)}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control borderColor="border.default" color="primary.onSoft" _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Box>
                <Checkbox.Label color="text.heading" fontWeight="semibold">
                  {roleLabel(role)}
                </Checkbox.Label>
                <Text color="text.muted" fontSize="xs">
                  {lockedSelfAdmin ? 'Bạn không thể tự gỡ quyền quản trị của chính mình.' : roleHints[role]}
                </Text>
              </Box>
            </Checkbox.Root>
          )
        })}
      </Box>

      {update.error ? (
        <Box mt="4">
          <FormErrorAlert message={update.error.message} />
        </Box>
      ) : null}

      <PrimaryButton
        disabled={!changed}
        loading={update.isPending}
        mt="5"
        onClick={() => {
          update.reset()
          setConfirming(true)
        }}
        w="full"
      >
        Lưu vai trò
      </PrimaryButton>

      <ConfirmDialog
        confirmLabel="Lưu vai trò"
        description={roleChangeSummary(current, draft)}
        loading={update.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={save}
        open={confirming}
        title={`Đổi vai trò của ${user.email}?`}
      />
    </Box>
  )
}
