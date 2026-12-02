const shapes = {
  sound: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"/>',
  muted: '<path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6m0-6-5 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9.4 3-.6 2.2-1.7 1-2.2-.6-2.5 4.3L4 11v2l-1.6 1.1 2.5 4.3 2.2-.6 1.7 1 .6 2.2h5.2l.6-2.2 1.7-1 2.2.6 2.5-4.3L20 13v-2l1.6-1.1-2.5-4.3-2.2.6-1.7-1-.6-2.2z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  spark: '<path d="M12 2c1.5 7 3 8.5 10 10-7 1.5-8.5 3-10 10-1.5-7-3-8.5-10-10 7-1.5 8.5-3 10-10z"/>',
  depth: '<path d="m5 6 7 5 7-5M5 12l7 5 7-5m-7 7v3"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>',
  check: '<path d="m5 12 4 4L19 6"/>'
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes[name] + '</svg>';
}
