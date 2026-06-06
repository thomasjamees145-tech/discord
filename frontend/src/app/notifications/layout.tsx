import Sidebar from '@/components/layout/Sidebar'
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{display:'flex',minHeight:'100vh'}}>
      <Sidebar />
      <main style={{marginLeft:220,flex:1,minHeight:'100vh',background:'#080b14'}}>
        {children}
      </main>
    </div>
  )
}
