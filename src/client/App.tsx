import { useState } from 'react'
import AdminPage from './pages/AdminPage'
import PulsechainDashboard from './pages/PulsechainDashboard'
import './App.css'

type Tab = 'admin' | 'pulsechain'

export default function App() {
  const [tab, setTab] = useState<Tab>('pulsechain')

  return (
    <div className="app">
      <header className="app-header">
        <img src="/logo-small.png" alt="Moltworker" className="header-logo" />
        <h1>Moltbot Admin</h1>
        <nav className="app-nav">
          <button
            className={`app-nav-tab${tab === 'pulsechain' ? ' active' : ''}`}
            onClick={() => setTab('pulsechain')}
          >
            PulseChain Dashboard
          </button>
          <button
            className={`app-nav-tab${tab === 'admin' ? ' active' : ''}`}
            onClick={() => setTab('admin')}
          >
            Admin
          </button>
        </nav>
      </header>
      <main className={tab === 'pulsechain' ? 'app-main-full' : 'app-main'}>
        {tab === 'pulsechain' ? <PulsechainDashboard /> : <AdminPage />}
      </main>
    </div>
  )
}
