# letmeknowthematter

Email relay: `POST /api/v1` sends mail via Gmail for allowed origins (`app/api/v1/allowed-domains.json`).

## Contract

JSON body: `email`, `name`, `subject`, `toEmail`, and `html` or `message`. Optional: `turnstileToken` (Cloudflare Turnstile), `recaptchaToken` (reCAPTCHA v3). Existing callers sending neither, or only `recaptchaToken`, keep working. Every response carries CORS headers when the origin is allowed.

Errors: `400 invalid_json | Missing fields | captcha_required | invalid_captcha_token`, `403 captcha_failed`, `503 captcha_unavailable`, `500 Failed to send email`.

## Env vars

- `GMAIL_USER`, `GMAIL_PASS`
- `TURNSTILE_SECRET` - Turnstile secret
- `RECAPTCHA_SECRET` - reCAPTCHA v3 secret
- `RECAPTCHA_MIN_SCORE` - default `0.5`
- `RECAPTCHA_ACTION` - optional; enforced only when set
- `CAPTCHA_REQUIRED` - default `false`

## Captcha matrix (per provider, independent; both verified if both sent)

| Token | Secret | Result |
| --- | --- | --- |
| none | any | pass (400 `captcha_required` if `CAPTCHA_REQUIRED=true` and no token of any provider) |
| sent | unset | pass, `console.warn` (fail-open) |
| sent | set, valid | pass |
| sent | set, invalid / low score / hostname mismatch | 403 `captcha_failed` |
| sent | set, siteverify timeout/network error | 503 `captcha_unavailable` |
| not a string or > 2048 chars | any | 400 |

Hostname must equal the request origin's hostname.

## Rollout

1. Deploy with secrets set, `CAPTCHA_REQUIRED` unset; update clients to send tokens.
2. Once all clients send tokens, set `CAPTCHA_REQUIRED=true`.

## Tests

`pnpm test`

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
