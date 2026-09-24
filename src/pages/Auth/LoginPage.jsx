import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Lock, User, LogIn, AlertCircle } from 'lucide-react';

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setError('');
    setIsSubmitting(true);

    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Blurred Background Image */}
      <div
        style={{
          position: 'absolute',
          top: -20,
          left: -20,
          right: -20,
          bottom: -20,
          backgroundImage: 'url(/assets/login-bg.png), url(/assets/login-bg.jpg.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(12px) brightness(0.92)',
          zIndex: 0,
        }}
      />

      {/* Semi-transparent Overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(245, 243, 240, 0.35)',
          zIndex: 1,
        }}
      />

      {/* Login Form Card */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          maxWidth: '400px',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.14)',
          padding: '32px 28px',
          border: '1px solid #E5DFD9',
        }}
      >
        {/* Logo / Header */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <img
            src="/assets/logo-full.png"
            alt="PEHNAWA ERP"
            onError={(e) => {
              e.target.onerror = null;
              e.target.src = '/assets/logo-full.png.png';
            }}
            style={{ maxHeight: '56px', maxWidth: '100%', objectFit: 'contain', marginBottom: '8px' }}
          />
          <div style={{ fontSize: '13px', color: '#665F5B', fontWeight: '500' }}>
            Production Hardened Financial Suite
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div
            style={{
              backgroundColor: '#FEF2F2',
              border: '1px solid #FCA5A5',
              color: '#991B1B',
              padding: '10px 14px',
              borderRadius: '6px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '20px',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '18px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: '600',
                color: '#4A4441',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
              }}
            >
              Username
            </label>
            <div style={{ position: 'relative' }}>
              <User
                size={18}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#88807B',
                }}
              />
              <input
                type="text"
                className="erp-filter-input"
                style={{
                  width: '100%',
                  paddingLeft: '38px',
                  height: '40px',
                  fontSize: '14px',
                  borderRadius: '6px',
                  border: '1px solid #D5CEC8',
                  boxSizing: 'border-box',
                }}
                placeholder="Enter username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: '600',
                color: '#4A4441',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
              }}
            >
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock
                size={18}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#88807B',
                }}
              />
              <input
                type="password"
                className="erp-filter-input"
                style={{
                  width: '100%',
                  paddingLeft: '38px',
                  height: '40px',
                  fontSize: '14px',
                  borderRadius: '6px',
                  border: '1px solid #D5CEC8',
                  boxSizing: 'border-box',
                }}
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="erp-btn-primary"
            style={{
              width: '100%',
              height: '42px',
              fontSize: '14px',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              borderRadius: '6px',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              opacity: isSubmitting ? 0.7 : 1,
            }}
          >
            <LogIn size={18} />
            <span>{isSubmitting ? 'Authenticating...' : 'Sign In'}</span>
          </button>
        </form>

        <div
          style={{
            marginTop: '24px',
            textAlign: 'center',
            fontSize: '12px',
            fontWeight: '500',
            color: '#88807B',
            borderTop: '1px solid #E5DFD9',
            paddingTop: '16px',
          }}
        >
          Developed by BytePrism
        </div>
      </div>
    </div>
  );
}
