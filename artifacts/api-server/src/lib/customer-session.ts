import type { CookieOptions, Request, Response } from "express";

// Customer sign-in ("My orders"). Separate from the admin cookie, so a customer session can never
// open the admin panel and signing out of one never signs you out of the other.
const COOKIE_NAME = "customer_session";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  signed: true,
  maxAge: 1000 * 60 * 60 * 24 * 30, // 30 days
  path: "/",
};

export function setCustomerSession(res: Response, customerId: string): void {
  res.cookie(COOKIE_NAME, customerId, cookieOptions);
}

export function clearCustomerSession(res: Response): void {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
}

export function getCustomerSession(req: Request): string | null {
  const value = req.signedCookies?.[COOKIE_NAME];
  return typeof value === "string" ? value : null;
}
