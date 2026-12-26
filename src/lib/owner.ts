export const OWNER_ADMIN_EMAILS = new Set(['pushy2303@gmail.com']);

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  return OWNER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}
