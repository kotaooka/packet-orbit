// モックアップ用のダミーデータ（実在の通信の記録ではない）
export const ORIGIN = { city: '東京', lat: 35.68, lon: 139.69 };

export const APPS = [
  { id: 'chrome', name: 'Chrome', exe: 'chrome.exe' },
  { id: 'steam', name: 'Steam', exe: 'steam.exe' },
  { id: 'discord', name: 'Discord', exe: 'Discord.exe' },
  { id: 'onedrive', name: 'OneDrive', exe: 'OneDrive.exe' },
  { id: 'spotify', name: 'Spotify', exe: 'Spotify.exe' },
  { id: 'system', name: 'Windows のサービス', exe: 'svchost.exe' },
];

export const CONNS = [
  { app: 'chrome', host: 'rr3---sn-oguelnzr.googlevideo.com', ip: '142.250.196.110', city: '東京', country: '日本', lat: 35.68, lon: 139.69, proto: 'QUIC', port: 443, down: 5.8e6, up: 0.14e6 },
  { app: 'chrome', host: 'github.com', ip: '20.27.177.113', city: '東京', country: '日本', lat: 35.68, lon: 139.69, proto: 'TCP', port: 443, down: 0.21e6, up: 0.03e6 },
  { app: 'chrome', host: 'api.example-ai.com', ip: '104.18.32.47', city: 'オレゴン州', country: 'アメリカ', lat: 45.6, lon: -121.2, proto: 'TCP', port: 443, down: 0.42e6, up: 0.09e6 },
  { app: 'steam', host: 'cache4-tyo1.steamcontent.com', ip: '23.62.226.17', city: '大阪', country: '日本', lat: 34.69, lon: 135.5, proto: 'TCP', port: 443, down: 3.1e6, up: 0.05e6 },
  { app: 'steam', host: 'api.steampowered.com', ip: '23.59.200.146', city: 'シアトル', country: 'アメリカ', lat: 47.6, lon: -122.33, proto: 'TCP', port: 443, down: 0.06e6, up: 0.01e6 },
  { app: 'discord', host: 'singapore1234.discord.media', ip: '66.22.231.40', city: 'シンガポール', country: 'シンガポール', lat: 1.35, lon: 103.82, proto: 'UDP', port: 50004, down: 0.9e6, up: 0.62e6 },
  { app: 'discord', host: 'gateway.discord.gg', ip: '162.159.135.232', city: 'フランクフルト', country: 'ドイツ', lat: 50.11, lon: 8.68, proto: 'TCP', port: 443, down: 0.02e6, up: 0.01e6 },
  { app: 'onedrive', host: 'japaneast1-mediap.svc.ms', ip: '13.107.136.10', city: 'シドニー', country: 'オーストラリア', lat: -33.87, lon: 151.21, proto: 'TCP', port: 443, down: 0.08e6, up: 1.4e6 },
  { app: 'spotify', host: 'audio4-ak.spotifycdn.com', ip: '35.186.224.25', city: 'サン＝ギスラン', country: 'ベルギー', lat: 50.45, lon: 3.82, proto: 'TCP', port: 443, down: 0.32e6, up: 0.01e6 },
  { app: 'system', host: 'settings-win.data.microsoft.com', ip: '20.42.65.85', city: 'ダブリン', country: 'アイルランド', lat: 53.35, lon: -6.26, proto: 'TCP', port: 443, down: 0.03e6, up: 0.02e6 },
  { app: 'system', host: 'ctldl.windowsupdate.com', ip: '23.40.18.66', city: 'バージニア州', country: 'アメリカ', lat: 38.9, lon: -77.4, proto: 'TCP', port: 80, down: 0.55e6, up: 0.01e6 },
];

export function fmtRate(b) {
  if (b >= 1e6) return [(b / 1e6).toFixed(b >= 1e7 ? 1 : 2), 'MB/s'];
  if (b >= 1e3) return [(b / 1e3).toFixed(0), 'KB/s'];
  return [b.toFixed(0), 'B/s'];
}
