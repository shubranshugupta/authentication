import { api } from './client'
import type { Me } from './types'

export const getMe = () => api<Me>('/api/v1/users/me')
