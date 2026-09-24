export default function Panel({ title, children, className = '' }) {
  return (
    <div className={`panel ${className}`.trim()}>
      {children}
    </div>
  );
}
