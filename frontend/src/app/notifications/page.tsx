'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

const PAGE = 'notifications'
const TITLES: Record<string,string> = {
  servers:'🖥️ Servers', campaigns:'📣 Campaigns', analytics:'📈 Analytics',
  tracking:'🔗 Tracking Links', restrictions:'🛡️ Restrictions',
  notifications:'🔔 Notifications', subscription:'💎 Subscription', admin:'👑 Admin Panel'
}

export default function Page() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchers: Record<string, () => Promise<any>> = {
      servers:       () => api.getServers(),
      campaigns:     () => api.getCampaigns(),
      analytics:     () => api.getAnalyticsOverview(),
      tracking:      () => api.getTrackingLinks(),
      restrictions:  () => api.getRestrictions(),
      notifications: () => api.getNotifications(),
      subscription:  () => api.getCurrentPlan(),
      admin:         () => api.getAdminStats(),
    }
    fetchers[PAGE]?.()
      .then(r => setData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div style={{padding:24}}>
      <h1 style={{fontFamily:'Syne,sans-serif',fontSize:24,fontWeight:800,marginBottom:20}}>
        {TITLES[PAGE]}
      </h1>
      {loading ? (
        <div style={{color:'#94a3b8',textAlign:'center',padding:40}}>Loading...</div>
      ) : (
        <div style={{background:'#111827',border:'1px solid rgba(148,163,255,0.1)',borderRadius:12,padding:20}}>
          <pre style={{color:'#94a3b8',fontSize:12,overflow:'auto',maxHeight:400}}>
            {JSON.stringify(data, null, 2)}
          </pre>
        </div>
      )}
    </div>
  )
}
