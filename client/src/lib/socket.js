import { io } from 'socket.io-client'
import { useAuthStore } from '../stores/authStore'

let socket = null

export function getSocket() {
  if (!socket) {
    socket = io('/', {
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
    })
  }
  return socket
}

export function connectSocket(businessId) {
  const s = getSocket()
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
