import { NavLink, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { useApp } from '../contexts/AppContext.jsx';

// Maps nav route → feature key (matches license.features keys)
const FEATURE_KEY = {
    '/live-chat':     'liveChat',
};

const NAV = [
    { to: '/dashboard', label: 'Dashboard',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> },
    { to: '/devices', label: 'Devices',
      sub: 'WhatsApp Sessions',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg> },
    { to: '/templates', label: 'Templates',
      sub: 'Message Templates',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg> },
    { to: '/campaigns', label: 'Campaigns',
      sub: 'Bulk Message Campaigns',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> },
    { to: '/live-chat', label: 'Live Chat',
      sub: 'Real-time Conversations',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> },
    { to: '/integrations', label: 'Integrations',
      sub: 'Shopify & WooCommerce',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> },
    { to: '/settings', label: 'Safety Settings',
      sub: 'Anti-Ban & Send Limits',
      icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> },
];

export default function Sidebar({ open, onClose }) {
    const location = useLocation();
    const { license } = useApp();
    const features = license?.features || {};

    function isLocked(to) {
        const key = FEATURE_KEY[to];
        return key && features[key] === false;
    }

    // Close sidebar when navigating on mobile
    useEffect(() => {
        if (onClose) onClose();
    }, [location.pathname]);

    return (
        <>
            {/* Overlay for mobile */}
            {open && <div className="sidebar-overlay" onClick={onClose} />}
            <aside className={`sidebar${open ? ' sidebar--open' : ''}`}>
                <div className="sidebar-logo">
                    <img src="/zyqora-logo.png" alt="Zyqora" style={{ height: 28, width: 'auto', maxWidth: 140 }}
                        onError={e => { e.target.style.display='none'; e.target.nextSibling.style.display='inline'; }}
                    />
                    <span style={{ display: 'none', fontWeight: 800, fontSize: 16, color: 'var(--purple)' }}>Zyqora</span>
                </div>

                <nav className="sidebar-nav">
                    {NAV.map(({ to, label, sub, icon }) => {
                        const locked = isLocked(to);
                        const isIntegrations = to === '/integrations';
                        return (
                        <NavLink key={to} to={to} className={({ isActive }) => `nav-item${isActive || (isIntegrations && location.pathname.startsWith('/integrations')) ? ' active' : ''}${locked ? ' nav-item--locked' : ''}`}>
                            <span className="nav-icon" style={{ opacity: locked ? .45 : 1 }}>{icon}</span>
                            {sub ? (
                                <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, opacity: locked ? .55 : 1 }}>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                        {label}
                                        {locked && (
                                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="2.5" style={{ flexShrink: 0 }}>
                                                <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                                            </svg>
                                        )}
                                    </span>
                                    <span style={{ fontSize: 10, color: 'var(--txt3)', fontWeight: 400 }}>{sub}</span>
                                </span>
                            ) : (
                                <span style={{ flex: 1, opacity: locked ? .55 : 1, display: 'flex', alignItems: 'center', gap: 5 }}>
                                    {label}
                                    {locked && (
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="2.5" style={{ flexShrink: 0 }}>
                                            <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                                        </svg>
                                    )}
                                </span>
                            )}
                        </NavLink>
                        );
                    })}
                </nav>
            </aside>
        </>
    );
}
