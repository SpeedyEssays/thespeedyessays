import type { WriterEmailDecision } from "./writer-decision-email";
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
  securityEmail = true,
}: {
  id: string;
  to: string;
  name?: string;
  subject: string;
  description: string;
  action?: { label: string; href: string };
  nextSteps?: string;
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
    sender: "writerswave",
  };
}

type DecisionRecipient = { id: string; email: string; name: string };

function writerDecisionMessage({
  writer,
  decision,
  subject,
  heading,
  description,
  nextHeading,
  nextSteps,
  action,
  footer = "You received this email because you applied to write with WritersWave.",
}: {
  writer: DecisionRecipient;
  decision: WriterEmailDecision;
  subject: string;
  heading: string;
  description: string;
  nextHeading: string;
  nextSteps: string;
  action?: { label: string; href: string };
  footer?: string;
}): GmailMessage {
  const identity =
    decision === "blocked"
      ? {
          label: "Account access blocked",
          background: "#fff0ee",
          color: "#842c26",
        }
      : decision === "declined"
        ? {
            label: "Application decision",
            background: "#f4eefb",
            color: "#493477",
          }
        : null;
  const name = writer.name.trim().split(/\s+/, 1)[0]?.slice(0, 40);
  const greeting = name ? "Hi " + name + "," : "Hello,";
  const href = action ? escapeEmailHtml(action.href) : "";
  const label = action ? escapeEmailHtml(action.label) : "";
  const text = [
    greeting,
    description,
    nextHeading + "\n" + nextSteps,
    action && action.label + "\n" + action.href,
    "WritersWave Editorial Team",
  ]
    .filter(Boolean)
    .join("\n\n");

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeEmailHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f1f8;color:#17223d;font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeEmailHtml(description)}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f1f8"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e0dcef;border-radius:16px">
<tr><td style="padding:23px 28px;background:#151d38;border-radius:15px 15px 0 0;color:#ffffff;font-size:23px;letter-spacing:-0.5px;font-weight:700">Writers<span style="color:#cec2ff">Wave</span></td></tr>
<tr><td style="height:4px;background:#8c78e3;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:30px 28px 28px">
${identity ? `<p style="display:inline-block;margin:0 0 12px;padding:4px 10px;border-radius:12px;background:${identity.background};color:${identity.color};font-size:13px;font-weight:700">${identity.label}</p>` : ""}
<h1 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:31px;line-height:1.15;letter-spacing:-0.4px;color:#151d38">${escapeEmailHtml(heading)}</h1>
<p style="margin:0 0 10px;font-size:16px;line-height:1.55">${escapeEmailHtml(greeting)}</p>
<p style="margin:0 0 22px;font-size:16px;line-height:1.6">${escapeEmailHtml(description)}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:15px 17px;border-left:4px solid #8c78e3;background:#f6f3ff;color:#302353">
<p style="margin:0 0 5px;font-size:14px;line-height:1.4;font-weight:700">${escapeEmailHtml(nextHeading)}</p>
<p style="margin:0;font-size:14px;line-height:1.55">${escapeEmailHtml(nextSteps)}</p>
</td></tr></table>
${
  action
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:23px"><tr><td bgcolor="#493aa9" style="border-radius:8px"><a href="${href}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#493aa9;color:#ffffff;font-size:15px;line-height:1.4;font-weight:700;text-decoration:none">${label}</a></td></tr></table>
<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#55647b;word-break:break-word">You can also open <a href="${href}" style="color:#493aa9">${href}</a>.</p>`
    : ""
}
<p style="margin:24px 0 0;font-size:14px;line-height:1.6;font-weight:700">WritersWave Editorial Team</p>
</td></tr>
<tr><td style="padding:15px 28px;border-top:1px solid #e9e5f2;border-radius:0 0 15px 15px;background:#faf9fe;color:#59637c;font-size:12px;line-height:1.5">${escapeEmailHtml(footer)}</td></tr>
</table></td></tr></table>
</body>
</html>`;

  // Keep existing Gmail deduplication for any approval queued by the old worker.
  return {
    id: "auth:writer-" + decision + ":" + writer.id,
    to: writer.email,
    subject,
    text,
    html,
    sender: "writerswave",
  };
}

export function writerApprovalMessage(
  writer: DecisionRecipient,
  origin: string,
) {
  return writerDecisionMessage({
    writer,
    decision: "approved",
    subject: "Your WritersWave application is approved",
    heading: "You’re approved. Welcome to WritersWave!",
    description:
      "Our editorial team has approved your writer application. Your account is ready, and we’re glad to have you on board.",
    nextHeading: "Getting started",
    nextSteps:
      "Sign in with the details you used to apply. Open Available orders, review the briefs and deadlines, and apply for assignments that suit your skills. Writer Support is available in your workspace.",
    action: {
      label: "Sign in to WritersWave",
      href: new URL("/account", origin).href,
    },
  });
}

export function writerDeclineMessage(writer: DecisionRecipient) {
  return writerDecisionMessage({
    writer,
    decision: "declined",
    subject: "Your WritersWave application decision",
    heading: "Thank you for applying",
    description:
      "Thank you for taking the time to apply to WritersWave. The Editorial Team reviewed your application and decided to decline it. We’re sorry we can’t offer you a place at this time. Individual review details are confidential.",
    nextHeading: "You’re welcome to apply again in one year",
    nextSteps:
      "Writing skills develop over time. Practising how to structure an argument, support it with clear examples, and revise your work can help you prepare a stronger sample. Reply to this email if you need help applying again after one year.",
  });
}

export function writerBlockMessage(writer: DecisionRecipient, reason: string) {
  return writerDecisionMessage({
    writer,
    decision: "blocked",
    subject: "Your WritersWave account has been blocked",
    heading: "Your account is blocked",
    description:
      "We have blocked access to your WritersWave account. " + reason,
    nextHeading: "Contacting Writer Support",
    nextSteps:
      "This decision is final. If you need help with an outstanding assignment or have a question about this notice, reply to this email and ask Writer Support to open a ticket. We wish you all the best in your future endeavors.",
    footer: "You received this notice about your WritersWave writer account.",
  });
}
