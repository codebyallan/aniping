import { describe, expect, it } from "vitest";

import { httpsUrlSchema, isSafeHttpsUrl } from "@/services/url";

describe("isSafeHttpsUrl", () => {
  it.each([
    "https://anilist.co/anime/21",
    "https://www.crunchyroll.com/watch/G8WUNGWKG/episode-12",
    "https://example.com/path?q=1#section",
    "https://sub.domain.example.org:8443/watch",
  ])("accepts %s", (url) => {
    expect(isSafeHttpsUrl(url)).toBe(true);
  });

  it.each([
    ["http scheme", "http://www.crunchyroll.com/watch/abc"],
    ["javascript scheme", "javascript:alert(1)"],
    ["file scheme", "file:///etc/passwd"],
    ["data scheme", "data:text/html,<script>alert(1)</script>"],
    ["ftp scheme", "ftp://example.com/file"],
    ["embedded credentials", "https://user:secret@example.com/watch"],
    ["username only", "https://user@example.com/watch"],
    ["leading whitespace", " https://example.com/watch"],
    ["inner whitespace", "https://example.com/a b"],
    ["trailing newline", "https://example.com/watch\n"],
    ["empty string", ""],
    ["scheme without host", "https://"],
    ["relative path", "/watch/123"],
    ["too long", `https://example.com/${"a".repeat(2048)}`],
  ])("rejects %s", (_label, url) => {
    expect(isSafeHttpsUrl(url)).toBe(false);
    expect(httpsUrlSchema.safeParse(url).success).toBe(false);
  });
});
