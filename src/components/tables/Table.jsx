export default function Table({ headers, children, id }) {
  return (
    <div className="tablewrap">
      <table className="table" id={id}>
        {headers && (
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
