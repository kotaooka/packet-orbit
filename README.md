# packet-orbit

**English** | [日本語](README.ja.md)

**Website: https://kotaooka.github.io/packet-orbit/**

A Windows app that draws where your PC is talking to, live, as glowing arcs on a 3D globe, with one color per app.

![packet-orbit in motion: arcs of light in each app's color reach from Tokyo to places around the globe, and the list on the right shows the traffic per app](docs/images/demo.webp)

> The app's screens are in Japanese. This README and the website are available in English and Japanese.

## Features

- Draws an arc of light from your home city (chosen on first run) to each peer's location, updated every second
- Each app has its own color (Chrome is violet, Steam is gold, Discord is pink, and so on)
- The more data a peer sends, the thicker and brighter its arc and the faster the particles flow along it. Arcs of peers that go quiet fade out over 10 seconds
- Click an app in the list on the right to show only that app's arcs. Click it again to show everything
- Click an arc to see the country and city, the peer's name (like github.com), IP address, protocol (TCP/UDP) and port, distance, and the current download and upload rates. Press Esc to close
- Peers on your home or office network are shown as a ring of light around your city
- Light and dark themes (follow Windows, or pick one)
- Drag to spin the globe, scroll to zoom, or use the arrow keys

## Requirements

- Windows 11 (64-bit)
- Permission to run as administrator
- Microsoft Edge WebView2 Runtime (included with Windows 11)

## Install and run

1. Download `packet-orbit-vX.Y.Z-win-x64.zip` from [Releases](https://github.com/kotaooka/packet-orbit/releases/latest)
2. Unzip it anywhere (keep `packet-orbit.exe` together with the `wwwroot` and `amd64` folders and the DLLs next to it)
3. Open `packet-orbit.exe`. When Windows asks "Do you want to allow this app to make changes to your device?", choose Yes
4. On first run, pick your home city. Then you are asked whether to download the location database (see "Outside connections" below)

There is no installer. To remove it, delete the unzipped folder and `%LOCALAPPDATA%\packet-orbit` (settings and the location database).

### If you see "Windows protected your PC"

packet-orbit is an unsigned app made by an individual, so Microsoft Defender SmartScreen asks on first run.

1. Click "More info"
2. Check that the app is `packet-orbit.exe`, then click "Run anyway"

## Why it runs as administrator

packet-orbit learns which app exchanged how many bytes with which peer from Event Tracing for Windows (ETW), Windows' built-in event logging. Reading the "kernel TCP/IP" and "name resolution (DNS)" events requires administrator rights. packet-orbit only reads these events; it never blocks or changes any traffic.

If you start it without administrator rights, it shows the Windows prompt at startup. If you choose No, it explains why and exits.

## Outside connections

| What | Where | Why | When |
|---|---|---|---|
| Download the location database (about 60 MB gzipped) | `download.db-ip.com` | To find the country and city of each peer's IP address | When you choose to download it on first run, when you press "Download / Update" in settings, and at startup 30 days after the last download |

- packet-orbit itself connects nowhere else. It never sends or looks up your peers' IP addresses or traffic anywhere. There is no analytics or advertising
- It works without the location database too. In that case it draws no arcs and shows only the list and the traffic
- WebView2, which displays the screens (the same engine as Microsoft Edge), may connect to Microsoft's servers on its own according to Microsoft's settings (for example, to check for updates). packet-orbit does not control that traffic. SmartScreen reputation checks for the screens are turned off
- The "GitHub" and "DB-IP" links on the screen open in your default browser

## Files it stores

It stores the following in `%LOCALAPPDATA%\packet-orbit\`. It never saves a log of your traffic.

| File | Contents |
|---|---|
| `settings.json` | Home city, theme, window position and size, when the location database was downloaded, and whether you declined it |
| `geo\dbip-city-lite-YYYY-MM.mmdb` | The location database (about 125 MB). The old version is deleted when a new one is downloaded |
| `webview2\` | WebView2's working folder for displaying the screens |

## Limitations

- Locations are approximate. The free DB-IP database is not very precise at the city level, and large services (Google, Cloudflare, and others that use the same addresses worldwide) may appear in a different country from the place you actually connect to
- Peer names come from Windows' record of the names it looked up. If an app looks names up itself (such as DNS over HTTPS), or the lookup happened before packet-orbit started, the IP address is shown instead
- It shows up to 120 peers, busiest first (the totals at the top include all traffic)
- With a VPN, most traffic appears as a single arc to the VPN server
- It cannot stop or block traffic, record and replay past traffic, or warn about unusual connections
- Only one copy can run at a time (a second copy explains this and exits)
- Not tested on Windows 10. Mac and Linux are not supported

## Build from source

You need the .NET 9 SDK and Node.js 22 or later.

```powershell
npm ci
node scripts/build-web.mjs
dotnet run --project src/PacketOrbit
```

Without administrator rights, `dotnet run --project src/PacketOrbit -- --demo` runs the screens on demo data (it does not read Windows' network events). Testing and development steps are in [docs/development.md](docs/development.md) (Japanese).

## License

packet-orbit is under the [MIT License](LICENSE).

Data and components it uses:

- IP location data: [IP Geolocation by DB-IP](https://db-ip.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Also shown at the bottom of the app's screen and in settings
- [three.js](https://threejs.org/) (MIT)
- Map outlines: [Natural Earth](https://www.naturalearthdata.com/) (public domain), converted by [world-atlas](https://github.com/topojson/world-atlas) (ISC)
- [d3-geo](https://github.com/d3/d3-geo), [topojson-client](https://github.com/topojson/topojson-client) (ISC)
- Fonts: [Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New), [Outfit](https://fonts.google.com/specimen/Outfit) (SIL Open Font License 1.1, bundled via [Fontsource](https://fontsource.org/))
- [Microsoft.Diagnostics.Tracing.TraceEvent](https://github.com/microsoft/perfview) (MIT), [Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2) (Microsoft license), [MaxMind.Db](https://github.com/maxmind/MaxMind-DB-Reader-dotnet) (Apache 2.0)
