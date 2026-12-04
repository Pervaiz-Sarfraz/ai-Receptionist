import { io } from 'socket.io-client'
import { useAuthStore } from '../stores/authStore'

let socket = null

const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/$/, '')
  : '/'

export function getSocket() {
  if (!socket) {
    socket = io(SOCKET_URL, {
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
      auth: (cb) => {
        cb({ token: useAuthStore.getState().token })
      },
    })
  }
  return socket
}

export function connectSocket(businessId) {
  const token = useAuthStore.getState().token
  if (!token) return null
  const s = getSocket()
  s.auth = { token }
  if (!s.connected) {
    s.connect()
    s.emit('join:business', businessId)
  }
  return s
}

export function disconnectSocket() {
  if (socket?.connected) {
    socket.disconnect()
  }
}
