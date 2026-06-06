const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

function getToken() {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('access_token')
}

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const res = await fetch(`${API}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  if (res.status === 401) {
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    window.location.href = '/auth'
    throw new Error('Unauthorized')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: 'Request failed' } }))
    throw new Error(err.error?.message || 'Request failed')
  }
  return res.json()
}

export const api = {
  // Auth
  getOAuthUrl:     () => apiRequest('/api/auth/discord'),
  getMe:           () => apiRequest('/api/auth/me'),
  logout:          () => apiRequest('/api/auth/logout', { method: 'POST' }),
  syncServers:     () => apiRequest('/api/auth/discord/servers'),

  // Servers
  getServers:      (params?: string) => apiRequest(`/api/servers${params ? '?'+params : ''}`),
  getServer:       (id: string) => apiRequest(`/api/servers/${id}`),
  updateServer:    (id: string, data: any) => apiRequest(`/api/servers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteServer:    (id: string) => apiRequest(`/api/servers/${id}`, { method: 'DELETE' }),
  getChannels:     (sid: string) => apiRequest(`/api/servers/${sid}/channels`),
  syncChannels:    (sid: string) => apiRequest(`/api/servers/${sid}/channels/sync`, { method: 'POST' }),
  updateChannel:   (sid: string, cid: string, data: any) => apiRequest(`/api/servers/${sid}/channels/${cid}`, { method: 'PATCH', body: JSON.stringify(data) }),
  bulkChannels:    (sid: string, data: any) => apiRequest(`/api/servers/${sid}/channels/bulk`, { method: 'POST', body: JSON.stringify(data) }),

  // Campaigns
  getCampaigns:    (params?: string) => apiRequest(`/api/campaigns${params ? '?'+params : ''}`),
  getCampaign:     (id: string) => apiRequest(`/api/campaigns/${id}`),
  createCampaign:  (data: any) => apiRequest('/api/campaigns', { method: 'POST', body: JSON.stringify(data) }),
  updateCampaign:  (id: string, data: any) => apiRequest(`/api/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCampaign:  (id: string) => apiRequest(`/api/campaigns/${id}`, { method: 'DELETE' }),
  startCampaign:   (id: string) => apiRequest(`/api/campaigns/${id}/start`, { method: 'POST' }),
  pauseCampaign:   (id: string) => apiRequest(`/api/campaigns/${id}/pause`, { method: 'POST' }),
  stopCampaign:    (id: string) => apiRequest(`/api/campaigns/${id}/stop`, { method: 'POST' }),

  // Analytics
  getAnalyticsOverview:    () => apiRequest('/api/analytics/overview'),
  getAnalyticsTimeseries:  (p: string) => apiRequest(`/api/analytics/timeseries?period=${p}`),
  getTopServers:           () => apiRequest('/api/analytics/top-servers'),
  getTopChannels:          () => apiRequest('/api/analytics/top-channels'),
  getByCategory:           () => apiRequest('/api/analytics/by-category'),

  // Tracking
  getTrackingLinks:  () => apiRequest('/api/tracking'),
  createTrackingLink:(data: any) => apiRequest('/api/tracking', { method: 'POST', body: JSON.stringify(data) }),
  deleteTrackingLink:(id: string) => apiRequest(`/api/tracking/${id}`, { method: 'DELETE' }),
  getLinkEvents:     (id: string) => apiRequest(`/api/tracking/${id}/events`),

  // Restrictions
  getRestrictions:   (params?: string) => apiRequest(`/api/restrictions${params ? '?'+params : ''}`),
  getRestrictionSummary: () => apiRequest('/api/restrictions/summary'),
  resolveRestriction:(id: string) => apiRequest(`/api/restrictions/${id}/resolve`, { method: 'PATCH' }),
  resolveAll:        () => apiRequest('/api/restrictions/resolve-all', { method: 'POST' }),

  // Notifications
  getNotifications:  () => apiRequest('/api/notifications'),
  markAllRead:       () => apiRequest('/api/notifications/read-all', { method: 'PATCH' }),
  markRead:          (id: string) => apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' }),

  // Subscription
  getPlans:          () => apiRequest('/api/subscription/plans'),
  getCurrentPlan:    () => apiRequest('/api/subscription/current'),
  getUsage:          () => apiRequest('/api/subscription/usage'),
  upgradePlan:       (data: any) => apiRequest('/api/subscription/upgrade', { method: 'POST', body: JSON.stringify(data) }),
  getPayments:       () => apiRequest('/api/subscription/payments'),

  // Admin
  getAdminStats:     () => apiRequest('/api/admin/stats'),
  getUsers:          (params?: string) => apiRequest(`/api/admin/users${params ? '?'+params : ''}`),
  updateUser:        (id: string, data: any) => apiRequest(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteUser:        (id: string) => apiRequest(`/api/admin/users/${id}`, { method: 'DELETE' }),
  getRevenue:        () => apiRequest('/api/admin/revenue'),
  broadcast:         (data: any) => apiRequest('/api/admin/broadcast', { method: 'POST', body: JSON.stringify(data) }),
}
