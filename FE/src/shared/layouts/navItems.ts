export interface NavItem {
  /** `true` để chỉ active khi khớp chính xác đường dẫn (dùng cho trang chủ). */
  end?: boolean
  label: string
  to: string
}

/** Chỉ thêm mục khi trang tương ứng đã tồn tại để tránh dẫn tới 404. */
export const navItems: NavItem[] = [
  { end: true, label: 'Trang chủ', to: '/' },
  { label: 'Sản phẩm', to: '/products' },
  { label: 'AI Designer', to: '/designer' },
]
