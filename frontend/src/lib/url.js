import { keccak256, toUtf8Bytes } from "ethers";

const ASCII_DIGITS = /^[0-9]+$/;

export function normalizeUrl(input) {
  if (typeof input !== "string") {
    throw new TypeError("L’URL doit être du texte.");
  }

  const url = input.replace(/^[\x09-\x0d\x20]+|[\x09-\x0d\x20]+$/g, "");
  const schemeSeparator = url.indexOf("://");
  if (schemeSeparator < 0) {
    throw new Error("Saisissez une URL absolue commençant par http:// ou https://.");
  }

  const scheme = url.slice(0, schemeSeparator).toLowerCase();
  if (scheme !== "http" && scheme !== "https") {
    throw new Error("Seules les URL HTTP et HTTPS sont acceptées.");
  }

  const remainder = url.slice(schemeSeparator + 3);
  let authorityEnd = remainder.length;
  for (const delimiter of ["/", "?", "#"]) {
    const index = remainder.indexOf(delimiter);
    if (index !== -1 && index < authorityEnd) {
      authorityEnd = index;
    }
  }

  const authority = remainder.slice(0, authorityEnd);
  let suffix = remainder.slice(authorityEnd).split("#", 1)[0];
  if (!authority || authority.includes("@")) {
    throw new Error("L’URL doit contenir un hôte et ne peut pas inclure d’identifiants.");
  }

  let host;
  let portText = "";
  if (authority.startsWith("[")) {
    const closingBracket = authority.indexOf("]");
    if (closingBracket < 2) {
      throw new Error("L’adresse IPv6 de l’hôte est invalide.");
    }
    host = authority.slice(0, closingBracket + 1);
    const tail = authority.slice(closingBracket + 1);
    if (tail) {
      if (!tail.startsWith(":")) {
        throw new Error("L’autorité de l’URL est invalide.");
      }
      portText = tail.slice(1);
    }
  } else {
    if ((authority.match(/:/g) || []).length > 1) {
      throw new Error("Une adresse IPv6 doit être entourée de crochets.");
    }
    const colon = authority.lastIndexOf(":");
    if (colon !== -1) {
      host = authority.slice(0, colon);
      portText = authority.slice(colon + 1);
    } else {
      host = authority;
    }
  }

  if (!host) {
    throw new Error("L’hôte de l’URL est obligatoire.");
  }
  if ([...host].some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) >= 127)) {
    throw new Error("L’hôte doit être ASCII; utilisez un nom de domaine IDNA.");
  }

  let normalizedPort = "";
  const hasPort = authority.endsWith(":") || portText.length > 0;
  if (hasPort) {
    if (!ASCII_DIGITS.test(portText)) {
      throw new Error("Le port de l’URL est invalide.");
    }
    const portValue = Number(portText);
    if (!Number.isSafeInteger(portValue) || portValue > 65535) {
      throw new Error("Le port de l’URL doit être compris entre 0 et 65535.");
    }
    const defaultPort = (scheme === "http" && portValue === 80)
      || (scheme === "https" && portValue === 443);
    if (!defaultPort) {
      normalizedPort = `:${portText}`;
    }
  }

  if (!suffix || suffix.startsWith("?")) {
    suffix = `/${suffix}`;
  } else if (!suffix.startsWith("/")) {
    throw new Error("Le chemin de l’URL est invalide.");
  }

  return `${scheme}://${host.toLowerCase()}${normalizedPort}${suffix}`;
}

export function hashNormalizedUrl(normalizedUrl) {
  return keccak256(toUtf8Bytes(normalizedUrl));
}

export function normalizeAndHashUrl(input) {
  const normalizedUrl = normalizeUrl(input);
  return {
    normalizedUrl,
    hash: hashNormalizedUrl(normalizedUrl),
  };
}

