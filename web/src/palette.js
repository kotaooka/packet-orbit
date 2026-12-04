const KNOWN = {
  dark: { chrome: '#A99BFF', steam: '#FFD36B', discord: '#FF8AC8', onedrive: '#9BEA8A', spotify: '#6FD8FF', svchost: '#FFA066', msedge: '#5FE0C8', firefox: '#FF9A5C', system: '#D9D4FF' },
  light: { chrome: '#6B5CF0', steam: '#B07A00', discord: '#D63E8F', onedrive: '#3E9A2C', spotify: '#1E88C8', svchost: '#D9641C', msedge: '#0E9C86', firefox: '#D2552A', system: '#5E5990' },
};

const EXTRA = {
  dark: ['#7CC4FF', '#F4A9FF', '#C6F06B', '#FFC48A', '#8AF0D6', '#FF7F9E', '#B8B2FF', '#F7E07A'],
  light: ['#2C6FD1', '#A43DC0', '#5C8A00', '#C2640F', '#108A72', '#C9334F', '#5146C8', '#8C7200'],
};

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function colorFor(app, theme = 'dark') {
  const t = theme === 'light' ? 'light' : 'dark';
  return KNOWN[t][app] ?? EXTRA[t][hash(app) % EXTRA[t].length];
}
