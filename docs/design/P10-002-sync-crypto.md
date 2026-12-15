# P10-002: sync cryptography and pairing

Task [P10-002](../../tasks/phase-10.md), milestone M10-A. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. What syncs: [P10-001](P10-001-sync.md).

## Problem
Only ciphertext may leave a device, and only the user's devices may hold the keys. The core takes no new dependency (rule 3), so everything comes from Node's built-in `node:crypto`.

## Primitives (all in `node:crypto`)
| Use | Primitive | Node API |
|---|---|---|
| Device identity and signatures | Ed25519 | `generateKeyPairSync("ed25519")`, `sign(null, data, key)`, `verify(...)` |
| Key agreement at pairing | X25519 | `generateKeyPairSync("x25519")`, `diffieHellman({ privateKey, publicKey })` |
| Key derivation | HKDF with SHA-256 | `hkdfSync("sha256", secret, salt, info, 32)` |
| Encryption of a pack | AES-256-GCM, a random 12-byte nonce per pack | `createCipheriv("aes-256-gcm", key, nonce)` |
| Pairing code | SHA-256 of both public keys | `createHash("sha256")` |

[TO VERIFY] in CI on Node 24 and 26 on all three OSes: each call above, with a known-answer test vector for Ed25519, X25519 and HKDF from their RFCs (8032, 7748, 5869).

## Pairing (P10-006)
1. On device A the human presses "Pair a device" in Settings. A shows its Ed25519 and X25519 public keys as a pairing offer (a short text to copy or a file to carry) [the way the offer travels follows Q21].
2. Device B reads the offer and answers with its own two public keys.
3. Both compute the same code: the first 6 decimal digits of SHA-256 over both offers in a fixed order, shown on both screens. The human checks that the two codes match and confirms on both. A swapped key gives different codes.
4. Both derive the pack key: HKDF over the X25519 shared secret, salt = SHA-256 of both offers, info = `"zenarch sync v1"`.
5. Each device keeps the peer in the control document `sync-peers.json` (peer id = SHA-256 of its Ed25519 key, name, public keys, paired time) and its own private keys in `<home>/keys/sync.json`, owner-only (0600), never synced, never logged, never sent to the browser. Every pairing and revocation is audited (`sync.pair`, `sync.revoke`).

## A pack (P10-003)
- Header in clear: version, sender id, receiver id, log names and sequence ranges, nonce. Nothing else.
- Body: the records as JSON lines, encrypted with AES-256-GCM, the header as additional data.
- Signature: Ed25519 by the sender over header and ciphertext. The receiver checks the signature, then the receiver id, then decrypts. Any failure drops the whole pack and writes one audit line.

## Revocation
Revoking a peer deletes its key material and refuses its packs from then on. It cannot take back what the peer already holds; the settings page says so.

## Limits
- One key per pair of devices; at most 5 paired devices.
- Key rotation: re-pair. Automatic rotation is not in phase 10.
- The private network or file carrier sees the clear header (which device, which logs, how many records); the docs say so.

## Tests
- Known-answer vectors for each primitive.
- Two homes pair through files; the codes match; a swapped public key gives a different code.
- A pack with one changed byte, a wrong receiver or a revoked sender is refused and nothing merges.
- The private key file is 0600 on POSIX and never appears in a pack, the audit log or an API answer.

## Split
P10-003 (pack), P10-006 (pairing and revocation).
