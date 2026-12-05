import { NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"
import allowedDomains from "./allowed-domains.json"
import { checkCaptcha } from "./captcha"

const CORS = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
}

const normalizeOrigin = (raw: string | null): string | null => {
  if (!raw) return null
  try {
    return new URL(raw).origin
  } catch {
    return null
  }
}

// Sets CORS headers on every response when the (already normalized) origin is allowed.
const json = (body: unknown, status: number, origin?: string) =>
  NextResponse.json(body, {
    status,
    headers: origin ? { "Access-Control-Allow-Origin": origin, ...CORS } : undefined,
  })

export const POST = async (req: NextRequest) => {
  const origin = normalizeOrigin(req.headers.get("origin") || req.headers.get("referer"))
  if (!origin) return new NextResponse("Origin not found", { status: 400 })
  if (!allowedDomains.includes(origin)) return new NextResponse("Forbidden", { status: 403 })

  let body
  try {
    body = await req.json()
  } catch {
    return json({ error: "invalid_json" }, 400, origin)
  }
  const { email, html, message, name, subject, toEmail } = body ?? {}
  if (!email || (!html && !message) || !name || !subject || !toEmail) {
    return json({ error: "Missing fields" }, 400, origin)
  }

  const captcha = await checkCaptcha(body, process.env, {
    remoteip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined,
    expectedHostname: new URL(origin).hostname,
  })
  if (!captcha.ok) return json({ error: captcha.error }, captcha.status, origin)

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_PASS,
    },
  })

  const mailOptions = {
    from: email,
    to: toEmail || process.env.GMAIL_USER,
    subject: `${subject} from ${name}`,
    text: html ? undefined : message,
    html:
      html ||
      `
      <p><strong>Name:</strong> ${name}</p>
      <p><strong>Email:</strong> ${email}</p>
      <p><strong>Subject:</strong> ${subject}</p>
      <p><strong>Message:</strong><br/>${message}</p>
    `,
  }

  try {
    await transporter.sendMail(mailOptions)

    return json({ message: "Email sent successfully" }, 200, origin)
  } catch (error) {
    console.error(error)
    return json({ error: "Failed to send email" }, 500, origin)
  }
}

// CORS preflight handler
export const OPTIONS = (req: NextRequest) => {
  const origin = req.headers.get("origin") ?? ""

  // `Access-Control-Allow-Origin` accepts one origin or `*`, never a list.
  // Joining the array with commas produced a value no browser accepts, so
  // preflight silently failed for every caller including the allowed one.
  if (!allowedDomains.includes(origin)) {
    return new NextResponse(null, { status: 403 })
  }

  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Max-Age": "86400",
      "Content-Type": "application/json",
    },
  })
}
