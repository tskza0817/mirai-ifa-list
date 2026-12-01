export async function applicantAuthEmail(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hash}@applicant.invalid`;
}

export function isInternalEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@applicant.invalid');
}
