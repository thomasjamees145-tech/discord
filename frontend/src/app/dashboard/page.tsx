'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

export default function Dashboard() {
  const [stats, setStats] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.getAnalyticsOverview()
      .then(r => setStats(r.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const cards = [
    { label:'Total Sent',    value: stats?.total_sent    || 0, color:'#818cf8', icon:'📨' },
    { label:'Success Rate',  value: stats?.total_sent > 0 ? (stats.total_success/stats.total_sent*100).toFixed(1)+'%' : '0%', color:'#34d399', icon:'✅' },
    { label:'Total Clicks',  value: stats?.total_clicks  || 0, color:'#22d3ee', icon:'🔗' },
    { label:'Total Joins',   value: stats?.total_joins   || 0, color:'#f472b6', icon:'🎯' },
    { label:'Failed',        value: stats?.total_failed  || 0, color:'#f87171', icon:'❌' },
    { label:'Restrictions',  value: stats?.total_restrictions || 0, color:'#fbbf24', icon:'🛡️' },
    { label:'Conversion',    value: stats ? stats.conversion_rate+'%' : '0%', color:'#a78bfa', icon:'📊' },
    { label:'Deleted Msgs',  value: stats?.total_deleted || 0, color:'#fb923c', icon:'🗑️' },
  ]

  return (
    <div style={{padding:24}}>
      <div style={{marginBottom:24}}>
        <h1 style={{fontFamily:'Syne,sans-serif',fontSize:24,fontWeight:800,marginBottom:4}}>
          Dashboard <span style={{background:'linear-gradient(90deg,#818cf8,#34d399)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent'}}>Overview</span>
        </h1>
        <p style={{color:'#94a3b8',fontSize:13}}>Your promotion performance at a glance</p>
      </div>

      {loading ? (
        <div style={{color:'#94a3b8',textAlign:'center',padding:40}}>Loading analytics...</div>
      ) : (
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:14,marginBottom:24}}>
          {cards.map((c,i) => (
            <div key={i} style={{background:'#111827',border:'1px solid rgba(148,163,255,0.1)',borderRadius:12,padding:18,cursor:'pointer',transition:'all .2s'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
                <div style={{width:36,height:36,borderRadius:9,background:c.color+'22',display:'flex',alignItems:'center',justifyContent:'center',fontSize:17}}>{c.icon}</div>
              </div>
              <div style={{fontFamily:'Syne,sans-serif',fontSize:26,fontWeight:800,marginBottom:3,color:c.color}}>{typeof c.value === 'number' ? c.value.toLocaleString() : c.value}</div>
              <div style={{fontSize:12,color:'#94a3b8'}}>{c.label}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{background:'#111827',border:'1px solid rgba(148,163,255,0.1)',borderRadius:12,padding:20}}>
        <h2 style={{fontFamily:'Syne,sans-serif',fontSize:14,fontWeight:700,marginBottom:16}}>📋 Quick Links</h2>
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10}}>
          {[['🖥️ Servers','/servers'],['📣 Campaigns','/campaigns'],['📈 Analytics','/analytics'],['🔗 Tracking','/tracking'],['🛡️ Restrictions','/restrictions'],['🔔 Notifications','/notifications'],['💎 Subscription','/subscription'],['👑 Admin','/admin']].map(([label,href]) => (
            <a key={href} href={href} style={{background:'#1a2235',border:'1px solid rgba(148,163,255,0.1)',borderRadius:8,padding:'10px 14px',color:'#e2e8f0',textDecoration:'none',fontSize:13,fontWeight:600,display:'block',transition:'all .15s'}}>
              {label}
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}
