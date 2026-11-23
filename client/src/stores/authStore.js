import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const useAuthStore = create(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      business: null,

      setAuth: ({ token, user, business }) => set({ token, user, business }),

      logout: () => {
        set({ token: null, user: null, business: null })
        window.location.href = '/login'
      },

      updateBusiness: (business) => set({ business }),
    }),
    {
      name: 'ai-receptionist-auth',
      partialize: (state) => ({ token: state.token, user: state.user, business: state.business }),
    }
  )
)
