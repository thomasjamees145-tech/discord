'use client'
import { useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

export default function Callback() {
  const router = useRouter()
  const params = useSearchParams()
  useEffect(() => {
    const at = params.get('access_token')
    const rt = params.get('refresh_token')
    if (at && rt) {
      localStorage.setItem('access_token', at)
      localStorage.setItem('refresh_token', rt)
      router.push('/dashboard')
    } else {
      router.push('/auth?error=failed')
    }
  }, [router, params])
  return (
    <div style={{minHeight:'100vh',background:'#080b14',display:'flex',alignItems:'center',justifyContent:'center'}}>
      <div style={{textAlign:'center'}}>
        <div style={{fontSize:48,marginBottom:16}}>⏳</div>
        <p style={{color:'#94a3b8',fontFamily:'DM Sans,sans-serif'}}>Signing you in...</p>
      </div>
    </div>
  )
}
