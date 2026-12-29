# Building Novex Client installers

Novex Client is packaged with Electron Builder. Run the commands from the project root. Node.js 22 and npm are used by CI.

## Windows 10 and 11 (x64)

In PowerShell:

```powershell
npm ci
npm run check:electron
npm run dist:win
```

The installer is written to `release/Novex-Client-<version>-win-x64.exe`. Run it and follow the installer prompts.

## Linux (x64)

On Fedora 44, Debian, Ubuntu, or another supported Linux desktop:

```sh
npm ci
npm run check:electron
npm run dist:linux
```

This builds AppImage, RPM, and DEB installers under `release/`. Electron Builder uses different x64 labels by Linux package type, so the suffix can be `x86_64` for AppImage/RPM or `amd64` for DEB. Individual targets are available as `npm run dist:linux:appimage`, `npm run dist:linux:rpm`, and `npm run dist:linux:deb`.

Install the package for your distribution:

```sh
sudo dnf install ./release/Novex-Client-*-linux-*.rpm

sudo apt install ./release/Novex-Client-*-linux-*.deb

chmod +x ./release/Novex-Client-*-linux-*.AppImage
./release/Novex-Client-*-linux-*.AppImage
```

Use a Linux build host for Linux packages and a Windows build host for the Windows installer. The release workflow does this automatically on Windows and Ubuntu runners and attaches the resulting packages to a draft GitHub release for review.

The project is proprietary. All rights are reserved by the copyright holder; public source visibility does not grant permission to redistribute or publish modified builds. The full terms are in `LICENSE`.
