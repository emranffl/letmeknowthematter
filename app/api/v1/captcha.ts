export type VerifyResult = { ok: boolean; reason: string; codes: string[] }
type Fetch = typeof fetch

type BaseOpts = { remoteip?: string; expectedHostname: string; fetchImpl?: Fetch }

const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
const RECAPTCHA_URL = "https://www.google.com/recaptcha/api/siteverify"

export const verifyTurnstile = async (
  token: string,
  secret: string,
  { remoteip, expectedHostname, fetchImpl = fetch }: BaseOpts,
): Promise<VerifyResult> => {
  const form = new URLSearchParams({ secret, response: token })
  if (remoteip) form.set("remoteip", remoteip)
  const res = await fetchImpl(TURNSTILE_URL, {
    method: "POST",
    body: form,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(5000),
  })
  const data = await res.json()
  const codes: string[] = data["error-codes"] ?? []
  if (data.success !== true) return { ok: false, reason: "verification_failed", codes }
  if (data.hostname !== expectedHostname) return { ok: false, reason: "hostname_mismatch", codes }
  return { ok: true, reason: "ok", codes }
}

export const verifyRecaptcha = async (
  token: string,
  secret: string,
  {
    remoteip,
    expectedHostname,
    minScore = 0.5,
    action,
    fetchImpl = fetch,
  }: BaseOpts & { minScore?: number; action?: string },
): Promise<VerifyResult> => {
  const form = new URLSearchParams({ secret, response: token })
  if (remoteip) form.set("remoteip", remoteip)
  const res = await fetchImpl(RECAPTCHA_URL, {
    method: "POST",
    body: form,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(5000),
  })
  const data = await res.json()
  const codes: string[] = data["error-codes"] ?? []
  if (data.success !== true) return { ok: false, reason: "verification_failed", codes }
  if (typeof data.score !== "number" || data.score < minScore)
    return { ok: false, reason: "low_score", codes }
  if (data.hostname !== expectedHostname) return { ok: false, reason: "hostname_mismatch", codes }
  if (action && data.action !== action) return { ok: false, reason: "action_mismatch", codes }
  return { ok: true, reason: "ok", codes }
}

export type CaptchaEnv = Record<string, string | undefined>
export type CaptchaCtx = { remoteip?: string; expectedHostname: string; fetchImpl?: Fetch }
export type CaptchaResult = { ok: true } | { ok: false; status: number; error: string }

const MAX_TOKEN = 2048

export const checkCaptcha = async (
  body: { turnstileToken?: unknown; recaptchaToken?: unknown },
  env: CaptchaEnv,
  ctx: CaptchaCtx,
): Promise<CaptchaResult> => {
  const { turnstileToken, recaptchaToken } = body ?? {}
  for (const t of [turnstileToken, recaptchaToken]) {
    if (t === undefined || t === null || t === "") continue
    if (typeof t !== "string" || t.length > MAX_TOKEN)
      return { ok: false, status: 400, error: "invalid_captcha_token" }
  }
  const tTok = (turnstileToken as string | undefined) || undefined
  const rTok = (recaptchaToken as string | undefined) || undefined

  if (!tTok && !rTok) {
    if (env.CAPTCHA_REQUIRED === "true") return { ok: false, status: 400, error: "captcha_required" }
    return { ok: true }
  }

  const minScoreRaw = parseFloat(env.RECAPTCHA_MIN_SCORE ?? "")
  const minScore = Number.isFinite(minScoreRaw) ? minScoreRaw : 0.5
  const common = {
    remoteip: ctx.remoteip,
    expectedHostname: ctx.expectedHostname,
    fetchImpl: ctx.fetchImpl,
  }

  const jobs: Promise<VerifyResult>[] = []
  if (tTok) {
    if (env.TURNSTILE_SECRET) jobs.push(verifyTurnstile(tTok, env.TURNSTILE_SECRET, common))
    else console.warn("captcha: turnstileToken sent but TURNSTILE_SECRET unset; skipping")
  }
  if (rTok) {
    if (env.RECAPTCHA_SECRET)
      jobs.push(
        verifyRecaptcha(rTok, env.RECAPTCHA_SECRET, {
          ...common,
          minScore,
          action: env.RECAPTCHA_ACTION || undefined,
        }),
      )
    else console.warn("captcha: recaptchaToken sent but RECAPTCHA_SECRET unset; skipping")
  }

  const settled = await Promise.allSettled(jobs)
  if (settled.some((s) => s.status === "rejected")) {
    return { ok: false, status: 503, error: "captcha_unavailable" }
  }
  for (const s of settled) {
    if (s.status === "fulfilled" && !s.value.ok) {
      return { ok: false, status: 403, error: "captcha_failed" }
    }
  }
  return { ok: true }
}
