import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import {
  createPasswordResetToken,
  passwordResetEmailConfigured,
  resolveAppBaseUrl,
  sendPasswordResetEmail,
} from "@/lib/password-reset";
import { checkRateLimit } from "@/lib/rate-limit";
import { NormalizedEmailSchema } from "@/lib/identity";
import { logError } from "@/lib/logger";

const BodySchema = z.object({
  email: NormalizedEmailSchema,
});

export async function POST(req: NextRequest) {
  const rateLimit = await checkRateLimit({
    key: "auth-forgot-password",
    limit: 6,
    windowMs: 30 * 60 * 1000,
    headers: req.headers,
  });
  if (!rateLimit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many reset attempts. Please try again later." },
      { status: 429, headers: { "retry-after": String(rateLimit.retryAfterSec) } },
    );
  }

  const body = await req.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }

  // Answer the same way for every email when email isn't set up, so the response
  // never reveals which addresses have accounts.
  if (!passwordResetEmailConfigured() && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Password reset by email is temporarily unavailable. Please contact Lethela support on WhatsApp.",
      },
      { status: 503 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, email: true, name: true, passwordHash: true },
  });

  // Invited vendor staff start without a password; the emailed link lets them set one.
  if (!user) {
    return NextResponse.json({
      ok: true,
      message: "If an account exists for that email, a reset link has been sent.",
    });
  }

  const token = createPasswordResetToken({
    userId: user.id,
    email: user.email,
    passwordHash: user.passwordHash ?? "",
  });

  const baseUrl = resolveAppBaseUrl(req.nextUrl.origin);
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;

  if (!passwordResetEmailConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      return NextResponse.json({
        ok: true,
        message:
          "Password reset email is not configured. Use the reset link below for local testing.",
        resetUrl,
      });
    }

    return NextResponse.json(
      { ok: false, error: "Password reset email is not configured." },
      { status: 500 },
    );
  }

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
    });
  } catch (error) {
    // The answer below stays the same so it never reveals which emails have accounts, but the
    // failure is logged with Resend's reason so admins can see why resets are not arriving.
    logError("[forgot-password] reset email failed", {
      userId: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return NextResponse.json({
    ok: true,
    message: "If an account exists for that email, a reset link has been sent.",
  });
}
