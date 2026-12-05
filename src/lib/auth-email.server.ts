import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { customerGreeting } from "./customer-greeting";
import { customerWelcomeMessage } from "./customer-welcome.server";
import { escapeEmailHtml as escapeHtml } from "./email-html.server";
import {
  emailSiteOrigin,
  gmailSenderConfig,
  type EmailAudience,
  type GmailMessage,
} from "./gmail-sender.server";
import { writerAccountMessage } from "./writer-account-email.server";
import {
  getWriterGmailConnection,
  writerMailOrigin,
} from "./writer-gmail.server";
import { writerRegistrationPortal } from "./writers";
import { defaultWriterOrigin } from "./writer-origin.server";

const linkTemplates = {
  invite: [
    "Your SpeedyEssays invitation",
    "Accept your invitation and set your password.",
    "Accept invitation",
  ],
  magiclink: [
    "Sign in to SpeedyEssays",
    "Use this link to sign in to your account.",
    "Sign in to SpeedyEssays",
  ],
  email: [
    "Sign in to SpeedyEssays",
    "Use this link to sign in to your account.",
    "Sign in to SpeedyEssays",
  ],
  recovery: [
    "Reset your SpeedyEssays password",
    "Use this link to choose a new password.",
    "Reset password",
  ],
  email_change: [
    "Confirm your SpeedyEssays email change",
    "Confirm this address to continue changing the email on your account.",
    "Confirm email change",
  ],
} as const;

const noticeTemplates = {
  password_changed_notification: "Your account password was changed.",
  email_changed_notification: "The email address on your account was changed.",
  phone_changed_notification: "The phone number on your account was changed.",
  identity_linked_notification: "A sign-in method was linked to your account.",
  identity_unlinked_notification:
    "A sign-in method was removed from your account.",
  mfa_factor_enrolled_notification:
    "A verification method was added to your account.",
  mfa_factor_unenrolled_notification:
    "A verification method was removed from your account.",
} as const;

const address = z.email().max(320);
const eventSchema = z.object({
  user: z.object({
    id: z.uuid().optional(),
    email: address,
    invited_at: z.string().nullable().optional().catch(undefined),
    new_email: z.string().optional(),
    app_metadata: z
      .object({
        roles: z.array(z.string()).optional(),
        provider: z.string().optional(),
      })
      .optional()
      .catch(undefined),
    user_metadata: z
      .object({
        full_name: z.string().optional(),
        registration_portal: z.string().optional().catch(undefined),
      })
      .optional()
      .catch(undefined),
  }),
  email_data: z.object({
    email_action_type: z.string(),
    token: z.string().optional(),
    token_hash: z.string().optional(),
    token_hash_new: z.string().optional(),
    old_email: z.string().optional(),
    redirect_to: z.string().optional().catch(undefined),
  }),
});

