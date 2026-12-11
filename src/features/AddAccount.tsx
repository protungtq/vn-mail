import { IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { backend, errorText } from "../backend";
import { Button, Chip, IconButton, fieldBox, fieldCaption } from "../components/ui";
import { isLarkAddress, isMicrosoftAddress, isOnThisComputer, isProtonAddress, larkMail, protonBridge } from "../lib/servers";
import type { LarkTenant } from "../lib/servers";
import { useT } from "../lib/useT";
import { useStore } from "../store";
import type { Provider, Security, ServerSettings } from "../types";

type Kind = "imap" | "google" | "microsoft" | "proton" | "lark";

const ports: Record<"imap" | "smtp", Record<Security, number>> = {
  imap: { tls: 993, starttls: 143, none: 143 },
  smtp: { tls: 465, starttls: 587, none: 25 },
};

/** The usual server name for an address, such as imap.<domain>. */
export function guessHost(address: string, prefix = "imap"): string {
  const domain = address.trim().split("@")[1] ?? "";
  return domain ? `${prefix}.${domain.toLowerCase()}` : "";
}

export interface Server {
  host: string;
  port: string;
  security: Security;
  /** True once the user has typed a host, so we stop guessing it. */
  edited: boolean;
}

/** Proton Mail Bridge's servers, marked as typed so the address does not replace them. */
const bridgeServer = (protocol: "imap" | "smtp"): Server => ({ ...protonBridge[protocol], port: String(protonBridge[protocol].port), edited: true });

/** Lark Mail's servers for one tenant, marked as typed so the address does not replace them. */
const larkServer = (tenant: LarkTenant, protocol: "imap" | "smtp"): Server => ({ ...larkMail[tenant][protocol], port: String(larkMail[tenant][protocol].port), edited: true });

/** The servers guessed from the address, as for a new IMAP account. */
const guessedServer = (protocol: "imap" | "smtp", address: string): Server => ({ host: guessHost(address, protocol), port: String(ports[protocol].tls), security: "tls", edited: false });

interface Servers {
  incoming: Server;
  outgoing: Server;
}

/** One server's name, port and encryption. `lockHost` shows the name without letting it change. */
export function ServerRow({
  id,
  title,
  optional,
  lockHost,
  protocol,
  value,
  onChange,
}: {
  id: string;
  title: string;
  optional?: boolean;
  lockHost?: boolean;
  protocol: "imap" | "smtp";
  value: Server;
  onChange: (s: Server) => void;
}) {
  const t = useT();
  return (
    <>
      <label className={`${fieldCaption} mt-3`} htmlFor={id}>
        {title}
        {optional && <span className="text-ink3"> {t("account.optionalSend")}</span>}
      </label>
      <div className="grid grid-cols-[1fr_80px_150px] gap-2">
        <input id={id} value={value.host} placeholder={`${protocol}.company.com`} disabled={lockHost} className={fieldBox + (lockHost ? " bg-canvas text-ink2" : "")} autoComplete="off" onChange={(e) => onChange({ ...value, host: e.target.value, edited: true })} />
        <input aria-label={t("account.portLabel", { title })} inputMode="numeric" value={value.port} onChange={(e) => onChange({ ...value, port: e.target.value })} className={fieldBox} />
        <select
          aria-label={t("account.encryptionLabel", { title })}
          value={value.security}
          className={fieldBox}
          onChange={(e) => {
            const next = e.target.value as Security;
            // Follow the standard port unless the user typed their own.
            const port = Number(value.port) === ports[protocol][value.security] ? String(ports[protocol][next]) : value.port;
            onChange({ ...value, security: next, port });
          }}
        >
          <option value="tls">TLS</option>
          <option value="starttls">STARTTLS</option>
          <option value="none">{t("account.noEncryption")}</option>
        </select>
      </div>
    </>
  );
}

export function toSettings(server: Server, username: string): ServerSettings {
  return { host: server.host.trim(), port: Number(server.port), security: server.security, username };
}

export const validPort = (s: Server) => Number.isInteger(Number(s.port)) && Number(s.port) >= 1 && Number(s.port) <= 65535;

/**
 * What was typed, kept while VN Mail runs so that closing the dialog after a
 * failed attempt does not lose it. Kept in memory only, and forgotten once the account is added.
 */
let remembered: { kind: Kind; address: string; name: string; password: string; mail: Servers; bridge: Servers; lark: Servers; larkTenant: LarkTenant } | null = null;

let preferred: Kind | null = null;

/** Choose which tab the dialog opens on next time (used by the welcome screen). */
export function preferAccountKind(kind: Kind) {
  preferred = kind;
}

/** Add a Google, Outlook or IMAP account. */
export function AddAccount() {
  const t = useT();
  const setDialog = useStore((s) => s.setDialog);
  const refresh = useStore((s) => s.refresh);
  // Browser sign-in needs a client ID: built into official packages, or the user's own from Settings.
  const [providers, setProviders] = useState<Provider[]>([]);
  useEffect(() => {
    void backend.signInProviders().then(setProviders, () => {});
  }, []);
  const hasGoogleClient = providers.includes("google");
  const hasMicrosoftClient = providers.includes("microsoft");
  const [kind, setKind] = useState<Kind>(() => {
    const start = preferred ?? remembered?.kind ?? "imap";
    preferred = null;
    return start;
  });
  const [address, setAddress] = useState(remembered?.address ?? "");
  const [name, setName] = useState(remembered?.name ?? "");
  const [password, setPassword] = useState(remembered?.password ?? "");
  // The IMAP, Proton Mail and Lark Mail tabs each keep their own servers, so visiting one never changes the other.
  const [mail, setMail] = useState<Servers>(() => remembered?.mail ?? { incoming: guessedServer("imap", ""), outgoing: guessedServer("smtp", "") });
  const [bridge, setBridge] = useState<Servers>(() => remembered?.bridge ?? { incoming: bridgeServer("imap"), outgoing: bridgeServer("smtp") });
  const [larkTenant, setLarkTenantState] = useState<LarkTenant>(() => remembered?.larkTenant ?? "larksuite");
  const [lark, setLark] = useState<Servers>(() => remembered?.lark ?? { incoming: larkServer(remembered?.larkTenant ?? "larksuite", "imap"), outgoing: larkServer(remembered?.larkTenant ?? "larksuite", "smtp") });
  const { incoming, outgoing } = kind === "proton" ? bridge : kind === "lark" ? lark : mail;
  const setServers = kind === "proton" ? setBridge : kind === "lark" ? setLark : setMail;
  const setIncoming = (incoming: Server) => setServers((s) => ({ ...s, incoming }));
  const setOutgoing = (outgoing: Server) => setServers((s) => ({ ...s, outgoing }));
  remembered = { kind, address, name, password, mail, bridge, lark, larkTenant };
  // Gmail has two ways in. An app password works for everyone; Google sign-in needs the user's own client ID.
  const [googleWay, setGoogleWay] = useState<"password" | "oauth">("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Outlook has one way in: Microsoft accepts no password for mail.
  const oauth = kind === "microsoft" || (kind === "google" && googleWay === "oauth");
  // Gmail and Outlook have their own instructions in place of the password and server fields.
  const guided = kind === "google" || kind === "microsoft";

  const close = () => setDialog(null);

  function changeKind(next: Kind) {
    setKind(next);
    setError("");
  }

  function changeLarkTenant(next: LarkTenant) {
    setLarkTenantState(next);
    setLark({ incoming: larkServer(next, "imap"), outgoing: larkServer(next, "smtp") });
  }

  function changeAddress(value: string) {
    setAddress(value);
    // Only the IMAP tab's servers follow the address; Bridge's are on this computer whatever the address is.
    const follow = (s: Server, protocol: "imap" | "smtp") => (s.edited ? s : { ...s, host: guessHost(value, protocol) });
    setMail((s) => ({ incoming: follow(s.incoming, "imap"), outgoing: follow(s.outgoing, "smtp") }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const user = address.trim();
    if (!user.includes("@")) return setError(t("account.errAddress"));
    if (kind === "google" && !oauth && !password.trim()) return setError(t("account.errAppPassword"));
    if (!guided) {
      if (!password) return setError(t("account.errPassword"));
      if (!incoming.host.trim()) return setError(t("account.errIncoming"));
      if (!validPort(incoming) || (outgoing.host.trim() && !validPort(outgoing))) return setError(t("account.errPort"));
    }
    setError("");
    setBusy(true);
    try {
      if (oauth) {
        await backend.oauthSignIn(kind === "microsoft" ? "microsoft" : "google", user, name.trim());
      } else if (kind === "google") {
        // Google shows app passwords in groups of four with spaces; the servers want them without.
        const gmail = (host: string, port: number): ServerSettings => ({ host, port, security: "tls", username: user });
        await backend.addAccount({
          address: user,
          displayName: name.trim(),
          password: password.replace(/\s+/g, ""),
          imap: gmail("imap.gmail.com", 993),
          smtp: gmail("smtp.gmail.com", 465),
        });
      } else {
        await backend.addAccount({
          address: user,
          displayName: name.trim(),
          password,
          imap: toSettings(incoming, user),
          smtp: outgoing.host.trim() ? toSettings(outgoing, user) : null,
        });
      }
      remembered = null;
      await refresh();
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const unencrypted = guided ? [] : [incoming, ...(outgoing.host.trim() ? [outgoing] : [])].filter((s) => s.security === "none");
  // Unencrypted is refused for anything but this computer; there, nothing crosses a network.
  const insecure = unencrypted.some((s) => !isOnThisComputer(s.host));
  const local = unencrypted.length > 0 && !insecure;
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form
        onSubmit={(e) => void submit(e)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-account-title"
        className="max-h-full w-[460px] max-w-full overflow-y-auto rounded-[14px] border border-edge bg-card p-5 shadow-xl"
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        <div className="mb-3 flex items-center">
          <h2 id="add-account-title" className="text-lg font-semibold">
            {t("accounts.add")}
          </h2>
          <IconButton label={t("common.close")} className="ml-auto" onClick={close}>
            <IconX size={20} />
          </IconButton>
        </div>

        <div className="mb-3 flex gap-2" role="radiogroup" aria-label={t("account.typeLabel")}>
          <Chip on={kind === "google"} onClick={() => changeKind("google")}>
            Google
          </Chip>
          <Chip on={kind === "microsoft"} onClick={() => changeKind("microsoft")}>
            Outlook
          </Chip>
          <Chip on={kind === "proton"} onClick={() => changeKind("proton")}>
            Proton Mail
          </Chip>
          <Chip on={kind === "lark"} onClick={() => changeKind("lark")}>
            Lark Mail
          </Chip>
          <Chip on={kind === "imap"} onClick={() => changeKind("imap")}>
            IMAP
          </Chip>
        </div>

        <label className={fieldCaption} htmlFor="aa-address">
          {t("account.emailAddress")}
        </label>
        <input id="aa-address" type="email" autoFocus autoComplete="off" value={address} placeholder="name@company.com" className={fieldBox} onChange={(e) => changeAddress(e.target.value)} />

        <div className={`mt-3 grid gap-3 ${guided ? "" : "grid-cols-2"}`}>
          {/* Gmail's password field sits below its instructions instead. Outlook has none. */}
          <div>
            <label className={fieldCaption} htmlFor="aa-name">
              {t("account.yourName")} <span className="text-ink3">{t("common.optional")}</span>
            </label>
            <input id="aa-name" value={name} onChange={(e) => setName(e.target.value)} className={fieldBox} autoComplete="off" />
          </div>
          {!guided && (
            <div>
              <label className={fieldCaption} htmlFor="aa-password">
                {kind === "lark" ? t("account.larkPassword") : t("account.password")}
              </label>
              <input id="aa-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldBox} autoComplete="off" />
            </div>
          )}
        </div>

        {kind === "google" && !oauth && (
          <>
            <div className="mt-3 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-ink2">
              <div className="mb-1.5 text-ink">{t("account.gmailAppPasswordTitle")}</div>
              <ol className="list-decimal space-y-1 pl-5">
                <li>{t("account.gmailStep1")}</li>
                <li>
                  {t("account.gmailStep2")}{" "}
                  <button type="button" className="text-brand underline" onClick={() => void backend.openLink("https://myaccount.google.com/apppasswords")}>
                    {t("account.openAppPasswords")}
                  </button>
                </li>
                <li>{t("account.gmailStep3")}</li>
              </ol>
            </div>
            <label className={`${fieldCaption} mt-3`} htmlFor="aa-app-password">
              {t("account.appPassword")}
            </label>
            <input id="aa-app-password" type="password" value={password} placeholder="abcd efgh ijkl mnop" onChange={(e) => setPassword(e.target.value)} className={fieldBox} autoComplete="off" />
            <p className="mt-2 text-xs text-ink3">
              {t("account.storedNote")}{" "}
              <button type="button" className="underline hover:text-ink" onClick={() => (setGoogleWay("oauth"), setError(""))}>
                {t("account.advancedOauth")}
              </button>
            </p>
          </>
        )}
        {kind === "microsoft" && (
          <p className="mt-3 text-[13px] text-ink2">
            Your browser opens so you can sign in with Microsoft. VN Mail never sees your password. For Outlook.com, Hotmail, Live and Microsoft 365 addresses.
            {!hasMicrosoftClient && (
              <>
                {" "}
                This copy of VN Mail needs a Microsoft client ID, entered first in{" "}
                <button type="button" className="text-brand underline" onClick={() => setDialog("settings", "accounts")}>
                  {t("common.settings")}
                </button>
                .
              </>
            )}
          </p>
        )}
        {kind === "google" && oauth && (
          <p className="mt-3 text-[13px] text-ink2">
            {t("account.oauthIntro")}
            {hasGoogleClient ? "." : t("account.oauthEnteredFirst")}
            {!hasGoogleClient && (
              <button type="button" className="text-brand underline" onClick={() => setDialog("settings", "accounts")}>
                {t("common.settings")}
              </button>
            )}
            {!hasGoogleClient && "."}{" "}
            <button type="button" className="text-brand underline" onClick={() => (setGoogleWay("password"), setError(""))}>
              {t("account.useAppPassword")}
            </button>
          </p>
        )}
        {kind === "imap" && isProtonAddress(address) && (
          <p className="mt-2 text-xs text-ink2">
            Proton Mail is reached through Proton Mail Bridge.{" "}
            <button type="button" className="text-brand underline" onClick={() => changeKind("proton")}>
              Set it up with Bridge
            </button>
          </p>
        )}
        {kind === "imap" && isMicrosoftAddress(address) && (
          <p className="mt-2 text-xs text-ink2">
            Microsoft accepts no password here, only its own sign-in.{" "}
            <button type="button" className="text-brand underline" onClick={() => changeKind("microsoft")}>
              Sign in with Microsoft
            </button>
          </p>
        )}
        {kind === "imap" && isLarkAddress(address) && (
          <p className="mt-2 text-xs text-ink2">
            {t("account.larkHint")}{" "}
            <button type="button" className="text-brand underline" onClick={() => changeKind("lark")}>
              {t("account.larkHintAction")}
            </button>
          </p>
        )}
        {kind === "proton" && (
          <div className="mt-3 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-ink2">
            <div className="mb-1.5 text-ink">Proton Mail needs Proton Mail Bridge</div>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Install Bridge, start it and sign in to your Proton account.{" "}
                <button type="button" className="text-brand underline" onClick={() => void backend.openLink("https://proton.me/mail/bridge")}>
                  Get Proton Mail Bridge
                </button>
              </li>
              <li>Copy the password Bridge shows for this address. Your Proton password does not work here.</li>
              <li>The servers below are Bridge's defaults. If you changed the ports in Bridge, change them here too.</li>
            </ol>
          </div>
        )}
        {kind === "lark" && (
          <div className="mt-3 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-ink2">
            <div className="mb-1.5 text-ink">{t("account.larkTitle")}</div>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("account.larkStep1")}</li>
              <li>{t("account.larkStep2")}</li>
              <li>{t("account.larkStep3")}</li>
            </ol>
            <button type="button" className="mt-2 text-brand underline" onClick={() => void backend.openLink("https://www.larksuite.com/hc/en-US/articles/378111206512-log-in-to-lark-mail-through-a-third-party-email-client")}>
              {t("account.larkHelpLink")}
            </button>
            <div className="mt-3">
              <label className={fieldCaption} htmlFor="aa-lark-tenant">
                {t("account.larkTenant")}
              </label>
              <select id="aa-lark-tenant" value={larkTenant} className={fieldBox} onChange={(e) => changeLarkTenant(e.target.value as LarkTenant)}>
                <option value="larksuite">{t("account.larkTenantGlobal")}</option>
                <option value="feishu">{t("account.larkTenantFeishu")}</option>
              </select>
            </div>
          </div>
        )}
        {!guided && (
          <>
            <ServerRow id="aa-in" title={t("account.incomingServer")} protocol="imap" value={incoming} onChange={setIncoming} />
            <ServerRow id="aa-out" title={t("account.outgoingServer")} optional protocol="smtp" value={outgoing} onChange={setOutgoing} />
            {insecure && <p className="mt-2 text-xs text-danger">{t("account.insecureWarning")}</p>}
            {local && <p className="mt-2 text-xs text-ink3">Not encrypted, but the connection stays on this computer.</p>}
            <p className="mt-3 text-xs text-ink3">
              {t("account.passwordStored")}
            </p>
          </>
        )}

        {error && (
          <p className="selectable mt-3 rounded-[10px] bg-canvas px-3 py-2 text-[13px] text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={close}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit">
            {busy ? (oauth ? t("account.waitingBrowser") : t("account.checking")) : kind === "microsoft" ? "Sign in with Microsoft" : oauth ? t("account.signInGoogle") : t("accounts.add")}
          </Button>
        </div>
      </form>
    </div>
  );
}
