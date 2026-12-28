// What's new: the version history shown in the app, newest first. Version 1.N is the Nth release.
export const TAX_CHECKED = { date: '2026-10-28', label: 'the Budget of 28 October 2026', lastYear: 2027 };

export const CHANGES = [
  { v: '1.60', date: '2026-12-28', items: [
    'Income target now works tax year by tax year from a start date you choose (part of the first year when it starts mid-year), with final salary pensions at their amount from their start date.',
    'New choices for each pot and account: fill the gap staying under 40% tax, take the interest only, a % or £ a year, or leave invested.',
    'Savings interest is taxed each year (24% basic rate from April 2027), ISAs can be topped up each April from savings, and any year with income taxed at 40% is flagged.',
  ] },
  { v: '1.59', date: '2026-12-28', items: [
    'Income target: the tax-free quarter of each pot\'s slice now shows as its own part of the chart, and in Tax-free and Taxed columns in the year-by-year table.',
    'Each pot has a Tax-free part choice: a quarter of each slice, or none if it\'s already crystallised. It also shows how much tax-free cash you take in all, and when your lump sum allowance runs out.',
  ] },
  { v: '1.58', date: '2026-12-28', items: [
    'Income target reworked: take a % of each pot or account\'s value each year. What\'s left grows by its growth less charges, so a pot taking less than it grows keeps growing.',
    'Figures are in each year\'s money (or today\'s), with a chart of what\'s left in each pot, and the % your first pot would need if you fall short.',
  ] },
  { v: '1.57', date: '2026-12-28', items: [
    'Pensions › Income › Income target: set the income you want each month after tax, rising with inflation. Your final salary and State Pension come first, and the pots and accounts you choose fill the rest, year by year to the end of your plan.',
    'For each pot or account: fill the gap in your order, a set amount a year, or don\'t use; from and until an age; a slice each year with a quarter tax-free, or tax-free cash first.',
    'A chart of each part after tax against the target, what\'s left in each pot over time, and each one\'s charges, including a different charge from a date.',
  ] },
  { v: '1.56', date: '2026-12-27', items: [
    'Costs from my last 12 months: type your own yearly amount for any line. It is kept each time you come back, with the worked-out figure shown beside it and a Reset link.',
  ] },
  { v: '1.55', date: '2026-12-27', items: [
    'Reports › Budgets › Costs from my last 12 months: a year\'s costs, line by line for each payee you pay from your current and savings accounts. Monthly payments are averaged over the months paid and multiplied by 12.',
    'Credit cards and BBVA count as one line each (what you paid into them), so their spending isn\'t counted twice.',
    'Each line goes up 3% a year (5% for credit cards and Wiltshire Council) and can be changed. Untick one-offs. Annual and monthly totals, and a year-by-year table to age 90.',
  ] },
  { v: '1.53', date: '2026-12-27', items: [
    'Card bill payments are matched more strictly: only a payment from a current account, named after the card (such as "American Exp"), for exactly the statement balance.',
    'If the only such payment is for a different amount (perhaps keyed wrongly), both amounts are shown and you can correct it to the bill amount.',
  ] },
  { v: '1.52', date: '2026-12-27', items: [
    'Credit card PDF statements, such as American Express: only the transaction table is read, so summaries, interest rates, cashback and the small print are left out. The process date, "GOODS" labels and amounts printed slightly out of line are handled, and "CR" marks money in.',
    'The lines are checked against the statement summary (money in and out), and the balance, minimum and due date are shown.',
    'The payment from your current account is looked for around the due date. If it matches, it becomes a transfer to the card. If the amount differs or there is no payment, you choose whether to change it, link it or add one.',
    'A card payment already entered as an ordinary payment named after the card (such as "American Exp") is linked to the card\'s "Payment received" line as one transfer.',
  ] },
  { v: '1.51', date: '2026-12-26', items: [
    'Under net worth on Accounts: totals for available cash (current and savings accounts), ISAs and pensions. Tap one to go to those accounts.',
  ] },
  { v: '1.50', date: '2026-12-26', items: [
    'An account with a maturity date now shows it under the balance when you open it, not only on Accounts.',
    'Savings, ISA and investment accounts without one have an "Add a maturity date" link in their details, which opens Edit at that field.',
  ] },
  { v: '1.49', date: '2026-12-26', items: [
    'Screenshot imports skip the running balance shown beside each date in banking apps such as First Direct, once the sums confirm it is a balance. Those balances also settle whether an unmarked amount is money in or out.',
    'Tab bars and icons at the bottom of a phone screenshot are no longer added to the last description.',
  ] },
  { v: '1.48', date: '2026-12-25', items: [
    'Account registers no longer show a year on each date, such as 2 Jan, because the month headings already show it. Past years now have month headings too.',
  ] },
  { v: '1.46', date: '2026-12-25', items: [
    'In account registers, "Due" now sits under the date of a future entry instead of running into the payee.',
    'Dates in other years are shortened in lists, such as 2 Jan ’27, so they no longer run into the payee.',
    'A switch in each register shows all future entries or just the next 7 days. Your choice applies to every account and every device.',
  ] },
  { v: '1.45', date: '2026-12-25', items: [
    'What tax-free cash saves you: income tax and money kept to the end of your plan with no lump sum, with a lump sum at the start, and with no tax-free cash, on Pensions › Income and Pensions › Tax.',
    'The year-by-year retirement table has a Tax saved column, showing what the tax-free quarter saves each year.',
  ] },
  { v: '1.44', date: '2026-12-25', items: [
    'Clearer tax-free cash: choose a lump sum at the start, or no lump sum with a quarter of every payment tax-free on top of your personal allowance. Retirement income now says how much is tax-free each year, the year-by-year table has a Tax-free column, and Pensions › Tax explains how your plan uses the £268,275 allowance.',
  ] },
  { v: '1.43', date: '2026-12-25', items: [
    'Compare options now shows each pot on its own: what that pot pays you to the end of your plan after the extra tax it adds, rather than all your pensions together.',
    'A summary at the top says which option gives you the most from the pot, by how much compared with your plan, and why, with the trade-offs. "What the numbers mean" explains each figure.',
  ] },
  { v: '1.41', date: '2026-12-25', items: [
    'Annuity or drawdown for each pension pot, or a mix: part of the pot buys an annuity (level, rising with inflation or rising 3%) at the age you choose, and the rest is drawn down.',
    'Drawdown phases: take a percentage or a set amount for a few years, such as 6% a year from 60 to 67 to bridge the gap before the State Pension, with a warning if a pot would run out.',
    'Compare options for any pot: income at different ages, everything it pays and what is left, for your plan, all drawdown, all annuity, half and half, and a State Pension bridge. Tap Use this to adopt one.',
  ] },
  { v: '1.40', date: '2026-12-25', items: [
    'Retirement income can now last a number of years from your retirement age (20 to 45 years), as well as until an age. Change it under Pensions › Income › Change.',
    'Tidier screens: the main tabs no longer show a back link; More is in five groups, with all importing and exporting on one Data in and out screen; File check is part of Check-up; all Reports tabs fit on a phone.',
    'One place for each thing: retirement on the Pensions tab (the old planner in Reports is gone), inheritance tax on its own screen, your tax band on Reports › Tax, and each account\'s currency, tax-free and net worth settings in its Edit.',
    'Consistent money and dates: whole pounds in summaries, plans and reviews, pence wherever money moves; "25 Dec" for this year, with month headings in registers.',
    'Accounts shows one "To look at" card instead of a stack of banners. Empty screens say what goes there, with a button to add the first one.',
    'Busy screens fold away: account details, Check-up sections, a pension pot\'s projection, charges and payments, and the investment performance, allocation and dividends. Tax shows its money-saving prompts first. What\'s new folds earlier versions by month.',
    'Help is now searchable, in eight topics of short "How do I…" answers, with the essentials said once at the top.',
  ] },
  { v: '1.37', date: '2026-12-25', items: [
    'Calendar: a month view of scheduled payments on the Scheduled tab, with the busiest days shaded.',
    'Year in review: the year in money in, spending and savings against the year before, month by month, with where it went and the biggest payments. A note appears each January.',
    'Starts a little faster: Help and the sample data now load only when needed.',
    'Fixed: net worth in Reports, the monthly and yearly reviews and the What if screen left out accounts that only had an opening balance (such as a mortgage or a fixed-rate ISA with no transactions yet), so it could differ from the figure on Accounts.',
  ] },
  { v: '1.35', date: '2026-12-24', items: [
    'Statement Inbox: save statements into OneDrive › Apps › Finance › Inbox from any device and import them in a couple of taps. The account is recognised and remembered, and imported files are filed away.',
    'PDF bank statements can now be imported, read on your device.',
  ] },
  { v: '1.34', date: '2026-12-24', items: [
    'More than one person can use the app on the same device, each with their own accounts in their own OneDrive, their own encrypted offline copy and their own lock.',
    'Switch user in More. Offline, the app asks whose accounts to open.',
    'Signing out removes only your copy and lock from the device.',
  ] },
  { v: '1.33', date: '2026-12-24', items: [
    'Install the app from More: a one-tap install on Windows in Edge or Chrome, and step-by-step help for adding it to an iPhone or iPad Home Screen.',
    'On an iPad held sideways and on a computer, the sections move to a sidebar and overview screens use two columns.',
    'Accessibility: every row works from the keyboard and with VoiceOver and Narrator, pop-ups keep focus inside and close with Escape, charts are described, and motion is reduced if you ask your device to.',
    'Guided set-up for a new file: about you, your accounts and balances, bringing in your history, pensions, and keeping it safe.',
  ] },
  { v: '1.32', date: '2026-12-24', items: [
    'Activity log: every change, with the time and the device it was made on (More › Activity log). Name each device in Settings.',
    'Close a tax year once your return is filed: the app asks before anything dated in it is changed.',
    'File check: your file is checked when it opens and before every save. A save that would damage it is stopped, and smaller problems can be tidied in one tap.',
    "Tax sums are now tested against HMRC and GOV.UK worked examples, including HMRC's share-matching example and the taper on gifts.",
  ] },
  { v: '1.31', date: '2026-12-24', items: [
    'UK fund prices: with a free EODHD key, Fetch prices gets the latest price for OEICs and unit trusts from their ISIN.',
    'Performance over 1, 3 and 5 years, for all investments or one account, allowing for money paid in and out, and compared with a benchmark of your choice.',
    'Asset allocation across shares, bonds, property and cash, with targets and how much to move to rebalance.',
    'Dividends to come: a 12-month calendar estimated from last year\'s payments and the units you hold now.',
  ] },
  { v: '1.30', date: '2026-12-24', items: [
    'Self Assessment: the figure for each box of your return (interest, dividends, pension payments, Gift Aid, capital gains and UK property), with tap to copy and notes on whether you need each page.',
    'Ways to save tax: ISA allowance left, savings and dividend allowances, unused capital gains allowance, pension carry-forward about to expire, Gift Aid and pension relief at your top rate, and the £100,000 trap.',
    'Property: value history, equity after the mortgage, and rental income and costs tied to the UK property boxes.',
    'Estate file: your accounts and providers, pension nominations, policies, and where your will is, ready to print.',
    'Inheritance tax for couples and widowed partners, and a gifts register with the 7-year clock, exemptions and taper.',
  ] },
  { v: '1.29', date: '2026-12-24', items: [
    'Monthly review: money in, spending and savings against last month and the same month last year, where it went, unusual payments, price rises and the change in net worth. A note on Accounts when a new one is ready.',
    'Regular payments: every subscription and bill found in your history, with its yearly cost, next date and any price rise.',
    'Spending categories rising faster than prices, in the monthly review.',
    'What if…: overpaying a loan, retiring earlier or later, a big purchase, and moving savings into an ISA.',
    'Savings goals show how fast you have actually been saving and when you will reach them at that rate.',
  ] },
  { v: '1.28', date: '2026-12-24', items: [
    "Bank imports remember each bank's column layout, so the next file goes straight to the list.",
    'Imported lines that match a scheduled payment are entered as that payment and the schedule moves on; automatic entries are updated with the real amount instead of being added twice.',
    'The other half of a transfer entered as a plain payment in another account is linked into one transfer.',
    'Scan a receipt in a new transaction: the shop, total and date are filled in and the photo is attached.',
    'Customise the Accounts screen: favourite accounts first, pinned reports, and sections on or off.',
  ] },
  { v: '1.27', date: '2026-12-24', items: [
    'Much faster with a long history: tested with 15 years and 27,000 transactions. Opening the app, the Accounts screen and the Check-up are several times quicker.',
    'Reconcile copes with thousands of unreconciled transactions: older ones are grouped in one line, ticking no longer redraws the list, and you can mark everything up to a date as reconciled in one go.',
    "What's new (this list), with a note on the Accounts screen after each update.",
    'The date UK tax figures were last checked is shown in Settings, with a reminder when a new tax year starts.',
  ] },
  { v: '1.26', date: '2026-12-24', items: ['Backups every week or only when you ask, with the date of the last one shown. Older backups are thinned to one a month.'] },
  { v: '1.24', date: '2026-12-24', items: ['The last backup shows its real date.', 'A version number alongside the date.'] },
  { v: '1.23', date: '2026-12-24', items: ["Retirement income in today's money or with inflation.", 'How each final salary scheme and the State Pension increase (with inflation, capped, fixed or not at all).', 'A growth rate for each pot.'] },
  { v: '1.22', date: '2026-12-24', items: ['New More screen: status tiles for saving, Check-up, backups and version, and tools in groups with icons.'] },
  { v: '1.21', date: '2026-12-24', items: ['Pensions split into three tabs: Pensions, Income and Tax.', 'Tax-free cash on or off for each pot.'] },
  { v: '1.20', date: '2026-12-24', items: ['Pension total includes final salary transfer values.', 'A take-from date for each pot, and a step-by-step breakdown of retirement income.'] },
  { v: '1.19', date: '2026-12-24', items: ['State Pension, retirement income plan, pot projections, tax-free cash, payments in by tax year, charges in pounds, withdrawals, final salary early and late retirement, statements attached to valuations, and an inheritance tax guide.'] },
  { v: '1.18', date: '2026-12-24', items: ['Pensions became their own tab, with separate set-up for pots and final salary schemes.', 'Changing an amount can update later payments to the same payee.', 'Imports guess categories from similar transactions you have already entered.'] },
  { v: '1.17', date: '2026-12-22', items: ['First Pensions section: pots and final salary schemes, valuations, growth and dates.'] },
  { v: '1.16', date: '2026-12-22', items: ['Check-up: duplicates, transfers entered twice, missing categories, regular payments to schedule and category rules.'] },
  { v: '1.14', date: '2026-12-22', items: ['A back button on every screen you open from another, keeping your search and place.'] },
  { v: '1.13', date: '2026-12-22', items: ['The app picks up new versions by itself; Check for update in More.'] },
  { v: '1.12', date: '2026-12-22', items: ['Delete an account together with everything in it.'] },
  { v: '1.11', date: '2026-12-22', items: ['Coming up no longer counts payments twice, and flags possible duplicates.'] },
  { v: '1.10', date: '2026-12-22', items: ['Works offline with an encrypted copy on the device.', 'Undo, custom reports, bulk changes, payees, calendar reminders, loans and mortgages, receipts on transactions, and fast keyboard entry on Windows.'] },
  { v: '1.9', date: '2026-12-22', items: ['Quicken history into a separate archive.', 'Bank statements from screenshots, scans or pasted text.'] },
  { v: '1.8', date: '2026-12-22', items: ['Scheduled payments listed once, Quicken style.'] },
  { v: '1.7', date: '2026-12-22', items: ['Investments, valuations, capital gains, pension allowance, splits, reconciling, bank import with rules, budgets, forecast, goals and tax estimates.'] },
  { v: '1.6', date: '2026-12-22', items: ['Transfers between currencies by exchange rate or amount.'] },
  { v: '1.5', date: '2026-12-22', items: ['Quicken export, account settings, search, category detail and help.'] },
  { v: '1.4', date: '2026-12-20', items: ["Renamed Mark's Finance System, with its own look."] },
  { v: '1.3', date: '2026-12-20', items: ['Quicken import, collapsible years and tax-year choice.'] },
  { v: '1.2', date: '2026-12-20', items: ['Account details, reports and UK tax-year figures.'] },
  { v: '1.1', date: '2026-12-20', items: ['First version: accounts and transactions saved in your OneDrive.'] },
];
