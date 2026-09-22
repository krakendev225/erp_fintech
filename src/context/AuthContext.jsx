import { createContext, useContext, useState, useEffect } from 'react';
import { authApi } from '../api/auth.js';
import { setOnUnauthenticated, setAccessToken } from '../api/client.js';

const AuthContext = createContext(null);

export const ROLE_CAPABILITIES = {
  ADMIN: {
    canEditCOA: true,
    canDeactivateCOA: true,
    canPostVouchers: true,
    canMaintainStock: true,
    canPostInvoices: true,
    canPostReturns: true,
    canViewLedger: true,
    canManageUsers: true,
  },
  ACCOUNTANT: {
    canEditCOA: true,
    canDeactivateCOA: false,
    canPostVouchers: true,
    canMaintainStock: false,
    canPostInvoices: true,
    canPostReturns: true,
    canViewLedger: true,
    canManageUsers: false,
  },
  INVENTORY_MANAGER: {
    canEditCOA: false,
    canDeactivateCOA: false,
    canPostVouchers: false,
    canMaintainStock: true,
    canPostInvoices: true,
    canPostReturns: true,
    canViewLedger: false,
    canManageUsers: false,
  },
  VIEWER: {
    canEditCOA: false,
    canDeactivateCOA: false,
    canPostVouchers: false,
    canMaintainStock: false,
    canPostInvoices: false,
    canPostReturns: false,
    canViewLedger: true,
    canManageUsers: false,
  },
};

const DEFAULT_CAPABILITIES = {
  canEditCOA: false,
  canDeactivateCOA: false,
  canPostVouchers: false,
  canMaintainStock: false,
  canPostInvoices: false,
  canPostReturns: false,
  canViewLedger: false,
  canManageUsers: false,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Listener for 401 unauthenticated events from apiClient
    setOnUnauthenticated(() => {
      setUser(null);
    });

    // Restore session on application boot
    const checkSession = async () => {
      try {
        const refreshRes = await authApi.refresh();
        if (refreshRes && refreshRes.accessToken) {
          const profile = await authApi.getMe();
          setUser(profile);
        } else {
          setUser(null);
        }
      } catch (err) {
        setAccessToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    checkSession();
  }, []);

  const login = async (username, password) => {
    const res = await authApi.login(username, password);
    if (res && res.user) {
      setUser(res.user);
    }
    return res;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      // Ignore network error during logout
    } finally {
      setUser(null);
    }
  };

  const role = user?.role || null;
  const capabilities = ROLE_CAPABILITIES[role] || DEFAULT_CAPABILITIES;

  const hasRole = (...roles) => {
    return role ? roles.includes(role) : false;
  };

  const canPerform = (capabilityName) => {
    return !!capabilities[capabilityName];
  };

  const value = {
    user,
    role,
    capabilities,
    isAuthenticated: !!user,
    loading,
    login,
    logout,
    hasRole,
    canPerform,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
