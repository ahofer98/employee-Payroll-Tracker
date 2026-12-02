import { useEffect, useRef, useState } from "react";

export function DecimalInput({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  const [text, setText] = useState(() => String(value));
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(String(value));
  }, [value]);

  return (
    <input
      inputMode="decimal"
      value={text}
      onFocus={() => {
        editing.current = true;
      }}
      onBlur={() => {
        editing.current = false;
        const next = text === "" || text === "." ? 0 : Number(text);
        const safe = Number.isFinite(next) ? next : 0;
        onChange(safe);
        setText(String(safe));
      }}
      onChange={(event) => {
        const raw = event.target.value.replace(/,/g, "");
        if (!/^\d*\.?\d*$/.test(raw)) return;
        setText(raw);
        if (raw === "" || raw === "." || raw.endsWith(".")) {
          if (raw === "") onChange(0);
          return;
        }
        const next = Number(raw);
        if (Number.isFinite(next)) onChange(next);
      }}
    />
  );
}
