const EMAIL_SECRET_PROPERTY = "SPEEDYESSAYS_EMAIL_SECRET";
const EMAIL_SENDER_NAME = "SpeedyEssays";
const CUSTOMER_MAILBOX = "info.speedypaper@gmail.com";
const SENT_PREFIX = "sent.";
const REQUEST_WINDOW_SECONDS = 300;
const SENT_RETENTION_MS = 24 * 60 * 60 * 1000;

// Run once as the owner. This asks Google for permission to send email.
function setUpEmailSender() {
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const properties = PropertiesService.getScriptProperties();
    if (!properties.getProperty(EMAIL_SECRET_PROPERTY)) {
      const secret = (Utilities.getUuid() + Utilities.getUuid()).replace(
        /-/g,
        "",
      );
      properties.setProperty(EMAIL_SECRET_PROPERTY, secret);
    }
    console.log(
      "Sender ready. Remaining Gmail recipients today: " +
        MailApp.getRemainingDailyQuota(),
    );
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  const raw = event && event.postData && event.postData.contents;
  if (!raw || raw.length > 64000) return emailResponse_("invalid");

  try {
    const envelope = JSON.parse(raw);
    if (
      !envelope ||
      typeof envelope.payload !== "string" ||
      !Number.isSafeInteger(envelope.timestamp) ||
      Math.abs(Date.now() / 1000 - envelope.timestamp) >
        REQUEST_WINDOW_SECONDS ||
      typeof envelope.signature !== "string" ||
      envelope.signature.length !== 44
    ) {
      return emailResponse_("access-denied");
    }

    const properties = PropertiesService.getScriptProperties();
    const secret = properties.getProperty(EMAIL_SECRET_PROPERTY);
    if (!secret) return emailResponse_("access-denied");
    const signature = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(
        envelope.timestamp + "." + envelope.payload,
        secret,
        Utilities.Charset.UTF_8,
      ),
    );
    if (!equalSignatures_(signature, envelope.signature)) {
      return emailResponse_("access-denied");
    }

    const request = JSON.parse(envelope.payload);
    if (request && request.action === "check") {
      return emailResponse_(
        MailApp.getRemainingDailyQuota() > 0 ? "ready" : "quota",
      );
    }
    if (request && /^inbox-(check|thread|reply)$/.test(request.action)) {
      return customerInbox_(request, properties);
    }
    if (!validMessage_(request)) return emailResponse_("invalid");
    const inbox = request.trackReplies ? customerInboxStatus_() : null;
    if (inbox === "access-denied") return emailResponse_(inbox);
    return deliverEmail_(request, properties, inbox === "ready" ? {} : null);
  } catch (_) {
    return emailResponse_("unavailable");
  }
}

function validMessage_(request) {
  return (
    request &&
    request.action === "send" &&
    typeof request.id === "string" &&
    /^[A-Za-z0-9:_-]{1,120}$/.test(request.id) &&
    validAddress_(request.to) &&
    typeof request.subject === "string" &&
    request.subject.length > 0 &&
    request.subject.length <= 240 &&
    !/[\r\n]/.test(request.subject) &&
    typeof request.text === "string" &&
    request.text.length > 0 &&
    request.text.length <= 16000 &&
    (request.html === undefined ||
      (typeof request.html === "string" && request.html.length <= 24000))
  );
}

function validAddress_(value) {
  return (
    typeof value === "string" &&
    value.length <= 320 &&
    /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value)
  );
}

function sentReceipt_(value) {
  if (!value) return null;
  const at = Number(value);
  if (Number.isFinite(at)) return { at };
  try {
    return JSON.parse(value);
  } catch (_) {
    return null;
  }
}

