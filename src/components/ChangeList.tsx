import type { ChangeLogEntry } from "../types";

export function ChangeList({ entries }: { entries: ChangeLogEntry[] }) {
  if (!entries.length) return <p className="muted">No rate changes yet.</p>;
  return (
    <ul className="changelog">
      {entries.map((entry) => (
        <li key={entry.id}>
          <strong>{new Date(entry.at).toLocaleString()}</strong>
          <span>{entry.area === "shop" ? "Shop settings" : entry.subject}</span>
          {entry.changes.map((change) => (
            <p key={change.field}>
              {change.field}: {change.from} → {change.to}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
