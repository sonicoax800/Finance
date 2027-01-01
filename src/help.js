// In-app help. Each section: id (used for links from screens), title, html.
export const HELP = [
  {
    id: 'about', title: 'About this app', html: `
<p>Mark's Finance System keeps all your accounts in one place: current accounts, savings, ISAs, credit cards, loans, pensions and investments. It works like Quicken: each account has a register with a running balance, a transfer between two accounts is entered once and appears in both, regular payments can be entered for you, and Reports show where your money goes and how much interest and dividend income falls into each tax year.</p>
<p>It runs in Safari on iPhone and iPad and in Edge or Chrome on Windows, and every device sees the same data. There are five sections, along the bottom of the screen:</p>
<ul>
<li><b>Accounts:</b> your net worth, every account grouped by type, and anything that needs attention, such as payments due or an account about to mature.</li>
<li><b>Scheduled:</b> what's coming up in the next 30 to 90 days with projected balances, and all your standing orders, direct debits and regular transfers.</li>
<li><b>Search:</b> find any transaction by words, date, category, amount or account.</li>
<li><b>Reports:</b> Overview (net worth, money in and out, spending by category), Custom (your own tables, saved, printed or sent to Excel), Investments (holdings, capital gains, pension allowance), Budgets, Planning (cash forecast, savings goals, retirement) and Tax (allowances, estimated tax and a summary for your tax return).</li>
<li><b>More:</b> settings, categories, rules, investments and prices, importing and exporting, backups, help and starting again.</li>
</ul>
<p>The <b>?</b> button at the top of the main screens opens the part of this help that goes with that screen.</p>`,
  },
  {
    id: 'privacy', title: 'Where your data is kept', html: `
<ul>
<li>Everything is kept in one file, <i>ledger.json</i>, in your own OneDrive, in <b>Apps › Finance</b>. Exports to Excel and Quicken are saved in the same folder.</li>
<li>The app signs in with your Microsoft account and has permission for that one folder only. It can't see any other files in your OneDrive.</li>
<li>Nothing is stored on GitHub, which only hosts the app's code.</li>
<li><b>The copy on your device:</b> so the app opens and works without a signal, each device keeps a copy of your ledger, <b>encrypted</b>. The key that unlocks it is made on that device, can't be read out or copied, and the browser only lets this app use it. Another app, website or person with the file can't read it. Signing out deletes the copy and the key. You can turn the copy off in <b>More › This device</b>; the app then needs a connection to open.</li>
<li>Receipts and statements you attach to transactions are saved in OneDrive, in <b>Apps › Finance › Attachments</b>, and nowhere else.</li>
<li>Screenshots and scans of statements are read on your device too; the images are never uploaded or kept.</li>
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
<li><b>Getting around:</b> the bar at the bottom takes you to each main section. Whenever you open something from another screen, a <b>‹</b> button at the top left takes you back to where you were, with your search or place in the list kept. On Windows, Alt+Left works too.</li>
</ul>`,
  },
  {
    id: 'accounts', title: 'Accounts', html: `
<ul>
<li>The green panel shows your <b>net worth today</b>: the total of every open account that counts towards net worth, in pounds. The small line shows the last two years, and the figure under it is the change over 12 months.</li>
<li>Accounts are grouped by type (current account, savings, ISA and so on), with a total for each group. Accounts in another currency show their own currency, and the totals convert them at the rates in Settings.</li>
<li>Under your net worth are three totals: <b>Available cash</b> (current and savings accounts), <b>ISAs</b> and <b>Pensions</b>. Tap one to jump to those accounts.</li>
<li>An account with no new entries or valuations for longer than its statements usually take (about a month for bank accounts and cards, three months for investments, a year for pensions and property) is marked <b>Updated … ago</b>, and a notice lists them.</li>
<li>Gold notices at the top point out scheduled payments waiting to be entered, accounts maturing within 60 days, and any currency that needs an exchange rate.</li>
<li>Tap <b>＋</b> at the top to add an account, or the green <b>＋</b> button to add a transaction.</li>
<li>Closed accounts are hidden under “Closed accounts” at the bottom, with their history kept.</li>
<li><b>Deleting an account:</b> open it, tap <b>Edit</b>, then <b>Delete</b>. If it has transactions, the app lists what will go (its transactions, scheduled payments and any transfers with other accounts, which changes those accounts' balances) and asks you to type DELETE. Undo works straight afterwards, and OneDrive's version history keeps the earlier file.</li>
</ul>`,
  },
  {
    id: 'details', title: 'Account details', html: `
<ul>
<li>Open an account and tap <b>Edit</b> to record its provider, account number, sort code, interest rate, maturity date, reference or roll number, and notes.</li>
<li>The account number is shown as its last four digits. Tap it to show the full number, and tap again to hide it.</li>
<li>To add a maturity date to a fixed-term ISA or savings account, open it and tap <b>Edit</b> (the <b>Maturity date</b> box is beside Interest rate), or open the details under the balance and tap <b>Add a maturity date</b>. The date then shows under the balance and on the Accounts screen, highlighted from 60 days before.</li>
<li><b>Opening balance</b> is the balance before the first transaction. Use a minus sign for money owed, such as a credit card or loan.</li>
<li><b>Property</b> and <b>Vehicle</b> account types hold things you own, valued from time to time (see Valuations).</li>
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
<li><b>Split</b> (next to Category) divides one payment between several categories, for example a supermarket shop that's partly groceries and partly household. Add a line for each part. The lines must add up to the amount; the box shows what's left to allocate. Reports, budgets and the tax report count each part under its own category.</li>
<li><b>Repeat this</b> (on a new transaction) turns it into a scheduled payment from the next date onwards.</li>
<li>Tap any transaction to change or delete it.</li>
</ul>`,
  },
  {
    id: 'registers', title: 'Registers and years', html: `
<ul>
<li><b>Future entries</b> (dated after today, such as scheduled payments entered early) are greyed and marked Due under the date. Use <b>Next 7 days</b> or <b>All</b> above the list to choose how far ahead they're shown; the balance including future-dated entries stays at the top.</li>
<li>An account's register lists its transactions newest first, with the running balance under each amount. Transactions dated in the future are faded and marked “due”.</li>
<li>The <b>last 12 months</b>, counted back from today, are always shown in full, whatever the calendar year.</li>
<li>Older transactions are folded into calendar years. Each year shows <b>＋</b>, the year, the number of transactions, money in and out, and the balance at the end of that year. Tap <b>＋</b> to open a year and <b>−</b> to close it. The app remembers which years are open until you close it.</li>
<li>The box under the account details filters that account as you type, across all years. <b>Advanced</b> opens Search set to that account.</li>
<li>The opening balance is shown at the very bottom.</li>
<li>A small ✓ next to the date means the transaction has been reconciled against a statement. Changing a reconciled transaction asks you to confirm first.</li>
<li>For pension, property and investment accounts, the balance at the top is the account's <b>value</b>: the latest valuation plus money paid in since, or holdings at their latest prices plus cash.</li>
</ul>`,
  },
  {
    id: 'scheduled', title: 'Scheduled payments', html: `
<ul>
<li>Use these for standing orders, direct debits, salary and regular transfers. Tap <b>＋</b> on the Scheduled screen, or tick “Repeat this” on a new transaction.</li>
<li>Like Quicken, <b>Scheduled payments</b> lists each one once, with its next date, how often it repeats and how many payments are left (or its end date). Tap one to change anything about it, including the amount, the next date and how often, or tap <b>Delete schedule</b> at the bottom to remove it. Payments already entered stay in the register.</li>
<li><b>Ends</b>: never, after a number of payments (for example 12 for a year of monthly payments), or on a date. The number counts down each time a payment is entered or skipped, and the schedule moves to “Ended” when it reaches zero.
<li>Choose how often: weekly, every 2 or 4 weeks, monthly, quarterly, every 6 months or yearly. Monthly payments keep to the same day, and move to the last day in shorter months.</li>
<li><b>Enter automatically</b> suits fixed amounts. When the app opens on or after the due date, it enters the payment and moves on to the next date, catching up on any it missed.</li>
<li>Without that, a due payment is highlighted with <b>Enter</b> and <b>Skip</b>. Enter lets you check the amount first, which suits bills that vary.</li>
<li>Ended schedules are kept under “Ended” at the bottom of the list, where you can still change or delete them.</li>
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
<li>Reports has five tabs along the top: Overview, Investments, Budgets, Planning and Tax. The rest of this section is about Overview; the others have their own sections below.</li>
<li>Choose the period at the top: the last 12 months, or any tax year. It applies to money in and out, spending by category, and category detail.</li>
<li><b>Net worth</b> shows the total at the end of each month. Use 1Y, 2Y, 5Y or All to change the range. Touch the chart to read a month's value. An account's opening balance counts from its first transaction.</li>
<li><b>Money in and out</b> compares each month's income with its spending. Transfers between your own accounts aren't counted. Touch a month to see the figures and the net.</li>
<li><b>Spending by category</b> lists the largest groups with their share of all spending. Tap “Other” to list every group.</li>
<li>Accounts in other currencies are converted to pounds at the rates in Settings. Accounts not counted in net worth (in their Edit) are left out of the net worth chart.</li>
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
<li>Use the arrows or the list to move between years. Choosing a tax year as the Reports period also moves this card to that year.</li>
<li><b>Savings interest</b> totals interest received in accounts included in tax calculations, against your personal savings allowance: £1,000 for basic rate, £500 for higher rate and £0 for additional rate taxpayers. Set your band on this card.</li>
<li><b>Dividends</b> totals dividends in those accounts against the dividend allowance for that year (£500 from 2024/25).</li>
<li><b>Paid into ISAs</b> totals money paid into ISA accounts against the £20,000 allowance. Interest, dividends and transfers from one ISA to another aren't counted.</li>
<li>Green means within the allowance, with the amount left. Red means over, with the amount over.</li>
<li>A transaction counts as interest or dividends because of its category. A category whose name contains “Interest” or “Dividend” counts automatically. You can set any category in <b>More › Categories</b>.</li>
<li>ISAs and pensions are left out automatically. For anything else that's tax-free, such as Premium Bonds, tick Tax-free in the account's Edit.</li>
<li>Amounts in other currencies use the rates in Settings, not the rate on the day, so treat them as estimates.</li>
<li>It doesn't cover the starting rate for savings or income held outside the app. Allowances can change in a Budget, so check gov.uk each April.</li>
</ul>`,
  },
  {
    id: 'settings', title: 'Settings', html: `
<ul>
<li><b>Each account's settings</b> are in its Edit: the currency it's held in, whether it's <b>tax-free</b> (ISAs, pensions, Premium Bonds, so its interest and dividends are left out of the tax report) and whether it <b>counts in net worth</b> (untick for money you hold for someone else; it still appears in money in and out). Changing the currency doesn't convert existing amounts, so only do it if the account was set up wrongly.</li>
<li><b>Your income tax band</b> is set on Reports › Tax.</li>
<li><b>Exchange rates</b> appear for each currency in use: how many pounds one unit is worth. Totals, charts and the tax report use them. Type them in, or tap “Fill in today's rates” for the European Central Bank's reference rates.</li>
<li><b>Share and fund prices</b>, <b>Lock</b>, <b>Alerts</b>, <b>Closed tax years</b> and <b>This device</b> are explained in their own sections.</li>
</ul>`,
  },
  {
    id: 'valuations', title: 'Valuations: pensions, property and other assets', html: `
<ul>
<li>Pensions, your home, a car and similar assets usually have a value rather than a running balance. Open the account and tap <b>＋ Add valuation</b> to record what it was worth on a date, for example from an annual statement or the provider's website.</li>
<li>The account's value is its latest valuation plus any money paid in or taken out since. So you can keep recording monthly contributions as transfers, and only add a valuation when you get a new figure.</li>
<li>The chart compares the value with <b>starting value + paid in</b>: the first valuation, plus everything paid in after it. The gap between them is the growth. Earlier history usually isn't recorded, so the first valuation is the starting point.</li>
<li>Tap “All valuations” to see, change or delete any of them.</li>
<li>Valuations count in your net worth, its chart and the Investments report. Accounts not valued for over a year are flagged on the Accounts screen.</li>
<li><b>Relief at source</b> (pension accounts): tick this if your provider adds basic-rate tax relief to what you pay, as most personal pensions and SIPPs do. The pension allowance then counts your payments plus the 25% added.</li>
</ul>`,
  },
  {
    id: 'investments', title: 'Investments, holdings and prices', html: `
<p><b>Inside your funds</b> (from Investments) opens your funds up into the companies, regions and industries they hold, and flags a company you own more than one way. To fill in a fund, open it there and <b>Choose the fund company's holdings file</b>: on the fund's page at iShares, Vanguard, L&amp;G, HSBC and others, download the full holdings list (CSV or Excel) and choose it. It's read on this device; every holding is read, with the regions and industries worked out from them, and the file's "as at" date is kept. For many ETFs you can instead <b>Fetch</b> by code (Alpha Vantage, your own key, only the code sent); fetched funds are then refreshed once a month when the app opens, two a day at most, and ETFs you hold with a code are tried once a month until one is found. Or copy the top holdings, regions and industries from the factsheet. When a fund's contents are over three months old, it's listed under <b>Due an update</b> and a note shows on Accounts. <b>Against an index</b> compares your yearly return on ISAs and investment accounts, allowing for money in and out, with the FTSE All-Share, 60% shares and 40% gilts, cash, or the FTSE All-World (fetched from a tracker fund's prices). Every share price fetched is kept in your file, so your history keeps growing: each daily fetch brings the last 100 days and adds any new ones. Older prices come from Alpha Vantage's free weekly prices, back about 20 years, for a few shares each day (or tap <b>Get them now</b> on Over time, or <b>Get older prices</b> on a share); they only fill in weeks before your first daily price. Price and value charts have <b>Week, Month, Year, 5 years and All</b>; the choice is remembered while the app is open.</p>
<p>More › <b>Investments</b> has three tabs: <b>Holdings</b> (each share or fund by its code, wherever it's held, with value and gain; the gain includes dividends and interest received), <b>Over time</b> (the total or each share on a chart, with a link to performance, allocation, dividends and capital gains on Reports › Investments) and <b>Prices</b> (enter, import or fetch prices, and see why any are missing).</p>
<ul>
<li>For an investment account (or an ISA or pension where you want to track each fund), record what you buy and sell. Open the account and tap <b>Buy</b>, <b>Sell</b>, <b>Dividend</b> or <b>More…</b> for reinvested dividends, interest, shares transferred in or out, and fees.</li>
<li><b>If you sold…</b> (on a share's page, when you hold it): choose the account, how many units and the price (today's to start), and this tax year or the next. It shows what you'd get, what those units cost you (by HMRC's matching: same day, 30 days, then the pool), the gain, the allowance left after sales already recorded, the rate (from your taxable income for that year in Reports › Tax, or your tax band in Settings), and the capital gains tax, with when it's due. It suggests how many units you could sell with no tax, and whether selling the rest after 5 April would cost less. In an ISA or pension it simply says there's no tax. Nothing is recorded until you tap <b>Record a sale</b>.</li>
<li><b>Import from your platform</b> (on Investments): instead of typing trades in, download your transaction history as a CSV from your platform (AJ Bell, Hargreaves Lansdown, Vanguard, interactive investor, Fidelity and others) and choose it. Pick the account it goes in. The file is read on this device, never sent anywhere. Lines are shown under <b>Trades</b> (buys, sells, reinvested dividends), <b>Income</b> (dividends, interest) and <b>Cash</b> (money in and out, charges), each marked <b>New</b>, <b>Already in</b> (the same kind of line with the same number of shares or amount, within 4 days) or <b>Check</b> (no number of shares, or no way to tell which share; pick it from your list). Shares are matched by ISIN, SEDOL or ticker, then by name, and any new ones are added with their code so prices can be fetched. Prices in pence are turned into pounds. If the columns can't be worked out from their headings, you pick which is which once, and it's remembered for files laid out the same way. Tick or untick lines, then <b>Add</b>. Importing the same file again adds nothing twice.</li>
<li>The first time, choose <b>＋ New investment…</b> and give its name, and its ticker (such as VWRL.LON) or ISIN if you know them.</li>
<li><b>Buy</b> takes units, price per unit and fees; the total comes out of the account's cash. <b>Sell</b> puts the proceeds, less fees, into the cash. Pay money into the account as a transfer first, just as you would in Quicken.</li>
<li><b>Reinvested dividend</b> adds units without any cash moving, and counts as dividend income for tax.</li>
<li><b>Shares transferred in</b> brings in a holding you already own, with what it originally cost, so gains are worked out properly.</li>
<li>The <b>Holdings</b> panel shows each investment's units, latest price, value and gain against cost, plus the account's cash. Tap a holding to see its price history and transactions.</li>
<li><b>Prices</b> (More › Investments › Prices): tap “Enter today's prices” to type them in, “Import prices” to paste a list or load a CSV (name, ticker or ISIN, price, and optionally a date), or “Fetch prices” if you've added an Alpha Vantage key in Settings. Fetching sends only the ticker. The free key allows 25 look-ups a day and covers London-listed shares and ETFs (ending .LON), but not most UK funds. If a ticker's fetched price is in pence, tick that option on the investment.</li>
<li>Without a recent price, a holding is valued at the price of its last transaction. Prices over a month old are flagged on the Accounts screen, with the reason: no share code (add one with Edit), not found under its code, the daily limit reached (tried again next time), or the key not accepted. Investments and prices shows the same against each one.</li>
<li>Reports › Investments shows the value of every investment, pension and property account, and your holdings by type.</li>
</ul>
<p><b>Share prices by code</b>: give each share its code (for London, just the code, such as SMWH; for other exchanges, the code with its suffix, such as AAPL or VWRL.LON). With a free Alpha Vantage key in Settings › More settings › Share and fund prices, prices update once a day when you open the app (you can turn this off), and the first time each share gets its last 100 days. London prices come in pence and are converted to pounds automatically, checked against what you paid. Only each share's code is sent, never what you hold. More › <b>Your shares</b> lists each share by its code with the number held, today's price and change, value and gain, and a chart of the total value or each share's value over a month, 100 days, a year or all the prices you have. Tap a share for its price chart and the value of your holding over time.</p>
<p><b>Shares you already hold</b>: More › <b>Add shares you hold</b> (or <b>Add shares I hold</b> on an investment or ISA account, or the link in New account). Choose the account they're held in, or make a new one (a broker, or share certificates), then the share's name, its ticker if you want prices looked up, the number of shares, what you paid (per share, or the total including costs) and the date. Optionally add today's price. Nothing is taken from any account's cash; the cost is kept for gains and capital gains tax. <b>Save and add another</b> keeps the same account and date for the next one.</p>`,
  },
  {
    id: 'gains', title: 'Capital gains', html: `
<ul>
<li>Reports › Investments › <b>Capital gains</b> lists every sale in the chosen tax year from accounts included in tax calculations, with proceeds, allowable cost and gain or loss.</li>
<li>Costs follow HMRC's share matching rules, in this order: shares bought on the same day as the sale; then shares bought in the 30 days after the sale (the “bed and breakfast” rule); then the average cost of everything else you hold in that investment (the section 104 pool). Each sale shows which rules applied. Holdings of the same investment in different taxable accounts are pooled together, as HMRC requires.</li>
<li>Fees on purchases add to the cost, and fees on sales reduce the proceeds.</li>
<li>Gains and losses for the year are totalled and set against the annual exempt amount (£3,000 from 2024/25). The Tax tab estimates the tax at 18% or 24%, depending on how much of your basic-rate band is left.</li>
<li>ISAs, pensions and accounts marked tax-free in their Edit are left out. A transfer of shares into an ISA (“bed and ISA”) is really a sale: record it as a sale in the taxable account and a purchase in the ISA.</li>
</ul>`,
  },
  {
    id: 'couple', title: 'Planning as a couple', html: `
<p>Turn on <b>Plan as a couple</b> in Settings to plan with a partner. Off, nothing about a partner shows anywhere, and every account counts as yours.</p>
<ul>
<li>Give your partner's name, date of birth, the income their own plan should pay them each month, and the age they retire. Tick married or civil partners for inheritance tax and pensions.</li>
<li>Each account's Edit then asks <b>whose it is</b>: yours, your partner's or joint. Add your partner's pots, final salary pensions and State Pension on Retirement › Pensions, under their name.</li>
<li>Your plan uses only your own and joint accounts; your partner's plan uses theirs. Joint accounts count half each for tax and inheritance; your partner's ISA payments don't use your allowance.</li>
<li><b>Your household</b> (from Retirement › Plan) shows your income together, year by year, a tip when one of you pays 40% while the other has basic-rate room, and <b>if one of you dies</b>: the survivor's own income, the spouse's share of a final salary pension (from that pension's own setting), and what's left of the other's pots and savings, spread over the years ahead.</li>
<li>Will it last? runs for your partner's plan too, and inheritance tax on the second death uses both estates and two sets of bands.</li>
</ul>`,
  },
  {
    id: 'costs', title: 'One-off costs', html: `
<p>Retirement › Plan › <b>One-off costs</b>: big costs on a date, such as a car, a kitchen, a wedding or a roof, on top of your monthly income.</p>
<ul>
<li>Give each an amount in today's money, the month, and whether it repeats (every few years, until a date if you like). It rises with prices to when you pay it.</li>
<li>The plan meets it in its year: first from cash, then in your plan's order, with any tax. If it can't, that year shows short.</li>
<li>Will it last?, the 6 April review and the plan report include them. The screen shows your odds with and without them.</li>
</ul>`,
  },
  {
    id: 'flow', title: 'Where it comes from, where it goes', html: `
<p>Retirement › Plan › <b>Where it comes from, where it goes</b> draws a year of money as bands: each source on the left, flowing into tax, spending and saving on the right.</p>
<ul>
<li><b>Last 12 months</b> uses your transactions, by category, leaving out transfers between your accounts.</li>
<li>Each <b>plan year</b> uses your income plan in today's money: your pensions, each pot (with its tax-free part), your accounts, then tax, spending split like your costs plan, one-off costs and anything left over or short.</li>
<li>“The figures” lists the same amounts.</li>
</ul>`,
  },
  {
    id: 'allowances', title: 'Allowances this tax year', html: `
<p>More › <b>Allowances this tax year</b> (also under Retirement › Each year, and from Reports › Tax) shows every allowance for the current tax year in one place, and what's worth doing before 5 April.</p>
<ul>
<li><b>Each allowance</b>, with a bar for how much is used: ISA (£20,000), pension annual allowance (£60,000, or £10,000 once you have taken taxable money from a pot, with carry forward from the last three years), the capital gains exemption (£3,000), the dividend allowance (£500), the personal savings allowance (£1,000 basic rate, £500 higher, none additional) and the gifts annual exemption (£3,000, plus last year's if unused). Tap one to see the detail behind it.</li>
<li><b>Worth doing before 5 April</b>: suggestions worked out from your own figures, biggest first. For example, money left in your ISA allowance and a taxable savings account it could come from; pension payments that get relief at your top rate; carry forward that's about to be lost; and savings interest or dividends over their allowance.</li>
<li><b>Bed and ISA</b>: selling shares you hold outside an ISA and buying the same shares straight back inside your ISA. You still own them, but from then on growth and dividends are tax-free. The sale counts for capital gains tax, so the app works out how many of one holding you can move with the gain covered by the exemption you have left, and within your ISA allowance. Your ISA provider usually does both in one step; paper share certificates need moving onto their platform first.</li>
<li>The figures come from your accounts, pensions and gifts in this app; money held elsewhere isn't counted. Your tax band comes from the income you've entered on Reports › Tax, or the band chosen there.</li>
<li>Suggestions, not advice. Check your own circumstances, or ask an adviser, before acting.</li>
</ul>`,
  },
  {
    id: 'annual-allowance', title: 'Pension annual allowance', html: `
<ul>
<li>Reports › Investments › <b>Pension annual allowance</b> totals what was paid into your pension accounts in the tax year, gross, and compares it with the annual allowance: £60,000 from 2023/24 (£40,000 before).</li>
<li>What counts: transfers into an account of type Pension (your own payments, grossed up by 25% if “relief at source” is ticked), plus deposits recorded in it directly, such as employer contributions. Interest, dividends and growth don't count.</li>
<li><b>Carry forward</b>: unused allowance from the previous three tax years can be added, oldest first. The table shows what's left from each, and the total you could pay in this year. Any unused allowance from three years ago is lost after 5 April, and from January the Accounts screen reminds you.</li>
<li>Tick <b>I've flexibly accessed a pension</b> if you've started taking taxable income from a pension pot. The money purchase annual allowance of £10,000 then applies, with no carry forward.</li>
<li>The tapered allowance for very high incomes isn't modelled, and the figures only include contributions recorded in the app. Check with your provider before making a large contribution.</li>
</ul>`,
  },
  {
    id: 'reconcile', title: 'Reconciling with a statement', html: `
<ul>
<li>Open an account and tap <b>Reconcile</b> at the top.</li>
<li>Enter the statement date and closing balance. Use a minus sign for an overdrawn balance or money owed on a card.</li>
<li>Every transaction up to that date that hasn't been reconciled yet is listed, with those already marked cleared ticked. Tick each one that appears on the statement and untick any that don't.</li>
<li>The <b>Difference</b> shows how far the ticked transactions are from the statement. When it reaches zero, tap <b>Finish</b>. The ticked transactions get a ✓ and the account remembers the statement balance and date as the starting point for next time.</li>
<li>If you can't find the difference, you can add an adjustment for it and finish anyway.</li>
<li>Once you've reconciled an account, the Accounts screen reminds you if it hasn't been reconciled for six weeks (you can turn this off in Settings › Alerts).</li>
</ul>`,
  },
  {
    id: 'bank-import', title: 'Importing bank statements and rules', html: `
<ul>
<li><b>Statement Inbox (quickest):</b> save statements into <b>OneDrive › Apps › Finance › Inbox</b> from any device: on iPhone or iPad, Share › Save to Files › OneDrive; on Windows, save or drag the file into that folder. A note appears on Accounts. Open <b>More › Statement Inbox</b>, check the account (it's recognised from an account number in the file name, the account number inside an OFX file, or what you chose last time for that bank's format) and tap Import. After you've checked the lines and imported, the file moves to Inbox › Imported, and you go back to the Inbox if there are more. CSV, OFX, QFX, PDF and screenshots all work.</li>
<li>Or go to <b>More › Import a bank statement</b> and choose the account first. Then pick one of three ways in.</li>
<li><b>Statement file:</b> download a statement from your bank's website as <b>CSV</b>, or as <b>OFX</b> or <b>QFX</b> (sometimes labelled Quicken or Microsoft Money format), or a <b>PDF</b> statement, and choose it. For CSV files, check which columns hold the date, description and amount. PDFs are read on your device; it works with statements you download (which contain text), not scanned paper, which you can import as an image instead.</li>
<li><b>Screenshot or scan:</b> choose one or more screenshots of your banking app or website, photos of a paper statement, or a scanned page. On iPhone or iPad you can take a photo there and then. The app reads the text on your device (nothing is sent anywhere) and picks out each line's date, description and amount. When screenshots overlap, lines that appear in more than one are imported once.</li>
<li><b>Credit card PDF statements</b> (such as American Express): only the transaction table is read. The lines are checked against the statement's summary, and the card shows the balance, minimum and due date. It then looks for the payment: from a current account, named after the card (such as American Exp or Amex), for exactly the balance, between the statement date and 10 days after the due date. A match is ticked to become a transfer to the card. If the only payment named after the card is for a different amount, perhaps keyed wrongly, both amounts are shown and you can correct it. If there's no payment yet, you can add the payment on the due date. Nothing changes until you tap Import. Some apps, such as First Direct, show the day's closing balance beside each date; when the sums between dates match, those balances are left out rather than imported as payments. The first time, it downloads about 7 MB of text-reading data.</li>
<li><b>Paste text:</b> paste lines copied from a website, a PDF statement, or text picked out of a photo (on iPhone, press and hold the text in a screenshot to copy it).</li>
<li>For screenshots, scans and pasted text, every line can be corrected before importing: date, description and amount. Whether money went in or out is taken from a minus sign, CR or DR, or the change in the balance column. Where none of those is shown, the direction is guessed and the line is marked <b>check</b>; tap <b>±</b> to flip it. Clear, straight images with one transaction per line work best. Dates without a year are given the most recent matching date.</li>
<li><b>No duplicates:</b> lines you've already entered, whether by hand, from an earlier import, from a scheduled payment or as a transfer from another account, are spotted (same amount within three days, or the bank's own reference for OFX files), marked “Already entered” and unticked. If you correct a line, it's checked again.</li>
<li>Each line gets a category from your <b>rules</b> first, then from payees you've used before, and then from <b>similar transactions</b> you've already entered. For example “COMPRA EN MERCADONA VALENCIA, CON LA TARJETA…” is matched to earlier Mercadona lines even though the town and card details differ. Lines matched this way say which earlier payee they were matched to. Change any before importing, or tap <b>Rule</b> to create a rule from that line, which is applied to the rest of the statement straight away.</li>
<li>Excel and Quicken imports also fill in missing categories from similar transactions; the message after importing says how many.</li>
<li><b>Your bank's format is remembered.</b> The first time you import a CSV file you check which columns are which; after that, files with the same columns go straight to the list. <b>Change columns</b> lets you set it up again.</li>
<li><b>Scheduled payments are matched.</b> A line that matches a scheduled payment due within a week (similar amount and payee) is entered as that payment, using the bank's date and amount, and the schedule moves on to its next date. If the app already entered an automatic payment and the bank's amount is different (a bill that changed), the entry is updated instead of added again.</li>
<li><b>Transfers are paired.</b> If the other half of a transfer was entered in another account as an ordinary payment (same amount, within 4 days), the two are linked into one transfer.</li>
<li><b>Rules</b> (More › Rules for categorising): each rule has conditions that must all match: words in the payee or description, words in the memo, an amount at least or at most, the account, money in or out, and days of the month. Then it sets the category, or turns the line into a transfer to or from another of your accounts, and can tidy the payee name (for example “TESCO STORES 2231” becomes “Tesco”), add a note to the memo, or mark the line to look at. Rules run top to bottom and the first match wins, so put a narrow rule (Amazon over £100 → Furniture) above a broad one (Amazon → Shopping) with the arrows. When you edit a rule it shows how many past transactions it matches; <b>Apply to those now as well</b> changes them too. A rule can be paused. Lines marked to look at are listed under <b>To look at</b>, with a note on Accounts, until you mark them done.</li>
<li>Imported lines are marked as cleared, ready for reconciling.</li>
</ul>`,
  },
  {
    id: 'upcoming', title: 'Coming up: payments in the next 30 to 90 days', html: `
<ul>
<li><b>Coming up</b>, the second tab on the Scheduled screen, lists everything due in the next 30, 60 or 90 days, day by day, from your scheduled payments plus any transactions you've entered with a future date.</li>
<li>Each line shows what the account's balance will be after it. Payments already due appear at the top with Enter and Skip.</li>
<li>If a current, savings or cash account is due to go overdrawn, a red warning shows the date and balance, and the Accounts screen warns you up to 30 days ahead.</li>
<li>Tap any payment in the list to change its schedule, or the transaction if it's already entered.</li>
<li><b>Changing an amount:</b> when you change the amount of a payment, the app asks whether to use the new amount for later payments to the same payee too: any later ones already entered, and the schedule. Answer “just this one” if it was a one-off.</li>
<li><b>Nothing is counted twice.</b> If you've already entered a scheduled payment with a future date (same account, amount and payee, within 4 days), it appears once, marked <i>entered</i>. Payments due today or overdue appear only under Due now, but still count in the projected balances.</li>
<li><b>Possible duplicates:</b> if the same payee and amount appear twice within 3 days, for example in two different accounts or from two schedules, both are marked <i>duplicate?</i> and listed in a box at the top with buttons to open each one, so you can delete the one you don't want.</li>
</ul>`,
  },
  {
    id: 'budgets', title: 'Budgets', html: `
<ul>
<li>Reports › <b>Budgets</b>. Add budgets one at a time, or make them by group from your last 12 months (link at the bottom of the costs screen).</li>
<li><b>Costs from my last 12 months</b> (Reports › Budgets): one line for each payee you pay from your current and savings accounts, over the last 12 calendar months including this one. A payment made in at least 3 months, and in most months from its first to its last, counts as monthly: its average over the months it was paid × 12. So £500 a month for 4 months is £6,000 a year. Anything else counts at what was paid. Credit cards and BBVA accounts are one line each, what you paid into them (including payments named after the card, such as American Exp), and their own transactions aren't counted. Transfers between your other accounts and money coming in aren't costs; a refund from someone you pay comes off their line.</li>
<li>Each line goes up by 3% a year, or 5% for credit cards and Wiltshire Council. Type a different figure beside any line, or your own yearly amount in place of the worked-out one; it stays until you tap Reset, which goes back to the figure from your last 12 months. Untick a one-off to leave it out. Your choices are saved in your file. At the bottom are the annual and monthly totals, then a table year by year to age 90 (it uses your date of birth from Pensions).</li>
<li>A budget can cover a whole group (for example everything under Bills) or a single category, with an amount per month.</li>
<li>Each bar shows spending so far against the budget: green when there's room, amber at 90% and red when over. In the current month, a marker shows where spending would be if it were spread evenly, so you can see if you're ahead of pace.</li>
<li>Use ‹ › to look at other months, or <b>Year to date</b> for January to the chosen month, against the budget for those months.</li>
<li>Split transactions count each part under its own budget. Transfers between your accounts and investment purchases don't count as spending.</li>
<li>Tap a budget to change or delete it, or to see the spending behind it. Over-budget categories are listed on the Accounts screen.</li>
</ul>`,
  },
  {
    id: 'planning', title: 'Cash forecast and savings goals', html: `
<ul>
<li><b>Cash forecast</b> (Reports › Planning) projects your current, savings, cash and credit card accounts together for 3, 6 or 12 months, using scheduled payments and anything already entered with a future date. It shows the lowest point and when it happens. Spending you haven't scheduled isn't included, so add regular bills as scheduled payments for the best picture.</li>
<li><b>Savings goals</b>: give a name, a target and optionally a date, and tick the accounts you're saving in. Progress is the current value of those accounts, plus anything saved elsewhere that you enter. With a date, it shows how much you need to put away each month, and how fast you've actually been saving over the last 6 months.</li>
<li><b>Retirement</b> is worked out under Retirement › Plan; the Planning tab shows its headline and a link.</li>
</ul>`,
  },
  {
    id: 'tax-estimate', title: 'Estimated tax and the tax-year summary', html: `
<ul>
<li>Reports › <b>Tax</b> shows your allowances (see “Tax year report” above), then <b>Estimated tax</b>.</li>
<li>Enter your other taxable income for the year, before tax: salary, pensions, rent and so on. That sets your tax band and personal allowance. Each tax year remembers its own figure.</li>
<li>The estimate works out tax on savings interest (after the starting rate for savings and the personal savings allowance), on dividends (after the dividend allowance) and on capital gains (after the annual exempt amount), in the correct order through the tax bands.</li>
<li>Rates used: dividends at 10.75%, 35.75% and 39.35% from 2026/27; savings at 20%, 40% and 45% until 2026/27 and 24%, 44% and 49% from 2027/28, as announced at Budget 2026 and still to be legislated; capital gains at 18% and 24%. Bands are for England, Wales and Northern Ireland. Scottish taxpayers' bands differ.</li>
<li>Tax on your other income is usually collected through PAYE, so the total is the extra tax on savings, dividends and gains.</li>
<li><b>Tax-year summary for your return</b> (also More › Tax-year summary) gathers what you need for self assessment: interest and dividends by account, capital gains with each disposal, pension contributions (gross), Gift Aid donations, ISA subscriptions and the estimate. Tap <b>Print or save as PDF</b>. On iPhone and iPad, use the share or print sheet to save the PDF to Files.</li>
<li>For Gift Aid to be included, set the category you use for charity donations to count as Gift Aid in More › Categories.</li>
<li>Check figures against your statements and tax certificates before filing.</li>
</ul>`,
  },
  {
    id: 'lock', title: 'Locking the app', html: `
<ul>
<li>Settings › <b>Lock (this device)</b>. Turn on Face ID, Touch ID or Windows Hello, set a PIN, or both.</li>
<li>The app then asks before showing anything when it opens, and again after it's been in the background for the time you choose (immediately, or after 1, 5, 15 or 60 minutes).</li>
<li>Lock settings are kept on each device, not in OneDrive, so set them up separately on your iPhone, iPad and PC. Face ID and Touch ID use the browser's passkey support, which recent iPhones and iPads offer in Safari and the Home Screen app; Windows Hello works in Edge and Chrome. If your device doesn't offer it, the app says so and you can use a PIN.</li>
<li>After five wrong PINs, or if you tap “Forgotten?”, the lock is removed and you're signed out. Sign in again with your Microsoft account to get back in. Your data isn't affected.</li>
</ul>`,
  },
  {
    id: 'backups', title: 'Backups', html: `
<ul>
<li>Once a week, the first time you open the app 7 days or more after the last backup, a copy of your ledger is saved in OneDrive, in Apps › Finance › Backups, named by date. Choose <b>Only when I ask</b> on the Backups screen to turn this off.</li>
<li>Every copy from the last 3 months is kept; older ones are thinned to the first of each month, so the folder doesn't keep growing.</li>
<li>The More screen shows the date of the last backup. It turns gold if it's more than a week old.</li>
<li>More › <b>Backups</b> lists them. Tap <b>Back up now</b> for an extra copy, for example before a big import.</li>
<li><b>Restore</b> replaces everything in the app with that copy, on every device, after you type RESTORE. What you had before is still in OneDrive's version history for ledger.json.</li>
</ul>`,
  },
  {
    id: 'alerts', title: 'Alerts', html: `
<ul>
<li>Alerts appear in gold at the top of the Accounts screen. Tap one to go to the right place.</li>
<li>Always shown: scheduled payments due, accounts maturing within 60 days, accounts due to go overdrawn within 30 days, categories over budget this month, investment prices over a month old, valued accounts not updated for a year, and currencies without an exchange rate.</li>
<li>Optional, in Settings › Alerts: payments over an amount you choose in the last seven days (£1,000 to start with); unused ISA allowance from 1 February to 5 April; pension carry-forward that's about to expire, from January to 5 April; and accounts not reconciled for six weeks.</li>
</ul>`,
  },
  {
    id: 'archives', title: 'Archives', html: `
<ul>
<li>An archive is a separate, read-only copy of old records, such as years of Quicken history, kept in its own file in OneDrive (Apps › Finance › Archives). It isn't linked to your current accounts in any way, so it doesn't change balances, net worth, reports, budgets or tax figures.</li>
<li>To create one, import a Quicken QIF file and choose <b>Save as a separate archive</b>, then give it a name, such as “Quicken 1999 to 2019”. Everything comes across as it was in Quicken, including investments and prices. You can create as many archives as you like.</li>
<li><b>More › Archives</b> lists them. Open one to see the dates it covers, its accounts with their final balances, and each account's register by year.</li>
<li><b>Search</b> inside an archive by words, account, category, dates and amount range.</li>
<li><b>Export to Excel</b> saves the whole archive as a workbook on your device. <b>Delete archive</b> removes it after you type DELETE; it can be recovered from the OneDrive recycle bin for a while.</li>
<li>Archives can't be edited. If you later want the history in your current accounts, import the same QIF file again and choose “Merge into my accounts”.</li>
</ul>`,
  },
  {
    id: 'custom-reports', title: 'Custom reports', html: `
<p>Reports › <b>Custom</b> builds tables you can save, print or open in Excel.</p>
<ul>
<li><b>Month by month:</b> each category down the side, each month across, with totals. Turn on <b>Group</b> to roll sub-categories up into their parent.</li>
<li><b>Compare two periods:</b> this tax year against last, or any two periods, with the difference in pounds and percent.</li>
<li><b>By payee:</b> how much you paid to, or received from, each payee, and how many times.</li>
<li>Choose the period (this or last tax year, this or last calendar year, the last 12 months or your own dates) and, if you like, just some accounts.</li>
<li><b>Save</b> keeps the settings under a name; they appear as buttons at the top of the tab. To delete a saved report, tap its button twice.</li>
<li><b>Excel (CSV)</b> downloads the table. <b>Print</b> prints it or saves it as a PDF.</li>
</ul>`,
  },
  {
    id: 'tidy', title: 'Tidying up: payees, categories and bulk changes', html: `
<ul>
<li><b>Change many transactions at once:</b> search for them, tap <b>Select</b>, tick the ones you want (or <b>All</b>), then choose <b>Category</b>, <b>Payee</b>, <b>Find and replace</b> in the payee and memo, <b>Mark cleared</b>, or <b>Delete</b>.</li>
<li><b>Payees</b> (More › Payees): every payee name with how often it's used. Rename one and every transaction with that name changes. Rename it to a name that already exists and the two are merged. <b>Forget</b> removes a name from the suggestions without changing any transactions.</li>
<li><b>Merging categories:</b> in More › Categories, tap a category and choose <b>Merge into…</b>. Its transactions, budgets and rules move to the other category and it is removed.</li>
<li><b>Undo:</b> after any change a dark <b>Undo</b> button appears for a few seconds. The app remembers your last 10 changes made on this device in this session. Undo also works after a bulk change or a merge. It doesn't reach back into changes made on another device.</li>
</ul>`,
  },
  {
    id: 'calendar', title: 'Reminders in your calendar', html: `
<ul>
<li>In <b>Scheduled</b>, tap <b>Add to calendar</b>. The app makes a calendar file of all your scheduled payments, with how often each repeats, and a reminder at 9am the day before.</li>
<li>On iPhone or iPad, open the file and choose <b>Add All</b>. On Windows it opens in Outlook or the Calendar app. A copy is also saved in OneDrive, in Apps › Finance, as <i>Scheduled payments.ics</i>.</li>
<li>The calendar gets a copy, so it doesn't change when you change a schedule here. If you change your schedules, delete the old events and add the file again.</li>
<li>Events show the payee and amount. Your calendar is stored by Apple, Microsoft or Google, so leave this out if you don't want amounts there.</li>
</ul>`,
  },
  {
    id: 'loans', title: 'Loans and mortgages', html: `
<ul>
<li>Set the account's type to <b>Loan</b> and enter what you owe as a negative opening balance.</li>
<li>Open the account and tap <b>Add loan details</b>: the interest rate, and either the monthly payment or how many months are left (the app works out the payment).</li>
<li>The account then shows when the loan will be paid off, how much interest is still to come, and how the next payment splits between interest and the balance. <b>Year by year</b> shows the full table.</li>
<li><b>Overpay each month</b> shows how much sooner you'd finish and the interest you'd save.</li>
<li><b>Set up monthly interest and payments</b> adds two scheduled items: the month's interest, worked out from the balance on the day, and your payment as a transfer from your current account. Interest goes to the category Mortgage interest or Loan interest.</li>
<li>The figures assume a fixed rate and monthly interest. Your lender's statement may differ by a few pence; reconcile against it and adjust if needed. Check for early repayment charges before you overpay.</li>
</ul>`,
  },
  {
    id: 'attachments', title: 'Receipts and statements', html: `
<ul>
<li>In any transaction, tap <b>Attach a photo or file</b>. On iPhone or iPad you can take a photo of a receipt there and then. PDFs work too, up to 25 MB.</li>
<li>Files are saved in your OneDrive, in Apps › Finance › Attachments, in a folder for that transaction. Remember to tap <b>Save</b> on the transaction.</li>
<li>Transactions with attachments show a paperclip in the register. Tap the file's name to view it; × deletes it from OneDrive.</li>
</ul>`,
  },
  {
    id: 'keyboard', title: 'Fast entry on Windows', html: `
<ul>
<li>On a wide screen, every register has an entry row at the top: date, payee, category, paid out, paid in and memo. Press <b>Tab</b> to move along and <b>Enter</b> to add it. The cursor goes back to the payee, ready for the next one, and the date is kept.</li>
<li>Type a payee you've used before and the category and last amount fill in.</li>
<li>To enter a transfer, pick the other account under <b>Transfer</b> in the category list.</li>
<li>Shortcuts: <b>N</b> new transaction, <b>/</b> search, <b>Esc</b> close a window, <b>Ctrl+Enter</b> save the open form.</li>
</ul>`,
  },
  {
    id: 'pensions', title: 'Pensions', html: `
<p><b>Retirement</b> has its own tab at the bottom, split into four: <b>Pensions</b> (each pension, and the pot growth chart), <b>Plan</b> (your income plan: what you take from each pot and when), <b>Will it last?</b> (the chance your plan lasts, tested on UK markets since 1900) and <b>Each year</b> (the 6 April review, allowances, the tax check, the plan report, tax-free cash, payments in against your allowance, inheritance tax, and annuities compared with drawdown). It keeps all your pensions together, whoever runs them. On the Accounts screen they appear as one line, with pots counting towards net worth at their value and final salary schemes at their transfer value.</p>
<ul>
<li><b>Your income plan</b> (top of Retirement › Plan) works it out for you, tax year by tax year, from your first final salary pension (or a date you choose). Set what you want each month after tax, in today's money. Your final salary pensions and State Pension come first. Then each pot or account you <b>Use</b> is drawn in your order, just enough to reach the target:
<ul><li>A pot: <b>up to the 40% line</b> (the most before income is taxed at 40%), or <b>paying 40% if needed</b>, or a % or £ a year. <b>Tax-free cash</b>: a quarter of each slice, until your lump sum allowance is used; or a <b>lump sum</b> in a tax year you choose, paid into an account (an ISA up to its £20,000 limit, the rest into savings) or spent that year, with the rest of the pot moved into drawdown, still invested and taxed in full when taken; or None if it's already been taken. <b>Already in drawdown</b>: money you've crystallised before, which is used first and taxed in full.</li>
<li>An investment account (not an ISA): dividends are taxed each year over the £500 allowance (10.75% basic rate, 35.75% higher), and gains when you sell, at 18% or 24% over the £3,000 exemption. Enter what you paid for what you hold; with no holdings and nothing entered, the plan guesses 70% of today's value. Neither the allowance nor the exemption is assumed to rise.</li>
<li>An ISA or savings account: <b>its interest, as needed</b> (the money stays), <b>its money, as needed</b>, or a % or £ a year. You can always keep a set amount, and top up an ISA each April from savings.</li>
<li><b>Suggest if short</b>: not used, but offered when there's a gap. <b>Keep</b>: left alone, such as a reserve.</li></ul>
The main screen shows each step with its amount, and when you fall short, ways to fill the gap, each with what it costs (more tax, or how long an ISA lasts), and a lower target that's met every year. <b>How it changes over time</b> shows a card for each period between incomes starting, and each pot's value to the end. <b>Order and pots</b> sets the order and how each is taken, with growth and charges (and a different charge from a date). <b>What can I take?</b> works out the most you can have each month, the same every year or more until an age and a lower amount after, while leaving the amount you choose at the end and keeping the pots you mark as a reserve; <b>Use this as my target</b> sets your plan to it. <b>What's left each month</b> sets your costs plan against this income, with your income staying the same, rising with inflation or rising with your costs; what's left can be saved into an ISA each April. Savings interest is taxed each year (24% basic rate from April 2027); thresholds are frozen to April 2031, then rise with prices.</li>
<li><b>If things go worse than planned</b>: your plan is tested with investments growing 2% a year less, inflation of 4%, and a 30% fall in the first year. The main screen says whether your target is still met in each case; <b>What can I take?</b> shows the safe monthly figure in each. Planning on the lowest gives you a margin.</li>
<li><b>What your family gets</b> (on What can I take? and the report): your pots, ISAs, savings and everything else at the end of the plan, less inheritance tax, in today's money. If you die at 75 or over, whoever inherits a pot also pays income tax on what they take out, after inheritance tax, at their own rate: choose 0%, 20%, 40% (to start) or 45%. Pension pots count from 6 April 2027. It also shows the result if you spent ISAs and savings before your pots. Bands are frozen to April 2031, then assumed to rise with prices; unused bands set under Estate are used.</li>
<li><b>This tax year</b>: what your plan takes from each pot this tax year against what you've taken (withdrawals entered in the pot), what's still to take before 5 April, and things to check: emergency tax on a first withdrawal, and the £10,000 money purchase annual allowance once you take taxable money while still paying in.</li>
<li><b>Will it last?</b> (from your income plan) tests your plan on real UK markets: shares, gilts, cash rates and inflation each year from 1900 to 2025 (to 2020 from the Jordà-Schularick-Taylor Macrohistory Database; 2021 to 2025 from the FTSE All-Share and FTSE Actuaries gilt indices, Bank Rate and ONS CPI, which take in the 2022 gilt crash and the inflation after it). Your plan, with its tax, charges, pensions and order, is run on 1,000 futures made by joining runs of 5 real years at random, so a bad year keeps the inflation and interest rates that came with it. Set <b>Plan to age</b> (90 to start), and show the answer as the <b>Chance it lasts</b> (the share of futures where your target is met every year) or a <b>Safe monthly amount</b> (the most you can take and still be 80%, 90% or 95% sure); <b>Use this as my target</b> sets your plan to it. <b>What your money could do</b> shows the middle outcome and the range 8 in 10 futures fall in, in today's money, with a bad case.
<ul><li><b>Annuity or drawdown?</b> buys an annuity with one pot when your plan starts, taking a quarter tax-free first (paid into an ISA or savings account in your plan), and runs each way on the same futures: your plan all in drawdown, all annuity at a level income, all annuity rising with prices, and half and half. Each shows the chance it lasts, the guaranteed income, and what's typically left at the end. An annuity can't run out, but usually stops when you die and can't be changed once bought.</li>
<li><b>Annuity rates</b>: typical rates are Hargreaves Lansdown's published examples of 10 December 2026, for a healthy person, single life with a 5-year guarantee (at 65, £8,110 a year level, or £5,630 rising with prices, per £100,000). Your own rate depends on age, health, postcode and the day. Get a quote from a broker or MoneyHelper's annuity comparison and enter it under "Annuity rates used"; the app remembers it with the date.</li>
<li><b>As long as you live, or to a fixed age</b>: the switch at the top. <b>To a fixed age</b> asks whether the money lasts to the age you set, however long you live. <b>As long as you live</b> also picks a lifetime in each future, from the ONS national life tables for 2022 to 2024 (modelled, with mortality improving 1.2% a year), and counts the plan as lasting if your target is met for as long as you're alive (either of you, planning as a couple). <b>How long you might live</b> shows the chance of reaching 85, 90 and 95, and a chart of the chance your money still lasts at each age beside the chance you're alive. Set your sex and health (better or worse than average) there. A guide, not a forecast.</li>
<li><b>Both of you, on the same futures</b> (planning as a couple): each future picks when each of you dies and runs both your plans on the same years. It shows the chance it lasts while both of you are alive, for your partner if you die first, and for you if they die first. When one of you dies, the household's spending falls to the share you choose (two-thirds to start), the State Pension of the one who died stops, their pots and savings pass to the other, and the survivor gets the widow's share of a final salary pension, as set on each pension.</li>
<li><b>Delay your State Pension?</b> (on If the State Pension changes): try claiming at your State Pension age or one to three years later. Each year you put it off adds just under 5.8% (1% for every 9 weeks), for life, rising with prices. It shows what you give up, the age it pays back by and your chance of reaching that age, and your odds for as long as you live. <b>Use this in my plan</b> keeps it. Check gov.uk before deciding: deferring can affect Pension Credit and some other benefits.</li>
<li><b>If the State Pension changes</b>: test your plan if the State Pension starts a year later, is 20% less, rises only with prices (no triple lock), or doesn't come at all, alone or together. It shows the chance it lasts and your safe amount with today's rules and with the changes. <b>Keep these in my plan</b> uses them everywhere (a note on Plan says so); you can go back to today's rules on the same screen.</li>
<li><b>How you take your money</b>: four ways, each tried on the same futures. <b>Your target</b> (a set amount after tax, rising with prices, until the money runs out); <b>with guardrails</b>; <b>a % of your pots each year</b> (4% of what your pots and investments hold each April); and <b>spread over your remaining years</b> (what's invested, spread over the years left in your plan, assuming 2% a year above prices). Your final salary and State Pensions come on top in every way. It shows the chance your own target is met every year, a typical month, the lowest month in a bad future (1 in 10) and what's left at the end. The last two can't run out, so what matters is how low income gets. <b>Use this in my plan</b> makes every plan screen use it; a note on Plan says so.</li>
<li><b>Every start year since 1900</b>: your plan started in each year with what actually followed, coloured by whether it lasted. Tap a year for what happened, and see the hardest starts.</li>
<li><b>What improves your odds</b>: guardrails, a lower start, spending less from 75, keeping a smaller pot in reserve (or using it), and more or fewer shares, each tried on the same futures and ranked. <b>Use this</b> changes your plan.</li>
<li><b>Guardrails</b>: after a year when your investments fall, spend a set % less the next year, but never below a floor you choose; and optionally a 10% rise in a year when your investments are 20% above where your plan expected. When they're on, the odds and safe amounts use them.</li>
<li><b>How your money is invested</b>: the share of each pot and ISA in shares (the rest in gilts), or Cash for a cash ISA. Savings earn cash rates.</li>
<li>In these runs, final salary pensions rise with prices up to 5% a year (none if yours has no increase), the State Pension by at least 2.5%, and tax thresholds follow prices after April 2031. When the plan would fall short, it also draws on pots and accounts set to Suggest if short, paying 40% if it must, but never on those you Keep. Everything is worked out on your device. Past returns don't promise future ones. Data: the Jordà-Schularick-Taylor Macrohistory Database (macrohistory.net), shared under CC BY-NC-SA 4.0.</li></ul></li>
<li><b>Scottish taxpayer</b>: tick <b>I pay Scottish income tax</b> on Retirement › Pensions. Pensions and earnings are then taxed at Scottish rates (19% starter to 48% top; 2026/27 as set, 2027/28 as proposed at the Scottish Budget, and later years as 2027/28), and the plan's line moves to where 42% starts (£43,662). Savings and dividends keep UK rates and bands. The tax estimate on the Tax tab uses them too.</li>
<li><b>The personal allowance</b> falls by £1 for every £2 of income over £100,000, so income between £100,000 and £125,140 is taxed at an effective 60%; the plan includes this.</li>
<li><b>Your 6 April review</b> (from your plan): each April, see last tax year against the plan you saved a year before (planned and taken from each pot, expected and actual balances, how your investments did, and the chance it lasts then and now), and this year's plan: what to take from each pot, any lump sum, and the tax. If guardrails are on and your investments fell, it shows this year's lower amount. <b>Save this year's review</b> keeps it to compare next April. From 6 April, Retirement › Plan tells you when it's due.</li>
<li><b>First time</b>: with no plan set yet, your income plan asks three questions (how much a month, from when, and which pot first) and builds the rest. <b>Skip</b> goes straight to every control.</li>
<li><b>Check the tax</b> (from your plan): enter a year's pension income (it starts with your plan's), see the app's working band by band, then type the same figures into HMRC's <b>Estimate your Income Tax</b> on GOV.UK and enter HMRC's answer to compare. HMRC's calculator covers the current tax year.</li>
<li><b>Spreadsheet for an adviser</b> (on the plan report): a CSV file with your assumptions, guaranteed incomes, each pot and account, and every tax year: what's taken from each, tax-free parts, taxable income, tax, income after tax, target, and balances. It's saved to your device; share it only if you choose.</li>
<li><b>Pension statements</b>: on a pension's screen, <b>Import a statement</b> reads a PDF or screenshot on your device and finds the value and its date (or, for a final salary pension, the pension a year, the age it's for and any lump sum), plus the yearly charge and plan number. Check them, then save: the value is added to the pension's history, and a different charge or a new plan number can be updated too. Statements saved to the Statement Inbox in OneDrive work the same way, and the plan number is used to match the next one.</li>
<li><b>Care costs</b>: tick <b>Allow for care costs later in life</b> to add a yearly cost from an age, rising like your target.</li>
<li><b>Saved plans</b>: save your plan by name and compare versions side by side: target, whether it's met, tax, 40% years, what's left, what your family gets, and the early-fall test. <b>Use</b> makes a saved plan your plan.</li>
<li><b>Plan report</b>: one page with the summary, assumptions, how the income is made up, the stress tests and every year. Print it or save it as a PDF from the print screen, to share with an adviser or family.</li>
<li>On Retirement › Plan, your income plan comes first. The older view, which compares annuity and drawdown for each pot, is folded underneath; it spreads each pot evenly in today's money, so its figures differ from your plan.</li>
<li><b>Tax-free cash without a lump sum:</b> you can take the tax-free quarter of a pot as a lump sum, or take no lump sum and have a quarter of every payment tax-free instead. Choose under Retirement › Plan › Change (or the tax-free cash card on Retirement › Each year). With no lump sum, each year you get your personal allowance <b>plus</b> the tax-free quarter of what you take from your pots, until you've used the lump sum allowance (£268,275 across all your pensions) or the pots are empty. The year-by-year table shows the tax-free part. An annuity's income is all taxable, so its tax-free quarter is paid as cash when you buy it; final salary lump sums also use the allowance.</li>
<li><b>What tax-free cash saves you</b> (Retirement › Each year) compares the income tax and the money you keep to the end of your plan three ways: no lump sum, a lump sum at the start, and no tax-free cash at all. The year-by-year table's Tax saved column shows the saving each year. Figures are income tax only: there's no National Insurance on pension income, including the State Pension and annuities.</li>
<li><b>Annuity or drawdown, pot by pot:</b> on Retirement › Plan, open a pot under Where it comes from (or open the pot itself) and tap <b>Change how</b>. Choose <b>Drawdown</b> (the pot stays invested and you take money out), <b>Annuity</b> (the pot buys a guaranteed income for life) or <b>Both</b> (a share of the pot buys an annuity at the age you choose, the rest is drawn down). For an annuity, pick level, rising with inflation or rising 3% a year; the rate starts at a typical 2026 best-buy rate for that age, or type a quote you've had.</li>
<li><b>Drawdown phases:</b> take a percentage of the pot or a set amount for a few years, such as 6% a year from 60 to 67 to bridge the gap before the State Pension. Outside the phases, what's left is spread evenly to the end of your plan. If a phase would empty the pot, it says at what age.</li>
<li><b>Compare options</b> shows the pot's income at a few ages, everything it pays to the end of your plan, and what's left, for your plan and for all drawdown, all annuity (level or rising), half and half, and a bridge to the State Pension. A short summary at the top says which option gives you the most and why. Options are ranked by <b>After tax, in all</b>: everything that pot pays you to the end of your plan, including tax-free cash, less the extra income tax it adds to the tax on your other pensions. The best is highlighted in green; labels show which pays the least tax and which leaves the most to pass on. <b>What the numbers mean</b> explains each figure. Tap <b>Use this</b> to adopt one. An annuity keeps paying after the end of your plan; drawdown assumes steady growth, which real markets don't give.</li>
<li><b>Adding a pension:</b> tap ＋ and choose <b>Pension pot</b> (personal pension, SIPP or most workplace pensions) or <b>Final salary</b> (defined benefit or career average). Each has its own form. If you set one up as the wrong kind, open it, tap Edit and use the link at the bottom to change it.</li>
<li><b>Pots:</b> tap <b>Update value</b> on a pot, or <b>Update pot values</b> on Retirement › Pensions to enter several at once for the same date. Add values as often as you like, for example after a big market move.</li>
<li><b>Pot growth:</b> Retirement › Pensions shows a graph of each pot (or all together) over 1, 3 or 5 years or everything, with each pot's value listed underneath. Each pot also has its own graph of value against money paid in, its change since the previous value, and growth a year. Growth allows for money paid in or taken out and when, like a savings rate; payments into a relief-at-source pension count with the 25% the provider adds.</li>
<li><b>Final salary statements:</b> tap <b>Add statement</b> and enter the statement date, the estimated pension a year and whether it's for the normal pension date, a given age or a given date, plus any lump sum and the transfer value (the pot size). If the statement gives estimates for several ages, add each as its own statement with the same date.</li>
<li><b>Final salary growth</b> compares estimates on the same basis (for example, always from age 65), and the transfer value's growth is shown separately, each with a graph.</li>
<li><b>When you can take them:</b> a timeline of each pension's date, with your age once you add your date of birth. For final salary schemes it uses the age or date of the latest estimate. The minimum age for taking a pension pot is 55, rising to 57 on 6 April 2028 unless your scheme gives you a protected pension age.</li>
<li><b>To do</b> on each pension reminds you when a value is over a year old, when to check your nomination (who gets the pension if you die), and when a date looks too early.</li>
<li>Payments into a pension are still entered as transfers from your bank account. <b>Payments in and out</b> on each pension opens them.</li>
</ul>
<h3>State Pension</h3>
<ul><li>Add it from Retirement › Pensions with the weekly forecast and National Insurance years from gov.uk/check-state-pension. The start date is worked out from your date of birth (State Pension age is rising from 66 to 67 for people born on or after 6 April 1960); you can set it yourself in Edit.</li></ul>
<h3>Retirement income</h3>
<ul>
<li>Choose a retirement age, growth, inflation and how long the money should last. The chart shows each year's income from the State Pension, final salary pensions and your pots, with the amount after income tax as a dashed line. <b>Year by year</b> lists the figures.</li>
<li>Everything is in today's money. Each pot is taken from its own <b>Take from</b> date (set it under <b>Where the money comes from</b>, or in the pot's Edit); pots without one are taken at the retirement age. Until then a pot grows at your growth rate less its charges and inflation, with its typical monthly payment in (the middle month of the last year, so a one-off transfer in isn't counted as regular). From that date it pays a level income until the age you chose, using up the pot. <b>Where the money comes from</b> shows these steps for every pension. Final salary and State Pension are paid for life.</li>
<li><b>Today's money or with inflation:</b> the switch above the figures shows the income either in today's money (what it would buy now, so a pension rising with inflation stays level) or in the pounds of each year, rising with the inflation rate you set.</li>
<li><b>How each pension increases:</b> tap a final salary scheme or the State Pension under Where it comes from (or use its Edit) and choose: in line with inflation, with inflation up to a cap (for example CPI capped at 5%), a fixed % each year, or no increases. A cap or fixed rate below inflation makes the pension fall behind in today's money, and the chart shows it sloping down.</li>
<li><b>Growth for each pot:</b> set a pot's own growth rate under Where it comes from or in its Edit, for example lower for a cautious fund. Leave it blank to use the plan's rate.</li>
<li><b>Tax-free cash:</b> choose for each pot whether to take it (under Where it comes from, or in the pot's Edit). Take a quarter of a pot at the start, or a quarter of each payment tax-free, up to the lump sum allowance (£268,275 across all pensions). The Tax-free cash card shows how much of the allowance is left; tap <b>Already taken</b> to record any you've had.</li>
<li>Income tax uses this year's rates for England, Wales and Northern Ireland.</li>
</ul>
<h3>Each pot</h3>
<ul>
<li><b>Looking ahead</b> shows the pot's likely value at the date you plan to take it. Set how much goes in each month in Edit, or leave it to use the last year's average.</li>
<li><b>Charges</b> shows roughly what the yearly charge costs in pounds.</li>
<li><b>Paid in by tax year</b> splits your payments, tax relief and your employer's. Use <b>Record payment in</b> for money that doesn't pass through your bank (employer payments, ones from your pay); tick “every month” to schedule it.</li>
<li><b>Record a withdrawal</b> enters money taken out, with the tax-free part and the tax deducted. The pot then shows what you've taken this tax year and how long it could last at that rate. Taking taxable money from a pot for the first time triggers the £10,000 money purchase annual allowance; the app notes the date and uses the lower allowance in <b>Paid in</b>.</li>
<li>Attach a statement or screenshot to any value or statement; it's saved in your OneDrive.</li>
</ul>
<h3>Final salary extras</h3>
<ul><li><b>Taking it earlier or later</b> shows the yearly pension and lump sum at different ages, using a cut for each year early and an increase for each year late (4% and 5% unless you set your scheme's figures in Edit). Set the age you plan to take it to use that in your retirement income. The spouse's pension is shown in pounds.</li></ul>
<h3>Inheritance tax</h3>
<ul><li>From 6 April 2027 most unused pension pots count as part of your estate. The card adds your pots to everything else you own and compares the total with the nil-rate band (£325,000) and the residence nil-rate band (up to £175,000 when a home goes to children or grandchildren), both frozen until April 2031. It's a rough guide for one person; it leaves out spouse exemptions, gifts and reliefs.</li></ul>`,
  },
  {
    id: 'money-in', title: 'Money coming in, and selling a property', html: `
<p>Retirement › Plan › <b>One-off costs and money in</b>. <b>Add money coming in</b> for an inheritance or a lump sum: an amount in today's money, a date, and the account it goes into. Your plan adds it there on that date and Will it last? includes it.</p>
<p><b>Sell a property</b> works out what you'd keep:</p>
<ul><li>The sale price (it starts at the property's latest value), less selling costs, less the mortgage linked to the property.</li>
<li>Capital gains tax for each owner: the gain is the sale price less selling costs, what you paid (including stamp duty and buying costs) and improvements, less any tax-free part (main home relief, if either of you ever lived there as your main home: an accountant can tell you how much). Owned jointly, each of you is taxed on half. Each person gets £3,000 tax-free, then pays 18% on the part that fits in their unused basic-rate band and 24% above (2026/27).</li>
<li>Your taxable income that year comes from your plan, or what you enter; your partner's from what you enter. If completion is between January and 5 April, it compares completing after 6 April, when your income may be lower.</li>
<li>If the property isn't let, enter the running costs you'd stop paying (council tax, insurance, upkeep): your plan spends less by that much from the sale. If it is let, the screen shows the rent you'd stop getting, from your records.</li>
<li>Capital gains tax on UK property must be reported and paid within 60 days of completion. A guide, not advice: check with an accountant before you sell.</li></ul>
<p><b>How your target compares</b> (Plan): your income target against Pensions UK's Retirement Living Standards: minimum, moderate and comfortable, for one or two-person households, after tax and assuming no rent or mortgage. Planning as a couple, it also compares what you'd spend on your own after one of you dies.</p>`,
  },
  {
    id: 'charges', title: 'Charges, spread and refunds', html: `
<ul><li><b>What your charges cost</b> (Investments, or More › Investments): what each pension, ISA and investment account charges a year in pounds, and over your whole plan in today's money. Type each account's total charge (the fund's ongoing charge, or OCF, plus the platform or product charge) straight in; it's the same figure the plan uses. Enter a fund's OCF on the fund (Investments › Prices › Edit) and the account shows its fund charge as a guide. Where an account charges over 0.6%, it shows what 0.25% would save a year and what it does to Will it last?. Check exit fees and guarantees before moving an older pension.</li>
<li><b>How spread out you are</b>: cash over the £120,000 savings protection limit with one banking group (per person; Lloyds, Halifax and Bank of Scotland count together, as do HSBC, first direct and M&S Bank, and Santander and Cahoot; others go by each account's provider, or the group you set, so check at fscs.org.uk); the biggest company you own, through your funds and directly; one share being most of the shares you hold; one part of the world being most of your investments; and one pension provider. High ones show as a note on Accounts.</li>
<li><b>Refunds to come</b> (More › Everyday): open a payment and tap <b>I've sent this back</b>, with the amount and the date you expect it by (30 days to start). When money comes into the same account from a payee with the same name, within 10% of the amount, it's matched and ticked off. A late one shows as a note on Accounts. No notifications. <b>Is this a refund?</b> Money coming in from someone you paid in the last 90 days, within 10% of what you paid, is asked about at the top of Refunds to come, with a note on Accounts, even if you didn't mark the payment. <b>Yes</b> links the two, gives the money in the payment's category (so your spending isn't overstated) and shows it as arrived. <b>No</b> means you're never asked about it again. <b>It's a refund for something else…</b> lets you pick the payment yourself. Pay, transfers, regular money in and money in from a payee who pays you often are left out.</li></ul>`,
  },
  {
    id: 'score', title: 'How complete is your plan?', html: `
<p>Retirement › Plan shows how complete your plan is, until it reaches 100%. Tap it for what's left, biggest first: your date of birth, every pension and its value in the last year (worth more points the bigger the pot), your State Pension forecast, a final salary statement from this year or last, your income target, a costs plan, how your investments are invested, the order of pots, your tax settings, your sex for life expectancy, guardrails, your estate, your partner's details when planning as a couple, and the 6 April review. Points are for how much each gap could change the plan's answers, not how much work it is. Tap one to go straight there.</p>`,
  },
  {
    id: 'docs', title: 'Documents', html: `
<p>More › Records › <b>Documents</b> keeps policies, statements, your will, deeds and other papers in <b>OneDrive › Apps › Finance › Documents</b>, a folder for each group, like everything else in the app: nothing is stored anywhere else.</p>
<ul><li><b>Add a document</b> takes a PDF, picture, Word or Excel file; <b>Scan with camera</b> takes a photo on iPhone or iPad. Give it a name and a group (Pensions, Insurance, Property and legal, Tax, Banking and savings, Health and care, Other), and optionally a date, a note and a renewal date.</li>
<li><b>Linked to</b> an account, it shows on that account too, so a pension statement appears on its pension.</li>
<li>Renewals in the next 60 days are listed at the top. They show on screen only: there are no notifications.</li>
<li><b>Renewals</b> (More › Everyday) brings together renewal dates on documents, maturity dates on savings and bonds, and ones you add (car insurance, broadband, a mortgage's fixed rate ending). Each shows what you last paid a payee with a matching name, a year or a month, and the change on the year before. <b>Renewed</b> or <b>Switched</b> records the new cost (and provider) and moves it to the next date; they're listed under Done with the saving or rise. A note shows on Accounts from 30 days before. Give payee words if the payee's name doesn't match the provider.</li>
<li>Search finds a document by its name, note, group or account. Tap one to open it, change its details, replace the file or delete it (which removes the file from OneDrive too).</li>
<li>Payslips, P60s and P11Ds stay in Pay records.</li></ul>`,
  },
  {
    id: 'pay', title: 'Pay records: payslips, P45s, P60s and P11Ds', html: `
<p>More › <b>Pay records</b> keeps your payslips, P45s, P60s and P11Ds as PDFs, to open whenever you need them.</p>
<ul><li><b>Choose PDFs</b>: one or more at once. A PDF holding many payslips is split into one PDF for each pay date (a payslip running over two pages stays together), and any P60s and P11Ds in it are saved separately, named by tax year. They're read on this device only to find the dates.</li>
<li><b>Pictures</b> (a photo or screenshot, PNG or JPEG; HEIC on an iPhone) can go in too: the text is read on your device and each is saved as a one-page PDF. If the date can't be read from the picture, you're asked for it before saving.</li>
<li><b>P45s</b> are recognised from their wording ("Details of employee leaving work"), their parts kept together as one PDF, named by the leaving date (for example P45 2027-01-31.pdf) and filed in the tax year you left, beside that year's P60 and payslips, in OneDrive › Apps › Finance › Attachments › pay › P45s.</li>
<li>P60s and P11Ds are recognised from their wording, the PDF's title, or what's typed into the form, and named by tax year. Anything with no date, or not recognised, is listed before saving for you to choose what it is and its date or tax year.</li>
<li>Each is saved in OneDrive › Apps › Finance › Attachments › pay, and listed by tax year. Tap one to open it. <b>Change</b> corrects what it is and its date or tax year (it's renamed and moved in OneDrive); × deletes it (from OneDrive too). Saving one with the same name again replaces it.</li></ul>`,
  },
  {
    id: 'receipts-home', title: 'Scanning receipts and customising Accounts', html: `
<p><b>Deleting old transactions</b>: open the account, tap <b>Edit</b>, then <b>Delete this account's transactions between two dates</b>. Choose To (and From, or leave it empty to start at the first one); both dates are included. It shows how many will go before you confirm. Only that account changes: a transfer with another account (such as a card payment from your current account) stays in that account as an ordinary payment, so its balance doesn't move. Tick <b>Keep today's balance the same</b> so the opening balance takes up what's deleted. You can undo straight afterwards; after that they're gone for good.</p>
<p><b>Credit cards</b>: spending on a card is money out (shown with a minus), and a payment to the card, such as from your current account, is money in. What you owe is a negative balance. Many card exports print spending as positive; when importing to a credit card, the app spots this and turns the lines round, and says so (<b>Keep it as printed</b> undoes it). If entries already saved are the wrong way round, the card's screen says so: <b>Turn them round</b> fixes them all at once, and can turn round the opening balance too. Transfers from your other accounts are left as they are.</p>
<p><b>At a glance or All accounts</b>: the switch at the top of Accounts. <b>At a glance</b> shows your net worth and its totals, anything to look at, this month's spending so far against the same days last month (with the three biggest categories), payments coming up in the next two weeks, your income plan in one line, and your favourite accounts. <b>All accounts</b> is the full list. Each device remembers its own choice, so your phone can show At a glance while your computer shows everything.</p>
<p><b>Arrange cards</b> (at the foot of At a glance): choose which cards show and their order: To do, This month, Coming up, Your plan, Favourites, Allowances, Your shares, Budgets, and Household when planning as a couple. Each device keeps its own; Reset puts back the standard set.</p>

<ul>
<li><b>Scan a receipt:</b> in a new transaction, tap <b>Scan a receipt</b> and take or choose a photo. The receipt is read on your device: the shop becomes the payee, and the total and date are filled in. The photo is attached and saved in your OneDrive. Check the figures before saving.</li>
<li><b>Customise this screen:</b> at the bottom of Accounts. Turn the net worth chart, reminders and closed accounts on or off, choose favourite accounts to show first, and pin saved reports (from Reports › Custom) as buttons at the top.</li>
</ul>`,
  },
  {
    id: 'review', title: 'Monthly review, regular payments and what if', html: `
<ul>
<li><b>Monthly review</b> (More › Monthly review) sums up a month: money in, money spent and what you saved, compared with the month before and the same month last year. It lists spending by category, payments worth a look (a new payee of £50 or more, or much more than you usually pay that payee), price rises on regular payments, your biggest payments and the change in net worth. Use the arrows to move between months. Transfers between your own accounts and pension accounts aren't counted.</li>
<li><b>Year in review</b> (More) does the same for a calendar year: money in, spending and savings against the year before, a month-by-month chart, the best month for saving and the month with most spent, spending by category and the biggest payments. In January a note on Accounts says last year's is ready.</li>
<li><b>Calendar</b> (Scheduled › Calendar) shows a month of scheduled payments: the ones already entered and the ones still to come. Days with more going out are shaded darker; tap a day to see its payments, and tap one to open it.</li>
<li><b>Rising faster than prices</b> compares each category over the last 12 months with the 12 before, and lists those that rose by more than inflation plus 2%.</li>
<li><b>Regular payments</b> finds payments to the same payee from the same account at a weekly, monthly, quarterly or yearly interval with similar amounts, and shows what each costs a year, the next expected date and whether the last payment went up. Ones without a schedule are marked; set one up from Check-up. Tap one to see its payments.</li>
<li><b>What if…</b> works through four questions: paying extra off a loan or mortgage (from its loan details), retiring earlier or later (using your Pensions settings), a big purchase (what the money might have grown to, using the growth and inflation from your retirement assumptions), and moving savings into an ISA (tax saved at your savings tax rate).</li>
<li><b>Savings goals</b> (Reports › Planning) now show how much the goal's accounts have grown each month over the last 6 months, and when you'll reach the target at that rate.</li>
</ul>`,
  },
  {
    id: 'devices', title: 'Installing, bigger screens, accessibility and set-up', html: `
<ul>
<li><b>Install:</b> More › Install the app. On Windows in Edge or Chrome it installs in one tap, with its own window, Start menu entry and taskbar icon. On iPhone and iPad, open it in Safari, tap Share, then Add to Home Screen. The row disappears once you're using the installed app.</li>
<li><b>iPad and computer:</b> on screens at least 1,024 pixels wide (an iPad held sideways, or a computer), the sections sit in a sidebar and overview screens such as More, Monthly review, What if, Property and Inheritance tax show cards in two columns.</li>
<li><b>Keyboard and screen readers:</b> Tab moves between rows and buttons, Enter or Space opens them, and Escape closes a pop-up. Pop-ups keep the keyboard inside them and return you to where you were. Charts are described by their titles, and the figures are always in the text beside them. If your device is set to reduce motion, animations are turned off.</li>
<li><b>More than one person:</b> anyone with a personal Microsoft account can sign in and gets their own, completely separate file in their own OneDrive. On a shared iPad or PC, each person has their own encrypted offline copy and their own lock. Use <b>More › Switch user</b> to change between people; offline, the app asks whose accounts to open. Signing out removes only your own copy and lock.</li>
<li><b>Guided set-up</b> (More, or on a new file) walks through your date of birth and income, your accounts and today's balances, bringing in history, pensions, and backups and the lock. You can skip any step and come back.</li>
</ul>`,
  },
  {
    id: 'records', title: 'Activity log, closed tax years and file check', html: `
<ul>
<li><b>Activity log</b> (More › Activity log) lists each change: what it was, when, and on which device. It keeps the last 1,000, inside your file in OneDrive. Give each device a name in Settings › This device (it starts as iPhone, iPad, Windows PC and so on). Tap a device to see only its changes.</li>
<li><b>History</b> (at the foot of a transaction, and in an account's or investment's Edit): every change since version 1.93, with what it was before and after, when and on which device. <b>Change back</b> undoes just that change. <b>Deleted transactions</b> (top of the Activity log) lists ones deleted since then, to <b>Put back</b>. Adding many at once, as an import does, isn't listed one by one. The latest 4,000 changes are kept, in your file in OneDrive.</li>
<li><b>Closed tax years</b> (Settings): once your return is filed, close the year. Anything dated in a closed year that would be added, changed or deleted asks first. Restoring a backup isn't affected. Reopen at any time.</li>
<li><b>File check</b> (More › File check) runs when the file opens and before every save. If a change would leave the file damaged, such as an amount that isn't a whole number of pence or a missing date, the save is stopped and you're told why; undo the change or reload. Smaller problems, like transactions for an account that no longer exists or a deleted category, show as a notice and can be tidied in one tap.</li>
</ul>`,
  },
  {
    id: 'portfolio', title: 'Performance, allocation and dividends', html: `
<ul>
<li>These are on <b>Reports › Investments</b>.</li>
<li><b>Performance</b> shows the gain over 1, 3 and 5 years (the change in value less money paid in), the return on the money at work, and the yearly rate allowing for when money went in or out. Choose all investment accounts and pension pots, or one. An account that started during the period counts its first value as money paid in. Pick an investment to compare with, such as a global tracker; its yearly price change is shown alongside, from the prices you've recorded.</li>
<li><b>Asset allocation</b> splits your holdings into shares, bonds, property, cash and other. Set what each investment is mostly in with Edit on the investment; money not invested is cash. Set targets to see the drift and how much to move to get back in line. You can choose how pension pots with only a total value are counted.</li>
<li><b>Dividends to come</b> repeats last year's dividends a year on, scaled to the units you hold now, as a 12-month calendar.</li>
<li><b>UK fund prices:</b> Alpha Vantage covers shares and ETFs by ticker but not most OEICs and unit trusts. Add a free key from eodhd.com in Settings › More settings › Share and fund prices, and give each fund its ISIN; Fetch prices then gets its latest price. Only the ISIN is sent. Tick "prices are in pence" on a fund if its price comes back 100 times too big.</li>
</ul>`,
  },
  {
    id: 'sa', title: 'Self Assessment and ways to save tax', html: `
<ul>
<li><b>Self Assessment</b> (More › Self Assessment, or Reports › Tax) shows the figure from your records for each box on the return, grouped by page: interest and dividends (SA100 page TR 3), pension payments and Gift Aid (TR 4), capital gains on shares and funds (SA108) and UK property (SA105). Tap a figure to copy it, then paste it into HMRC's online return. Choose the tax year at the top.</li>
<li>Box numbers were checked against HMRC's forms for 2025–26. Pay, tax deducted, State Pension and other pensions come from your P60 and other paperwork, so they aren't filled in.</li>
<li>Pension payments in TR 4 box 1 are the gross amount: what you paid plus the 25% the provider added. Only pensions set to relief at source count.</li>
<li><b>Ways to save tax</b> (Reports › Tax, this tax year) lists prompts worth acting on before 5 April: unused ISA allowance, taxable savings that could go into an ISA, interest or dividends over the allowances, unused capital gains allowance on investments showing a gain, pension carry-forward about to expire, claiming higher-rate relief on Gift Aid and pension payments, and income between £100,000 and £125,140, where the personal allowance is lost. Some need your other income, entered on the Tax tab.</li>
</ul>`,
  },
  {
    id: 'property', title: 'Property and rental income', html: `
<ul>
<li><b>More › Property</b> shows each property account's value history and equity: its latest value less the mortgage you link to it. Record new values from Values.</li>
<li>Mark a property as <b>Let out</b> to keep it out of the home allowance for inheritance tax.</li>
<li><b>Rental income:</b> tap Set up rental categories to add categories for rent, repairs, insurance, fees and mortgage interest, each tied to its box on the UK property pages. Use them on rent and costs as you record them; the app totals them for each tax year and for Self Assessment. You can tie any other category to a box too.</li>
<li>Mortgage interest on homes you let isn't a cost: it goes in box 44 and gives a 20% tax credit. If your costs come to less than £1,000, the £1,000 property income allowance is used instead.</li>
</ul>`,
  },
  {
    id: 'estate', title: 'Estate file, inheritance tax and gifts', html: `
<ul>
<li><b>Estate file</b> (More › Records) is a report for your executor: everything you hold, grouped (bank and savings, investments and ISAs, pensions, property, and what's owed), with each provider, its value, and totals for assets, what's owed and the net. Choose <b>Values on</b> to see it on any date: each value is the latest balance, valuation or share price on or before that date. <b>Account numbers</b> can show the last four digits (to start), in full, or not at all; in full, keep the copy as safely as your will. Each account has a line for <b>how to reach them or get in</b> (phone, website, where the login is kept: never the password itself). It also shows what each investment holds, joint ownership, pension nominations and death benefits, linked documents, your policies, key documents and people, and first steps for an executor. <b>Print or save as PDF</b>, or <b>Save a copy to Documents</b>, which puts a dated copy in OneDrive › Apps › Finance › Documents › Property and legal that opens in any browser.</li>

<li><b>Inheritance tax</b> works out the tax if you died today, as a single person, a couple, or a widow or widower who inherited a late partner's unused bands. For a couple, everything left to the partner is tax-free and both sets of bands are used on the second death; enter what your partner owns outside the app. Pension pots count from 6 April 2027.</li>
<li><b>Gifts:</b> record gifts with their date and kind. The app applies the £3,000 annual exemption (and last year's if unused), wedding gifts, small gifts, and gifts to a spouse, charity or out of income, then shows what still counts and when each gift falls out of the 7-year window. Gifts that count use up the nil-rate band first; tax on gifts made 3 to 7 years before death is reduced by taper relief.</li>
<li>A solicitor or tax adviser can check your situation.</li>
</ul>`,
  },
  {
    id: 'checkup', title: 'Check-up', html: `
<p><b>More › Check-up</b> looks through all your accounts for things worth a look. A gold notice on the Accounts screen tells you when there's something new.</p>
<ul>
<li><b>Transfers entered twice:</b> money out of one account and the same amount into another within 4 days, entered as two payments (common after importing one spreadsheet tab per account). <b>Link as one transfer</b> keeps the outgoing one, makes it a transfer, and deletes the other, so the money isn't counted as spending and income.</li>
<li><b>Entered twice:</b> the same payee and amount in the same account, a day apart at most. <b>Delete one</b> removes the second; <b>Both are real</b> hides the pair. Lines your bank gave different references, or that are both ticked off on a statement, aren't flagged.</li>
<li><b>No category:</b> grouped by payee, so you can set a category for all of a payee's transactions at once, and for that payee in future. <b>See them</b> opens them in Search.</li>
<li><b>Regular payments without a schedule:</b> payments to the same payee from the same account that come round weekly, monthly, quarterly or yearly, with a similar amount (within a quarter) and still happening. <b>Set up schedule</b> opens a new schedule already filled in, with the next date, for you to check and save. Amounts that vary are marked.</li>
<li><b>Categories to remember:</b> when you've changed a payee to the same category twice, or a payee's history is mostly one category, the app offers a rule. Rules are used first when you import a bank statement. You can also change the odd ones out at the same time.</li>
<li><b>Not checked against a statement lately:</b> accounts in use that haven't been reconciled for two months.</li>
<li>Anything you mark as fine stays hidden. The link at the bottom of the Check-up shows it all again. Undo works for every change made here.</li>
</ul>`,
  },
  {
    id: 'categories', title: 'Categories', html: `
<ul>
<li><b>More › Categories</b> lists every category with the number of transactions using it.</li>
<li>Tap one to rename it, delete it, or choose whether it counts as <b>Savings interest</b>, <b>Dividends</b> or <b>Gift Aid donations</b> in the tax reports.</li>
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
<li>Then use <b>More › Import Quicken history (QIF)</b> and choose where it goes:</li>
<li><b>Merge into my accounts</b> makes the history part of your current accounts. Each Quicken account can go into a new account, into one you already have, or be left out.</li>
<li><b>Save as a separate archive</b> keeps it apart, in its own file, without touching your current accounts, balances or reports (see Archives).</li>
<li>When going into an existing account, the app only imports transactions dated before that account's first transaction, so nothing is doubled. It checks the Quicken balance at that date against the account's opening balance and, if they differ, adds one adjustment so they join up.</li>
<li>Categories, sub-categories, splits, memos, cleared marks and transfers come across. A split becomes one transaction for each part.</li>
<li>For investment accounts, purchases, sales, dividends (including reinvested dividends), interest, shares transferred in and out, fees and cash in and out all come across, with each investment set up for you. If the file includes Quicken's security list and price history, those come across too.</li>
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
<li>Savings, ISA and current accounts are exported as bank accounts, cards as credit card accounts and loans as liabilities. Accounts with holdings are exported as Quicken investment accounts, with each purchase, sale, dividend and reinvestment, the list of investments and their price history. Pension, property and other valued accounts are exported as asset accounts, with a “Market value change” entry at each valuation so Quicken shows the same value.</li>
<li>The Excel export also has a Holdings tab (units, price, value, cost and gain) and a Valuations tab.</li>
</ul>`,
  },
  {
    id: 'several-devices', title: 'Using it on several devices', html: `
<ul>
<li>Every change is saved straight to OneDrive. A small “Saving…” label appears at the top while it saves.</li>
<li>When you return to the app on another device, it fetches the latest copy. <b>More › Reload from OneDrive</b> does the same on demand.</li>
<li>If two devices save at the same moment, the app takes the other device's copy and re-applies your change on top, so neither is lost.</li>
<li><b>No signal?</b> Keep going. The label at the top says <b>Offline</b> and how many changes are waiting. They're kept in the encrypted copy on the device and saved to OneDrive as soon as you're back online, even if you close the app in between. If you changed something on another device in the meantime, both sets of changes are kept.</li>
<li>Without a signal the app opens from the copy on the device. Bank prices, exchange rates and attachments need a connection.</li>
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
<li><b>Interest isn't in the tax report:</b> check the transaction's category counts as interest (More › Categories) and that the account isn't marked tax-free in its Edit.</li>
</ul>`,
  },
];

