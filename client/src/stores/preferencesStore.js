import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export function resolveTheme(theme) {
  if (theme === 'dark') return 'dark'
  if (theme === 'light') return 'light'
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return
  const resolved = resolveTheme(theme)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
}

export const usePreferencesStore = create(
  persist(
    (set, get) => ({
      theme: 'system', // 'light' | 'dark' | 'system'
      sidebarCollapsed: false,
      compactTables: false,
      dateFormat: 'MMM d, yyyy',
      notifications: {
        incomingCalls: true,
        missedCalls: true,
        newBookings: true,
        newMessages: true,
      },

      setTheme: (theme) => {
        set({ theme })
        applyTheme(theme)
      },
      toggleTheme: () => {
        const currentResolved = resolveTheme(get().theme)
        const next = currentResolved === 'dark' ? 'light' : 'dark'
        set({ theme: next })
        applyTheme(next)
      },
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: Boolean(collapsed) }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setCompactTables: (compact) => set({ compactTables: Boolean(compact) }),
      setDateFormat: (dateFormat) => set({ dateFormat }),
      setNotification: (key, value) =>
        set((state) => ({
          notifications: { ...state.notifications, [key]: Boolean(value) },
        })),
      resetPreferences: () => {
        const defaults = {
          theme: 'system',
          sidebarCollapsed: false,
          compactTables: false,
          dateFormat: 'MMM d, yyyy',
          notifications: {
            incomingCalls: true,
            missedCalls: true,
            newBookings: true,
            newMessages: true,
          },
        }
        set(defaults)
        applyTheme(defaults.theme)
      },
    }),
    {
      name: 'ai-receptionist-preferences',
    }
  )
)
