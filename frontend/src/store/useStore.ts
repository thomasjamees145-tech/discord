import { create } from 'zustand'

interface User { id:string; username:string; email:string; avatar_url:string; role:string; plan_name:string }
interface AppState {
  user: User | null
  setUser: (u: User | null) => void
  isLoading: boolean
  setLoading: (v: boolean) => void
}

export const useStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  isLoading: false,
  setLoading: (isLoading) => set({ isLoading }),
}))
