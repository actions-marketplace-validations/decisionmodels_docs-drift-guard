// Labelled scenarios. A leading "!" marks a passage that the change makes stale. Everything else is still correct.
import { writeFileSync } from 'node:fs';
const S = [];
const add = (id, change, doc) => {
  const lines = doc.trim().split('\n'); const stale = [], out = [];
  lines.forEach((l) => { if (l.startsWith('!')) { stale.push(out.length + 1); out.push(l.slice(1)); } else out.push(l); });
  S.push({ id, change: change.trim(), doc: out.join('\n\n').replace(/\n\n(?=\n)/g, '\n'), staleText: lines.filter((l) => l.startsWith('!')).map((l) => l.slice(1).replace(/^(\d+\.|-)\s+/, '')) });
};
add('billing-rename', `## 4.2.0
- Settings > Billing is now called Settings > Plan & invoices
- Invoices can be downloaded as PDF or CSV
- The free trial is now 7 days (was 14 days)
- Fixed a crash when opening the audit log on Safari`, `
# Billing and invoices
!Your free trial lasts 14 days and does not need a credit card.
!To see past payments, open Settings > Billing.
Only workspace owners can see payments.
Click an invoice to open it.
!Invoices are available as PDF only.
We send a reminder three days before each renewal.
You can cancel at any time and keep access until the end of the paid period.
The audit log records every plan change.`);
add('api-ratelimit', `diff --git a/src/limits.ts b/src/limits.ts
--- a/src/limits.ts
+++ b/src/limits.ts
@@ -3,8 +3,8 @@ export const limits = {
-  requestsPerMinute: 600,
+  requestsPerMinute: 300,
   burst: 50,
-  maxPageSize: 500,
+  maxPageSize: 100,
diff --git a/src/auth.ts b/src/auth.ts
--- a/src/auth.ts
+++ b/src/auth.ts
@@ -10,7 +10,7 @@ export function readKey(req) {
-  return req.query.api_key;
+  return req.headers['x-api-key'];`, `
# API limits
!Each key can send up to 600 requests per minute.
Short bursts of 50 requests are allowed.
When you exceed the limit, the API answers with HTTP 429.
!List endpoints return up to 500 items per page.
Use the cursor parameter to get the next page.
!Pass your key in the api_key query parameter.
Keys can be revoked in the dashboard at any time.
All endpoints use HTTPS.`);
add('cli-flag', `- \`acme deploy\`: flag --env was renamed to --target
- \`acme deploy\` now asks for confirmation before deploying to production; pass --yes to skip
- Node 18 is no longer supported. The CLI needs Node 20 or later`, `
# Deploy with the CLI
!Install Node 18 or later before you start.
Run npm install -g @acme/cli to install the CLI.
Sign in once with acme login.
!Run acme deploy --env staging to deploy to staging.
!Run acme deploy --env production and the release goes live immediately without any prompt.
Use acme logs to follow the output.
The CLI stores its settings in ~/.acme/config.json.
Run acme --help to list all commands.`);
add('sso-plan', `Release notes 12 November
- SAML SSO moved from Enterprise to the Business plan
- SCIM provisioning remains an Enterprise feature
- New: passkeys for all plans
- SMS codes were removed as a second factor`, `
# Sign-in and security
!SAML single sign-on is only available on the Enterprise plan.
SCIM provisioning needs the Enterprise plan.
!As a second factor you can choose an authenticator app or SMS codes.
Admins can require a second factor for every member.
Sessions expire after 30 days without activity.
You can sign in with Google or with your email address.
Passkeys work on every plan.
Ask your workspace admin if you are locked out.`);
add('already-updated', `- Export moved from the Reports menu to the new Data tab
- Exports are now kept for 30 days instead of 7`, `
# Export your data
Open the Data tab and choose Export.
Select a date range and a file format.
Exports are kept for 30 days.
!After 7 days the export is deleted, so download it in time.
Large exports can take several minutes.
We email you a link when the file is ready.
The Reports menu shows charts for the last 12 months.
CSV files use UTF-8.`);
add('unrelated-refactor', `diff --git a/src/db/pool.ts b/src/db/pool.ts
--- a/src/db/pool.ts
+++ b/src/db/pool.ts
@@ -1,6 +1,6 @@ createPool
-  const pool = new Pool({ max: 10 });
+  const pool = new Pool({ max: 20, idleTimeoutMillis: 30000 });
diff --git a/src/ui/Button.tsx b/src/ui/Button.tsx
--- a/src/ui/Button.tsx
+++ b/src/ui/Button.tsx
@@ -8,5 +8,5 @@ export const Button
-  className="px-3 py-2 rounded"
+  className="px-4 py-2 rounded-lg"`, `
# Invite your team
Open Members and click Invite.
Enter one or more email addresses.
Choose the role Admin, Editor or Viewer.
Invitations are valid for 7 days.
Click the Save button to store your changes.
You can remove a member at any time.
Up to 10 people can edit a page at the same time.
Viewers cannot change content.`);
add('webhook-sign', `feat(webhooks): sign payloads with HMAC-SHA256
Webhook requests now carry the header X-Acme-Signature-256. The old X-Acme-Signature header (SHA-1) is gone.
Failed deliveries are retried 8 times over 24 hours instead of 3 times over one hour.
Webhook endpoints must use HTTPS. Plain HTTP endpoints are rejected.`, `
# Webhooks
We send a POST request with a JSON body for every event.
!Check the X-Acme-Signature header to verify that a request is from us.
!The signature is a SHA-1 HMAC of the raw body.
Answer with a 2xx status within 10 seconds.
!If your endpoint fails, we retry 3 times within an hour.
!Endpoints can use HTTP or HTTPS.
Every event has a unique id, so you can ignore duplicates.
You can add up to 20 endpoints.
Select the events you want to receive when you create an endpoint.`);
add('mobile-app', `Version 8.0
- Offline mode: notes can now be edited without a connection and sync later
- The Share button moved from the top bar into the ••• menu
- Android 9 is no longer supported, minimum is Android 11
- Dark mode follows the system setting`, `
# Mobile app
!The app runs on Android 9 or newer.
The app is available in the App Store and on Google Play.
!You need an internet connection to edit notes.
!Tap Share in the top bar to send a note to someone.
Shared notes can be read without an account.
Pull down to refresh the list.
Attach photos up to 25 MB.
You can lock the app with your fingerprint.`);
add('storage-price', `Pricing update effective today
- Team plan: 12 USD per user and month (previously 10 USD)
- Storage on the Team plan doubles from 100 GB to 200 GB
- Annual billing still saves 20 percent`, `
# Plans
!The Team plan costs 10 USD per user per month.
!It includes 100 GB of storage.
Pay yearly and save 20 percent.
The Free plan is limited to three users.
Students get the Team plan for free after verification.
Prices do not include VAT.
You can switch plans at any time.
Contact sales for the Enterprise plan.`);
add('sdk-python', `diff --git a/acme/client.py b/acme/client.py
--- a/acme/client.py
+++ b/acme/client.py
@@ -12,9 +12,9 @@ class Client:
-    def __init__(self, token, timeout=10):
+    def __init__(self, api_key, timeout=30):
@@ -40,7 +40,7 @@ class Client:
-    def list_users(self, page=1):
+    def iter_users(self):
         """Iterate over all users."""`, `
# Python SDK
Install the SDK with pip install acme.
!Create a client with Client(token="...").
!Requests time out after 10 seconds by default.
!Call client.list_users(page=2) to get the second page of users.
The SDK supports Python 3.10 and newer.
Errors raise acme.AcmeError.
Set the environment variable ACME_BASE_URL to use another server.
The SDK is open source under the MIT license.`);
add('de-einstellungen', `Version 5.1
- Der Menüpunkt „Team“ heißt jetzt „Mitglieder & Rollen“
- Neue Rolle „Prüfer“: darf kommentieren, aber nicht bearbeiten
- Einladungen laufen nach 3 statt nach 14 Tagen ab`, `
# Mitglieder einladen
!Öffnen Sie Einstellungen > Team.
Klicken Sie auf „Einladen“ und geben Sie die E-Mail-Adresse ein.
!Die Einladung ist 14 Tage gültig.
!Es gibt zwei Rollen: Administrator und Bearbeiter.
Nur Administratoren können Mitglieder entfernen.
Jedes Mitglied braucht eine eigene E-Mail-Adresse.
Sie können eine Einladung jederzeit zurückziehen.
Die Rechnung geht an den Inhaber des Kontos.`);
add('de-shop', `Änderungen im Release 2026.11
- Rücksendungen sind jetzt 30 Tage möglich (bisher 14 Tage)
- Zahlung per Nachnahme wurde entfernt
- Bestellübersicht zeigt zusätzlich die Sendungsnummer`, `
# Häufige Fragen zur Bestellung
!Sie können Artikel innerhalb von 14 Tagen zurücksenden.
!Wir akzeptieren Kreditkarte, PayPal und Nachnahme.
Die Lieferung dauert zwei bis vier Werktage.
Den Status sehen Sie in der Bestellübersicht.
Das Rücksendeetikett liegt dem Paket bei.
Die Erstattung erfolgt auf dem ursprünglichen Zahlungsweg.
Eine Lieferung an Packstationen ist möglich.
Änderungen an der Lieferadresse sind vor dem Versand möglich.`);
add('feature-removed', `- Removed the legacy editor. All pages open in the block editor
- Removed the import from Evernote
- Import from Notion now keeps comments`, `
# Import and edit pages
!Import your notes from Evernote, Notion or Markdown files.
!To go back to the legacy editor, open the page menu and choose Switch editor.
!Comments are not included when you import from Notion.
Imported pages appear in the Inbox folder.
Type / to insert a block.
Drag a block by its handle to move it.
Markdown files can be up to 10 MB.
The page history keeps every version for 90 days.`);
add('default-change', `fix(config): new projects are private by default
New projects are created with visibility "private". Existing projects keep their setting.
The variable ACME_LOG now accepts debug, info, warn and error. "verbose" was removed.`, `
# Projects
!New projects are visible to everyone in your organisation unless you change it.
Change the visibility in the project settings.
!Set ACME_LOG=verbose to get detailed log output.
A project can have several environments.
Archived projects are read-only.
Project names must be unique.
Deleting a project cannot be undone.
Every project has its own API keys.`);
add('near-miss-numbers', `- Maximum upload size for videos raised from 2 GB to 5 GB
- Workspaces can now have 50 custom fields (was 20)`, `
# Limits
!Videos can be up to 2 GB.
Images can be up to 20 MB.
!You can create up to 20 custom fields per workspace.
A workspace can have up to 20 guests.
Audio files can be up to 500 MB.
File names can have up to 255 characters.
Uploads resume after a lost connection.
There is no limit on the number of folders.`);
add('region', `- EU data residency is now available on all paid plans
- Backups are kept for 35 days (previously 30)
- Status page moved to status.acme.dev`, `
# Data and hosting
!EU data residency is reserved for Enterprise customers.
!We keep backups for 30 days.
!Check status.acme.com for incidents.
Data is encrypted in transit and at rest.
We test restores every quarter.
You can request a copy of your data at any time.
Our support answers on weekdays.
Deleted accounts are erased after 30 days.`);
writeFileSync(new URL('./scenarios.json', import.meta.url), JSON.stringify(S, null, 1));
console.log(S.length, 'scenarios', S.reduce((n, s) => n + s.staleText.length, 0), 'stale passages');
