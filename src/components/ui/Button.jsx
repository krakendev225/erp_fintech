export default function Button({ children, onClick, variant = 'primary', style, className = '' }) {
  const variantClass = variant === 'light' ? 'btn light' : 'btn';
  return (
    <button className={`${variantClass} ${className}`.trim()} onClick={onClick} style={style}>
      {children}
    </button>
  );
}
