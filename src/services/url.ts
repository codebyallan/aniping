import { z } from "zod";

export const MAX_URL_LENGTH = 2048;

function hasDisallowedChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Accepts only absolute https URLs without embedded credentials or whitespace.
 * Used for API data, manual links, imported backups and before opening a link.
 */
export function isSafeHttpsUrl(value: string): boolean {
  if (value.length === 0 || value.length > MAX_URL_LENGTH || hasDisallowedChars(value)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  return (
    parsed.protocol === "https:" &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.hostname.length > 0
  );
}

export const httpsUrlSchema = z
  .string()
  .max(MAX_URL_LENGTH)
  .refine(isSafeHttpsUrl, { message: "URL must be a valid https URL without credentials" });
