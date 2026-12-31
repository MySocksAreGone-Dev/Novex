# Verifying Novex Client activation tokens in a mod

This guide is for developers of a Fabric or other Java Minecraft mod that must check that the game was started by **Novex Client**. You do not need to read the launcher's code. Everything needed to implement verification is here.

## Background

On every Minecraft launch, Novex Client creates a fresh **activation token**: a small JSON payload signed with the launcher's **Ed25519** private key. The mod embeds the matching **public key** as a constant and checks the signature and the token's age. If any step fails, activation fails.

Things you need from the Novex Client maintainer:

- **The public key:** the raw 32-byte Ed25519 public key, standard base64 (44 characters, ending in `=`), for example `AqHwETc+tk6IVeqgxjp+6GdVgrPLGQ1UuRImaVT921k=` (an example only, not the real key). Embed it as a constant.
- **Java 15 or newer** at runtime for the built-in Ed25519 API. Minecraft 1.18+ requires Java 17, so this is normally already true. On older Java, treat activation as failed.

Encoding rules used throughout:

- **Base64** is standard base64 with padding (RFC 4648 §4, alphabet `A–Z a–z 0–9 + /`). Decode it with `java.util.Base64.getDecoder()`, not the URL-safe or MIME decoders.
- **Text** is UTF-8. Use `StandardCharsets.UTF_8` explicitly, never the platform default charset.
- **JSON** is compact (no whitespace). Any JSON parser works. Fabric and vanilla Minecraft already ship Gson (`com.google.gson`).

## 1. Find the token

Check these three places **in this order** and use the **first one that has a non-empty value**:

1. **JVM system property** `novex.launcher.token`, via `System.getProperty("novex.launcher.token")`.
2. **Environment variable** `NOVEX_LAUNCHER_TOKEN`, via `System.getenv("NOVEX_LAUNCHER_TOKEN")`.
3. **File** `novex-launcher.json` in the instance's **game directory**. In Fabric that is `FabricLoader.getInstance().getGameDir().resolve("novex-launcher.json")`. The file holds one JSON object: `{"token":"<token>"}`. Read it as UTF-8 and take the string field `token`. A missing file, unreadable file, invalid JSON, or missing or non-string `token` all count as "not found here".

The launcher puts the same token in all three places. Take the first non-empty value found and run the checks below on it. If those checks fail, **fail activation; do not fall back** to a lower-priority source. The file stays on disk between launches, so it may hold an old token from an earlier Novex launch, and the age check in step 4 rejects that.

**No token anywhere = activation check failed.**

## 2. Decode the token

Treat every failure in this section (bad base64, invalid JSON, missing field, wrong type, wrong length) as **activation check failed**.

1. **Outer token → envelope JSON.** Base64-decode the token string, then decode the bytes as UTF-8. The result is a JSON object with exactly two string fields:

   ```json
   {"payload":"<base64>","signature":"<base64>"}
   ```

2. **`payload` → payload bytes → payload JSON.** Base64-decode `payload`. **Keep these exact bytes**: they are what was signed (step 3). Decode them as UTF-8 to get the payload JSON string:

   ```json
   {"id":"novex","issuedAt":1767225600000,"nonce":"AQEBAQEBAQEBAQEBAQEBAQ=="}
   ```

   - `id`: string. Must equal `"novex"` (see step 5).
   - `issuedAt`: integer, Unix time in **milliseconds** when the token was signed. Read it as a `long`.
   - `nonce`: string, base64 of 16 random bytes. It must decode to exactly 16 bytes.

3. **`signature` → signature bytes.** Base64-decode `signature`. It must be exactly **64 bytes**.

## 3. Verify the Ed25519 signature (plain Java, no extra dependency)

This uses only the JDK's `java.security` APIs (Java 15+).

### Build the `PublicKey` from the embedded raw 32-byte key

Base64-decode the embedded constant into 32 bytes. That raw Ed25519 key is the curve point's **y-coordinate in little-endian order**, with the **x-coordinate's parity stored in the top bit of the last byte**. `EdECPoint` needs that bit separated out and y as a big-endian positive `BigInteger`:

