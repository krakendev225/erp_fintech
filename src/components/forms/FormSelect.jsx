export default function FormSelect({ options, value, onChange, id }) {
  return (
    <select id={id} value={value} onChange={onChange}>
      {options.map((opt, idx) => (
        <option key={idx} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}
