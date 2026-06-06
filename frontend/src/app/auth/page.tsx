'use client'
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

export default function AuthPage() {
  const login = async () => {
    const res = await fetch(`${API}/api/auth/discord`)
    const data = await res.json()
    if (data.url) window.location.href = data.url
  }
  return (
    <div style={{minHeight:'100vh',background:'#080b14',display:'flex',alignItems:'center',justifyContent:'center',fontFamily:'DM Sans,sans-serif'}}>
      <div style={{background:'#111827',border:'1px solid rgba(148,163,255,0.2)',borderRadius:16,padding:48,textAlign:'center',maxWidth:400,width:'100%'}}>
        <div style={{fontSize:48,marginBottom:16}}>🚀</div>
        <h1 style={{fontFamily:'Syne,sans-serif',fontSize:28,fontWeight:800,marginBottom:8,color:'#e2e8f0'}}>DiscordPromo</h1>
        <p style={{color:'#94a3b8',marginBottom:32,fontSize:14}}>Manage Discord promotions across all your servers</p>
        <button onClick={login} style={{background:'linear-gradient(135deg,#818cf8,#a78bfa)',color:'#fff',border:'none',borderRadius:10,padding:'14px 32px',fontSize:15,fontWeight:700,cursor:'pointer',width:'100%',display:'flex',alignItems:'center',justifyContent:'center',gap:10}}>
          <span style={{fontSize:20}}>🎮</span> Login with Discord
        </button>
        <p style={{color:'#475569',fontSize:12,marginTop:16}}>We only request guilds you manage</p>
      </div>
    </div>
  )
}
