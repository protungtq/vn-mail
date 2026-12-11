import type { Security } from "../types";

/**
 * True for a server on this computer, the only place an unencrypted connection may go.
 * Mirrors `ServerSettings::is_on_this_computer` in the core.
 */
export function isOnThisComputer(host: string): boolean {
  const h = host.trim().replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
  if (h === "localhost") return true;
  const octet = "(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
  if (new RegExp(`^127(\\.${octet}){3}$`).test(h)) return true;
  return h.includes(":") && canonicalIpv6(h) === "::1";
}

/**
 * The shortest spelling of an IPv6 address (`0::1` and `::0001` both give `::1`),
 * or null when `h` is not one. The URL parser accepts the same forms as Rust's `Ipv6Addr`.
 */
function canonicalIpv6(h: string): string | null {
  try {
    return new URL(`http://[${h}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
}

/** Proton's own domains. Their mail is reached through Proton Mail Bridge, not imap.<domain>. */
export function isProtonAddress(address: string): boolean {
  const domain = (address.trim().split("@")[1] ?? "").toLowerCase();
  return ["proton.me", "protonmail.com", "protonmail.ch", "pm.me"].includes(domain);
}

/** Microsoft's own mail domains. They take no password over IMAP, only Microsoft's browser sign-in. */
export function isMicrosoftAddress(address: string): boolean {
  const domain = (address.trim().split("@")[1] ?? "").toLowerCase();
  return /^(outlook|hotmail|live)\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(domain) || domain === "msn.com";
}

/**
 * Proton Mail Bridge's default servers. Bridge runs on this computer and uses its own
 * certificate, which VN Mail does not accept, so the connection is left unencrypted:
 * it never leaves this computer.
 */
export const protonBridge: Record<"imap" | "smtp", { host: string; port: number; security: Security }> = {
  imap: { host: "127.0.0.1", port: 1143, security: "none" },
  smtp: { host: "127.0.0.1", port: 1025, security: "none" },
};

/** Lark Mail's regions. Larksuite is the international tenant; Feishu is the China tenant. */
export type LarkTenant = "larksuite" | "feishu";

/**
 * Lark Mail's servers. Lark uses a dedicated password created in the Lark desktop
 * app (Settings > Email > Third-party email client login), not the Lark sign-in
 * password. Both tenants use TLS on the standard ports.
 */
export const larkMail: Record<LarkTenant, Record<"imap" | "smtp", { host: string; port: number; security: Security }>> = {
  larksuite: {
    imap: { host: "imap.larksuite.com", port: 993, security: "tls" },
    smtp: { host: "smtp.larksuite.com", port: 465, security: "tls" },
  },
  feishu: {
    imap: { host: "imap.feishu.cn", port: 993, security: "tls" },
    smtp: { host: "smtp.feishu.cn", port: 465, security: "tls" },
  },
};

/** True for Lark's own domains. Most Lark addresses use a company domain, so this only catches the obvious ones. */
export function isLarkAddress(address: string): boolean {
  const domain = (address.trim().split("@")[1] ?? "").toLowerCase();
  return ["larksuite.com", "feishu.cn"].includes(domain);
}
