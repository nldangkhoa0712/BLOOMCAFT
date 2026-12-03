import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const SUFFIX = 'BloomCraft'

/** Từ đường dẫn dài đến ngắn: khớp tiền tố đầu tiên. */
const TITLES: ReadonlyArray<readonly [string, string]> = [
  ['/admin/products', 'Quản lý sản phẩm'],
  ['/admin/categories', 'Danh mục'],
  ['/admin/banners', 'Banner'],
  ['/admin/inventory', 'Tồn kho thành phẩm'],
  ['/admin/ingredients', 'Nguyên liệu'],
  ['/admin/recipes', 'Công thức'],
  ['/admin/florists', 'Phân công florist'],
  ['/admin/journeys', 'Hành trình làm hoa'],
  ['/admin/quality', 'Kiểm tra chất lượng'],
  ['/admin/ai-designer', 'AI Designer (quản trị)'],
  ['/admin/users', 'Người dùng'],
  ['/admin/orders', 'Đơn hàng (quản trị)'],
  ['/florist', 'Công việc của florist'],
  ['/products', 'Sản phẩm'],
  ['/account/profile', 'Hồ sơ của tôi'],
  ['/account/orders', 'Đơn hàng của tôi'],
  ['/designer/history', 'Thiết kế của tôi'],
  ['/designer', 'Thiết kế bó hoa cùng AI'],
  ['/cart', 'Giỏ hàng'],
  ['/checkout', 'Thanh toán'],
  ['/payment/vnpay-return', 'Kết quả thanh toán'],
  ['/login', 'Đăng nhập'],
  ['/register', 'Đăng ký'],
  ['/forgot-password', 'Quên mật khẩu'],
]

export function titleFor(pathname: string): string {
  const match = TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return match ? `${match[1]} | ${SUFFIX}` : SUFFIX
}

/** Đặt tiêu đề tab theo trang để người dùng đọc màn hình và người mở nhiều tab phân biệt được. */
export function useRouteTitle(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = titleFor(pathname)
  }, [pathname])
}