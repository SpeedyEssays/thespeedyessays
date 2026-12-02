# Publish WritersWave

Use the existing GitHub repository and Supabase project. WritersWave builds as a separate Worker with its own web pages and browser session. Approved writer accounts and existing assignments use the same records that staff manage from SpeedyEssays.

## Create the writer Worker

1. In [Cloudflare Accounts](https://dash.cloudflare.com/), select **Create Account** and create a Free account named **WritersWave**. Open **Workers & Pages** in that account and set its Workers subdomain to **writerswave**, if available. The Worker named **app** will then use **app.writerswave.workers.dev**. If Cloudflare offers a different available WritersWave subdomain, use it in the rest of these steps.
2. In this new account, go to **Workers & Pages → Create application → Import a repository**. Connect `SpeedyEssays/thespeedyessays` and use the settings below. Cloudflare shows the new **Account ID** on the Workers & Pages overview.

| Build setting                   | Value                                                       |
| ------------------------------- | ----------------------------------------------------------- |
| Worker name                     | `app`                                                       |
| Production branch               | `cloudflare-supabase`                                       |
| Root directory                  | Repository root                                             |
| Build command                   | `pnpm run build:writerswave`                                |
| Deploy command                  | `pnpm run deploy:writerswave`                               |
| `WRITERSWAVE_ACCOUNT_ID`        | ID of the new WritersWave Cloudflare account                |
| `VITE_SUPABASE_URL`             | Same public Supabase project URL as the existing Worker     |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same public Supabase publishable key as the existing Worker |
| `PNPM_VERSION`                  | `11.25.0`                                                   |

3. In the new Writer Worker, open **Settings → Runtime variables and secrets**. Add these as Production secrets and deploy the changes.

| Secret                        | Value                                              |
| ----------------------------- | -------------------------------------------------- |
| `DATABASE_URL`                | Existing Supabase session pooler connection string |
| `SUPABASE_STORAGE_SECRET_KEY` | Existing Supabase private file storage key         |

4. In [Supabase Authentication → URL Configuration](https://supabase.com/dashboard/project/qrjcktahxyzogbtvmbst/auth/url-configuration), add both `https://app.writerswave.workers.dev/account` and `https://app.writerswave.workers.dev/account?recovery=true` to **Redirect URLs**, using the hostname you obtained in step 1. Keep the production Site URL as the customer site. Check that the Writer Worker opens a WritersWave sign-in screen.

## Connect the WritersWave sender

1. Sign in to [Google Apps Script](https://script.google.com/home) using a Gmail mailbox dedicated to WritersWave. In a **new** project, paste the [sender script](../scripts/gmail-sender/Code.gs) into `Code.gs`. In this new copy set `EMAIL_SECRET_PROPERTY` to `"WRITERSWAVE_EMAIL_SECRET"` and `EMAIL_SENDER_NAME` to `"WritersWave"`. Save the project.
2. Run **setUpEmailSender** and approve Gmail sending access. Select **Deploy → New deployment → Web app**. Use **Execute as Me** and **Who has access Anyone**. The script verifies signed requests before sending mail. Copy the deployment URL ending in `/exec` and copy `WRITERSWAVE_EMAIL_SECRET` from **Project Settings → Script properties**.
3. Open the **existing SpeedyEssays Worker** in its original Cloudflare account. In **Settings → Runtime variables and secrets**, add the settings below together and deploy them. Its existing Supabase email hook routes writer mail to the new mailbox.

| Runtime setting            | Type     | Value                                                                   |
| -------------------------- | -------- | ----------------------------------------------------------------------- |
| `WRITERSWAVE_ORIGIN`       | Variable | The Writer Worker origin, such as `https://app.writerswave.workers.dev` |
| `WRITERSWAVE_EMAIL_URL`    | Variable | URL of the new Apps Script deployment                                   |
| `WRITERSWAVE_EMAIL_SECRET` | Secret   | Matching secret from the new Apps Script project                        |

4. Register a test writer using a test address you control. Confirm the WritersWave email, then open **Staff Portal → Writers → Writer accounts** and approve the account. On a test order with a future deadline, choose **Writer assignment → Assign an approved writer**. Sign in on the Writer Worker to verify the assignment, its writer deadline, and the file and message panels. Use **Forgot password** to verify that the reset email opens the Writer Worker.

After these steps, the legacy writer link forwards to the Writer Worker. Staff and customers continue to sign in at the existing site.
