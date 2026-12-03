import { useEffect, useId, useMemo, useRef, useState } from 'react';

type TypeAheadProps = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  // true: any text is accepted (city). false: only a name from the list can be kept (state).
  allowFreeText: boolean;
  // Names fetched from elsewhere while typing; shown after the built-in matches.
  extraOptions?: string[];
  loading?: boolean;
  testId?: string;
  required?: boolean;
  // Replaces the default underlined checkout style (e.g. the admin's boxed fields).
  inputClassName?: string;
};

const MAX_SHOWN = 8;

// Best matches first: names that start with what was typed, then names that contain it.
function filterOptions(options: string[], typed: string): string[] {
  const q = typed.trim().toLowerCase();
  if (!q) return options.slice(0, MAX_SHOWN);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const option of options) {
    const lower = option.toLowerCase();
    if (lower.startsWith(q)) starts.push(option);
    else if (lower.includes(q)) contains.push(option);
  }
  return [...starts, ...contains];
}

// A text box that filters a list as the customer types and lets them tap a name to pick it.
export function TypeAhead({ value, onChange, options, placeholder, allowFreeText, extraOptions = [], loading = false, testId, required, inputClassName }: TypeAheadProps) {
  const listId = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // Keep the box in step when the value is changed from outside (e.g. picking a city fills in the state).
  useEffect(() => { setText(value); }, [value]);

  const shown = useMemo(() => {
    const own = filterOptions(options, text);
    const seen = new Set(own.map((o) => o.toLowerCase()));
    const more = extraOptions.filter((o) => !seen.has(o.toLowerCase()));
    return [...own, ...more].slice(0, MAX_SHOWN + (text.trim() ? 4 : 0));
  }, [options, extraOptions, text]);

  const pick = (option: string) => {
    setText(option);
    onChange(option);
    setOpen(false);
  };

  // Leaving the box: free text stays as typed; for a fixed list, an exact (any-case) match is kept, otherwise it goes back.
  const settle = () => {
    setOpen(false);
    if (allowFreeText) return;
    const exact = options.find((o) => o.toLowerCase() === text.trim().toLowerCase());
    if (exact) { setText(exact); onChange(exact); } else setText(value);
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!boxRef.current?.contains(event.target as Node)) settle(); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  });

  return (
    <div ref={boxRef} className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoCorrect="off"
        value={text}
        required={required}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setActive(0); }}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          setActive(0);
          if (allowFreeText) onChange(event.target.value);
          else if (event.target.value === '') onChange('');
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, shown.length - 1)); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (event.key === 'Enter' && open && shown[active]) { event.preventDefault(); pick(shown[active]!); }
          else if (event.key === 'Escape') settle();
          else if (event.key === 'Tab') settle();
        }}
        className={inputClassName ?? 'mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm text-[#67232d] outline-none placeholder:text-[#c3ab93]'}
        data-testid={testId}
      />
      {open && (shown.length > 0 || loading) ? (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-30 mt-1 max-h-[240px] overflow-y-auto rounded-xl border border-[#decdb9] bg-white py-1 shadow-[0_12px_30px_rgba(86,27,35,.15)]">
          {shown.map((option, index) => (
            <li
              key={option}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => { event.preventDefault(); pick(option); }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-3 py-2 text-sm text-[#67232d] ${index === active ? 'bg-[#f8f1e8]' : ''}`}
            >
              {option}
            </li>
          ))}
          {loading ? <li className="px-3 py-2 text-xs text-[#9a7564]">Searching more places…</li> : null}
        </ul>
      ) : null}
      {open && !allowFreeText && shown.length === 0 && text.trim() ? (
        <p className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-[#decdb9] bg-white px-3 py-2 text-xs text-[#9a7564]">No state matches "{text.trim()}"</p>
      ) : null}
    </div>
  );
}
