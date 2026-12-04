import { escapeEmailHtml } from "./email-html.server";
import type { GmailMessage } from "./gmail-sender.server";

export function customerWelcomeMessage(
  {
    id,
    to,
    name,
    confirmationLink,
  }: Pick<GmailMessage, "id" | "to"> & {
    name?: string | null;
    confirmationLink?: string;
  },
  origin: string,
): GmailMessage {
  const firstName = name?.trim().split(/\s+/, 1)[0]?.slice(0, 40);
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  const title = "Welcome to SpeedyEssays";
  const subject = confirmationLink ? `${title} — confirm your email` : title;
  const introduction = confirmationLink
    ? "Thanks for joining SpeedyEssays. Confirm your email address to finish setting up your account."
    : "Your account is ready. You can place an order, share instructions and files, and follow its progress from your Customer Portal.";
  const actionLabel = confirmationLink
    ? "Confirm email address"
    : "Open your Customer Portal";
  const actionLink = confirmationLink ?? new URL("/dashboard", origin).href;
  const escapedLink = escapeEmailHtml(actionLink);
  const orderTip = confirmationLink
    ? "After confirming your email, open your Customer Portal to place orders, track deadlines, and find your messages and files."
    : "Use My orders to see deadlines, messages and files. Open your order when the delivery is ready to review it.";
  const help = new URL("/dashboard?tab=chat", origin).href;
  const unrequested =
    "If you did not create a SpeedyEssays account, you can ignore this email.";
  const text = [
    greeting,
    introduction,
    `${actionLabel}: ${actionLink}`,
    orderTip,
    confirmationLink
      ? unrequested
      : `Need a hand getting started? Chat with support: ${help}`,
    "The SpeedyEssays team",
  ].join("\n\n");
  const footer = confirmationLink
    ? `<p style="margin:22px 0 4px;color:#475569;font-size:13px">If the button doesn’t open, copy this link into your browser.</p>
<p style="margin:0;font-size:13px;word-break:break-all"><a href="${escapedLink}" style="color:#192a50">${escapedLink}</a></p>
<p style="margin:12px 0 0;color:#475569;font-size:13px">${unrequested}</p>`
    : `<p style="margin:22px 0 0">Need a hand getting started? <a href="${escapeEmailHtml(help)}" style="color:#192a50;font-weight:bold">Chat with support</a>.</p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f7f5ef;color:#192a50;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#fff;border:1px solid #dedad2;border-radius:12px;overflow:hidden">
<tr><td style="background:#192a50;color:#fff;border-bottom:4px solid #bc9559;padding:24px 28px;font-size:20px;font-weight:bold">SpeedyEssays</td></tr>
<tr><td style="padding:32px 28px;font-size:15px;line-height:1.65">
<h1 style="font-family:Georgia,serif;font-size:29px;line-height:1.2;margin:0 0 18px">${title}</h1>
<p style="margin:0 0 10px">${escapeEmailHtml(greeting)}</p>
<p style="margin:0 0 24px">${introduction}</p>
<p style="margin:0 0 27px"><a href="${escapedLink}" style="display:inline-block;background:#192a50;color:#fff;border-radius:6px;padding:12px 20px;font-weight:bold;text-decoration:none">${actionLabel}</a></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5ef;border-left:3px solid #bc9559;border-radius:4px"><tr><td style="padding:14px 16px;font-size:14px;line-height:1.55">
<strong>Find everything for your order in one place</strong><br>${orderTip}
</td></tr></table>
${footer}
<p style="margin:18px 0 0">The SpeedyEssays team</p>
</td></tr></table></td></tr></table></body></html>`;
  return { id, to, subject, text, html, sender: "speedyessays" };
}
