import { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Calendar,
  Search,
  Bell,
  ChevronDown,
  User,
  Shield,
  LogOut,
  Store,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';

export default function Header({
  title,
  onOpenMenu,
  onNavigate,
  isCollapsed,
  onToggleCollapse,
}) {
  const { user, logout } = useAuth();
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsUserDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Format today's date nicely: "Today, 18 Sep 2026"
  const formattedDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const handleToggle = () => {
    // If on mobile (window width <= 860px), open drawer
    if (window.innerWidth <= 860) {
      if (onOpenMenu) onOpenMenu();
    } else {
      if (onToggleCollapse) onToggleCollapse();
    }
  };

  return (
    <header className="top">
      {/* Left Section: Toggle, Breadcrumb & Title */}
      <div className="header-left">
        <button
          className="header-toggle-btn"
          onClick={handleToggle}
          aria-label="Toggle navigation menu"
          title={isCollapsed ? 'Pin sidebar open' : 'Collapse to icon rail'}
        >
          {isCollapsed ? (
            <PanelLeftOpen size={18} strokeWidth={2} />
          ) : (
            <PanelLeftClose size={18} strokeWidth={2} />
          )}
        </button>

        <div className="header-title-wrap">
          <h1 id="title">{title === 'Main Screen' ? 'Dashboard' : title}</h1>
          <div className="header-subtitle">Pehnawa Outlet ERP • Main Branch</div>
        </div>
      </div>

      {/* Right Section: Utilities & User Profile */}
      <div className="header-right">
        {/* Date Indicator */}
        <div className="header-date-badge" title="Current system date">
          <Calendar size={14} strokeWidth={2} color="#C27A4E" />
          <span>Today, {formattedDate}</span>
        </div>

        {/* Quick Search Trigger */}
        <button
          className="header-search-btn"
          type="button"
          onClick={() => {
            const searchInput = document.querySelector('.search input');
            if (searchInput) {
              searchInput.focus();
            }
          }}
        >
          <Search size={14} strokeWidth={2} />
          <span>Search accounts, invoices...</span>
          <kbd className="header-shortcut-badge">⌘K</kbd>
        </button>

        {/* Notifications */}
        <button
          className="header-icon-btn"
          aria-label="Notifications"
          title="Notifications (System normal)"
        >
          <Bell size={16} strokeWidth={2} />
          <span className="header-badge-dot"></span>
        </button>

        {/* Polished User Profile & Dropdown */}
        <div className="user-menu-wrapper" ref={dropdownRef}>
          <button
            className="user-profile-btn"
            onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
            aria-expanded={isUserDropdownOpen}
          >
            <div className="user-avatar">
              {(user?.fullName || user?.username || 'US').substring(0, 2).toUpperCase()}
            </div>
            <div className="user-meta">
              <span className="user-name">{user?.fullName || user?.username || 'User'}</span>
              <span className="user-role-badge">{user?.role || 'ADMIN'}</span>
            </div>
            <ChevronDown
              size={14}
              strokeWidth={2}
              color="#88807B"
              style={{
                transform: isUserDropdownOpen ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            />
          </button>

          {isUserDropdownOpen && (
            <div className="user-dropdown-popover">
              <div className="user-dropdown-header">
                <span className="branch">Authenticated User</span>
                <span className="account">{user?.username || 'admin'}</span>
              </div>

              <button
                className="user-dropdown-item"
                onClick={() => {
                  setIsUserDropdownOpen(false);
                  if (onNavigate) onNavigate('users');
                }}
              >
                <Shield size={14} />
                <span>User Permissions</span>
              </button>

              <button
                className="user-dropdown-item"
                onClick={() => {
                  setIsUserDropdownOpen(false);
                  if (onNavigate) onNavigate('coa');
                }}
              >
                <Store size={14} />
                <span>Branch Accounts</span>
              </button>

              <div style={{ height: '1px', background: 'var(--border-subtle-light)', margin: '4px 0' }} />

              <button
                className="user-dropdown-item danger"
                onClick={async () => {
                  setIsUserDropdownOpen(false);
                  await logout();
                }}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
