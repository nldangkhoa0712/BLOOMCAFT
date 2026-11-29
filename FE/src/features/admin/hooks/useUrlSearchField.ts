import { useEffect, useState } from 'react'
import type { SetURLSearchParams } from 'react-router-dom'

const SEARCH_DEBOUNCE_MS = 400

/**
 * Ô tìm kiếm đồng bộ hai chiều với `?search=` trên URL.
 * Ô nhập -> URL có debounce (bỏ qua nếu URL đã khớp để không ghi đè khi bấm Back);
 * URL -> ô nhập khi điều hướng Back/Forward (giữ nguyên nếu chỉ khác khoảng trắng đầu/cuối).
 */
export function useUrlSearchField(searchParams: URLSearchParams, setSearchParams: SetURLSearchParams) {
  const urlSearch = searchParams.get('search')?.trim() ?? ''
  const [draft, setDraft] = useState(urlSearch)
  const [syncedUrlSearch, setSyncedUrlSearch] = useState(urlSearch)

  useEffect(() => {
    const trimmed = draft.trim()

    const timer = window.setTimeout(() => {
      setSearchParams(
        (current) => {
          if ((current.get('search') ?? '') === trimmed) return current

          const next = new URLSearchParams(current)
          if (trimmed) next.set('search', trimmed)
          else next.delete('search')
          next.delete('page')
          return next
        },
        { replace: true },
      )
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timer)
  }, [draft, setSearchParams])

  if (syncedUrlSearch !== urlSearch) {
    setSyncedUrlSearch(urlSearch)
    setDraft((current) => (current.trim() === urlSearch ? current : urlSearch))
  }

  return [draft, setDraft] as const
}
