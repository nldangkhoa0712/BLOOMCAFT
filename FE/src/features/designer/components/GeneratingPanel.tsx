import { Box, Spinner, Text } from '@chakra-ui/react'
import { useEffect, useState } from 'react'

const steps = [
  'Đang phân tích yêu cầu của bạn…',
  'Đang chọn nguyên liệu còn hàng…',
  'Đang phối màu và lên công thức…',
  'Đang kiểm tra tồn kho và tính giá…',
]

const STEP_INTERVAL_MS = 6_000

/**
 * Hiển thị trong lúc BE gọi AI (thường 10-30 giây, tối đa khoảng 45 giây). Các bước chỉ để khách biết hệ thống
 * đang làm việc, không phản ánh tiến độ thật vì request là một lần gọi đồng bộ.
 */
export function GeneratingPanel() {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setStep((current) => Math.min(current + 1, steps.length - 1)), STEP_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <Box
      aria-live="polite"
      bg="surface.card"
      borderColor="primary.main"
      borderRadius="2xl"
      borderWidth="1px"
      p={{ base: '5', md: '8' }}
      role="status"
      textAlign="center"
    >
      <Spinner color="primary.main" size="lg" />
      <Text color="text.heading" fontFamily="heading" fontSize="xl" mt="4">
        AI đang thiết kế bó hoa cho bạn
      </Text>
      <Text color="text.body" mt="2">
        {steps[step]}
      </Text>
      <Text color="text.muted" fontSize="sm" mt="1">
        Việc này thường mất 10-30 giây. Vui lòng giữ nguyên trang này.
      </Text>
    </Box>
  )
}
