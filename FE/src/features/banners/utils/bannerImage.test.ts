import { describe, expect, it } from 'vitest'

import { optimizeBannerImage } from '@/features/banners/utils/bannerImage'

describe('optimizeBannerImage', () => {
  it('chèn transformation f_auto,q_auto và giới hạn chiều rộng cho URL Cloudinary', () => {
    expect(
      optimizeBannerImage('https://res.cloudinary.com/demo/image/upload/v1700000000/bloomcraft/banners/a.jpg', 1200),
    ).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1200/v1700000000/bloomcraft/banners/a.jpg')
  })

  it('dùng chiều rộng mặc định 1600', () => {
    expect(optimizeBannerImage('https://res.cloudinary.com/demo/image/upload/v1/a.jpg')).toContain('w_1600')
  })

  it('giữ nguyên URL không thuộc Cloudinary', () => {
    const url = 'https://example.com/banner.jpg'
    expect(optimizeBannerImage(url)).toBe(url)
  })

  it('giữ nguyên URL Cloudinary đã có transformation', () => {
    const url = 'https://res.cloudinary.com/demo/image/upload/w_500,h_200/bloomcraft/banners/a.jpg'
    expect(optimizeBannerImage(url)).toBe(url)
  })
})
