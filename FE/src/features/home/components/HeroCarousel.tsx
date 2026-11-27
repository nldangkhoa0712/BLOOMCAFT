import { Box, Heading, HStack, IconButton, Text, VStack } from '@chakra-ui/react'
import useEmblaCarousel from 'embla-carousel-react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useCallback, useEffect, useState, useSyncExternalStore, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'

import { optimizeBannerImage } from '@/features/banners/utils/bannerImage'
import type { Banner } from '@/features/banners/types/banner'
import { HERO_AUTOPLAY_MS, heroMinHeight } from '@/features/home/components/heroLayout'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  )
}

const controlStyle = {
  _focusVisible: { outlineColor: 'primary.main', outlineOffset: '2px' },
  _hover: { bg: 'accent.peach', color: 'accent.onPeach' },
  bg: 'surface.card',
  borderColor: 'border.default',
  borderWidth: '1px',
  color: 'text.heading',
  rounded: 'full',
} as const

interface HeroCarouselProps {
  banners: Banner[]
}

/**
 * Carousel banner trang chủ: ảnh nền + heading + subtitle. Tự chạy mỗi 6 giây, dừng khi hover,
 * focus, khi người dùng bấm tạm dừng, hoặc khi hệ thống bật `prefers-reduced-motion`.
 */
export function HeroCarousel({ banners }: HeroCarouselProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [viewportRef, emblaApi] = useEmblaCarousel({ duration: reducedMotion ? 0 : 25, loop: true })

  const [selected, setSelected] = useState(0)
  const [userPaused, setUserPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)

  const count = banners.length
  const hasMultiple = count > 1
  const autoplayActive = hasMultiple && !userPaused && !hovered && !focused && !reducedMotion

  useEffect(() => {
    if (!emblaApi) return undefined

    const onSelect = () => setSelected(emblaApi.selectedScrollSnap())
    emblaApi.on('select', onSelect).on('reInit', onSelect)

    return () => {
      emblaApi.off('select', onSelect).off('reInit', onSelect)
    }
  }, [emblaApi])

  // Phụ thuộc `selected` để bấm chuyển slide thủ công cũng làm mới bộ đếm giờ.
  useEffect(() => {
    if (!emblaApi || !autoplayActive) return undefined

    const timer = window.setInterval(() => emblaApi.scrollNext(), HERO_AUTOPLAY_MS)
    return () => window.clearInterval(timer)
  }, [autoplayActive, emblaApi, selected])

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi])
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi])

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
  }

  return (
    <Box as="section" py={{ base: '10', md: '16' }}>
      <Box
        aria-label="Banner nổi bật"
        aria-roledescription="carousel"
        borderColor="border.default"
        borderRadius={{ base: '2xl', md: '3xl' }}
        borderWidth="1px"
        onBlur={handleBlur}
        onFocus={() => setFocused(true)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        overflow="hidden"
        position="relative"
        role="region"
      >
        <Box overflow="hidden" ref={viewportRef}>
          <Box
            aria-live={autoplayActive ? 'off' : 'polite'}
            display="flex"
            style={{ touchAction: 'pan-y pinch-zoom' }}
          >
            {banners.map((banner, index) => (
              <Box
                aria-label={`${index + 1} / ${count}`}
                aria-roledescription="slide"
                bgImage={`url("${optimizeBannerImage(banner.imageUrl)}")`}
                bgPos="center"
                bgRepeat="no-repeat"
                bgSize="cover"
                bg="background.secondary"
                display="flex"
                flex="0 0 100%"
                inert={index !== selected}
                key={banner.id}
                minH={heroMinHeight}
                minW="0"
                position="relative"
                role="group"
              >
                {/* Lớp phủ dùng màu nền của design system để chữ luôn đủ tương phản ở Light và Dark Mode. */}
                <Box aria-hidden className="absolute inset-0 bg-background-main/80 md:bg-linear-to-r md:from-background-main/95 md:via-background-main/75 md:to-background-main/0" />
                <VStack
                  align="start"
                  alignSelf="center"
                  gap="5"
                  maxW="2xl"
                  p={{ base: '7', md: '14' }}
                  pb={{ base: '20', md: '14' }}
                  position="relative"
                >
                  <Heading
                    as={index === 0 ? 'h1' : 'p'}
                    color="text.heading"
                    fontFamily="heading"
                    fontWeight="semibold"
                    letterSpacing="tight"
                    lineHeight="1.15"
                    size={{ base: '4xl', md: '6xl' }}
                  >
                    {banner.title}
                  </Heading>
                  {banner.subtitle ? (
                    <Text color="text.body" fontSize={{ base: 'lg', md: 'xl' }}>
                      {banner.subtitle}
                    </Text>
                  ) : null}
                  <PrimaryButton asChild size="lg">
                    <Link to="/products">Khám phá bộ sưu tập</Link>
                  </PrimaryButton>
                </VStack>
              </Box>
            ))}
          </Box>
        </Box>

        {hasMultiple ? (
          <HStack
            bottom={{ base: '4', md: '6' }}
            gap="3"
            insetX={{ base: '4', md: '14' }}
            justify="space-between"
            position="absolute"
          >
            <HStack as="ul" gap="2" listStyleType="none" m="0" p="0">
              {banners.map((banner, index) => (
                <li key={banner.id}>
                  <button
                    aria-current={index === selected ? 'true' : undefined}
                    aria-label={`Chuyển đến slide ${index + 1}`}
                    className={`flex h-6 w-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main`}
                    onClick={() => emblaApi?.scrollTo(index)}
                    type="button"
                  >
                    <span
                      className={`block h-2.5 rounded-full border border-primary-main transition-all motion-reduce:transition-none ${
                        index === selected ? 'w-6 bg-primary-main' : 'w-2.5 bg-surface-card'
                      }`}
                    />
                  </button>
                </li>
              ))}
            </HStack>

            <HStack gap="2">
              {reducedMotion ? null : (
                <IconButton
                  aria-label={userPaused ? 'Tiếp tục tự chuyển slide' : 'Tạm dừng tự chuyển slide'}
                  onClick={() => setUserPaused((paused) => !paused)}
                  size="sm"
                  {...controlStyle}
                >
                  {userPaused ? <Play aria-hidden size={16} /> : <Pause aria-hidden size={16} />}
                </IconButton>
              )}
              <IconButton aria-label="Slide trước" onClick={scrollPrev} size="sm" {...controlStyle}>
                <ChevronLeft aria-hidden size={18} />
              </IconButton>
              <IconButton aria-label="Slide tiếp theo" onClick={scrollNext} size="sm" {...controlStyle}>
                <ChevronRight aria-hidden size={18} />
              </IconButton>
            </HStack>
          </HStack>
        ) : null}
      </Box>
    </Box>
  )
}
