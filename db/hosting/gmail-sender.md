# SpeedyEssays Gmail sender

## Set up the Gmail project

1. Sign in to Google Apps Script with the Gmail account that should send SpeedyEssays email.
2. Open your project’s `Code.gs`, replace its contents with [the sender script](../../scripts/gmail-sender/Code.gs), and save.
3. Select `setUpEmailSender` in the function dropdown and click **Run**. Review and grant the script permission to send email on your behalf. The execution log shows **Sender ready** when setup finishes.
4. Click **Deploy → New deployment**, choose **Web app**, set **Execute as** to **Me** and **Who has access** to **Anyone**, and click **Deploy**. Copy the Web app URL that ends in `/exec`. The script verifies a signature before using Gmail.
5. Open the gear icon for **Project Settings**. Under **Script properties**, locate `SPEEDYESSAYS_EMAIL_SECRET`. Copy its value directly to the Cloudflare secret field below.

## Connect staff order emails

In Cloudflare, open **thespeedyessays → Settings → Runtime variables and secrets → Production**.

| Key                         | Type     | Value                                         |
| --------------------------- | -------- | --------------------------------------------- |
| `SPEEDYESSAYS_EMAIL_URL`    | Variable | The Apps Script Web app URL ending in `/exec` |
| `SPEEDYESSAYS_EMAIL_SECRET` | Secret   | The matching Apps Script property value       |

Apply the changes using the button ending in **and deploy**. On a staff test order,
select **Email customer → Check connection**. This checks Apps Script authorization
and Gmail quota. To verify actual delivery, send a test order notice to an address
you control. Gmail sends from the project owner’s mailbox.

## Connect Supabase account emails

The Cloudflare deployment creates `AUTH_EMAIL_DELIVERY`. It saves messages
before the Supabase hook responds and sends them in the background through each
portal’s Gmail deployment. SpeedyEssays uses `info.speedypaper@gmail.com`.
WritersWave uses `admin.writerswave@gmail.com`. Set up the writer Gmail connection
in [WritersWave deployment](../../writerswave/DEPLOY.md).

In Supabase **Authentication → Hooks**, use the HTTP **Send Email** hook for
the production SpeedyEssays Worker’s `/api/auth-email` endpoint. Copy the hook
signing secret directly into Cloudflare as the Production runtime secret
`SUPABASE_EMAIL_HOOK_SECRET` and deploy it before enabling the hook. Keep
Supabase’s Email provider and the hook enabled. The hook selects the account’s
sender and builds links to that portal’s account page.

For a delivery check, use a different test address for each portal. Confirm the
From address, subject, and account link for signup and password reset. Check
Cloudflare Worker logs and Apps Script **Executions** if delivery fails.

Personal Gmail accounts allow 100 recipients per day through Apps Script. That
allowance covers account and staff emails together. The site reports a quota
error for staff sends and briefly retries account email jobs.

## Connect customer email replies

Open the existing Apps Script project owned by `info.speedypaper@gmail.com`.
Replace [Code.gs](../../scripts/gmail-sender/Code.gs) and add the **Gmail API**
service. The [manifest](../../scripts/gmail-sender/appsscript.json) lists the
Gmail service and the permissions for reading conversations and sending mail.
Run **checkCustomerInbox** in the editor and approve the requested Gmail access.
Use **Deploy → Manage deployments → Edit → New version** on the existing web
app so its URL and signing secret continue to work.

Open **Staff portal → Email replies** after deploying the new version. Customer
order emails sent through **Orders → Email customer** from then on will appear
as Gmail threads. Select a thread to read its replies and respond. Gmail
receives replies from the SpeedyEssays mailbox in the original conversation.
