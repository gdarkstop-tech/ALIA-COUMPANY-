import { Platform } from 'react-native';

export const canPrint = () => Platform.OS === 'web' && typeof document !== 'undefined';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export type PrintSheet = {
  title: string;
  facts: [string, string][];
  lead: string;
  tables: { title: string; head: string[]; rows: string[][] }[];
  bars: { title: string; rows: { label: string; value: string; share: number }[] };
  note: string;
};

/** A plain sheet of paper: its own small document, so that none of the app around it is printed. */
export function printSheet(s: PrintSheet, locale: 'ar' | 'en') {
  const rtl = locale === 'ar';
  const table = (t: PrintSheet['tables'][number]) =>
    `<h2>${esc(t.title)}</h2><table><thead><tr>${t.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const html = `<!doctype html><html lang="${locale}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(s.title)}</title><style>
    @page{size:A4;margin:18mm}body{font:12pt/1.6 ${rtl ? '"IBM Plex Sans Arabic","Noto Sans Arabic",Tahoma,' : ''}Arial,sans-serif;color:#0c2340}h1{font-size:20pt;margin:0 0 4mm}h2{font-size:13pt;margin:8mm 0 2mm}
    .facts span{margin-inline-end:8mm}.lead{font-size:14pt;font-weight:600;margin:5mm 0 0}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:2mm 1mm;border-bottom:.3mm solid #c9d1db}
    .bar{display:flex;align-items:center;gap:3mm;margin:1.5mm 0;break-inside:avoid}.bar b{width:24mm;font-weight:400}.bar i{height:4mm;background:#0c2340;-webkit-print-color-adjust:exact;print-color-adjust:exact}.track{flex:1}
    .note{margin-top:8mm;font-size:10pt;color:#4a5a6e}</style></head><body>
    <h1>${esc(s.title)}</h1><div class="facts">${s.facts.map(([k, v]) => `<span>${esc(k)}: ${esc(v)}</span>`).join('')}</div><p class="lead">${esc(s.lead)}</p>
    <h2>${esc(s.bars.title)}</h2>${s.bars.rows.map((r) => `<div class="bar"><b>${esc(r.label)}</b><div class="track"><i style="display:block;width:${Math.round(r.share * 100)}%"></i></div><span>${esc(r.value)}</span></div>`).join('')}
    ${s.tables.filter((t) => t.rows.length).map(table).join('')}<p class="note">${esc(s.note)}</p></body></html>`;
  document.getElementById('print-sheet')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-sheet';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  document.body.appendChild(frame);
}
