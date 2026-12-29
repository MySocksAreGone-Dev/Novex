# Optional CurseForge source — operator setup required

## Current implementation status

Modrinth remains the working default. Mods, Modpacks, Resource Packs and the existing Shader Packs panel have an optional source selector with separate per-category preferences. Selecting CurseForge shows a setup-required explanation and makes **no CurseForge API or download request**. It is not a working CurseForge browser/installer yet. Returning to Modrinth restores the existing page and installation flow. Existing favorites, IDs, installed files, accounts and storage are not migrated or modified.

The repository had an empty `src/services/curseforge.ts`; there was no CurseForge integration or content-provider abstraction. `src/services/content.ts` is a file-manager wrapper, not a provider layer. The new shared `ContentSource` boundary keeps the existing Modrinth pages intact. No fictional results, borrowed credentials, HTML scraping or restriction bypass is implemented.

## Why a desktop API key is not a solution

Official documentation checked on 2026-09-17:

- [Apply for third-party API access](https://support.curseforge.com/support/solutions/articles/9000208346): submit Novex through the linked developer application form; CurseForge reviews the request and issues a key upon approval.
- [Third-party API terms](https://support.curseforge.com/support/solutions/articles/9000207405-curseforge-3rd-party-api-terms-and-conditions): the key must not be shared. The published terms also contain restrictions covering caching, competing services and proxies that conceal identity/location. Obtain explicit clarification for Novex's proposed launcher/server arrangement.
- [CDN authentication announcement](https://blog.curseforge.com/introducing-api-key-authentication-for-curseforge-file-downloads/): API-key authentication for direct CDN files became required July 16, 2026. Keeping a key only out of renderer JavaScript is insufficient; an Electron package or local process still cannot protect a shared application credential from its users.

These requirements are why live CurseForge integration is deferred. Do not put a key in VITE variables, package.json, Electron main, GitHub build artifacts, downloadable configuration, or a URL query string.

## Current direction

Novex is local-first and does not operate a remote backend. CurseForge remains unavailable until CurseForge offers an approved integration that can work without a Novex-hosted proxy or a shared desktop API key. Do not add a backend, secret input field, arbitrary proxy, borrowed credentials, HTML scraping or restriction bypass to enable this source.

## Installation acceptance criteria before enabling

- Select an exact file; validate Minecraft version, loader, project ID and content type in the main process. Mods go to `mods`, resource packs to `resourcepacks`, shaders to `shaderpacks` inside the selected registered instance.
- Resolve required dependencies with cycle detection, limits and compatible files. Do not guess a Modrinth equivalent by name or interchange provider IDs.
- Respect `allowModDistribution`, absent download URLs and API denials. Offer an official project-page explanation for restricted files; never construct alternate CDN URLs to bypass restrictions.
- Download through the approved server/file route without exposing the application key. Verify the strongest documented API hash, enforce size limits and use atomic writes. Never execute downloaded content as a Novex command.
- CurseForge modpacks are ZIP manifests, not mod JARs or `.mrpack` files. Validate `manifest.json`, its Minecraft/loader information and every projectID/fileID; resolve referenced files through the authorized API, safely extract overrides, reject traversal/symlinks/protected launcher files, and avoid replacing existing worlds/config without an explicit reviewed install plan.
- Test revoked/missing keys, author opt-outs, unavailable dependencies, interrupted downloads, corrupted hashes, all content types and Linux/Windows destinations. Add provider labels to every new record and update/favorite path before publishing support.

CurseForge remains clearly unavailable. The existing Modrinth browser and installation flow are preserved.
