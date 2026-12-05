# Security and privacy

## Threat model

IRONLOG has no server, so there are no accounts to breach, no API to attack and no data in transit. The risks that remain are:

1. Other people using the same device or browser.
2. Malicious content in imported files or shared routine links.
3. Script injection (XSS) from user-entered text.
4. Loss of data stored only in the browser.
5. Exposure of backups stored somewhere else.

## Controls

| Risk | Control | Where |
| --- | --- | --- |
| Shared device | A separate database per profile. Optional password, hashed with PBKDF2-SHA256 (310,000 iterations, 16-byte random salt) and compared in constant time | `db/profiles.ts`, `security/crypto.ts` |
| Password guessing | Lockout after 5 failures, starting at 30 s and doubling to 15 minutes. The right password is refused during a lockout | `unlockProfile` |
| Unattended device | Auto-lock after 1 to 60 minutes of inactivity, including time in the background; manual "Lock now" | `App.tsx` (`AutoLock`) |
| Weak passwords | Minimum length, repeated-character and common-password checks | `passwordProblem` |
| Backup exposure | Optional AES-256-GCM encryption with a PBKDF2-derived key. GCM authentication detects tampering | `encryptText` / `decryptText` |
| XSS | React escapes all text; ESLint bans `dangerouslySetInnerHTML` and `document.write`. A strict CSP is injected into production builds (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`). An e2e test checks that markup in names renders as text | `vite.config.ts`, `eslint.config.js` |
| Malicious imports | Size limits; Zod validation of every record before any write; prototype-pollution-safe parsing; numeric bounds; newer-version rejection; one transaction for the whole import | `db/backup.ts`, `db/schemas.ts` |
| CSV formula injection | Text cells starting with `= + - @` are prefixed with a quote on export, and the quote is removed on import | `lib/csv.ts` |
| Malicious images | Only JPEG, PNG or WebP up to 8 MB; shown through `blob:` URLs in `<img>` | `addPhoto` |
| Clickjacking and sniffing | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`, in the host configs | `public/_headers`, `vercel.json` |
| Data loss | Debounced auto-save with flush on hide, a persistent-storage request, and backup reminders in the UI | `stores/activeWorkout.ts`, Backup and restore page |
| Tracking | No analytics, no third-party requests, self-hosted fonts. CSP `connect-src 'self'` | everywhere |

## Limits, stated plainly

- A profile password guards against other people opening your profile in the app. It doesn't encrypt the data inside IndexedDB: anyone who controls your OS account and opens developer tools can read browser storage. Use your device's lock screen and a separate OS or browser account for strong separation.
- A forgotten profile or backup password can't be recovered. There's no server to reset it.
- Rest-timer notifications depend on the browser keeping the page alive in the background.

## Deploying with headers

- **Netlify and Cloudflare Pages:** `public/_headers` is copied into `dist/` and applied automatically.
- **Vercel:** `vercel.json` sets the same headers.
- **GitHub Pages:** custom headers aren't supported. The CSP still applies through the `<meta>` tag, but `frame-ancestors` and HSTS don't.
- **nginx:**

```nginx
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" always;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Referrer-Policy no-referrer always;
location = /sw.js { add_header Cache-Control "no-cache"; }
```

Serve over HTTPS. Service workers and Web Crypto require a secure context (HTTPS or `localhost`).