function deliverEmail_(request, properties, tracked) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) return emailResponse_("busy");
  try {
    const key = SENT_PREFIX + request.id;
    const now = Date.now();
    const cutoff = now - SENT_RETENTION_MS;
    const saved = properties.getProperties();
    const receipt = sentReceipt_(saved[key]);
    if (receipt && receipt.at > cutoff)
      return emailResponse_("queued", { threadId: receipt.threadId });
    if (MailApp.getRemainingDailyQuota() < 1) return emailResponse_("quota");

    for (const name of Object.keys(saved)) {
      if (!name.startsWith(SENT_PREFIX)) continue;
      const previous = sentReceipt_(saved[name]);
      if (!previous || previous.at <= cutoff) properties.deleteProperty(name);
    }

    if (tracked) {
      const sent = sendTrackedEmail_(request, tracked);
      if (!sent || !sent.threadId) return emailResponse_("unavailable");
      properties.setProperty(
        key,
        JSON.stringify({ at: now, threadId: sent.threadId }),
      );
      return emailResponse_("queued", { threadId: sent.threadId });
    }
    const mail = {
      to: request.to,
      subject: request.subject,
      body: request.text,
      name: EMAIL_SENDER_NAME,
    };
    if (request.html) mail.htmlBody = request.html;
    MailApp.sendEmail(mail);
    properties.setProperty(key, String(now));
    return emailResponse_("queued");
  } finally {
    lock.releaseLock();
  }
}

// Run from the existing SpeedyEssays project after adding the Gmail service.
function checkCustomerInbox() {
  const status = customerInboxStatus_();
  console.log(
    status === "ready"
      ? "Customer email inbox ready."
      : "Customer email inbox: " + status,
  );
}

function customerInboxStatus_() {
  if (
    EMAIL_SENDER_NAME !== "SpeedyEssays" ||
    EMAIL_SECRET_PROPERTY !== "SPEEDYESSAYS_EMAIL_SECRET"
  )
    return "access-denied";
  if (typeof Gmail === "undefined") return "unavailable";
  try {
    return Gmail.Users.getProfile("me").emailAddress.toLowerCase() ===
      CUSTOMER_MAILBOX
      ? "ready"
      : "access-denied";
  } catch (_) {
    return "unavailable";
  }
}

function gmailHeader_(message, name) {
  const headers = (message.payload && message.payload.headers) || [];
  const field = headers.find(function (header) {
    return header.name.toLowerCase() === name;
  });
  return field ? field.value : "";
}

function headerAddress_(value) {
  const bracketed = /<([^<>]+)>\s*$/.exec(value);
  return (bracketed ? bracketed[1] : value).trim().toLowerCase();
}

function customerInbox_(request, properties) {
  const status = customerInboxStatus_();
  if (request.action === "inbox-check" || status !== "ready")
    return emailResponse_(status);
  if (
    !validAddress_(request.to) ||
    typeof request.threadId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(request.threadId)
  )
    return emailResponse_("invalid");
  const customer = request.to.toLowerCase();
  const thread = Gmail.Users.Threads.get("me", request.threadId, {
    format: "full",
  });
  const messages = (thread.messages || []).sort(
    (first, second) => Number(first.internalDate) - Number(second.internalDate),
  );
  const isCustomer = (message) =>
    headerAddress_(gmailHeader_(message, "from")) === customer;
  const isSupport = (message) =>
    headerAddress_(gmailHeader_(message, "from")) === CUSTOMER_MAILBOX &&
    headerAddress_(gmailHeader_(message, "to")) === customer;
  if (
    !messages.some(
      (message) =>
        isSupport(message) &&
        gmailHeader_(message, "x-speedyessays-order-email") === "1",
    )
  )
    return emailResponse_("invalid");

  if (request.action === "inbox-thread") {
    return emailResponse_("ready", {
      messages: messages
        .filter((message) => isCustomer(message) || isSupport(message))
        .slice(-30)
        .map((message) => ({
          id: message.id,
          from: isCustomer(message) ? "customer" : "support",
          at: new Date(Number(message.internalDate)).toISOString(),
          text: emailPlainText_(message),
        })),
    });
  }

  const latest = messages.slice().reverse().find(isCustomer);
  if (!latest) return emailResponse_("invalid");
  const parent = gmailHeader_(latest, "message-id").trim();
  if (!/^<[^\s<>]{1,240}>$/.test(parent)) return emailResponse_("invalid");
  const original = gmailHeader_(latest, "subject").trim();
  const subject = /^re:/i.test(original) ? original : "Re: " + original;
  const email = { ...request, action: "send", subject };
  if (!validMessage_(email)) return emailResponse_("invalid");
  const references = (
    gmailHeader_(latest, "references").match(/<[^\s<>]{1,240}>/g) || []
  )
    .filter((item) => item !== parent)
    .slice(-4)
    .concat(parent);
  return deliverEmail_(email, properties, {
    threadId: request.threadId,
    parent,
    references,
  });
}

