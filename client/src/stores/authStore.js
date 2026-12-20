import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { disconnectSocket } from '../lib/socket'

export const useAuthStore = create(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      business: null,

      setAuth: ({ token, user, business }) => set({ token, user, business }),

      updateUser: (updates) => set({ user: { ...(get().user || {}), ...updates } }),

      updateBusiness: (business) => set({ business }),

      logout: ({ redirect = true } = {}) => {
        try { disconnectSocket() } catch { /* ignore */ }
        set({ token: null, user: null, business: null })
        if (redirect && window.location.pathname !== '/login') {
          window.location.href = '/login'
        }
      },
    }),
    {
      name: 'ai-receptionist-auth',
      partialize: (state) => ({ token: state.token, user: state.user, business: state.business }),
    }
  )
)
