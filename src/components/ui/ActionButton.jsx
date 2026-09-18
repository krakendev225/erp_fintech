import { ArrowRight } from 'lucide-react';

export default function ActionButton({ title, subtitle, onClick, icon }) {
  return (
    <button className="action" onClick={onClick} type="button">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {icon && <span style={{ color: 'var(--primary)' }}>{icon}</span>}
          <b>{title}</b>
        </div>
        <ArrowRight size={14} color="var(--primary)" />
      </div>
      {subtitle && <small>{subtitle}</small>}
    </button>
  );
}