function emailPlainText_(message) {
  const pending = message.payload ? [message.payload] : [];
  let plain = null;
  let html = null;
  for (let i = 0; pending.length && i < 50; i += 1) {
    const part = pending.shift();
    if (!part.filename && part.body && part.body.data) {
      if (part.mimeType === "text/plain") {
        plain = part.body.data;
        break;
      }
      if (!html && part.mimeType === "text/html") html = part.body.data;
    }
    if (part.parts) pending.push(...part.parts.slice(0, 50));
  }
  const encoded = plain || html;
  let text = message.snippet || "";
  if (encoded) {
    const bytes = Utilities.base64DecodeWebSafe(encoded.slice(0, 40000));
    text = Utilities.newBlob(bytes).getDataAsString("UTF-8");
    if (!plain)
      text = text
        .replace(/<(script|style|blockquote)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<br\b[^>]*>|<\/(?:p|div|li)>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(
          /&(?:amp|lt|gt|quot|nbsp|#39);/g,
          (value) =>
            ({
              "&amp;": "&",
              "&lt;": "<",
              "&gt;": ">",
              "&quot;": '"',
              "&nbsp;": " ",
              "&#39;": "'",
            })[value],
        );
  }
  return text
    .split(
      /\r?\nOn [\s\S]{0,450}?wrote:\s*\r?\n|\r?\n-+\s*Original Message\s*-+/i,
    )[0]
    .split(/\r?\n/)
    .filter((line) => !/^\s*>/.test(line))
    .join("\n")
    .trim()
    .slice(0, 6000);
}

function sendTrackedEmail_(request, tracked) {
  const key = Utilities.base64EncodeWebSafe(
    request.id,
    Utilities.Charset.UTF_8,
  ).replace(/=+$/, "");
  const messageId = key + "@support.speedyessays.workers.dev";
  const previous = Gmail.Users.Messages.list("me", {
    q: "in:sent rfc822msgid:" + messageId,
    maxResults: 1,
  }).messages;
  if (previous && previous.length) return previous[0];

  const boundary = "speedyessays_" + Utilities.getUuid();
  const encode = (value) =>
    Utilities.base64Encode(value, Utilities.Charset.UTF_8);
  const lines = [
    "From: SpeedyEssays Support <" + CUSTOMER_MAILBOX + ">",
    "To: " + request.to,
    "Subject: =?UTF-8?B?" + encode(request.subject) + "?=",
    "Date: " + new Date().toUTCString(),
    "Message-ID: <" + messageId + ">",
    "X-SpeedyEssays-Order-Email: 1",
    "MIME-Version: 1.0",
  ];
  if (tracked.parent) {
    lines.push("In-Reply-To: " + tracked.parent);
    lines.push("References: " + tracked.references.join("\r\n "));
  }
  lines.push(
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    "",
  );
  const appendPart = (type, body) => {
    lines.push(
      "--" + boundary,
      "Content-Type: " + type + "; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      encode(body)
        .match(/.{1,76}/g)
        .join("\r\n"),
      "",
    );
  };
  appendPart("text/plain", request.text);
  if (request.html) appendPart("text/html", request.html);
  lines.push("--" + boundary + "--");
  const outgoing = {
    raw: Utilities.base64EncodeWebSafe(
      lines.join("\r\n"),
      Utilities.Charset.UTF_8,
    ),
  };
  if (tracked.threadId) outgoing.threadId = tracked.threadId;
  return Gmail.Users.Messages.send(outgoing, "me");
}

function equalSignatures_(expected, supplied) {
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  }
  return difference === 0;
}

function emailResponse_(status, data = {}) {
  return ContentService.createTextOutput(
    JSON.stringify({ status, ...data }),
  ).setMimeType(ContentService.MimeType.JSON);
}
