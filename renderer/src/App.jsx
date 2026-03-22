import { Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect, useRef, Component } from 'react';
import { useApp } from './contexts/AppContext.jsx';

class ErrorBoundary extends Component {
    constructor(props) { super(props); this.state = { error: null }; }
    static getDerivedStateFromError(e) { return { error: e }; }
    render() {
        if (this.state.error) {
            return (
                <div style={{ padding: 40, fontFamily: 'monospace', color: '#f87171', background: '#0f0f0f', minHeight: '100vh' }}>
                    <h2 style={{ color: '#fff' }}>Something went wrong</h2>
                    <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{String(this.state.error)}</pre>
                    <button onClick={() => this.setState({ error: null })} style={{ marginTop: 16, padding: '8px 18px', cursor: 'pointer' }}>Retry</button>
                </div>
            );
        }
        return this.props.children;
    }
}
import Sidebar from './components/Sidebar.jsx';
import Topbar  from './components/Topbar.jsx';
import Toast from './components/Toast.jsx';
import LicenseGate from './pages/LicenseGate.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Devices from './pages/Devices.jsx';
import Templates from './pages/Templates.jsx';
import Campaigns from './pages/Campaigns.jsx';
import Settings from './pages/Settings.jsx';
import LiveChat from './pages/LiveChat.jsx';
import Integrations from './pages/Integrations.jsx';
import ShopifyIntegration from './pages/ShopifyIntegration.jsx';
import WooCommerceIntegration from './pages/WooCommerceIntegration.jsx';
import IntegrationManagement from './pages/IntegrationManagement.jsx';
import LicensePortal from './pages/LicensePortal.jsx';

export default function App() {
    const { license, toast } = useApp();
    const [splashDone, setSplashDone] = useState(false);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const startRef = useRef(Date.now());

    useEffect(() => {
        if (license !== null && !splashDone) {
            const elapsed = Date.now() - startRef.current;
            const remaining = Math.max(0, 2500 - elapsed);
            const t = setTimeout(() => setSplashDone(true), remaining);
            return () => clearTimeout(t);
        }
    }, [license]);

    // Show splash while loading OR while the 2 s minimum hasn't elapsed
    if (license === null || !splashDone) {
        return (
            <div className="splash">
                <div className="splash-scan" />
                <div className="splash-corner splash-corner--tl" />
                <div className="splash-corner splash-corner--tr" />
                <div className="splash-corner splash-corner--bl" />
                <div className="splash-corner splash-corner--br" />
                <div className="splash-logo-wrap">
                    <img src="/zyqora-logo.png" alt="Zyqora"
                        onError={e => { e.target.style.display='none'; }}
                    />
                </div>
                <div className="splash-title">Zyqora</div>
                <div className="splash-sub">WhatsApp Desktop Automation</div>
                <div className="splash-spinner-ring"></div>
                <div className="splash-loading-text">Initializing system...</div>
                <div className="splash-progress">
                    <div className="splash-progress-bar"></div>
                </div>
            </div>
        );
    }

    if (!license?.valid) return <LicenseGate />;

    return (
        <ErrorBoundary>
        <div className="app-layout">
            <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
            <main className="main-content">
                <Topbar onMenuClick={() => setSidebarOpen(o => !o)} />
                <Routes>
                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/devices"   element={<Devices />} />
                    <Route path="/templates" element={<Templates />} />
                    <Route path="/campaigns" element={<Campaigns />} />
                    <Route path="/live-chat" element={<LiveChat />} />
                    <Route path="/integrations" element={<Integrations />} />
                    <Route path="/integrations/shopify" element={<ShopifyIntegration />} />
                    <Route path="/integrations/woocommerce" element={<WooCommerceIntegration />} />
                    <Route path="/integrations/shopify/manage" element={<IntegrationManagement source="shopify" title="Shopify" />} />
                    <Route path="/integrations/woocommerce/manage" element={<IntegrationManagement source="woocommerce" title="WooCommerce" />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/zyq" element={<LicensePortal />} />
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
            </main>
            {toast && <Toast />}
        </div>
        </ErrorBoundary>
    );
}
