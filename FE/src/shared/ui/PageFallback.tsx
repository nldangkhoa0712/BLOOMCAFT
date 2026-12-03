import { Box, Text } from '@chakra-ui/react'

/** Hiển thị trong lúc trang được nạp (tách chunk). */
export function PageFallback() {
  return (
    <Box aria-label="Đang tải trang" py="16" role="status" textAlign="center">
      <Text color="text.muted">Đang tải...</Text>
    </Box>
  )
}