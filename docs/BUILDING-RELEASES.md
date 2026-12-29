# Building Novex Client

Install Node.js 22 or newer and npm. Run these commands from the project root. Build each installer on its matching operating system.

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
npm run dist:linux:rpm
```

This builds only the x86_64 RPM under `release/`. Fedora build hosts need RPM build tools and `libxcrypt-compat` (`libcrypt.so.1`). The RPM installs on Fedora 44 and compatible RPM based distributions.

Install the package for your distribution:

```sh
sudo dnf install ./release/Novex-Client-*-linux-x86_64.rpm
```

Use a Linux build host for the RPM and a Windows build host for the Windows installer. Release artifacts are attached to the matching GitHub release.

The project is proprietary. All rights are reserved by the copyright holder; public source visibility does not grant permission to redistribute or publish modified builds. The full terms are in `LICENSE`.
