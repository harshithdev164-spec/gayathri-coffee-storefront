import { useEffect, useState } from 'react';

// Place names for any town in India, looked up while the customer types (India Post's public pincode directory).
// It only adds suggestions on top of the built-in list: if the lookup is slow or down, nothing breaks.
type PostOffice = { Name?: string; District?: string; State?: string };

const normaliseState = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
// "Jayanagar (Mysore) S.O" -> "Jayanagar"; "Mysore H.O" -> "Mysore"
const cleanName = (name: string) => name.replace(/\(.*?\)/g, '').replace(/\b(s|b|h|g)\.?\s?o\.?\b/gi, '').replace(/\bg\.?p\.?o\.?\b/gi, '').replace(/\s+/g, ' ').trim();

export function usePlaceSearch(query: string, state: string): { names: string[]; loading: boolean } {
  const [names, setNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) { setNames([]); setLoading(false); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = (await res.json()) as { PostOffice?: PostOffice[] | null }[];
        const wantedState = state ? normaliseState(state) : '';
        const found = new Map<string, string>();
        for (const office of data?.[0]?.PostOffice ?? []) {
          if (wantedState && normaliseState(office.State ?? '') !== wantedState) continue;
          for (const raw of [office.District, office.Name]) {
            const name = titleCase(cleanName(raw ?? ''));
            if (name.length >= 3 && name.toLowerCase().includes(q.toLowerCase()) && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), name);
          }
        }
        setNames([...found.values()].sort((a, b) => a.localeCompare(b)).slice(0, 8));
      } catch {
        if (!controller.signal.aborted) setNames([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, state]);

  return { names, loading };
}
