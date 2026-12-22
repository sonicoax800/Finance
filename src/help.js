// In-app help. Each section: id (used for links from screens), title, html.
export const HELP = [
  {
    id: 'about', title: 'About this app', html: `
<p>Mark's Finance System keeps all your accounts in one place: current accounts, savings, ISAs, credit cards, loans, pensions and investments. It works like Quicken: each account has a register with a running balance, a transfer between two accounts is entered once and appears in both, regular payments can be entered for you, and Reports show where your money goes and how much interest and dividend income falls into each tax year.</p>
<p>It runs in Safari on iPhone and iPad and in Edge or Chrome on Windows, and every device sees the same data. There are five sections, along the bottom of the screen:</p>
<ul>
<li><b>Accounts:</b> your net worth, every account grouped by type, and anything that needs attention, such as payments due or an account about to mature.</li>
<li><b>Scheduled:</b> standing orders, direct debits and regular transfers.</li>
<li><b>Search:</b> find any transaction by words, date, category, amount or account.</li>
<li><b>Reports:</b> net worth over time, money in and out, spending by category, and the tax-year summary.</li>
<li><b>More:</b> settings, categories, importing and exporting, help and starting again.</li>
</ul>
<p>The <b>?</b> button at the top of the main screens opens the part of this help that goes with that screen.</p>`,
  },
  {
    id: 'privacy', title: 'Where your data is kept', html: `
<ul>
<li>Everything is kept in one file, <i>ledger.json</i>, in your own OneDrive, in <b>Apps › Finance</b>. Exports to Excel and Quicken are saved in the same folder.</li>
<li>The app signs in with your Microsoft account and has permission for that one folder only. It can't see any other files in your OneDrive.</li>
<li>Nothing is stored on GitHub, which only hosts the app's code, or on your device. The only thing your browser keeps is your Microsoft sign-in.</li>
<li>Files you import from Excel or Quicken are read on your device. Only the transactions you choose to import are saved, into the same OneDrive file.</li>
<li>If you use “Fill in today's rates” in Settings, the app asks a public exchange-rate service for the currencies you use. Only the currency codes are sent, never your figures.</li>
<li><b>Backups:</b> OneDrive keeps earlier versions of <i>ledger.json</i>. On OneDrive.com, open Apps › Finance, select the file and choose <b>Version history</b> to restore an earlier copy.</li>
</ul>`,
  },
  {
    id: 'start', title: 'Getting started', html: `
<ul>
<li><b>Sign in</b> with the Microsoft account that holds your OneDrive. The first time, Microsoft asks you to allow access to the app's own folder.</li>
<li><b>Install it.</b> On iPhone or iPad, open the app in Safari, tap Share, then <b>Add to Home Screen</b>. On Windows, choose <b>Install app</b> from the browser's menu. The installed app signs in separately from the browser, once.</li>
<li><b>Bring in your data.</b> Use <b>More › Import from Excel</b> for a workbook with one tab per account, and <b>More › Import Quicken history (QIF)</b> for older history from Quicken. See the import sections below.</li>
<li><b>Try it first.</b> Add <i>?demo</i> to the end of the web address, or tap “Look around with sample data” on the sign-in screen. Demo mode uses made-up figures and saves nothing.</li>
</ul>`,
  },
  {
    id: 'accounts', title: 'Accounts', html: `
<ul>
<li>The green panel shows your <b>net worth today</b>: the total of every open account that counts towards net worth, in pounds. The small line shows the last two years, and the figure under it is the change over 12 months.</li>
<li>Accounts are grouped by type (current account, savings, ISA and so on), with a total for each group. Accounts in another currency show their own currency, and the totals convert them at the rates in Settings.</li>
<li>Gold notices at the top point out scheduled payments waiting to be entered, accounts maturing within 60 days, and any currency that needs an exchange rate.</li>
<li>Tap <b>＋</b> at the top to add an account, or the green <b>＋</b> button to add a transaction.</li>
<li>Closed accounts are hidden under “Closed accounts” at the bottom, with their history kept.</li>
</ul>`,
  },
  {
    id: 'details', title: 'Account details', html: `
<ul>
<li>Open an account and tap <b>Edit</b> to record its provider, account number, sort code, interest rate, maturity date, reference or roll number, and notes.</li>
<li>The account number is shown as its last four digits. Tap it to show the full number, and tap again to hide it.</li>
<li>A maturity date within 60 days is highlighted on the account and on the Accounts screen.</li>
<li><b>Opening balance</b> is the balance before the first transaction. Use a minus sign for money owed, such as a credit card or loan.</li>
<li><b>Tax-free</b> leaves the account's interest and dividends out of the tax report. ISAs and pensions are tax-free automatically. You can also change this, and the currency, in <b>Settings</b>.</li>
<li><b>Delete</b> only works on an account with no transactions. Otherwise tick <b>Account closed</b> to hide it.</li>
</ul>`,
  },
  {
    id: 'transactions', title: 'Entering transactions and transfers', html: `
<ul>
<li>Tap the green <b>＋</b> and choose <b>Payment</b>, <b>Deposit</b> or <b>Transfer</b>. Enter the amount without a sign: the app works out the direction.</li>
<li><b>Transfers</b> are entered once. Choose the account the money leaves (From) and the account it goes to (To). It appears in both registers, with “→” on the paying side and “←” on the receiving side. Editing or deleting it from either account changes both.</li>
<li>If the two accounts use different currencies, a <b>Currency conversion</b> box appears. Choose <b>Exchange rate</b> and type the rate, for example 1.15 for £1,000 into euros, or choose <b>Amount received</b> and type the figure that arrived, for example €1,150. The app works out the other one and shows the sum underneath. If you've set exchange rates in Settings, the rate starts filled in from those. Each side of the transfer is recorded in its own currency, and the rate appears next to the transfer in the register.</li>
<li><b>Payees are remembered.</b> When you type a payee you've used before, the app fills in the last amount, category and type. You can change any of them.</li>
<li><b>Categories:</b> pick one from the list or choose “＋ New category…”. Use a colon to group them, for example “Bills: Energy” and “Bills: Water”. Reports then total them under “Bills”.</li>
<li><b>Cleared</b> marks a transaction as having appeared on your statement.</li>
<li><b>Repeat this</b> (on a new transaction) turns it into a scheduled payment from the next date onwards.</li>
<li>Tap any transaction to change or delete it.</li>
</ul>`,
  },
  {
    id: 'registers', title: 'Registers and years', html: `
<ul>
<li>An account's register lists its transactions newest first, with the running balance under each amount. Transactions dated in the future are faded and marked “due”.</li>
<li>The <b>last 12 months</b>, counted back from today, are always shown in full, whatever the calendar year.</li>
<li>Older transactions are folded into calendar years. Each year shows <b>＋</b>, the year, the number of transactions, money in and out, and the balance at the end of that year. Tap <b>＋</b> to open a year and <b>−</b> to close it. The app remembers which years are open until you close it.</li>
<li>The box under the account details filters that account as you type, across all years. <b>Advanced</b> opens Search set to that account.</li>
<li>The opening balance is shown at the very bottom.</li>
</ul>`,
  },
  {
    id: 'scheduled', title: 'Scheduled payments', html: `
<ul>
<li>Use these for standing orders, direct debits, salary and regular transfers. Tap <b>＋</b> on the Scheduled screen, or tick “Repeat this” on a new transaction.</li>
<li>Choose how often: weekly, every 2 or 4 weeks, monthly, quarterly, every 6 months or yearly. Monthly payments keep to the same day, and move to the last day in shorter months.</li>
<li><b>Enter automatically</b> suits fixed amounts. When the app opens on or after the due date, it enters the payment and moves on to the next date, catching up on any it missed.</li>
<li>Without that, a due payment is highlighted with <b>Enter</b> and <b>Skip</b>. Enter lets you check the amount first, which suits bills that vary.</li>
<li>An optional end date stops the schedule. Ended schedules are kept under “Ended”.</li>
</ul>`,
  },
  {
    id: 'search', title: 'Search', html: `
<ul>
<li>Search looks across all accounts, or one account if you choose it.</li>
<li><b>Words</b> match the payee, memo, category, account name or amount. If you type several words, each one must appear.</li>
<li><b>Payments, Deposits, Transfers</b> limit the kind of transaction.</li>
<li><b>Category</b> can be a single category, a whole group (for example “Bills (all)”), or uncategorised transactions.</li>
<li><b>When</b> offers the last 30 days, last 12 months, this or last tax year (6 April to 5 April), this or last calendar year, or dates of your choice.</li>
<li><b>Amount between</b> matches the size of the amount, ignoring whether it is in or out.</li>
<li>The total in and out is shown above the results. Transfers between your own accounts are left out of it when you search all accounts.</li>
<li>Tap a result to change it. Your search is remembered while the app is open.</li>
</ul>`,
  },
  {
    id: 'reports', title: 'Reports', html: `
<ul>
<li>Choose the period at the top: the last 12 months, or any tax year. It applies to money in and out, spending by category, and category detail.</li>
<li><b>Net worth</b> shows the total at the end of each month. Use 1Y, 2Y, 5Y or All to change the range. Touch the chart to read a month's value. An account's opening balance counts from its first transaction.</li>
<li><b>Money in and out</b> compares each month's income with its spending. Transfers between your own accounts aren't counted. Touch a month to see the figures and the net.</li>
<li><b>Spending by category</b> lists the largest groups with their share of all spending. Tap “Other” to list every group.</li>
<li>Accounts in other currencies are converted to pounds at the rates in Settings. Accounts unticked for net worth are left out of the net worth chart.</li>
</ul>`,
  },
  {
    id: 'categories-detail', title: 'Category detail', html: `
<ul>
<li>Tap a category in “Spending by category” to open its detail for the same period.</li>
<li>It shows the total, the monthly average and the number of transactions, with a chart of each month's spending.</li>
<li><b>Breakdown</b> splits the group into its sub-categories, for example Energy, Water and Broadband under Bills.</li>
<li>Every transaction in the group is listed below, newest first. Tap one to change it, for example to move it to a better category.</li>
<li><b>Search these</b> opens Search with the same category and dates, so you can narrow it further by account or amount.</li>
</ul>`,
  },
  {
    id: 'tax', title: 'Tax year report', html: `
<ul>
<li>The UK tax year runs from 6 April to 5 April. Use the arrows or the list to move between years. Choosing a tax year as the Reports period also moves this card to that year.</li>
<li><b>Savings interest</b> totals interest received in accounts included in tax calculations, against your personal savings allowance: £1,000 for basic rate, £500 for higher rate and £0 for additional rate taxpayers. Set your band here or in Settings.</li>
<li><b>Dividends</b> totals dividends in those accounts against the dividend allowance for that year (£500 from 2024/25).</li>
<li><b>Paid into ISAs</b> totals money paid into ISA accounts against the £20,000 allowance. Interest, dividends and transfers from one ISA to another aren't counted.</li>
<li>Green means within the allowance, with the amount left. Red means over, with the amount over.</li>
<li>A transaction counts as interest or dividends because of its category. A category whose name contains “Interest” or “Dividend” counts automatically. You can set any category in <b>More › Categories</b>.</li>
<li>Choose which accounts are included in <b>Settings</b>. ISAs and pensions are excluded automatically. Untick anything else that's tax-free, such as Premium Bonds.</li>
<li>Amounts in other currencies use the rates in Settings, not the rate on the day, so treat them as estimates.</li>
<li>This is a guide, not tax advice. It doesn't cover the starting rate for savings or income held outside the app. Allowances can change in a Budget, so check gov.uk each April.</li>
</ul>`,
  },
  {
    id: 'settings', title: 'Settings', html: `
<ul>
<li><b>Tax band</b> sets your personal savings allowance in the tax report.</li>
<li><b>Tax</b>, for each account: ticked means its interest and dividends count in the tax report. Untick ISAs, pensions, Premium Bonds and other tax-free accounts.</li>
<li><b>Net worth</b>, for each account: unticked leaves it out of net worth, group totals and the net worth chart. It still appears in reports of money in and out.</li>
<li><b>Currency</b>, for each account: the currency the account is held in. Its register, balance and entries use that currency. Changing it doesn't convert existing amounts, so only change it if the account was set up wrongly.</li>
<li><b>Exchange rates</b> appear for each currency in use: how many pounds one unit is worth. Totals, charts and the tax report use them. Type them in, or tap “Fill in today's rates” to use the European Central Bank's reference rates.</li>
</ul>`,
  },
  {
    id: 'categories', title: 'Categories', html: `
<ul>
<li><b>More › Categories</b> lists every category with the number of transactions using it.</li>
<li>Tap one to rename it, delete it, or choose whether it counts as <b>Savings interest</b> or <b>Dividends</b> in the tax report.</li>
<li>Deleting a category leaves its transactions uncategorised. Nothing else is lost.</li>
<li>Name categories “Group: Name” to group them in reports.</li>
</ul>`,
  },
  {
    id: 'import-excel', title: 'Importing from Excel', html: `
<ul>
<li>Choose your workbook (.xlsx). On iPhone or iPad, tap Browse and pick it from OneDrive. Each tab becomes an account.</li>
<li><b>Columns</b> are found from the headings: Date, Description or Payee, an Amount column or separate Paid out and Paid in columns, and optionally Balance, Category and Memo. Change any that are wrong, or the header row number if the table starts lower down.</li>
<li><b>Account details</b> in the rows above the table, such as the provider, account number, sort code, rate and maturity date, are picked up and shown so you can correct them.</li>
<li>Rows with no date take the date of the row above. Rows with neither a date nor an amount are skipped and listed so you can check them.</li>
<li><b>Flip signs</b> is for sheets where spending is shown as a positive number.</li>
<li><b>Opening balance</b> can be worked out from the Balance column, or typed in.</li>
<li><b>Balance check:</b> the app compares its running total with your Balance column. If they differ, it shows the first row where they part company and both figures. Usually that row has a missing amount, an amount in the wrong column, or a sign the wrong way round.</li>
<li><b>Add balance adjustments</b> makes the account match the sheet by adding an adjustment wherever the sheet's balance jumps without a matching amount. This suits investment accounts, where the value changes without a transaction.</li>
<li><b>Transfers:</b> when you've recorded a transfer in both tabs, the app finds the pairs (the same amount out of one account and into another within three days) and merges each into a single transfer. Untick any that aren't transfers.</li>
<li>If a tab has the same name as an account you already have, you can just <b>update its details</b> without importing its transactions again.</li>
</ul>`,
  },
  {
    id: 'import-quicken', title: 'Importing from Quicken', html: `
<ul>
<li>Quicken's own data file (.QDF) can't be read by other programs, so export a QIF file instead. In Quicken for Windows: <b>File › Export › QIF File</b>, choose <b>All accounts</b>, tick <b>Transactions</b> and <b>Account list</b>, and save it to OneDrive.</li>
<li>Then use <b>More › Import Quicken history (QIF)</b>. Each Quicken account can go into a new account, into one you already have, or be left out.</li>
<li>When going into an existing account, the app only imports transactions dated before that account's first transaction, so nothing is doubled. It checks the Quicken balance at that date against the account's opening balance and, if they differ, adds one adjustment so they join up.</li>
<li>Categories, sub-categories, splits, memos, cleared marks and transfers come across. A split becomes one transaction for each part.</li>
<li>For investment accounts, dividends, interest and cash in and out come across. Buying and selling shares, and share prices, don't.</li>
<li>Dates are read as day/month (UK). If yours are month/day, untick the option at the top.</li>
</ul>`,
  },
  {
    id: 'export', title: 'Exporting to Excel and Quicken', html: `
<ul>
<li><b>Export to Excel</b> creates <i>Finances export.xlsx</i> in OneDrive, in Apps › Finance, replacing the previous one. It has a summary of every account with its details and balances, a tab for each account with running balances, a tab of all transactions, and a tab of interest, dividends and ISA payments for each tax year. You can also save a copy to the device.</li>
<li><b>Export to Quicken</b> creates <i>Finances export.qif</i> for all accounts or one account, for all history, a tax year, or dates you choose. Each account starts with its balance at the start of the period, so the balances come out right.</li>
<li>To bring it into Quicken for Windows: <b>File › File Import › QIF File</b>, choose the file and <b>All accounts</b>. Importing into a new, empty Quicken file is safest. Importing into a file that already has those transactions will double them up.</li>
<li>Transfers are written into both accounts, the way Quicken writes them, and Quicken links them up again.</li>
<li>Savings, ISA and current accounts are exported as bank accounts, cards as credit card accounts, loans as liabilities, and investments and pensions as asset accounts.</li>
</ul>`,
  },
  {
    id: 'devices', title: 'Using it on several devices', html: `
<ul>
<li>Every change is saved straight to OneDrive. A small “Saving…” label appears at the top while it saves.</li>
<li>When you return to the app on another device, it fetches the latest copy. <b>More › Reload from OneDrive</b> does the same on demand.</li>
<li>If two devices save at the same moment, the app takes the other device's copy and re-applies your change on top, so neither is lost.</li>
<li>If a save fails, for example with no signal, a red label says so with a <b>Retry</b> button. Your change is kept until it saves.</li>
</ul>`,
  },
  {
    id: 'restart', title: 'Starting again', html: `
<ul>
<li><b>More › Delete all data and start again</b> removes every account, transaction, scheduled payment and category, on every device. Type DELETE to confirm.</li>
<li>Your tax band and exchange rates are kept.</li>
<li>The previous ledger can still be restored from OneDrive's version history if you need it.</li>
</ul>`,
  },
  {
    id: 'troubleshooting', title: 'Troubleshooting', html: `
<ul>
<li><b>“unauthorized_client” when signing in:</b> the Microsoft app registration doesn't allow personal accounts. In entra.microsoft.com, open the registration's Manifest, set <i>requestedAccessTokenVersion</i> to 2 and <i>signInAudience</i> to “AzureADandPersonalMicrosoftAccount”, and save.</li>
<li><b>Sign-in goes round in a loop:</b> check the redirect address in the registration is exactly <i>https://sonicoax800.github.io/finance/</i>, set up as a Single-page application.</li>
<li><b>Still seeing an old version:</b> close the Home Screen app fully and open it again. In a browser, reload the page.</li>
<li><b>A total looks wrong:</b> open the account and check the opening balance at the bottom of the register, and look for transactions dated in the future.</li>
<li><b>An account in another currency shows no total:</b> set its exchange rate in Settings.</li>
<li><b>Interest isn't in the tax report:</b> check the transaction's category counts as interest (More › Categories) and that the account is ticked for tax in Settings.</li>
</ul>`,
  },
];

// Which section the ? button opens from each screen.
export const HELP_FOR = { '': 'accounts', acct: 'registers', bills: 'scheduled', search: 'search', reports: 'reports', more: 'about' };
