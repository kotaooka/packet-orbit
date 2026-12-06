<div align="center">

<img src="design/icon/icon-256.png" width="112" alt="">

<h1>packet-orbit</h1>

<p><b>See where your PC is talking to, live, on a 3D globe.</b><br>
A Windows app that draws each connection as a glowing arc, with one color per app.</p>

<p>
<a href="https://github.com/kotaooka/packet-orbit/releases/latest"><b>Download</b></a> ·
<a href="https://kotaooka.github.io/packet-orbit/en/"><b>Website</b></a> ·
<a href="#features"><b>Features</b></a> ·
<a href="#install-and-run"><b>Install</b></a> ·
<a href="README.md"><b>日本語</b></a>
</p>

<p>
<a href="https://github.com/kotaooka/packet-orbit/releases/latest"><img src="https://img.shields.io/github/v/release/kotaooka/packet-orbit?style=flat&color=8E9BFF" alt="Release"></a>
<a href="https://github.com/kotaooka/packet-orbit/releases"><img src="https://img.shields.io/github/downloads/kotaooka/packet-orbit/total?style=flat&color=8E9BFF" alt="Downloads"></a>
<img src="https://img.shields.io/badge/Windows-11-8E9BFF?style=flat" alt="Windows 11">
<img src="https://img.shields.io/badge/.NET-9-8E9BFF?style=flat" alt=".NET 9">
<a href="LICENSE"><img src="https://img.shields.io/github/license/kotaooka/packet-orbit?style=flat&color=8E9BFF" alt="License: MIT"></a>
</p>

<p><img src="docs/images/demo.webp" width="900" alt="packet-orbit in motion: arcs of light in each app's color reach from Tokyo to places around the globe, and the list on the right shows the traffic per app"></p>

</div>

## Features

