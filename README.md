# Novex Client

Novex is a Minecraft Java launcher for Windows 10/11 and Linux RPM systems.
The source is available to inspect. All rights are reserved; see [LICENSE](LICENSE).

## Download the source

Install Git, Node.js 22 or newer, and npm. Then clone the repository and enter it:

```sh
git clone https://github.com/MySocksAreGone-Dev/Novex.git
cd Novex
npm ci
```

## Run or build Novex

Start the app for development with `npm run dev`. Build a Windows 10/11 x64 installer with `npm run dist:win`, or build a Linux x64 RPM with `npm run dist:linux:rpm`. Installers are written to `release/`. Build each installer on its matching operating system. See [docs/BUILDING-RELEASES.md](docs/BUILDING-RELEASES.md) for details.

Mods can detect a Novex launch through the `novex.launcher.id` Java system property or the `NOVEX_LAUNCHER` environment variable. The marker format and limitations are documented in [docs/MOD-DETECTION.md](docs/MOD-DETECTION.md). Each launch also carries an Ed25519-signed activation token for companion mods; see [docs/launcher-token.md](docs/launcher-token.md) and [docs/mod-verification-guide.md](docs/mod-verification-guide.md).

The source is public for inspection and building for personal use. Redistribution and other use are governed by [LICENSE](LICENSE).
