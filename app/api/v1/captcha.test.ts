import { describe, expect, it, vi } from "vitest"
import { checkCaptcha } from "./captcha"

const HOST = "emranffl.pages.dev"
const mk = (map: Record<string, unknown>) =>
  vi.fn(async (url: string | URL | Request) => {
    const u = String(url)
    const key = u.includes("turnstile") ? "turnstile" : "recaptcha"
    return new Response(JSON.stringify(map[key]), { status: 200 })
  }) as unknown as typeof fetch
const ctx = (fetchImpl?: typeof fetch) => ({ expectedHostname: HOST, remoteip: "1.2.3.4", fetchImpl })
const env = { TURNSTILE_SECRET: "ts", RECAPTCHA_SECRET: "rs" }

describe("checkCaptcha", () => {
  it("passes with no token when optional", async () => {
    expect(await checkCaptcha({}, {}, ctx())).toEqual({ ok: true })
  })
  it("400 captcha_required when required and no token", async () => {
    expect(await checkCaptcha({}, { CAPTCHA_REQUIRED: "true" }, ctx())).toEqual({
      ok: false,
      status: 400,
      error: "captcha_required",
    })
  })
  it("passes when token sent but secret unset", async () => {
    const f = vi.fn() as unknown as typeof fetch
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(await checkCaptcha({ turnstileToken: "x" }, {}, ctx(f))).toEqual({ ok: true })
    expect(f).not.toHaveBeenCalled()
    warn.mockRestore()
  })
  it("turnstile ok", async () => {
    const f = mk({ turnstile: { success: true, hostname: HOST } })
    expect(await checkCaptcha({ turnstileToken: "x" }, env, ctx(f))).toEqual({ ok: true })
  })
  it("turnstile hostname mismatch 403", async () => {
    const f = mk({ turnstile: { success: true, hostname: "evil.com" } })
    expect(await checkCaptcha({ turnstileToken: "x" }, env, ctx(f))).toMatchObject({ status: 403 })
  })
  it("turnstile success:false 403", async () => {
    const f = mk({ turnstile: { success: false, "error-codes": ["invalid-input-response"] } })
    expect(await checkCaptcha({ turnstileToken: "x" }, env, ctx(f))).toMatchObject({
      status: 403,
      error: "captcha_failed",
    })
  })
  it("recaptcha low score 403", async () => {
    const f = mk({ recaptcha: { success: true, score: 0.1, hostname: HOST } })
    expect(await checkCaptcha({ recaptchaToken: "x" }, env, ctx(f))).toMatchObject({ status: 403 })
  })
  it("recaptcha ok, action mismatch 403", async () => {
    const f = mk({ recaptcha: { success: true, score: 0.9, hostname: HOST, action: "other" } })
    expect(await checkCaptcha({ recaptchaToken: "x" }, env, ctx(f))).toEqual({ ok: true })
    expect(
      await checkCaptcha({ recaptchaToken: "x" }, { ...env, RECAPTCHA_ACTION: "contact" }, ctx(f)),
    ).toMatchObject({ status: 403 })
  })
  it("fetch reject 503", async () => {
    const f = vi.fn().mockRejectedValue(new Error("boom")) as unknown as typeof fetch
    expect(await checkCaptcha({ turnstileToken: "x" }, env, ctx(f))).toEqual({
      ok: false,
      status: 503,
      error: "captcha_unavailable",
    })
  })
  it("abort 503", async () => {
    const f = vi
      .fn()
      .mockRejectedValue(new DOMException("t", "TimeoutError")) as unknown as typeof fetch
    expect(await checkCaptcha({ recaptchaToken: "x" }, env, ctx(f))).toMatchObject({ status: 503 })
  })
  it("both tokens, one bad 403", async () => {
    const f = mk({
      turnstile: { success: true, hostname: HOST },
      recaptcha: { success: true, score: 0.1, hostname: HOST },
    })
    expect(
      await checkCaptcha({ turnstileToken: "x", recaptchaToken: "y" }, env, ctx(f)),
    ).toMatchObject({ status: 403 })
  })
  it("token >2048 400, non-string 400", async () => {
    expect(await checkCaptcha({ turnstileToken: "a".repeat(2049) }, env, ctx())).toMatchObject({
      status: 400,
    })
    expect(await checkCaptcha({ recaptchaToken: 5 }, env, ctx())).toMatchObject({ status: 400 })
  })
})
