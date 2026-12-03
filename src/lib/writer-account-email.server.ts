import { escapeEmailHtml } from "./email-html.server";
import type { GmailMessage } from "./gmail-sender.server";

export function writerAccountMessage({
  id,
  to,
  name,
  subject,
  description,
  action,
  nextSteps,
  dedicated,
  securityEmail = true,
}: {
  id: string;
  to: string;
  name?: string;
  subject: string;
  description: string;
  action?: { label: string; href: string };
  nextSteps?: string;
  dedicated: boolean;
  securityEmail?: boolean;
}): GmailMessage {
  const firstName = name?.trim().split(/\s+/, 1)[0]?.slice(0, 40);
  const greeting = firstName ? "Hi " + firstName + "," : "Hi there,";
  const footer =
    action && securityEmail
      ? "You can ignore this email if you didn’t request it."
      : "";
  const href = action ? escapeEmailHtml(action.href) : "";
  const label = action ? escapeEmailHtml(action.label) : "";
  const text = [
    greeting,
    description,
    action && action.label + "\n" + action.href,
    nextSteps,
    footer,
    "The WritersWave team",
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f3f1f9;color:#17233a;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e4e0ed;border-radius:14px;overflow:hidden">
<tr><td style="padding:22px 28px;background:#151f35;border-bottom:4px solid #8c78e3;color:#fff;font-size:22px;font-weight:bold">Writers<span style="color:#c9baff">Wave</span></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">
<h1 style="font-family:Georgia,serif;font-size:28px;line-height:1.2;margin:0 0 18px">${escapeEmailHtml(subject)}</h1>
<p style="margin:0 0 10px">${escapeEmailHtml(greeting)}</p>
<p style="margin:0 0 22px">${escapeEmailHtml(description)}</p>
${action ? `<p style="margin:0 0 24px"><a href="${href}" style="display:inline-block;padding:12px 20px;background:#493aa9;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">${label}</a></p>` : ""}
${nextSteps ? `<p style="margin:0 0 20px;padding:14px 16px;border-left:3px solid #8c78e3;background:#f5f2ff;font-size:14px"><strong>What happens next</strong><br>${escapeEmailHtml(nextSteps)}</p>` : ""}
${action ? `<p style="margin:0 0 8px;color:#55647b;font-size:13px">If the button doesn’t open, copy this link into your browser.</p><p style="margin:0 0 12px;font-size:13px;word-break:break-all"><a style="color:#493aa9" href="${href}">${href}</a></p><p style="margin:0 0 16px;color:#55647b;font-size:13px">${footer}</p>` : ""}
<p style="margin:0">The WritersWave team</p></td></tr></table></td></tr></table>
</body></html>`;
  return {
    id: "auth:" + id,
    to,
    subject,
    text,
    html,
    ...(dedicated && { sender: "writerswave" }),
  };
}

export function writerApprovalMessage(
  writer: { id: string; email: string; name: string },
  origin: string,
) {
  return writerAccountMessage({
    id: "writer-approved:" + writer.id,
    to: writer.email,
    name: writer.name,
    subject: "Your WritersWave application is approved",
    description:
      "Congratulations and welcome to WritersWave! Our editorial team reviewed your application and approved your writer account.",
    action: {
      label: "Sign in to WritersWave",
      href: new URL("/account", origin).href,
    },
    nextSteps:
      "Sign in with the email and password you used to apply. You can now browse Available orders, apply for assignments, and contact Writer Support from your workspace.",
    dedicated: true,
    securityEmail: false,
  });
}