- Draws an arc of light from your home city (chosen on first run) to each peer's location, updated every second
- Each app has its own color (Chrome is violet, Steam is gold, Discord is pink, and so on)
- The more data a peer sends, the thicker and brighter its arc and the faster the particles flow along it. Arcs of peers that go quiet fade out over 10 seconds
- Click an app in the list on the right to show only that app's arcs, with its peers (busiest first) and its traffic per country below. Click it again to show everything. The list can be sorted by traffic, name, or number of connections, and the choice is kept for next time
- Click an arc to see its details. The heading is the peer's host name (like github.com, or the IP address if there is none), followed by the country and city, the current download and upload rates, a graph of the last 60 seconds, the total traffic and how long it has been connected since startup, who runs the peer's network (for example AS15169 Google LLC), and the app's file location and digital signature publisher. "Open location" opens File Explorer, and buttons copy the IP address or host name. Press Esc to close
- Click land on the globe or map to light up that country's outline and list your traffic with it
- Search (Ctrl+F): filter arcs by app, host name, IP address, country, city, or network owner
- Rankings: the top 10 peers, countries, or apps, by current traffic, total traffic since startup, or the total over a period (the last hour, today, 7 days, or 30 days, worked out from the recording)
- Three views, switched with the 1, 2, and 3 keys: the globe, a world map (drag to move, scroll to zoom up to 8x), and a flow diagram (bands from app to country to peer, as wide as their traffic; switch between download and upload)
- The globe is drawn from NASA satellite imagery: Blue Marble on the day side and Black Marble city lights on the night side. The line between day and night follows the sun's real position (updated every minute), and sunlight glints on the oceans. In the dark theme the background is a starry sky with the Milky Way. The illustrated look of earlier versions can be chosen in settings ("Look of the globe")
- Clouds float just above the globe. By default they come from a satellite image bundled with the app (March 20, 2025) and drift slowly. In settings you can switch to yesterday's real clouds (downloaded from NASA once a day) or turn them off. Clouds are shown only with the realistic look
- When a new peer appears, its arc grows and a ripple spreads, and the atmosphere glows brighter with your total traffic
- Cinema mode (C key): the camera tours your busiest peers, 8 seconds each. Touch the mouse or a key to stop
- Pause (Space): freezes the screen. The app keeps counting while paused, and resuming jumps to the latest state
- Export: save the current connections as CSV (opens in Excel) or the current screen as PNG
- Record and replay: traffic is recorded on your PC in 10-second steps (7 days by default). Pick a past time on the timeline at the bottom to replay it in any view (1x, 10x, 60x, or 600x). Recordings can be exported as JSON or CSV, and an exported JSON file can be opened and replayed (it is not mixed into your own recording). While recording, "Recording" is shown at the bottom right
- Peers on your home or office network are shown as a ring of light around your city
- Light and dark themes (follow Windows, or pick one). If Windows' "Animation effects" is off, ripples and other motion are toned down
- Drag or use the arrow keys to spin the globe, and scroll to zoom
- English and Japanese screens. By default the app follows Windows' display language (Japanese if Windows is in Japanese, English otherwise); you can pick one in settings ("Language"). Dates and numbers follow the language, and country names are shown in that language
- Update check: at startup the app checks GitHub for a newer version, and if there is one, shows "vX.Y.Z is available" below the top bar. Click it to open the release page in your browser, or press × to stop being told about that version. You can also press "Check now" in settings, or turn off the check at startup. The app never downloads or installs updates by itself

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
| Download the network owner database (about 5 MB gzipped) | `download.db-ip.com` | To find the organization (AS) that owns each peer's IP address | Right after the location database is downloaded |
| Check for a newer version (the latest release's information) | `api.github.com` | To tell you when a new version is out | At startup (unless "Check at startup" is turned off in settings) and when you press "Check now". Only an HTTP request with the User-Agent `packet-orbit` is sent: not your version number and nothing about your traffic |
| Download yesterday's satellite image of the whole Earth (a 2048×1024 JPEG, about 0.5 MB) | `gibs.earthdata.nasa.gov` | To show yesterday's real clouds | Only when "Yesterday's real clouds" is chosen in settings: at startup and once a day (before 6:00 UTC, the image from two days ago, since yesterday's is not complete yet). If it fails, the last downloaded image or the bundled clouds are used and the reason is shown in settings. Nothing about your traffic is sent |

- With the default settings, packet-orbit downloads only the location databases and checks GitHub for a new version. It connects nowhere else. It never sends or looks up your peers' IP addresses, your traffic, or your recordings anywhere. Locations and network owners are looked up in the databases on your PC. There is no analytics or advertising
- It works without the location database too. In that case it draws no arcs and shows only the list and the traffic
- WebView2, which displays the screens (the same engine as Microsoft Edge), may connect to Microsoft's servers on its own according to Microsoft's settings (for example, to check for updates). packet-orbit does not control that traffic. SmartScreen reputation checks for the screens are turned off
- The "GitHub" and "DB-IP" links on the screen open in your default browser

## Files it stores

It stores the following in `%LOCALAPPDATA%\packet-orbit\`.

| File | Contents |
|---|---|
| `settings.json` | Home city, theme, view (globe, map, or flow diagram), look of the globe and clouds, how long to keep recordings, window position and size, when the location database was downloaded, and whether you declined it |
| `geo\dbip-city-lite-YYYY-MM.mmdb` | The location database (about 125 MB). The old version is deleted when a new one is downloaded |
| `geo\dbip-asn-lite-YYYY-MM.mmdb` | The network owner database (about 10 MB). The old version is deleted when a new one is downloaded |
| `history\history.db` | The traffic recording (SQLite). For every 10 seconds and every peer, it keeps the time, app, executable, IP address, host name, country, city, network owner, protocol, port, and bytes downloaded and uploaded. Records older than the period chosen in settings (don't record, 1 day, 7 days, or 30 days; 7 days by default) are deleted at startup and every hour. "Delete all recordings" in settings empties it |
| `clouds\clouds-YYYY-MM-DD.jpg` | Yesterday's satellite image, only when "Yesterday's real clouds" is chosen (about 0.5 MB). Only one is kept |
| `webview2\` | WebView2's working folder for displaying the screens |

## Limitations

- Locations are approximate. The free DB-IP database is not very precise at the city level, and large services (Google, Cloudflare, and others that use the same addresses worldwide) may appear in a different country from the place you actually connect to
- Peer names come from Windows' record of the names it looked up. If an app looks names up itself (such as DNS over HTTPS), or the lookup happened before packet-orbit started, the IP address is shown instead
- It shows up to 120 peers, busiest first (the totals at the top include all traffic). The flow diagram shows up to 15 peers and groups the rest
- For some processes, the file location and signature cannot be read because of permissions (the card says so). Signatures are checked only with what is on your PC, without checking for revocation
- A recording export holds up to 1 million rows (one row per peer per 10 seconds). For more, it asks you to pick a shorter period
- With a VPN, most traffic appears as a single arc to the VPN server
- It cannot stop or block traffic, or warn about unusual connections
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

Data and components it uses (the full license texts are in `wwwroot\licenses.txt` in the app's folder):

- IP location and network owner data: [IP Geolocation by DB-IP](https://db-ip.com) (IP to City Lite and IP to ASN Lite, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Also shown at the bottom of the app's screen and in settings
- [three.js](https://threejs.org/) (MIT)
- Satellite imagery: Blue Marble and Black Marble from [NASA Earth Observatory](https://earthobservatory.nasa.gov/), and VIIRS true-color imagery (the bundled clouds and yesterday's clouds) from [NASA EOSDIS GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api). NASA imagery is free to use with credit to NASA
- Map outlines: [Natural Earth](https://www.naturalearthdata.com/) (public domain), converted by [world-atlas](https://github.com/topojson/world-atlas) (ISC)
- [d3-geo](https://github.com/d3/d3-geo), [topojson-client](https://github.com/topojson/topojson-client), d3-array 3, internmap (ISC)
- [d3-sankey](https://github.com/d3/d3-sankey), d3-shape, d3-path, d3-array 2 (BSD-3-Clause), used to lay out the flow diagram. Also shown in the app's settings
- Fonts: [Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New), [Outfit](https://fonts.google.com/specimen/Outfit) (SIL Open Font License 1.1, bundled via [Fontsource](https://fontsource.org/))
- [Microsoft.Diagnostics.Tracing.TraceEvent](https://github.com/microsoft/perfview) (MIT), [Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2) (Microsoft license), [MaxMind.Db](https://github.com/maxmind/MaxMind-DB-Reader-dotnet) (Apache 2.0), [Microsoft.Data.Sqlite](https://github.com/dotnet/efcore) (MIT), [SQLitePCLRaw](https://github.com/ericsink/SQLitePCL.raw) (Apache 2.0), [SQLite](https://sqlite.org/) (public domain)
