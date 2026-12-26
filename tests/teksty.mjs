// Teksty widoczne dla użytkownika (i czytnika ekranu) wyjęte z HTML sceny: treść i atrybuty opisowe.
export function texts(html) {
  if (!/<[a-z]/i.test(html)) return html.split('\n').map(s => s.trim()).filter(Boolean);
  const out = [];
  const add = s => {
    const t = s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (/\p{L}/u.test(t)) out.push(t);
  };
  for (const m of html.matchAll(/<([^>]*)>|([^<]+)/g)) {
    if (m[2] != null) add(m[2]);
    else for (const a of m[1].matchAll(/\b(?:aria-label|aria-valuetext|title|placeholder|alt|label)="([^"]*)"/g)) add(a[1]);
  }
  return out;
}
