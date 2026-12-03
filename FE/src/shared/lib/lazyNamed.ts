import { lazy, type ComponentType } from 'react'

/** Nạp trang theo nhu cầu (tách chunk) cho module xuất tên (named export). */
export function lazyNamed<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }))
}