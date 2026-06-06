'use client'
import { usePathname } from 'next/navigation'
import Link from 'next/link'

const NAV = [
  { section:'Main', items:[
    { href:'/dashboard',     icon:'📊', label:'Dashboard' },
    { href:'/servers',       icon:'🖥️', label:'Servers' },
    { href:'/campaigns',     icon:'📣', label:'Campaigns' },
  ]},
  { section:'Insights', items:[
    { href:'/analytics',     icon:'📈', label:'Analytics' },
    { href:'/tracking',      icon:'🔗', label:'Tracking' },
    { href:'/restrictions',  icon:'🛡️', label:'Restrictions' },
  ]},
  { section:'Account', items:[
    { href:'/notifications', icon:'🔔', label:'Notifications' },
    { href:'/subscription',  icon:'💎', label:'Subscription' },
    { href:'/admin',         icon:'👑', label:'Admin' },
  ]},
]

export default function Sidebar() {
  const path = usePathname()
  return (
    <aside style={{width:220,background:'#0d1120',borderRight:'1px solid rgba(148,163,255,0.1)',display:'flex',flexDirection:'column',height:'100vh',position:'fixed',top:0,left:0,zIndex:100}}>
      <div style={{padding:'18px 16px',display:'flex',alignItems:'center',gap:9,borderBottom:'1px solid rgba(148,163,255,0.1)'}}>
        <div style={{width:32,height:32,background:'linear-gradient(135deg,#818cf8,#a78bfa)',borderRadius:9,display:'flex',alignItems:'center',justifyContent:'center',fontSize:16}}>🚀</div>
        <span style={{fontFamily:'Syne,sans-serif',fontSize:15,fontWeight:700}}>Discord<span style={{color:'#818cf8'}}>Promo</span></span>
      </div>
      <div style={{flex:1,overflowY:'auto',padding:'8px 0'}}>
        {NAV.map(section => (
          <div key={section.section}>
            <div style={{padding:'12px 14px 4px',fontSize:9,fontWeight:600,letterSpacing:1.4,textTransform:'uppercase',color:'#475569'}}>{section.section}</div>
            {section.items.map(item => {
              const active = path === item.href
              return (
                <Link key={item.href} href={item.href} style={{display:'flex',alignItems:'center',gap:8,padding:'8px 10px',margin:'1px 8px',borderRadius:8,color:active?'#818cf8':'#94a3b8',background:active?'rgba(129,140,248,.14)':'transparent',textDecoration:'none',fontSize:13,fontWeight:500,position:'relative'}}>
                  {active && <div style={{position:'absolute',left:-8,top:'50%',transform:'translateY(-50%)',width:3,height:18,background:'#818cf8',borderRadius:'0 3px 3px 0'}}/>}
                  <div style={{width:28,height:28,borderRadius:7,display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,background:active?'rgba(129,140,248,.2)':'transparent'}}>{item.icon}</div>
                  {item.label}
                </Link>
              )
            })}
          </div>
        ))}
      </div>
      <div style={{padding:'12px 14px',borderTop:'1px solid rgba(148,163,255,0.1)',display:'flex',alignItems:'center',gap:9}}>
        <div style={{width:32,height:32,borderRadius:'50%',background:'linear-gradient(135deg,#818cf8,#a78bfa)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:700}}>U</div>
        <div>
          <div style={{fontSize:12,fontWeight:600}}>User</div>
          <div style={{fontSize:10,color:'#818cf8'}}>✦ Pro Plan</div>
        </div>
      </div>
    </aside>
  )
}