// Which section the ? button opens from each screen.
export const HELP_FOR = { pensions: 'pensions', '': 'accounts', acct: 'registers', bills: 'scheduled', search: 'search', reports: 'reports', more: 'about' };

// Help is shown as eight topics of short "How do I…" answers, with search.
export const TOPICS = [
  { title: 'Getting started', items: [['about', 'What does this app do?'], ['privacy', 'Where is my data kept?'], ['start', 'How do I get started?'], ['several-devices', 'How do I use it on my phone, iPad and PC?'], ['devices', 'How do I install it, use a bigger screen or a screen reader?']] },
  { title: 'Day to day', items: [['accounts', 'How do accounts and net worth work?'], ['details', 'Where do I keep account numbers and rates?'], ['transactions', 'How do I enter a payment or a transfer?'], ['registers', 'How do I read an account register?'], ['scheduled', 'How do I set up a standing order or direct debit?'], ['upcoming', "What's coming up, and the calendar?"], ['search', 'How do I find a transaction?'], ['reconcile', 'How do I check an account against a statement?'], ['loans', 'How do I track a loan or mortgage?'], ['attachments', 'How do I keep receipts and statements?'], ['receipts-home', 'How do I scan a receipt or change the Accounts screen?'], ['keyboard', 'Are there keyboard shortcuts?']] },
  { title: 'Bringing data in', items: [['bank-import', 'How do I import a bank statement, or use the Inbox?'], ['import-excel', 'How do I import my Excel workbook?'], ['import-quicken', 'How do I import from Quicken?'], ['export', 'How do I export to Excel or Quicken?']] },
  { title: 'Reports and reviews', items: [['reports', 'What do the reports show?'], ['categories-detail', 'How do I see one category in detail?'], ['budgets', 'How do budgets work?'], ['custom-reports', 'How do I make a custom report?'], ['review', 'What are the monthly and yearly reviews, regular payments and What if?'], ['planning', 'How do the cash forecast and savings goals work?'], ['portfolio', 'How do performance, allocation and dividends work?'], ['investments', 'How do I track investments and prices?'], ['valuations', 'How do I record the value of a house or other asset?']] },
  { title: 'Pensions and retirement', items: [['pensions', 'How do I add pensions and see my retirement income?'], ['annual-allowance', 'How much can I pay into pensions?']] },
  { title: 'Tax', items: [['tax', 'What does the tax year report show?'], ['sa', 'How do I fill in Self Assessment, and save tax?'], ['tax-estimate', 'How is my tax estimated?'], ['gains', 'How are capital gains worked out?']] },
  { title: 'Planning ahead', items: [['property', 'How do I track property and rental income?'], ['estate', 'How do the estate file, inheritance tax and gifts work?']] },
  { title: 'Safety, tidying and settings', items: [['backups', 'How do backups work?'], ['lock', 'How do I lock the app?'], ['records', "What are the activity log, closed tax years and file check?"], ['checkup', 'What does Check-up look for?'], ['categories', 'How do I manage categories?'], ['tidy', 'How do I tidy payees and make bulk changes?'], ['settings', 'What can I change in Settings?'], ['alerts', 'How do alerts work?'], ['calendar', 'How do I put payments in my calendar?'], ['archives', 'What are archives?'], ['restart', 'How do I start again?'], ['troubleshooting', 'Something looks wrong: what can I do?']] },
];
export const GOOD_TO_KNOW = '<ul><li>Your data is kept only in your own OneDrive, plus an encrypted copy on each device you use. Nothing is sent anywhere else.</li><li>The UK tax year runs from 6 April to 5 April. Tax figures use the rates for England, Wales and Northern Ireland.</li><li>Tax, pension and inheritance figures are guides to help you think things through, not financial or tax advice.</li></ul>';