function accountMessage(
  id: string,
  to: string,
  subject: string,
  body: string,
  action?: { label: string; href: string },
): GmailMessage {
  const unrequested = "If you did not request this email, you can ignore it.";
  const text = [
    customerGreeting,
    body,
    action && `${action.label}: ${action.href}`,
    action && unrequested,
    "SpeedyEssays",
  ]
    .filter(Boolean)
    .join("\n\n");
  const link = action ? escapeHtml(action.href) : "";
  const button = action
    ? `<p style="margin:26px 0"><a href="${link}" style="display:inline-block;padding:13px 20px;border-radius:6px;background:#192a50;color:#fff;font-size:15px;font-weight:bold;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="margin:0 0 6px;color:#475569;font-size:13px">If the button doesn’t open, copy this link into your browser.</p>
<p style="margin:0 0 22px;line-height:1.5;font-size:13px;word-break:break-all"><a href="${link}" style="color:#192a50">${link}</a></p>
<p style="margin:0;color:#475569;line-height:1.5;font-size:13px">${unrequested}</p>`
    : "";
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f7f5ef;font-family:Arial,Helvetica,sans-serif;color:#192a50">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#fff;border:1px solid #dedad2">
<tr><td style="padding:20px 24px;background:#192a50;color:#fff;border-bottom:4px solid #bc9559;font-size:20px;font-weight:bold">SpeedyEssays</td></tr>
<tr><td style="padding:28px 24px">
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25">${escapeHtml(subject)}</h1>
<p style="margin:0 0 12px;font-size:15px">${customerGreeting}</p>
<p style="margin:0;line-height:1.6;font-size:15px">${escapeHtml(body)}</p>
${button}
</td></tr></table></td></tr></table></body></html>`;
  return { id: `auth:${id}`, to, subject, text, html, sender: "speedyessays" };
}

function accountEmailLink(type: string, token: string, origin: string) {
  if (!/^(?:pkce_)?[a-f0-9]{32,128}$/i.test(token))
    throw new Error("Invalid email token.");
  const link = new URL("/account", origin);
  link.hash = new URLSearchParams({ token_hash: token, type }).toString();
  return link.href;
}

function linkMessage(
  type: keyof typeof linkTemplates,
  id: string,
  to: string,
  token: string,
  origin: string,
) {
  const [subject, instruction, label] = linkTemplates[type];
  return accountMessage(id, to, subject, instruction, {
    href: accountEmailLink(type, token, origin),
    label,
  });
}

type AuthEmailEvent = z.infer<typeof eventSchema>;

async function emailAudience(
  { user, email_data: data }: AuthEmailEvent,
  writerOrigin: string,
): Promise<EmailAudience | null> {
  const roles = user.app_metadata?.roles ?? [];
  if (roles.includes("writer"))
    return roles.includes("admin") ? null : "writerswave";

  const writerRegistration =
    user.user_metadata?.registration_portal === writerRegistrationPortal;
  const redirect =
    data.redirect_to && URL.canParse(data.redirect_to)
      ? new URL(data.redirect_to)
      : null;
  const onWriterPortal =
    redirect?.pathname === "/account" &&
    (redirect.origin === writerOrigin ||
      redirect.origin === defaultWriterOrigin);
  const writerSignup =
    writerRegistration &&
    (user.app_metadata?.provider ?? "email") === "email" &&
    (data.email_action_type === "signup" || data.email_action_type === "invite");

  let audience: EmailAudience | null | undefined = roles.length
    ? "speedyessays"
    : undefined;

  if (audience === undefined && user.id) {
    const {
      rows: [account],
    } = await getDb().execute<{ audience: EmailAudience | null }>(sql`
      select case
        when raw_app_meta_data->'roles' ? 'writer'
          and raw_app_meta_data->'roles' ? 'admin' then null
        when raw_app_meta_data->'roles' ? 'writer' then 'writerswave'
        else 'speedyessays'
      end as audience
      from auth.users where id = ${user.id}::uuid and deleted_at is null
    `);
    audience = account?.audience;
  }

  if (audience === "speedyessays" && (writerSignup || onWriterPortal))
    return null;
  if (audience !== undefined) return audience;

  // The email hook can run before the registration transaction commits. Use the
  // same request marker as the writer registration trigger for that new account.
  if (writerSignup) return "writerswave";
  return writerRegistration || onWriterPortal ? null : "speedyessays";
}

function createWriterMessages(
  { user, email_data: data }: AuthEmailEvent,
  id: string,
  origin: string,
) {
  const type =
    data.email_action_type === "signup" && user.invited_at
      ? "invite"
      : data.email_action_type;
  const create = (
    subject: string,
    description: string,
    action?: { label: string; hash: string },
    nextSteps?: string,
    to = user.email,
    suffix = "",
  ) =>
    writerAccountMessage({
      id: id + suffix,
      to,
      name: user.user_metadata?.full_name,
      subject,
      description,
      nextSteps,
      action: action && {
        label: action.label,
        href: accountEmailLink(type, action.hash, origin),
      },
    });
  const hash = data.token_hash ?? "";
  if (type === "signup")
    return [
      create(
        "Welcome to WritersWave",
        "Confirm your email address to finish creating your writer account.",
        { label: "Confirm email address", hash },
        "After confirming, complete the timed quiz and writing sample. The editorial team will review your application and email you when your account is approved.",
      ),
    ];
  if (type === "email_change") {
    const subject = "Confirm your WritersWave email change";
    const description =
      "Confirm this address to update the email on your writer account.";
    const label = "Confirm email change";
    const messages = [
      create(
        subject,
        description,
        { label, hash },
        undefined,
        address.parse(user.new_email),
        ":new",
      ),
    ];
    if (data.token_hash_new)
      messages.push(
        create(
          subject,
          description,
          { label, hash: data.token_hash_new },
          undefined,
          user.email,
          ":current",
        ),
      );
    return messages;
  }
  if (type === "recovery")
    return [
      create(
        "Reset your WritersWave password",
        "Use this link to choose a new password for your writer account.",
        { label: "Reset password", hash },
      ),
    ];
  if (type === "invite")
    return [
      create(
        "Your WritersWave invitation",
        "You’re invited to create your WritersWave writer account. Set your password to get started.",
        { label: "Set your password", hash },
        "Upload a valid ID, your degree or diploma, and three writing samples. Our Editorial Team will review the documents and email you with a decision.",
      ),
    ];
  if (type === "magiclink" || type === "email")
    return [
      create(
        "Sign in to WritersWave",
        "Use this link to sign in to your writer account.",
        { label: "Sign in", hash },
      ),
    ];
  if (type === "reauthentication" && /^\d{4,12}$/.test(data.token ?? ""))
    return [
      create(
        "Your WritersWave verification code",
        "Your verification code is " + data.token + ". Keep this code private.",
      ),
    ];
  if (Object.hasOwn(noticeTemplates, type)) {
    const to =
      type === "email_changed_notification"
        ? (address.safeParse(data.old_email).data ?? user.email)
        : user.email;
    return [
      create(
        "WritersWave account security update",
        noticeTemplates[type as keyof typeof noticeTemplates] +
          " If you did not make this change, contact the WritersWave team.",
        undefined,
        undefined,
        to,
      ),
    ];
  }
  throw new Error("Unsupported writer account email.");
}

function createMessages(
  { user, email_data: data }: AuthEmailEvent,
  id: string,
  origin: string,
) {
  const type = data.email_action_type;
  if (type === "signup") {
    return [
      customerWelcomeMessage(
        {
          id: `auth:${id}`,
          to: user.email,
          name: user.user_metadata?.full_name,
          confirmationLink: accountEmailLink(
            type,
            data.token_hash ?? "",
            origin,
          ),
        },
        origin,
      ),
    ];
  }
  if (type === "email_change") {
    const nextAddress = address.parse(user.new_email);
    const messages = [
      linkMessage(
        type,
        `${id}:new`,
        nextAddress,
        data.token_hash ?? "",
        origin,
      ),
    ];
    if (data.token_hash_new) {
      messages.push(
        linkMessage(
          type,
          `${id}:current`,
          user.email,
          data.token_hash_new,
          origin,
        ),
      );
    }
    return messages;
  }
  if (Object.hasOwn(linkTemplates, type)) {
    return [
      linkMessage(
        type as keyof typeof linkTemplates,
        id,
        user.email,
        data.token_hash ?? "",
        origin,
      ),
    ];
  }
  if (type === "reauthentication" && /^\d{4,12}$/.test(data.token ?? "")) {
    return [
      accountMessage(
        id,
        user.email,
        "Your SpeedyEssays verification code",
        `Your verification code is ${data.token}. Keep this code private.`,
      ),
    ];
  }
  if (Object.hasOwn(noticeTemplates, type)) {
    const recipient =
      type === "email_changed_notification"
        ? (address.safeParse(data.old_email).data ?? user.email)
        : user.email;
    return [
      accountMessage(
        id,
        recipient,
        "SpeedyEssays account security update",
        `${noticeTemplates[type as keyof typeof noticeTemplates]} If you did not make this change, contact SpeedyEssays support.`,
      ),
    ];
  }
  throw new Error("Unsupported account email.");
}

type EnqueueEmail = (id: string, messages: GmailMessage[]) => Promise<void>;

async function readHookBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let total = 0;
  let body = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      total += value.byteLength;
      if (total > 48 * 1024) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function verifySignature(
  secret: string,
  signature: string,
  signed: string,
) {
  const secretMatch = /^(?:v1,)?whsec_([A-Za-z0-9+/]+={0,2})$/.exec(secret);
  if (!secretMatch) return false;
  try {
    const bytes = Uint8Array.from(atob(secretMatch[1]), (c) => c.charCodeAt(0));
    if (bytes.byteLength < 16) return false;
    const key = await crypto.subtle.importKey(
      "raw",
      bytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const payload = new TextEncoder().encode(signed);
    for (const entry of signature.split(/\s+/)) {
      const match = /^v1,([A-Za-z0-9+/]{43}=)$/.exec(entry);
      if (!match) continue;
      const supplied = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0));
      if (await crypto.subtle.verify("HMAC", key, supplied, payload))
        return true;
    }
    return false;
  } catch {
    return false;
  }
}

function hookError(status: number, message: string) {
  return Response.json({ error: { http_code: status, message } }, { status });
}

export async function receiveAuthEmail(
  request: Request,
  enqueue?: EnqueueEmail,
) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const origin = emailSiteOrigin();
  const secret = process.env.SUPABASE_EMAIL_HOOK_SECRET?.trim();
  if (!secret || !enqueue) {
    return hookError(503, "Account email is not configured.");
  }
  const id = request.headers.get("webhook-id") ?? "";
  const timestamp = request.headers.get("webhook-timestamp") ?? "";
  const signature = request.headers.get("webhook-signature") ?? "";
  if (
    !/^[A-Za-z0-9_-]{1,90}$/.test(id) ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !signature ||
    signature.length > 512
  ) {
    return hookError(401, "Invalid account email signature.");
  }
  const body = await readHookBody(request).catch(() => null);
  if (body === null) return hookError(400, "Invalid account email request.");
  if (
    !(await verifySignature(secret, signature, `${id}.${timestamp}.${body}`))
  ) {
    return hookError(401, "Invalid account email signature.");
  }
  let event: AuthEmailEvent;
  try {
    event = eventSchema.parse(JSON.parse(body));
  } catch {
    return hookError(400, "Invalid account email request.");
  }
  const writerOrigin = writerMailOrigin();
  let audience: EmailAudience | null;
  try {
    audience = await emailAudience(event, writerOrigin);
  } catch {
    return hookError(503, "Account email is temporarily unavailable.");
  }
  if (!audience)
    return hookError(
      400,
      "Account email could not be verified for this portal.",
    );

  let emails: GmailMessage[];
  try {
    if (audience === "writerswave") {
      const { config } = await getWriterGmailConnection();
      if (!config)
        return hookError(503, "WritersWave email is temporarily unavailable.");
      emails = createWriterMessages(event, id, writerOrigin);
    } else {
      if (
        !origin ||
        origin === writerOrigin ||
        origin === defaultWriterOrigin ||
        !gmailSenderConfig()
      )
        return hookError(503, "Account email is not configured.");
      emails = createMessages(event, id, origin);
    }
  } catch {
    return hookError(400, "Invalid account email request.");
  }
  try {
    await enqueue(id, emails);
    return Response.json({});
  } catch {
    return hookError(
      503,
      "Account email could not be queued. Try again shortly.",
    );
  }
}
