import { io } from 'socket.io-client'
import { useAuthStore } from '../stores/authStore'

let socket = null

const DEFAULT_ORIGIN = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'

function isCloudflareWorkerUrl(url) {
  if (!url) return false
  try {
    return new URL(url, DEFAULT_ORIGIN).hostname.endsWith('.workers.dev')
  } catch {
    return false
  }
}

export function resolveSocketUrl({
  socketUrl = import.meta.env.VITE_SOCKET_URL,
  apiUrl = import.meta.env.VITE_API_URL,
  socketEnabled = import.meta.env.VITE_SOCKET_ENABLED,
} = {}) {
  if (socketEnabled === 'false') return null
  if (socketUrl) return socketUrl.replace(/\/$/, '')
  if (apiUrl) {
    const clean = apiUrl.replace(/\/$/, '')
    if (isCloudflareWorkerUrl(clean)) return null
    return clean
  }
  return '/'
}

export function isSocketEnabled() {
  return Boolean(resolveSocketUrl())
}

export function getSocket() {
  const targetUrl = resolveSocketUrl()
  if (!targetUrl) return null

  if (!socket) {
    socket = io(targetUrl, {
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
  if (!s) return null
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
