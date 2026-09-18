export default function Card({
  title,
  value,
  prefix,
  icon,
  footer,
  subtitle,
  className = '',
}) {
  return (
    <div className={`card kpi-card ${className}`.trim()}>
      <div className="kpi-card-header">
        <span className="kpi-micro-label">{title}</span>
        {icon && <span className="kpi-icon-wrapper">{icon}</span>}
      </div>
      <div className="kpi-value-row">
        {prefix && <span className="kpi-prefix">{prefix}</span>}
        <span className="kpi-value">{value}</span>
      </div>
      {footer ? (
        <div className="kpi-footer">{footer}</div>
      ) : subtitle ? (
        <div className="kpi-footer">
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{subtitle}</span>
        </div>
      ) : null}
    </div>
  );
}
