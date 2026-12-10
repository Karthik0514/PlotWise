// Minimal line icons (16 px grid, stroke = currentColor). No emoji, no icon font.
const P: Record<string, string> = {
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
  cross: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  approx: '<path d="M3 6.5c1.5-1.4 3-1.4 5 0s3.5 1.4 5 0M3 10.5c1.5-1.4 3-1.4 5 0s3.5 1.4 5 0"/>',
  question: '<path d="M6 6.2a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.3v.4"/><circle cx="8" cy="11.8" r=".5" fill="currentColor"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4"/><circle cx="8" cy="5" r=".55" fill="currentColor"/>',
  alert: '<path d="M8 2.5l6 10.5H2z"/><path d="M8 6.5v3.2"/><circle cx="8" cy="11.4" r=".55" fill="currentColor"/>',
  pen: '<path d="M10.5 2.8l2.7 2.7-7.4 7.4H3.1v-2.7z"/><path d="M9.2 4.1l2.7 2.7"/>',
  drag: '<path d="M8 2v12M2 8h12M8 2l-2 2M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2"/>',
  target: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/>',
  eye: '<path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>',
  left: '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
  right: '<path d="M6 3.5L10.5 8 6 12.5"/>',
  doc: '<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M9.3 1.8V5h3.2M6 8h4.5M6 10.5h4.5"/>',
  branch: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="6" r="1.5"/><path d="M4.5 5v6M11.5 7.5c0 2.5-7 1.5-7 3.5"/>',
  layers: '<path d="M8 2l6 3.2-6 3.2-6-3.2z"/><path d="M2 8.4l6 3.2 6-3.2M2 11.2l6 3.2 6-3.2"/>',
  fit: '<path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/>',
  print: '<path d="M4.5 6V2h7v4M4.5 11.5H2.5V6h11v5.5h-2"/><path d="M4.5 9.5h7V14h-7z"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  arrow: '<path d="M2.5 8h11M9.5 4l4 4-4 4"/>',
};
export function icon(name: keyof typeof P | string, cls = 'ic'): string {
  return `<svg class="${cls}" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`;
}

/** PlotWise mark: a plot outline with a stepped massing rising from it. */
export const LOGO = `<svg class="logo" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><path d="M3 21.5l11 5 11-5-11-5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.5 19.6V9.2l4.5-2 4.5 2v10.4l-4.5 2z" fill="currentColor" opacity=".14"/><path d="M9.5 19.6V9.2l4.5 2 4.5-2M14 11.2v10.4M9.5 19.6l4.5 2 4.5-2V9.2l-4.5-2-4.5 2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 2.5v4.7" stroke="#0f7a5a" stroke-width="1.6" stroke-linecap="round"/></svg>`;
