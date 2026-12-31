# Changelog

## 1.0.4

- Fixed Novex failing to start with "A JavaScript error occurred in the main
  process ... open EBADF" when `novex.exe` is opened from a Linux desktop
  through Wine. The app now starts through `electron/bootstrap.js`, which
  replaces unusable output streams before anything else loads.
- Fixed the Windows installer reporting that Novex is running, and failing to
  close it, under Wine. Wine's PowerShell stub reports success for every
  command, so the installer now needs an explicit answer and otherwise falls
  back to `tasklist` and `taskkill`. Upgrades from 1.0.3 and earlier under Wine
  skip the old uninstaller, which has the same fault, and install over it.

## 1.0.3

- Fixed the Windows installer failing with "Failed to decompress files ...
  Error opening ZIP file". electron-builder packed the app as a 7z archive
  while the installer expected a ZIP; differential NSIS packages are now
  disabled so the embedded archive is a real ZIP (Novex does not use
  electron-updater, so nothing relied on them).
- Fixed the release workflow's package audit failing on Windows
  ("\node_modules" was not found in this archive).
- Added launcher-signed activation tokens for companion mods. Each Minecraft
  launch gets a fresh Ed25519-signed token, delivered as the
  `novex.launcher.token` JVM property, the `NOVEX_LAUNCHER_TOKEN` environment
  variable, and `novex-launcher.json` (`{"token":"..."}`) in the instance
  folder. The signing key is created on first launch in Novex's app data
  folder; `npm run launcher:public-key` prints the public key to embed in
  mods. Spec: `docs/launcher-token.md`; mod guide:
  `docs/mod-verification-guide.md`.
- `novex-launcher.json` now holds the token instead of the old
  `{"id":"novex","schemaVersion":1}` marker. The `novex.launcher.id` property
  and `NOVEX_LAUNCHER` variable are unchanged.

## 1.0.2

- Fixed the Windows installer saying "Novex Client is running" before Novex
  was installed, which blocked installation. The installer now only checks for
  a running Novex when `novex.exe` already exists in the chosen install folder,
  and only treats a process as Novex when its path is exactly that
  `novex.exe` (the previous check matched any process under a path starting
  with the install folder). Upgrades still close a running Novex first.

## Unreleased — local-first cleanup

- Removed the Novex social account system, friends and chat, remote profiles,
  cloud instance sharing, Home/admin backend, account MFA, remote cosmetics,
  supporter store, related Supabase functions and migrations, and backend-only
  tests and deployment documentation.
- Removed Supabase and PGlite dependencies and their packaged-file entries.
- Kept Microsoft/Minecraft authentication, local account references and
  preferences, instance management, Java and loader support, Modrinth, game
  diagnostics, local playtime recording, and Discord presence.
- Replaced remote Home content with local launcher content and updated the
  privacy and security documentation.
