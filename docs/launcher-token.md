# Launcher activation token

Novex Client signs a short-lived activation token on every Minecraft launch so that a companion mod (Novex Utils) can check that the game was started by Novex Client. This document is the format contract. The verifying mod is a separate codebase, so **field names, field order and encodings must not change** without a coordinated update. Verification guidance for mod developers is in [mod-verification-guide.md](mod-verification-guide.md).

Implementation: `electron/launcherToken.js` (format, key storage), `electron/launcherKeys.js` (Electron wiring), `electron/main.js` / `electron/minecraftLauncher.js` / `electron/gameSupervisor.cjs` (delivery). Tests: `tests/launcher-token.test.mjs`.

## Keys

- Algorithm: **Ed25519** (Node.js built-in `crypto`; no custom crypto).
- Generated on first use, which is the first Minecraft launch after this feature ships, and stored in Novex's app data folder (Electron `userData`):

  | OS | Folder |
  | --- | --- |
  | Windows | `%APPDATA%\Novex-client\` |
  | Linux | `~/.config/Novex-client/` |
  | macOS | `~/Library/Application Support/Novex-client/` |

- Private key: PKCS#8 PEM. Stored as `launcher-signing-key.encrypted` (OS-encrypted with Electron `safeStorage`) when secure storage is available, otherwise as `launcher-signing-key.pem` with owner-only (`0600`) permissions. It is never logged, shown in the UI, packaged, or committed (`*.pem` and `*.encrypted` are git-ignored).
- Public key: the **raw 32-byte Ed25519 public key, standard base64** (RFC 4648 §4 alphabet `A–Z a–z 0–9 + /`, with `=` padding; 44 characters). Saved to `launcher-public-key.txt` in the same folder and written to the Novex game log once, when the key is created. Run `npm run launcher:public-key` to print it. This is the value to embed in the mod as a constant.
- Deleting the key files makes Novex generate a new key pair on the next launch. Tokens signed with the new key will **not** verify against a previously embedded public key.

## Token format

All base64 in this format is **standard base64 with padding** (not URL-safe). All JSON is **compact**: no spaces or newlines, produced by `JSON.stringify`.

1. **Payload JSON**, with fields in exactly this order:

   ```json
   {"id":"novex","issuedAt":<unix_millis>,"nonce":"<16 random bytes, base64>"}
   ```

   - `id`: always the string `"novex"`.
   - `issuedAt`: integer, milliseconds since the Unix epoch, when the token was signed.
   - `nonce`: 16 bytes from a CSPRNG, base64 (24 characters, ending `==`).

   Example: `{"id":"novex","issuedAt":1767225600000,"nonce":"AQEBAQEBAQEBAQEBAQEBAQ=="}`

2. **Signature**: Ed25519 signature (64 bytes) over the **UTF-8 bytes of the payload JSON string** from step 1.

3. **Envelope JSON**, compact, fields in this order:

   ```json
   {"payload":"<base64 of the payload JSON UTF-8 bytes>","signature":"<base64 of the 64-byte signature>"}
   ```

4. **Token** = base64 of the UTF-8 bytes of the envelope JSON. It is one string with no whitespace (about 280 characters).

Verifiers must check the signature over the exact decoded payload bytes. They must not re-serialize the parsed JSON before verifying.

## Delivery

A new token, with a new nonce and `issuedAt`, is created for **every** launch of every instance, whatever the loader (Vanilla, Fabric, Quilt, Forge, NeoForge) or Minecraft version. It is created after Java and libraries are ready, right before the JVM starts, and delivered three ways:

| Channel | Name | Value |
| --- | --- | --- |
| JVM system property | `novex.launcher.token` | `-Dnovex.launcher.token=<token>` |
| Environment variable of the game process | `NOVEX_LAUNCHER_TOKEN` | `<token>` |
| File in the instance game directory | `novex-launcher.json` | `{"token":"<token>"}` (overwritten on every launch) |

The game directory is the instance folder that Novex passes as `--gameDir`. In Fabric this is `FabricLoader.getInstance().getGameDir()`.

If no token can be created (for example, the desktop keyring is locked so the encrypted key cannot be read), the game still launches. In that case the property and environment variable are absent, `novex-launcher.json` is deleted, and Novex logs `Launcher activation token unavailable for this launch.` with no key material. Novex redacts the token from its own launcher and game logs.

The older public markers (`-Dnovex.launcher.id=novex` and `NOVEX_LAUNCHER=novex`, see [MOD-DETECTION.md](MOD-DETECTION.md)) are still set. Since this change, `novex-launcher.json` holds the token instead of the old `{"id":"novex","schemaVersion":1}` marker.

## Security limits

The token proves that the holder of the private key signed it recently. It does not prove which program started Java:

- The private key is on the player's own computer. Anyone with access to that user account can read it, or copy a fresh token from the instance folder or process environment.
- A token can be replayed until it expires. A per-process nonce cache only stops reuse within one game process.
- **The key pair is generated per installation.** A mod with one embedded public key only accepts tokens from the installation that key came from. Before you ship the mod to other players, decide how the key is distributed. One option is to provision the same private key to every installation, but that key is then extractable by anyone who has Novex.

Treat activation as a convenience gate, not as anti-cheat, licensing, or authentication.
