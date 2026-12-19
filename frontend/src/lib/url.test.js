import { describe, expect, it } from "vitest";
import { keccak256, toUtf8Bytes } from "ethers";
import { hashNormalizedUrl, normalizeAndHashUrl, normalizeUrl } from "./url";

describe("normalisation des URL PhishGuard", () => {
  it.each([
    [" \tHTTPS://EXAMPLE.COM:443#campaign \n", "https://example.com/"],
    ["HTTP://EXAMPLE.COM:080?next=Login#x", "http://example.com/?next=Login"],
    ["https://EXAMPLE.com:8443/Case?Query=Keep#remove", "https://example.com:8443/Case?Query=Keep"],
    ["https://[2001:DB8::1]:443", "https://[2001:db8::1]/"],
  ])("normalise %s", (raw, expected) => {
    expect(normalizeUrl(raw)).toBe(expected);
  });

  it.each([
    "ftp://example.com",
    "https:///path",
    "https://user@example.com/",
    "https://example.com:",
    "https://example.com:abc/",
    "https://example.com:70000/",
    "https://[2001:db8::1/",
    "https://tést.example/",
  ])("refuse l’URL invalide %s", (url) => {
    expect(() => normalizeUrl(url)).toThrow();
  });

  it("hash la forme UTF-8 normalisée avec keccak256", () => {
    const result = normalizeAndHashUrl("HTTPS://EXAMPLE.COM:443#x");
    expect(result.normalizedUrl).toBe("https://example.com/");
    expect(result.hash).toBe(keccak256(toUtf8Bytes("https://example.com/")));
    expect(hashNormalizedUrl(result.normalizedUrl)).toBe(result.hash);
  });
});
