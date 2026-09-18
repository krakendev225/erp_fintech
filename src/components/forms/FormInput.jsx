export default function FormInput({ type = 'text', placeholder, value, onChange, id }) {
  return (
    <input
      id={id}
      type={type}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
    />
  );
}
