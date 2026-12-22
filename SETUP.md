# Mark's Finance System: setup guide

A Quicken-style app for Windows, iPhone and iPad that keeps everything in your own OneDrive.

**Where your data goes.** The app is a static web page (HTML and JavaScript only, no server). When you sign in, your browser talks straight to Microsoft. Your ledger is the file `ledger.json` in **OneDrive › Apps › Finance**. The app only has permission to that one folder (`Files.ReadWrite.AppFolder`), so it can't see any of your other files. Nothing financial is stored on GitHub, in the browser or anywhere else.

Setup takes about 15 minutes and you only do it once.

---

## 1. Put the app on GitHub Pages

1. Create a new repository on GitHub, for example `finance`. It can be **public**. It only holds code, never your data, and the free GitHub plan only serves Pages from public repos.
2. Upload the contents of this folder (or let Claude push it for you).
3. In the repo, go to **Settings › Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch **main**, folder **/docs**, then **Save**.
4. After a minute the app is live at `https://sonicoax800.github.io/finance/`. Note the exact address, including the trailing `/`.

## 2. Register the app with Microsoft (gets you a Client ID)

1. Go to **https://entra.microsoft.com** and sign in with the Microsoft account that owns your OneDrive.
   - If it says you don't have a directory or tenant, create a free Azure account at azure.microsoft.com/free first. That gives you a "Default Directory". Microsoft may ask for a card to verify your identity; app registration itself is free. Then come back.
2. Go to **Applications › App registrations › New registration**.
   - **Name:** `Finance`. This also becomes the OneDrive folder name, *Apps › Finance*.
   - **Supported account types:** *Personal Microsoft accounts only*. If that option isn't shown, choose *Any Entra ID tenant + Personal Microsoft accounts*.
   - **Redirect URI:** platform **Single-page application (SPA)**, URI `https://sonicoax800.github.io/finance/`
   - Click **Register**.
3. On the overview page, copy the **Application (client) ID**.
4. Go to **API permissions › Add a permission › Microsoft Graph › Delegated** and tick **Files.ReadWrite.AppFolder**. You can remove `User.Read` if you like. No admin consent is needed.

## 3. Connect the two

Edit `docs/config.js` in the repo and paste the client ID:

```js
window.FINANCE_CONFIG = {
  clientId: 'paste-your-client-id-here',
  appName: 'Finance',
  authority: 'https://login.microsoftonline.com/consumers',
};
```

If you chose *Any Entra ID tenant + Personal Microsoft accounts* in step 2, change `authority` to `https://login.microsoftonline.com/common`.

Commit. GitHub Pages updates within a minute.

## 4. Install it on each device

- **iPhone / iPad:** open the address in **Safari**, tap **Share › Add to Home Screen**, then open it from the Home Screen and sign in. The Home Screen app and Safari sign in separately.
- **Windows:** open it in Edge or Chrome and choose **Install app** from the address-bar icon or the ⋯ menu.

## 5. Bring in your existing workbook

**More › Import from Excel**, then choose your `.xlsx`. On iPad, tap *Browse* and pick it from OneDrive.

- Each tab becomes an account. The app guesses the columns (Date, Description, Paid out / Paid in or Amount, Balance, Category). Check them, and look for the green *Closing balance matches the sheet* tick.
- On the next screen, the app finds transfers you entered twice, once in each tab, and merges each pair into a single transfer so it isn't counted twice.
- The original workbook isn't changed.

## Bringing in Quicken history

In Quicken for Windows, choose **File › Export › QIF file**, pick all accounts, tick *Transactions* and *Account list*, and save the file to OneDrive. Then use **More › Import Quicken history (QIF)**. Map each Quicken account to an existing account or a new one. For an existing account, the app only imports transactions before that account's first date, so nothing is doubled up, and it checks that the history joins up with the account's opening balance. Splits and transfers come across. For investment accounts, only dividends, interest and cash in or out come across, not share trades or prices.

## Using it

The app has its own detailed help: tap **?** at the top of any main screen, or go to **More › Help**. The points below are a summary.


- **＋** adds a payment, deposit or **transfer**. A transfer appears in both registers automatically.
- Payees are remembered: type a known payee and its category, amount and type fill in.
- **Repeat this** on a new transaction, or the **Scheduled** tab, sets up standing orders and direct debits. Tick *Enter automatically* for fixed amounts; the others appear as "due" so you can check the amount first.
- **Account details:** provider, account number, sort code, rate, maturity date, reference and notes sit with each account (tap **Edit** on an account). Import picks them up from the rows above each tab's table. Accounts maturing within 60 days are flagged on the Accounts screen.
- **Reports:** net worth over time, money in and out by month, spending by category, and a UK tax-year summary. The summary covers interest and dividends outside ISAs and pensions against your allowances, plus ISA subscriptions. A category counts as interest or dividends if its name says so, or set it under **More › Categories**. Tick **Tax-free** on an account (ISAs and pensions are ticked automatically; add Premium Bonds yourself) to leave it out.
- **Registers:** the last 12 months are always shown in full. Older transactions are folded into calendar years: tap **+** to open a year and **−** to close it.
- **Starting again:** **More › Delete all data and start again** clears everything (type DELETE to confirm), ready for a fresh import. OneDrive's version history still has the old file.
- **Import checks:** if a tab's totals don't match its Balance column, the import shows the first row where they differ and lists any skipped rows. You can also choose to add balance adjustments so the account matches the sheet, which is useful for investment growth.
- **Search:** search across all accounts or one, by words, date range (including tax years), category or group, amount range, and payments, deposits or transfers.
- **Category detail:** in Reports, tap a spending category to see its sub-categories, monthly totals and every transaction.
- **Settings:** for each account, choose whether it counts in tax calculations and net worth, and its currency. Accounts in other currencies are converted to pounds for totals, at rates you enter or fill in from the European Central Bank's published rates.
- **More › Export to Quicken (QIF)** creates `Finances export.qif` for all accounts or one, for all history or a date range. In Quicken for Windows use **File › File Import › QIF File**, ideally into a new Quicken file.
- **Investments and pensions:** valuations for pensions, property and other assets; holdings with buy, sell, dividend and reinvest entries; prices entered, imported or fetched; capital gains using HMRC's matching rules; pension annual allowance with carry forward.
- **Day to day:** split transactions, statement reconciliation, bank statement import (CSV, OFX, QFX) with duplicate detection and categorising rules, and an upcoming-payments view with projected balances.
- **Planning:** budgets, cash forecast, savings goals and a retirement planner (Reports › Budgets and Planning).
- **Tax:** estimated tax on savings, dividends and gains, and a tax-year summary to print or save as PDF for your return.
- **Safety:** Face ID, Touch ID or Windows Hello lock, or a PIN; monthly backups in OneDrive with restore; alerts on the Accounts screen.
- **More › Export to Excel** writes `Finances export.xlsx` to the same OneDrive folder, with a summary tab (including account details), a tab per account with running balances, an all-transactions tab and a tax-years tab.
- If two devices save at the same moment, the app reloads the other device's copy and re-applies your change, so nothing is lost.
- **Backups:** OneDrive keeps version history for `ledger.json`. On OneDrive.com, right-click the file and choose *Version history*.

## Trying it without signing in

Add `?demo` to the address, for example `https://sonicoax800.github.io/finance/?demo`. It loads made-up sample data and saves nothing.

## For developers

```
npm install
npm run build   # bundles src/ into docs/app.js
npm test        # ledger, import, export and sync tests
```
Source is in `src/`. `docs/` is the published site.