1. Copy the 32 bytes. Set `xOdd = (raw[31] & 0x80) != 0`, then clear the bit: `raw[31] &= 0x7F`.
2. Reverse the byte order (little-endian → big-endian) and build `y = new BigInteger(1, reversedBytes)`.
3. Build the key:

   ```java
   EdECPublicKeySpec spec = new EdECPublicKeySpec(NamedParameterSpec.ED25519, new EdECPoint(xOdd, y));
   PublicKey publicKey = KeyFactory.getInstance("Ed25519").generatePublic(spec);
   ```

   (`NamedParameterSpec.ED25519` is the same as `new NamedParameterSpec("Ed25519")`.)

Skipping the bit-clearing or the byte reversal produces a wrong key, and every signature check then fails. For about half of all keys the top bit is set, so a missed step may only show up with some keys. As a cross-check, this is equivalent: prefix the 32 raw bytes with the fixed 12-byte X.509 header `30 2A 30 05 06 03 2B 65 70 03 21 00` and load the result with `new X509EncodedKeySpec(bytes)` through the same `KeyFactory`. Both forms must give a key that verifies.

Build the `PublicKey` once and reuse it.

### Verify

1. `Signature sig = Signature.getInstance("Ed25519");`
2. `sig.initVerify(publicKey);`
3. `sig.update(payloadBytes);` Here `payloadBytes` must be the **exact UTF-8 bytes of the decoded payload JSON string**: the bytes from base64-decoding `payload` in step 2.2. **Do not** re-serialize parsed JSON, pretty-print it, reorder fields, or normalize it. Any change to the bytes invalidates the signature.
4. `boolean valid = sig.verify(signatureBytes);` with the 64 decoded signature bytes.

`valid == false`, or any exception (`GeneralSecurityException`, `IllegalArgumentException`, and so on) → **activation check failed**.

Verify the signature **before** trusting any payload field.

## 4. Check freshness and replay

A valid signature only shows that the launcher's key signed this payload at some point. The token also has to be recent:

- Let `now = System.currentTimeMillis()` and `age = now - issuedAt`.
- **Reject if the token is too old.** The recommended window is **5 minutes** (`age > 300_000`). Novex signs the token just before starting Java, but large modpacks can take several minutes to reach client initialization. If you see legitimate failures on heavy packs, widen the window to about 10 minutes; don't remove it.
- **Reject if the token is from the future**, beyond a small allowance for clock adjustments: for example `age < -60_000`. Launcher and game run on the same machine, so their clocks normally agree.

**The nonce does not stop replay by itself.** It only makes each token unique. To reject a token that has already been used, the mod would have to remember the nonces it has accepted for the whole freshness window. An in-memory cache only covers the current game process, and since the check runs once per process, it adds little. A replay from a different process within the window (for example, copying the token into another launch) can only be detected with a cache that persists across processes, such as a small file of recently seen nonces pruned after the window. Even that is best-effort (see Limits). Choose based on how much protection you need.

## 5. Where to run the check, and the `id` field

- **Run the check once, early, during client initialization.** For a Fabric client mod, that is the `ClientModInitializer#onInitializeClient()` entrypoint (`"client"` in `fabric.mod.json`). For other loaders, use their equivalent client-setup hook. Store the result (activated or not) for the session. Don't re-verify later, because by then the token has expired by design.
- Don't crash or block the game when the check fails. Leave the activation-gated features turned off.
- **`id` must be exactly `"novex"`.** A payload with any other `id` (different string, different case, extra whitespace, wrong type, or missing) fails activation, even if the signature is valid. Don't add other accepted values unless the launcher's format changes.

Recommended order of checks: find token → decode envelope → decode payload and signature bytes → **verify signature** → parse payload → `id == "novex"` → freshness (→ optional nonce cache). Fail closed at every step.

## 6. Logging and secrecy

- **Never log, print, display, or send the raw token,** its decoded payload or signature, or any key material. The mod only has the public key; there is no private key in the mod, and none should ever be added.
- **Use one generic failure message:** `activation check failed`. Don't reveal which step failed (missing token, bad signature, wrong id, expired, replayed), and don't add hints about how a valid token is produced or how to get past the check, in logs, chat, crash reports, or UI.
- If you need detailed diagnostics while developing, keep them in a local debug build that is never shipped.

## Limits

This check is meant as a convenience gate, not a security boundary. The launcher's private key is on the player's computer, and a token can be copied and replayed within the freshness window. Don't rely on it for anti-cheat, licensing, payments, or account security.
