import { useState, useEffect } from 'react'

export function usePreference<T extends string | number>(
  key: string,
  fallback: T,
  accept: (value: unknown) => value is T,
) {
  const [value, setValue] = useState<T>(() => {
    try {
      const previous: unknown = JSON.parse(
        localStorage.getItem('json-diff-studio.' + key) ?? 'null',
      )
      return accept(previous) ? previous : fallback
    } catch {
      return fallback
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('json-diff-studio.' + key, JSON.stringify(value))
    } catch {
      /* Storage may be disabled in an embedded viewer. */
    }
  }, [key, value])
  return [value, setValue] as const
}
export function useTheme() {
  return usePreference<'light' | 'dark'>(
    'theme',
    'light',
    (v): v is 'light' | 'dark' => v === 'light' || v === 'dark',
  )
}
