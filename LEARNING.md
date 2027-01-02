# Learning Sidequest

A plain-words guide to how this app is built. Each chapter explains the new ideas
that came with one step of the project. No programming knowledge needed.

---

## Chapter 1: How the pieces fit together

### The restaurant analogy

A website or app that people can sign in to is made of six parts. The easiest way to
remember them is a restaurant.

| Part | In the restaurant | What it does in an app | Who plays it in Sidequest |
|---|---|---|---|
| **Front end** | The dining room: menu, tables, plates | The screens you see and tap on your phone | Next.js (the "page" part) |
| **Back end** | The kitchen | The code that runs on a computer far away: checks who you are, does the maths, prepares what the screen needs | Next.js (the "server" part) |
| **Database** | The pantry and the order book | Where facts are kept for good: trips, costs, who owes whom | Neon (a Postgres database) |
| **File storage** | The cold room for big items | Where pictures and files are kept, such as payment QR codes | Vercel Blob (added later) |
| **Sign-in** | The host at the door with the guest list | Decides who is allowed in and who they are | Better Auth with Google |
| **Hosting** | The building and its address | The always-on computers that make the app reachable from any phone | Vercel |

Some terms you will meet again:

- **Server**: a computer that is always on and answers requests from phones and laptops.
  "The cloud" just means someone else's servers.
- **Framework**: a ready-made toolbox for building apps so we don't start from zero.
  Next.js is our framework. It handles the dining room and the kitchen in one project.
- **Postgres**: a very common kind of database. It stores information in tables
  (rows and columns, like a spreadsheet) and you ask it questions in a language called
  SQL. If you already know SQL from data work, you can use the same skill on this app's data.

### Why these choices

- Everything we use is on a **free plan**, and none of it switches itself off after a
  few days of nobody using it. That matters because the group will lean on the app
  during a trip.
- We picked well-known tools on purpose. See "The boring technology habit" below.

### How a change travels from your PC to the live site

Every time we change the app, the change takes the same trip:

1. **Edit**: a file on your PC is changed.
2. **Commit**: we save a labelled snapshot of the change in **git**, the tool that
   remembers every version of every file. A **commit** is one snapshot with a short
   message saying what changed and why.
3. **Push**: we send the new commits to **GitHub**, a website that keeps a copy of
   the project online. Pushing is like uploading your saved snapshots.
4. **Vercel builds**: Vercel notices the new commits on GitHub, takes the code,
   **builds** it (turns it into the form that servers can run, and checks for
   mistakes) and starts it.
5. **Live**: the new version is now available at its web address.

Two kinds of live versions exist:

- **Production** is the real one. It is rebuilt whenever the `main` branch changes.
  A **branch** is a separate line of work in git, so unfinished changes don't disturb
  the finished version. `main` is the finished version.
- **Preview** is a private-ish test copy that Vercel makes for every other branch,
  each with its own web address. We look at the preview, and only when it is good do
  we bring the branch into `main`, which updates production.

### Secrets and environment variables

Some information must never be written into the code, because the code is public on
GitHub and anyone could read it. The main example is the database address, which
includes a password. If it leaked, strangers could read or wipe the data.

- An **environment variable** is a named setting that lives outside the code. The
  code asks for it by name (here, `DATABASE_URL`) and the computer it runs on supplies
  the value.
- A **secret** is an environment variable you must keep private, such as passwords and
  keys.
- On Vercel, the values are stored in the project's settings. On your PC, they live in
  a file called `.env.local`, which git is told to ignore (that is what `.gitignore`
  does), so it can never be uploaded by accident.
- `.env.example` is the opposite: a harmless template that lists the names with no
  values, so anyone can see which settings the app needs.

### Neon naps and wakes up

To stay on a free plan, Neon puts the database to sleep after about 5 minutes with no
visitors. It wakes by itself when the next request arrives, so the app is never
"down". The only effect is that the **first** page load after a quiet spell is slower,
usually well under 2 seconds. Later loads are fast again.

We deliberately do **not** add tricks to keep it awake. A short wait is a fair price
for staying free, and fewer tricks means fewer things to break.

Measured wake-up time on this project: **684 ms**, about two-thirds of a second,
on a phone after a 10-minute nap.

The home page shows a small status line ("Database connected ✓ (N ms)") so you can see
this yourself. The number is how long the database took to answer.

### Windows tip

In Windows PowerShell, type `npm.cmd` and `npx.cmd` instead of `npm` and `npx`. PowerShell blocks the plain scripts by default; the `.cmd` versions do the same job. After installing a tool, open a new terminal so it can be found.

### The boring technology habit

When there is a choice, prefer tools that are popular, well documented and have been
around for years. They have the most tutorials and answered questions, the fewest
surprises, and the best odds of still working in five years. Spend your curiosity on
your app, not on a risky tool. Every choice in this project follows that habit.

### Where we are

The first working chain is in place: **your PC → GitHub → Vercel → Neon**. The page
is deliberately plain. It exists to prove that every link in the chain works.

Two kinds of web address exist:

- **Preview addresses** are made per branch, for example for `chore/project-setup`.
  They are private: Vercel asks for a login before showing them. That is Vercel's
  default protection for previews, and it is a good thing.
- **The production address** is the public one, built from `main`. It is confirmed
  after the first merge into `main`, in Vercel under Settings, then Domains. Don't
  guess it: a similar-looking address can belong to someone else.

### What went wrong and what we learned

The first preview build failed with "No Output Directory named public". Vercel looks
at the project **once, when you import it**, and guesses what kind of project it is
(the "Framework Preset"). We imported before the app existed on `main`, so Vercel
guessed "Other" and treated the project as a plain folder of files. The fix was to
change the Framework Preset to **Next.js** in the project settings and redeploy.

The habit: when something works on your PC but not on the server, compare the two
environments first (versions, settings, variables, what was there at the time),
before you suspect the code. Here the code was fine; the server's guess was wrong.

---

## Chapter 2: Signing in

Chapter 1 gave the restaurant a host at the door. This chapter explains how that host
works, and what we added to the pantry (the database) so the host can remember people.

### "Sign in with Google" (OAuth)

When you tap "Continue with Google", Sidequest does not ask for a password. It sends
you to Google, Google checks who you are (it already knows you), and then Google tells
Sidequest: "Yes, this is Maya, here is her name and photo." The restaurant host checks
an ID that Google issued, and never sees the password behind it. This arrangement is
called **OAuth**. The big benefit is that Sidequest **never sees or stores your
password**, so there is no password to leak.

Google only sends people back to addresses we registered in advance (our "redirect
addresses"). That is why sign-in works on localhost, on the live site, and on one fixed
test address, but not on every random preview link.

### The session cookie (a wristband)

After Google vouches for you, the host gives you a wristband: a small piece of data
called a **session cookie**, stored in your browser. Every time you open a page, your
browser shows the wristband, so you don't have to sign in again on each tap. Signing
out tears the wristband off.

### Why the server checks every time

Anyone can print a fake wristband sticker. So the first guard at the door (the
`proxy` file) only checks "is there a wristband at all?" for a quick yes or no. The
**real check** happens in the kitchen: each protected page asks the server "is this
wristband on the list of real, current sessions?" before showing anything. The rule is
**never trust the browser**: whatever your phone sends could have been faked, so the
server decides.

### Database tables and migrations

To remember who is signed in, the pantry needs new shelves (tables): `user`,
`session`, `account` and `verification`. A **migration** is a renovation plan for the
pantry: a small file that says "add these shelves". We keep these plans in git (in the
`drizzle/` folder) so every copy of the app can be built the same way, and so we can
see how the pantry changed over time. Running a migration applies the plan to the
real database.

### Drizzle (an ORM)

Instead of writing SQL by hand for everything, we use **Drizzle**, an **ORM**
(object-relational mapper). It lets the code describe the tables in TypeScript and
ask for data in a safer, typed way, and it also writes our migration plans. You can
still read and run plain SQL on the same database.

### Automated tests (Vitest)

An **automated test** is a small program that checks another program. For example, our
tests check that a display name is trimmed, that "Nguyễn" is accepted, and that a
visitor without a wristband is sent home. **Vitest** runs them all with `npm.cmd test`.
If we later change something and break a rule, a test fails right away instead of a
friend finding the bug on a trip.

### Why preview links can't sign in

Google only returns people to the addresses we registered. Vercel makes a new random
preview address for every commit, so most of them are not registered and Google
refuses them. We register localhost, the live site, and one fixed address for this
branch. Everything else shows the pages, but not sign-in.

### What we learned: check that a tool is still looked after

The earlier plan used **Auth.js**. While planning this step we found that its team
had joined the Better Auth project, was only shipping security fixes, and still had
its newest version in "beta". It recommends **Better Auth** for new projects, so we
switched before writing any code. The habit: before adopting a tool, look at when it
last had a real release, who maintains it, and whether its own authors point
elsewhere. Ten minutes of checking saves a rewrite later.

---

## Chapter 3: Trips and tabs

### Tables that point to each other

Chapter 2 gave the pantry shelves for people. This step adds two more: `trip` (one row
per trip: its name, dates, time zone, currency and who owns it) and `trip_member` (one
row for each person who belongs to a trip). The second table is a guest list. It does not
copy anything about the trip or the person. It only holds two labels: the trip's id and
the person's id. This is called a **foreign key**: a label in one table that points to a
row in another. To list "my trips", the app looks up my rows on the guest list, then
follows each label to the trip. It also means a trip can have many people, and a person
can be on many trips, without storing anything twice.

### One privacy checkpoint

Trips are private, so every question about trips ("show me this trip", "change this
trip") has to ask first: is this person on the guest list? If twenty different pages each
remembered to ask, one of them would eventually forget. So all trip questions go through
one file, `src/lib/trips.ts`, like a single front desk. The check is part of the database
question itself ("give me this trip, but only if this person is a member"), so there is no
gap between checking and doing. A stranger gets the same "we couldn't find that trip"
whether the trip does not exist or just isn't theirs, so they can't learn which trips
exist.

### All-or-nothing saves

Creating a trip means writing two rows: the trip, and the owner's place on the guest
list. If the computer failed between the two, we would have a trip nobody belongs to.
Databases solve this with an all-or-nothing save: either both rows are written or
neither. Our database connection can't hold a save open while the app thinks, so we send
both writes together in one **batch**, which the database treats as one unit.

### Why test data and live data are separate

Until now the app on your PC and the live site shared one database. That was fine while
it held only sign-in records. Now it holds real trips, so playing around on your PC could
leave junk (or break something) on the live site. Neon, our database host, lets us make a
**branch**: a full copy of the database that lives on its own. We made one called `dev`.
On your PC the app uses `dev`, so anything you try there never reaches the live site.
Changing the live database is a deliberate step that needs your OK, and new tables are
added to it with a migration only after they work on `dev`.

### Design tokens

A **design token** is a name for a design choice, such as `card` for "the white of a
card" or `owe` for "the red used when you owe money". We keep every color in one place
(`src/app/globals.css`), with a light and a dark value for each. Screens use the name,
never the color. To change the look of the whole app, or to make dark mode work, we
change one line and every screen follows.

### Dates that don't move

A trip date such as 12 March is a day on the calendar, not a moment in time. If a computer
treats it as a moment, then in another part of the world 12 March can turn into 11
March. So we store dates as plain text days and format them without looking at the
viewer's own time zone. The test even changes the computer's time zone to prove it.

---

## Chapter 4: Invite links

### An invite code is a key

Every trip now has a long random code, for example a string of letters and numbers
that nobody could guess. The invite link is just that code written into a web address.
Whoever holds the link holds the key: they can see the trip's name and who owns it, and
after signing in they can join. That is why the invite page tells you to share the link
only with your group. The code is made by the database itself, from a strong source of
randomness, so it is not something a person (or our own code) invents. Only members of
a trip can see its code. The trip list and trip pages never include it.

### Opening a page must never change anything

Chat apps, browsers and phones often open a link in the background to show a little
preview, or to load it faster before you tap. If simply opening the invite page added
you to the trip, a preview could add people who never asked to join. So the invite page
only shows information. Joining happens only when you tap **Join trip**, which sends a
separate request to the server. The same habit applies everywhere: looking is safe,
and changing something needs a deliberate tap.

### Coming back to the right page after signing in

When a friend opens the link without being signed in, they must sign in with Google
first. Google sends them back afterwards, and we tell Google where: the same invite
page. We build that return address ourselves from the code, after checking the code
looks like a real one. We never take a return address from the web page, because a
tricky link could try to send people to a fake site after signing in.

### How a default fills in old rows

Trips already existed before this step, and they had no code. We added the code column
with a **default**: "when nothing is given, let the database make a random code".
When the database applied that to the table, it filled in a different random code for
each existing trip, all at once. It also means the live site keeps working while the
new column is being added, because the old code never needs to supply one.

### A privacy trade-off, chosen on purpose

At first the invite page showed a stranger only the trip name and who owns it. Then we
decided friends would feel more at ease seeing where, when and who is going, so a visitor
with the link now also sees the destination, the dates and the photo circles of everyone
already in. That is a trade: more welcoming, less private. What we did to keep it
reasonable: the link is a long random secret that only members can see; other people's
names stay out of the page (their photos and initials show, but nothing a screen reader or
a text search would pick up as a name); and the page tells you to share the link only with
your group. Privacy is rarely all or nothing. It helps to write down what is shown, to
whom, and why, so the choice is deliberate and can be changed later.

---

## Chapter 5: Deleting a trip

### Deleting for good

Some deletes can be undone (a "trash" that keeps things for 30 days). This one cannot: once
the owner taps Delete trip, the trip is gone from the database. We chose that on purpose
because it is simpler and the data is truly gone, so a deleted trip can't come back by
accident. Because it can't be undone, the app first shows a separate confirmation page that
says who is affected, and the safe choice, Keep trip, is the big main button.

### A cascade removes linked rows

Chapter 3 explained that a trip and its guest list are two tables pointing at each other.
When we created the guest list table we told the database: "if a trip is removed, remove
its guest list rows too". That rule is called a **cascade**. So the app deletes one row,
the trip, and the database cleans up the rest by itself. The invite link needs no cleanup,
because its secret code is stored on the trip row and disappears with it. That is why the
old link now says "This invite link isn't working".

### Check the owner inside the delete

Hiding the Delete trip link from other members is just good manners; it is not security,
because anyone can type an address or send a forged request. The real check is inside the
delete itself: "remove this trip, but only if this person is its owner". If someone who is
not the owner tries, the database matches nothing and nothing is deleted. The same happens
when a delete is repeated, so pressing the button twice, or a second try from a forged
request, does no harm and tells the person nothing about which trips exist.

---

## Chapter 6: Tidying the screens

### Route groups: two kinds of trip page

A trip has two kinds of pages. The four tabs (Schedule, Ideas, Bookings, Costs) share one big
header and a tab bar. The pages where you do one job (Edit, Invite, Delete) should be quieter,
with a short header and no tab bar. In Next.js you can put the four tab pages in a folder whose
name is wrapped in brackets, like `(tabs)`. The brackets mean the folder is only for organising:
it does not appear in the web address, so every link keeps working. The shared header and tab bar
are attached to that folder, so only the tab pages get them.

### Why a trip's "today" uses the trip's own time zone

The little tag on a trip ("In 12 days", "Day 2 of 4", "Trip's over") counts days. But what day is
it right now? For someone in Manila it might already be tomorrow while it is still today in Los
Angeles. A trip to Manila starts when it is that day in Manila, so we work out "today" in the
trip's own time zone, then count whole days from the dates we stored. Days are plain calendar
dates, never moments in time, so nobody's phone can move a date by a day.

---

## Chapter 7: The Ideas list

### A new table needs a migration

The Ideas list keeps its data in a new table, `idea`, so the database has to be told about it.
A **migration** is a small file that says "add this shelf". We write it once, run it on the test
copy of the database first, and only run it on the live one when the owner says so. Because
this table is brand new and the live site doesn't use it yet, adding it early does no harm.

### Deleting a trip deletes its ideas

Every idea points at its trip, and we told the database: "if the trip goes, remove its ideas
too". That rule is called a **cascade**, the same one that removes a trip's guest list. We never
have to remember to clean up ideas by hand, and nothing is left behind pointing at a trip that
no longer exists.

### A filter can live in the web address

When you tap Food on the Ideas list, the address becomes `.../ideas?type=food`. The filter is
just a word in the address. That has a nice side effect: the Back button and refreshing the page
keep the filter, and you could send that exact filtered view to a friend. The page reads the word,
and if it is not one of the real types (or no idea uses it), it quietly shows everything.

### Who may change what

Anyone in the trip can add an idea and see them all. Only the person who added an idea, or the
trip owner, can edit or delete it. As with deleting a trip, hiding the Edit button is just good
manners. The real rule is inside the database request: "change this idea, but only if this
person added it or owns the trip". If someone else tries, nothing changes.

---

## Chapter 8: Voting and approving ideas

### A tap shows at once, then the saving catches up

When you tap a thumb, the number changes on your screen straight away, before the phone has
heard back from the server. That is called an **optimistic update**: we guess the save will
work, show the result, and check afterwards. The server sends back the real counts, and we use
those. If the save fails, the card goes back to how it was and a short message says so. Without
this trick every tap would feel like waiting for a slow page.

### Why the cards don't jump

If every vote re-sorted the list, the card you just voted on could slide away from under your
thumb. So the list keeps its order while you vote, and sorts itself (most liked first) the next
time you open the tab.

### One vote each, and the database enforces it

A vote is a row with the idea and the person. The pair is the row's key, so the database itself
refuses a second vote from the same person on the same idea. Tapping the same thumb again
removes your row; tapping the other thumb changes its value. Two quick taps can't count twice.

### Votes are advice, approval is a decision

Anyone in the trip can approve an idea, and anyone can move it back. Approval is just two extra
fields on the idea: when, and by whom. Votes never approve anything by themselves.

### This one needs a live database update too

Like the Ideas list, this adds a table (`idea_vote`) and two columns, so the live database
needs a migration. The new columns can be empty and the live site doesn't use them yet, so it
can run before the new code goes out, with the owner's OK.

## Chapter 9: The day-by-day schedule

### One table for two kinds of item

The Schedule holds two kinds of thing: an approved idea you put on a day, and something new that
needs no vote, like "Airport transfer". Instead of two tables we use one, `schedule_item`. An
item either points at an idea (and takes its name from the idea) or has a name of its own. Two
rules in the database itself keep this honest: an item can't have both an idea and its own name,
and can't have neither. A third rule says an item has a clock time exactly when its "when" is
Exact time. The idea column is also unique, so one idea can't be on the schedule twice, even if
two people tap Schedule it at the same moment.

### Times are the clock on the wall, in the trip's own place

"19:30" on a Ho Chi Minh City trip means 19:30 in Ho Chi Minh City, whoever is looking and
wherever their phone is. We store the day and the time as plain text and never convert them. The
time box says whose clock it is ("Time (Vietnam time)") so nobody has to guess.

### Putting things in order inside a day

Each item gets a number: Full day comes first, then Morning, Afternoon and Evening, each placed
at the start of its range (Morning before 12:00, Afternoon 12:00 to 16:59, Evening from 17:00).
An exact time sorts just after the part of day it falls in. So the order reads Full day,
Morning, 09:30, Afternoon, 12:00, Evening, 19:30. Items with the same number keep the order they
were added.

### Taking something off the schedule

For an idea, "Back to approved ideas" just removes its schedule item, so it shows in the Approved
list again. For a new item, Delete removes it for good, after one question. Deleting an idea, or
a whole trip, removes their schedule items too, because the database follows the links.

### This one needs a live database update too

Like Ideas and Voting, this adds a table, so the live database needs a migration. Nothing in the
live code uses the table yet, so it can run before the new code goes out, with the owner's OK.

## Chapter 10: Guests and spots

### A spot, not just a person

Until now a trip's member list was a list of accounts: one row per person who signed in. To let
you add a friend who won't sign up, each row in that list is now a "spot". A spot is either a
signed-in person or a guest, which is just a name that you typed in, with a note of who added
it. A rule in the database says a spot is always exactly one of those two, never both and never
neither. Every spot also has its own number, so we can point at it.

### Why claiming a guest's spot moves nothing

When your friend later opens the invite link and says "that's me", we don't create a new spot and
copy things across. We fill in their account on the guest's own spot, in a single step, and clear
the guest name. The spot keeps its number and its place in the list. That matters for money: when
shared costs arrive, they will point at the spot, not at a person. So a cost that was split with
"Lito" is still split with the same spot after Lito signs in, and every balance stays right.

### The rules around guests

A guest name can only be used once in a trip, and capital letters don't count (Lito and LITO are
the same). Only the person who added a guest, or the trip owner, can rename or remove them, and
the database checks that as part of the change itself. Someone who is just a guest, with no
account, can't see or change anything, because trip access is always checked against a real
signed-in account. A visitor who isn't signed in never sees a guest's name, only a circle in the
count.

### This one needs a live database update too

This changes the member table, so the live database needs a migration. It is built so the live
code keeps working before and after it: existing members just get their own spot numbers and
nothing is deleted or rewritten. It can run before the new code goes out, with the owner's OK.

## Chapter 11: Logging shared costs

### Money is whole pieces, never decimals

Computers can't hold 0.1 exactly as a decimal, and the tiny errors add up. So an amount is never
stored as 1000.50. It is stored as a whole number of the smallest piece of that money: 100,050
centavos for ₱1,000.50. Yen, won and dong have no smaller piece, so for them the whole number is
just the amount. Everything we add, split and compare is whole numbers, and the amount is only
turned into a friendly "₱1,000.50" when it is shown. When you type an amount, we read the text
itself and refuse anything the currency can't hold, like "1250.505" in pesos.

### The extra centavo

₱1,000.00 split three ways is 333.33 each, with one centavo left over. We never lose it and we
never invent it. One person takes the extra piece, so the shares are 333.34, 333.33 and 333.33,
and they always add up to the total. The rule is the same every time: the person who paid takes
the extra if they are sharing the cost, otherwise the first person in the trip's list. The review
step tells you who got it, so it is never a surprise.

### A review step that checks again on Save

After you tap Review, the server checks what you typed, works out the split and shows it back. When
you tap Save, the server does all of that again from your typed values; it does not trust the
numbers that were on the review screen. A cost is also saved under an id made when the page
opened, so a double tap saves one cost. When you edit, the page remembers when you opened the cost.
If someone else saved a change in the meantime, you see "Someone just changed this cost" with the
fresh values, instead of quietly overwriting their work.

### Costs point at spots

Like claiming a guest's spot, a cost points at spots, not at accounts. A guest can pay or share a
cost, and when that friend later joins and takes over their spot, every cost stays right. A guest
who's in a cost can't be removed, and the database enforces that too. Deleting a whole trip deletes
its costs first, in the same step.

### This one needs a live database update too

This adds two new tables, `cost` and `cost_share`. The live code doesn't use them yet, so the
migration can run before the new code goes out, with the owner's OK.

## Chapter 12: Leaving a trip without losing the costs

### The problem

People should be able to leave a trip, and the owner should be able to remove someone. But a
person who paid for the boat is part of that cost forever. If we delete their row from the trip,
the cost has nobody to point at. The database even refuses the delete, on purpose.

### The idea: mark it, don't delete it

This is called a soft delete. Think of a restaurant table with a "reserved" card on it: the table
is still there, nobody can sit at it, and the bill that mentions it still makes sense. We add one
column to the trip's list of people, `left_at`. Empty means "still in". A time means "left or was
removed at that moment". The row stays, so every cost keeps pointing at a real spot.

### One check makes it safe

Soft deletes go wrong when you forget to hide the marked row somewhere. Here every "is this person
in the trip" question already goes through a few places in the privacy layer (`isMemberOf` and the
checks in `trips.ts`). Each one now also asks "and `left_at` is empty". So the moment someone is
marked, they lose the trip, the ideas, the schedule and the costs at once, with no screen to
update. The test file for this checks a person who left against every read and write.

### Coming back, and handing over

If the person opens the invite link again, we clear `left_at` on the same row, so they are back
with their old costs. If you don't want that, the owner can get a new invite link: the old one
stops working right away. Handing over the trip is one change to `trip.owner_id`, a single
statement, so there is never a moment with no owner, and the owner can't leave until someone else
holds it.

### This one needs a live database update too

One new empty column, `trip_member.left_at`. The live code ignores it, so the migration can run
before the new code goes out, with the owner's OK.

## Chapter 13: Who owes whom

### The problem

After a trip with six costs and four people, everyone asks the same thing: "Do I owe anyone, and how
much?" We could keep a running tally for each person and update it every time a cost is added,
edited or deleted. That is easy to get wrong, and once it is wrong nobody can tell.

### The idea: a calculator, not a second notebook

We don't store balances at all. Every time you open the page, the app adds up what each person
paid and what each person's share was, straight from the costs. Paid minus share is the balance.
Think of a shared tab at a restaurant: if you put in more than you ate, you are owed the
difference. Because every peso put in was eaten by someone, all the balances always add up to
exactly zero. Since nothing extra is stored, the balances can never drift away from the costs, and
this story needed no database change.

### Why "fewest payments" needs one more step

The simple way is "the person who owes most pays the person owed most", over and over. It always
works, but it is not always the fewest payments. Sometimes a small group already cancels out by
itself: two people owe exactly what two others are owed. The app first looks for those groups, like
sorting laundry into matching piles before folding, and settles each group on its own. That gives
the true fewest. Looking at every possible group gets slow with many people, so above 12 people
with a balance the app falls back to the simple way.

### Money stays in whole centavos

All amounts are whole numbers of the smallest unit (centavos for pesos), never decimals like 0.1,
because a computer adds 0.1 and 0.2 and gets 0.30000000000000004. When an amount doesn't divide
evenly, the extra centavo goes to the person who paid, then the others in order, so the shares
always add up to the total.

### Uneven splits

Sometimes one person had the expensive dish. You can now type what each person had, and the rest is
shared equally. Each person's share is their own amount plus an equal part of what is left. These
shares are saved exactly like equal ones, so balances need no changes. When you reopen the cost,
every person's full share is in their box, so saving it again changes nothing.

### Two small safety rules

The trip's currency locks once it has costs, so a trip can't mix pesos and yen in one total. And a
person who left still shows in balances while they owe or are owed money, marked "left the trip".

### No live database update needed

Nothing new is stored, so there is no migration for this story.

## Chapter 14: Other currencies, the trash and spreadsheets

### The problem

On a trip to Vietnam most costs are in dong, but the group settles up in pesos. Someone also taps
Delete by mistake, and someone wants the costs in a spreadsheet.

### Convert once, keep both receipts

When you log a dong cost, the app works out the peso amount once, on Save, and stores it next to
the dong amount and the rate. Balances and settle-up only read the peso number, so they didn't
change at all. Think of a peso receipt with the dong receipt stapled behind it: the staple is the
rate. We did not convert every time a page loads, because a rate or a rounding rule that changes
later would quietly change old balances.

You can also type what the card was charged in pesos. Banks add a fee, so that peso amount is the
truth and the rate is only shown for reference.

### Splitting after converting: the largest remainder

If you split 870,000 dong four ways in dong first, each share converts to pesos with leftover
fractions of a centavo, and the four peso shares might add up to a centavo too much or too little.
So the app splits in dong, then hands out the peso total in proportion, giving the spare centavos
to the shares with the biggest leftover fractions. It is like dividing a pizza: cut it as fairly as
you can, and give the odd slice to whoever was shorted the most. The shares always add up to the
exact total. All of this uses whole numbers (BigInt), never decimals.

### The trash is a mark, not a move

Delete now stamps "deleted at" and "deleted by" on the cost instead of removing it, like putting a
paper in a recycling bin instead of shredding it. Every place that reads costs skips marked ones,
so balances and lists ignore it. Restore wipes the stamp. A few places must still see trashed costs:
the currency lock (otherwise you could restore a peso cost into a yen trip), the "this guest is in a
cost" check, and deleting a whole trip.

### Spreadsheets and accents

The CSV is built on the server, only for members. It starts with an invisible marker (a BOM) so Excel
shows "Bún Chả" correctly. A description that starts with = + - or @ gets an apostrophe in front, so
Excel never runs it as a formula.

### Who decides how many decimals a currency has

Phones and browsers carry their own table of currencies, and the app usually asks it how many
decimals to use. The official standard gives the Cambodian riel, Lao kip and Myanmar kyat two
decimals, but nobody pays in those small units, and the tables on different devices disagree.

That matters because the app stores money as a count of the smallest unit. If the phone counted in
whole riel and the server in hundredths, 35,000 riel could be read as 100 times too much or too
little. So the app decides for these three itself, and gives them no decimals, as it already did for
the Indonesian rupiah.

## Chapter 15: Paying each other back, privately

### The problem

Settle-up says "Ben pays Ana 1,200 pesos". To actually do it, Ben needs Ana's GCash number or QR
code, and afterwards the app should know the money moved. Both bring a worry: payment details and
receipt screenshots are private, and a trip group is a mix of friends and friends of friends.

### A payment is just one more line in the sum

You may remember that balances are never stored: the app adds up what each person paid and their
share of every cost. A recorded payment is one more number in that sum. When Ben pays Ana 1,200,
Ben's balance goes up by 1,200 and Ana's goes down by 1,200. Everything still adds up to zero, and
settle-up (which only reads the balances) just shows what is left. Think of a shared tab: paying
someone back is like writing a small cost where Ben paid and only Ana shares it. Deleting a payment
removes the line, so the balances go back to exactly what they were. Payments only count in the
trip's own currency, like costs.

### The bank locker: check on every request

Pictures (QR codes and receipts) live in a private storage area that has no web address anyone can
open. Think of a bank locker: the bank checks your ID every single time you ask, not just the first
time you came in. The app does the same. A picture is only ever handed over by a small page of ours
that first asks "who is this, and are they allowed?" The answer comes from the database on every
request. That is why someone who leaves a trip loses access straight away: their next request
simply fails the check. A "secret link" could not do that, because anyone who kept the link would
keep the access. Every refusal looks the same (a plain "not found"), so a stranger can't even tell
whether a picture exists.

The rules are also written inside the database questions themselves, not in a separate "may they?"
step that someone could forget to call. Your payment details can be seen by you and by people who are
in a trip with you right now. A receipt can be seen only by the two people in the payment, not even
by the rest of the group.

### Shrinking pictures on the phone

A phone photo can be several megabytes. Before a picture uploads, your phone redraws it smaller (at
most 1280 pixels on the long side) and saves it as a JPEG. This makes uploads quick and keeps our
storage small. It also has a privacy bonus: a redrawn picture does not carry the hidden extras of the
original, such as the place where a photo was taken. The server still checks again that what arrives
really is a small JPEG, because it never trusts the phone.

### Never take the amount from the screen

The Pay page fills in the amount you owe, and lets you lower it for a part payment. But the amount
on the screen could be old (someone may have added a cost a minute ago), so when you press Save the
server works the balances out again and refuses anything above what is really owed. The same goes
for who is allowed to save: it is decided in the database, not by what the page showed.

### Your action items

- Add your GCash, Maya or bank details on Profile (with a QR if you like) and look at them from a
  second account in the same trip.
- Record a part payment and check that settle-up shows only what is left.
- Delete the payment and see that the balances go back.

## Chapter 16: Deleting an account without breaking the money

### The problem

Someone wants to leave Sidequest for good. Their name, photo, payment details and receipts should go.
But their costs and payments are part of other people's sums. If Ben paid for the group dinner and then
vanishes completely, Ana's balance would suddenly be wrong.

### Blank it out, don't tear it out

Think of a hotel guest checking out. The room number stays in the bill history, but the guest's name,
ID and key card are gone. Our database works the same way. Fourteen places point at a person's
account row (trips they own, ideas, votes, costs, payments). Removing the row would mean rewiring all
fourteen. So we keep the row and empty it: the name becomes "Former member", the email becomes a
made-up address nobody can use, the photo goes, and the sign-in link and every open session are
deleted. Costs and payments point at the person's spot in each trip, not at the person, and the spot is
simply marked as left (the same thing that happens when someone leaves a trip). So every balance
adds up exactly as before. Signing in again later with the same Google account starts a new, empty
account, because nothing is left to match.

### One batch, and the rule inside every step

All the changes run as one all-or-nothing batch, so a dropped signal can never leave half an account.
There is one rule: you can't delete while you still own a trip with other people in it, because a trip
with no real owner would be stuck. We don't check that once at the top and hope. Every single
statement in the batch carries the rule inside its own condition. If someone hands a trip back to you
at the very same moment, every statement quietly does nothing, instead of leaving a mess. It is like a
row of doors that each check the lock themselves, rather than one guard at the front who may have
looked away.

### Order matters inside the batch

The batch first notes down which picture files belong to you, and only then deletes the rows that hold
those file names. Trips only you are in are deleted too (their costs and payments first, since those
point at spots). The picture files themselves are deleted after the batch. A file left behind by a
crash is harmless, because nobody can open it without the app's check.

### Your action items

- Try it with a second Google test account: join a trip, add a cost, then delete that account.
- Look at the trip as someone else: the person should read "Former member (left the trip)" with a
  plain person icon, and the balances should not have moved.
- Open /privacy while signed out.

---

## Chapter 17: Showing the working: where a balance comes from

Two testers opened Balances and saw one line: "Ana pays Dan 1,013.00." Fair question: for what? They
could not see which costs added up to that number, and one of them wondered if a friend had been paid
back her share of a smaller cost. A total with no working is like a bill that only says "Total: 1,013".
Nobody argues with a receipt. They argue with a number that appears from nowhere.

### Two small windows, no new sums

Think of a restaurant bill. The total is the answer, and the itemised list under it is the working. We
already had the total (the balance). What was missing was the list. So the app got two new views, and
neither one does any new maths.

1. **A page for one cost.** Tap a cost and you see who paid, what each person owes, who added it and
   who last changed it. Edit and Delete are one tap away. Before this, tapping a cost dropped you
   straight into the Edit form, which is like opening a receipt by tearing it up.
2. **"How your balance adds up".** On Balances, one line for every cost and payment that makes up
   your balance, then the total.

### Why the list can never disagree with the balance

The list is built from the same rows the balance is built from. The balance is "what you paid, minus
your share, plus payments you sent, minus payments you got". The list takes each cost (what you paid
minus your share for that cost) and each payment, and adds them up. It is the same sum written out in
pieces, so the pieces can only add up to the whole. If we had written a second, separate calculation,
the two would drift apart one day and people would stop trusting both. Our tests check this on real
database rows for every person in a trip, with a payment included.

### The tester case

Lunch was 3,802.00 and Photoshoot was 250.00, each split four ways. We use made-up names in the tests
(Ana, Ben, Cara and Dan) because the code is public. Dan paid for Lunch and Cara paid for Photoshoot.
Each person's share is 950.50 for Lunch and 62.50 for Photoshoot.

- Ana owes 950.50 and 62.50. Her balance is owing 1,013.00.
- Cara owes 950.50 for Lunch but is owed 187.50 for Photoshoot (250.00 minus her own 62.50). She ends
  up owing 763.00.
- Dan is owed 2,851.50 for Lunch and owes 62.50 for Photoshoot. He is owed 2,789.00.

So Ana pays Dan 1,013.00, Ben pays Dan 1,013.00 and Cara pays Dan 763.00. Cara never pays for her own
Photoshoot, and she never gets paid for it directly either. Her 187.50 is simply netted against what she
owes for Lunch. That is why the Settle up card now says you might pay someone who did not pay for your
cost: it settles with the fewest payments, not cost by cost.

### Even or uneven, decided in one place

The cost page tags a cost "Not an even split" when the shares are not what an equal split would give.
The Edit form already had that rule, to decide whether to open the "add what each person had" panel.
Rather than copy it, we moved it into one small function, `isEvenSplit`, and both places call it. One rule,
one place, so they can't disagree.

### A receipt photo on a cost

Later the same week the owner asked for one more thing: attach a photo of the receipt to a cost. A
photo is a file, and files are a privacy question. Here is how it works.

- **One private shelf.** Photos go in the same private storage as payment receipts. No link to a photo is
  ever given out. To see a photo, your browser asks a small door in our app, and the door checks
  that you are in the trip right now. Someone who left, someone who was never in the trip, a deleted cost
  and a missing file all get the same plain "not found". It is like a coat check: the ticket alone gets you
  nothing, the attendant looks at who you are every time.
- **Checked on every view.** Because the check happens each time, taking someone out of a trip shuts
  them out of the photos at once. We don't have to hunt down old links.
- **A photo is not an edit.** Adding or replacing a photo does not change "last edited" or the time the
  cost was last saved. If it did, someone adding a photo could make another person's open Edit form say
  "someone just changed this cost".
- **No upload until you save.** At the review step the app only checks the file. It uploads when you
  press Save. Otherwise every abandoned review would leave a file on the shelf that no cost points to.
  When a save is refused or repeated, the new file is deleted again. When a photo is replaced or
  removed, the old file is deleted.
- **The browser never sees the storage name.** The page only ever knows "this cost has a photo". The
  path stays on the server and is never taken from a form either.
- **When things are deleted.** Deleting a trip deletes its photos. Deleting an account keeps photos on
  costs in trips with other people, because those costs belong to the group. The privacy page says so.

### The phone-sized trap

The picker for the photo had to survive the swap from the form to the review. Our form is replaced
by the review screen, and a file box inside the replaced form would lose the picked picture, like
handing someone a form, then swapping it for a clean copy while their photo is still in your hand. So the
picker lives outside both screens and points at "the form" by its name. Both screens use the same name,
so Save still carries the file.

### Your action items

- Open a cost and look at who paid and each share. Do the shares add up to the total?
- Compare the last line of "How your balance adds up" with your row in Everyone's balance. They
  should be the same number with the same words.
- Add a receipt photo from the cost page, then replace it from Edit. Open the photo address while
  signed out or as someone who left the trip: it should say "not found".

---

## Chapter 18: Why a page can start loading before you tap it

### The problem

Since SQ-003 (2026-11-02), the server logs showed red lines on almost every signed-in page:
"INTERNAL_SERVER_ERROR". The pages themselves worked fine. Something was failing quietly in the
background, and each failure was a wasted trip to the database.

### Prefetching: a waiter who sets the table early

Sidequest feels quick because of prefetching. When a link shows on your screen, Next.js starts
preparing the page behind it before you tap, like a waiter who lays the table while you are still
reading the menu. The prepared part is kept ready, so the tap feels instant.

There is one rule. The early preparation only waits for things that are allowed to be remembered
("cached"). It does not wait for anything that must be fetched fresh. Asking "who is signed in?" was
fetched fresh every time, because we never told Next.js it could be remembered. So the early
preparation walked away while that question was still on its way to the database. The question got cut
off, Better Auth logged it as an error, and then your real tap asked again and it worked. That is why
the pages were fine but the logs were red.

### Why only on Vercel

The local server logged 0 errors on the PC, while Vercel logged them on almost every page. Our best
explanation is timing, not a confirmed fact: on the PC the database may answer fast enough that the
early preparation is still waiting, and on Vercel the timing is tighter, so the question gets cut off.
We never measured that difference directly. Either way, it is a good reason to always check a fix in the place where the problem was
seen, not only on your own computer.

### A private cache: a note in your own pocket

The first fix was one line, `"use cache: private"`, on the function that looks up who is signed in. It tells
Next.js the answer may be remembered for a few minutes, but only inside your own browser, never on the
server where someone else could get it. Think of a note you keep in your own pocket, not a note stuck
on the shop wall. Because it is remembered, the early preparation now waits for it instead of walking
away, the errors stop, and the tap gets faster because "who is signed in" is already known.

### Why signing out still works

Signing out and deleting an account are actions that change your cookies, and Next.js throws away the
remembered pages in your browser whenever that happens. Signing in is a full trip to Google and back, so
it starts fresh too. Every action that changes data still checks who you are again, on the server, so
the note in your pocket is never what protects your trips.

### QA found a catch: a photo cannot be renewed

QA tested what the private cache did to the sign-in cookie. Better Auth quietly renews that cookie while
you are active, like a gym renewing your card each visit. Inside a private cache, the cookie is only a
photo of what was there, so it can be read but not changed. The renewal inside actions and file links
(the spreadsheet export, receipts, photos) failed without any error, and after seven days even an
active person would have been signed out.

So the check is now split in two. Actions and file links read the cookie fresh, so renewal works. Pages
and layouts use the `...ForPage` versions, which keep the note in your pocket. A guard test
(`current-user-usage.test.ts`) fails if a page uses the fresh one or an action uses the page one, so the
split cannot drift back.

### Your action items

- Sign in on staging, tap around the home page, My trips, a trip and Profile.
- Sign out, then open My trips: you should land on the sign-in page.
- Sign back in and check your trips are still there.

## Chapter 19: A plan and a receipt: the estimate and logging a booking

### The problem

The Bookings tab knew what the flights and the stay would cost, and the Costs tab knew what people
had actually paid, but the two never met. Nobody could see "what will this trip cost each of us?" in
one place, and paying for a flight meant typing it all again as a cost.

### The estimate: a shopping list, not a receipt

The estimate card adds up prices per person from the bookings and from the ideas on the schedule. Think
of a shopping list with prices pencilled in next to the items. It is the plan. The Costs tab is the
receipt: what was really paid. The card says so, in one line.

We work the total out every time you open the tab, and never store it. A stored total is a second copy
of the truth, and the moment someone edits an idea's price, or drops it from the schedule, the copy is
wrong until something remembers to fix it. Adding up a handful of numbers is cheap, so the page just
does the sum fresh and can never show an old answer. We only have to tell the tab to look again when
an idea, the schedule or a cost changes.

### Logging a booking: the receipt points at the list

"Log this as a paid cost" opens the cost form already filled in: the booking's name as the description,
the price times everyone on the trip as the amount, and the right category. Saving stores a link on the
cost (`booking_id`) that says "I came from that booking".

The link goes on the cost, not on the booking, on purpose. A booking counts as "logged" while a live
cost points at it. Now trash that cost: it is no longer live, so the booking is quietly "not logged"
again and the button comes back. Restore the cost and the booking is logged again. Nothing had to be
updated by hand. Had the booking stored a "logged" flag, trashing and restoring would each need extra
code to keep the flag honest, and one forgotten case would leave the card lying.

### Why the database checks the booking belongs to the trip

The form sends the booking's id back with the save. A form can be edited by anyone with developer tools,
so the id could point at a booking from somebody else's trip. Checking it in the form's code is not
enough, because code can be skipped or forgotten in another place. So the save itself asks the database:
"use this booking only if it is in this trip", and stores nothing otherwise. The rule lives where the
data is written, so no path around it exists.

### Your action items

- Open a trip's Bookings tab: the blue card shows the per-person estimate and matches your own sum.
- Log a priced flight, save, and see "Logged in Costs" on it.
- Trash that cost and see the button return; restore it and see it logged again.

## Chapter 20: Motion that answers your finger

### The problem

Things in the app used to appear and disappear at once. Nothing showed where a menu came from, or that
a row could be moved. Motion can explain that, as long as it never gets in the way.

### Springs without a library

A spring goes slightly past its target and settles, like a door on a soft hinge. Many apps download a
library for this. Browsers can now do it themselves: we describe the curve once in `globals.css` and
every pill, sheet and menu uses it. Less to download matters on a weak signal.

### The finger is in charge

During a drag or swipe, the row simply follows your finger. Only when you let go does the app decide:
open or closed, this day or that one. Those decisions are small plain functions in
`src/lib/gestures.ts`, kept apart from the screen so tests can check them.

### Dragging asks the server too

Dropping an item on Sunday is a request, not a fact. The server checks again that you are in the trip
and that Sunday is one of its days. If the save fails, the row goes back and says so.

### Remembering dark mode without a flash

The light or dark choice is saved on your phone, which the server can't see. If the page waited for the
app to start, you'd see a white flash first. So a tiny script at the top of the page reads the choice
before anything is drawn.

### Your action items

- On your phone, open a trip and tap between the tabs, then tap the faces.
- On My trips, tap your face and switch between Light and Dark.
- Drag a schedule item by its dots to another day, then refresh: it should still be there.
- Swipe a cost to the left, and search Ideas without typing accents.
- Turn on "reduce motion" in your phone's settings and check that everything still works.

## Chapter 21: Matching names that aren't spelled the same

### The problem

One friend adds "Chợ Bến Thành". Later another types "ben thanh" or "Ben Tanh market", doesn't spot
it, and the same place is on the list twice.

### Accents and capitals first

Before comparing, both names lose their accents and capital letters, so "Chợ Bến Thành" is read as
"cho ben thanh". Then each name is cut into words.

### Counting the changes

To compare two words, the app counts the fewest letters you must add, remove or change to turn one
into the other. "tanh" becomes "thanh" by adding one "h", so they count as the same word. Short words
must match exactly, because one letter turns "pho" into "cho". Words of 4 to 6 letters may be one
change apart, and longer ones two. The word you are still typing also matches the start of a word.

### On the phone, not the server

The page fetches the trip's idea names once, when it opens. After that your phone does the comparing,
so nothing is sent while you type and it stays quick on a weak signal. The catch: a place a friend
adds after you opened the page can be missed.

### A hint, never a block

The app can't know that two similar names are one place. There may really be two. So it shows what it
found, and you decide.

### Your action items

- On Add an idea, type a place the trip already has, without its accents.
- Type it again with a small spelling mistake.
- Type a new place and check that no panel appears.
- Save an idea while the hint is showing.

## Chapter 22: How a website becomes an app on your phone

### The problem

A website lives behind the browser: you open the browser, then find the page. We wanted Sidequest to
sit on your home screen with its own icon, like any other app, without going through an app store.

### A label the phone reads

A website can hand the phone a small file called a manifest (ours is made by `src/app/manifest.ts`).
It says the app's name, which pictures to use as its icon, which page to open first (My trips), which
colors to use, and to open without the browser's address bar. It is still the same website underneath,
and it still needs the internet.

### Why there are several icon files

Each place wants its own shape. The browser tab wants a tiny picture. The iPhone wants a full square
and rounds the corners itself. Android may cut a circle out of the picture, so one version keeps the
drawing further from the edges and nothing important gets cut off.

### Simpler as it gets smaller

The biggest icon shows a dashed route and a paper plane. Shrink that to the size of a browser tab and
the dashes and plane turn into specks. So smaller icons get a thicker line, and the tab icon drops the
plane and keeps only the map and a solid S. All of them are drawn from one file, so they stay alike.

### Testing on a real phone

Signing in can behave differently inside an installed app than in the browser. So before building more
on top of it, we tried it on an iPhone: sign in, close the app fully, open it again. It was still
signed in.

### Your action items

- Add Sidequest to your phone's home screen. On an iPhone: open it in Safari, tap Share, then Add to
  Home Screen.
- Open it from the new icon.
- Compare the icon on the home screen with the one in the browser tab.

## Chapter 23: Keeping less, and telling the browser the rules

### The problem

Every sign-in left more behind than Sidequest needed: your internet address, the kind of browser you
used, and a few keys from Google. None of it was ever read. It just sat in the database.

### What you don't keep can't leak

A database can be copied by mistake or broken into. Anything written there goes with it. A shop that
never writes down your card number has nothing to lose when its notebook is stolen. So new sign-ins
now leave those boxes empty. Sidequest still sees your address for a moment, to slow down someone who
tries too many times, but it doesn't write it in the sign-in record.

Rows written before this change are emptied too. On the live site that happens after the change goes
live, and only with your OK.

### Google's keys

When you sign in with Google, Google hands over tokens. One is a temporary key for asking Google more
about you, and one is a signed note saying who you are. Sidequest reads your name, email and photo at
sign-in and never asks Google again. Keeping the keys was like holding on to a spare key to a house
you never visit.

What keeps you signed in is Sidequest's own wristband, the session cookie from chapter 2. That hasn't
changed.

### Four notes to the browser

With every answer, the server now sends short instructions, called headers. The browser enforces them.

- **Don't guess file types.** A file is treated as what the server says it is, so a picture can't be
  run as a program.
- **Say less about where you came from.** When you follow a link to another site, it learns that you
  came from Sidequest, but not which page or trip.
- **No camera, microphone or location.** The app doesn't use them, so its pages may not ask for them.
- **No sneaky framing or forms.** Other sites can't show Sidequest inside their own page to trick you
  into tapping something. Forms may only send to Sidequest and Google's sign-in.

These headers do not yet limit which scripts may run. That is a bigger job.

### Library warnings

A library is code someone else wrote that the app uses. When a flaw is found in one, npm warns us.
Most warnings go away with an update. A warning can be left alone when it sits in a tool used only
while building, which the live app never runs, and the flaw needs a situation that doesn't happen.
Think of a wobbly ladder in the workshop: worth noting, but no visitor to the shop will climb it.
Forcing a fix can break the tool, so we write down why and look again later.

### Your action items

- Read the new "sign-in record" line on the privacy page.
- After this change goes live, sign out and in once on the live site.

## Chapter 24: Locking what you must keep

### The problem

The chapter before this one was about keeping less: what you never store can't leak. Payment details are
different. Your friends need the number to pay you, so the app has to keep it. But anyone who opened the
database or the picture store could read it.

### A lock and one key

Now the bank name, account name, number and QR picture are locked before they are stored. What sits in the
database looks like random letters. The app unlocks them only after it has checked that you are allowed to
see them. The kind (GCash, Maya or bank) is not locked.

The key is one long random secret. It lives in the app's settings, not in the database. It is like not
taping the key to the safe: someone who gets a copy of the database gets only locked boxes.

### Each value knows where it belongs

Every value is locked together with a note saying which account and which field it is for. Move a locked
number to another account, or swap it into the name's place, and it refuses to open. So a swap is noticed
instead of sending your money to the wrong person.

### Saying "can't show" instead of guessing

If a value has been changed or won't open, the page says it can't show it right now. It never shows a half
result or a best guess, because with money a wrong number is worse than no number.

### Locking what was already there

Details saved before this were locked by a small script, one account at a time. For a QR picture it saves
the locked copy, reads it back to check that it opens, points the account at it, and only then deletes the
old picture. If it stops partway, your details are still readable and running it again finishes the job.

### What this does not protect against

Whoever holds the key can still open everything, and that includes the person who runs the app. The lock
protects against someone who gets the stored data without the key. If every copy of the key is lost, the
details can't be opened again and everyone types theirs in once more.

### Your action items

- Before the merge, make the live key, save it in your password manager and add it in Vercel for
  Production only.
- After the merge, open one of your own payment details on the live site and tap "Save details".
- Never paste a key in a chat.

## Chapter 25: Closing a trip

### The problem

After a trip, the plan is history. Nobody should be able to move a dinner or delete a booking by accident
weeks later, while the costs still need settling. So from the day after the last day, the plan and the
trip's details can be read but not changed. Costs, payments and people work as before.

### Hiding a button is not protection

The finished trip has no "Add" or "Edit" buttons. That is only politeness. A page left open on someone's
phone still has its old buttons, and anyone can send the same request without using the page at all. So the
server refuses the change itself. The screens just stop offering what would be refused.

### The rule sits in the same statement as the save

The app could first ask "is the trip over?" and then save. But the answer can change between the two, for
example at midnight. Instead every save says in one statement: change this, only if you are in the trip and
the trip is not over. The database checks and writes together, and if the rule fails, nothing is written.
Only then does the app ask why, so it can say "This trip is over". Someone who isn't in the trip is never
told that.

### Today depends on where you are

On Wednesday morning in Manila, it is still Tuesday in Los Angeles. A trip ends when the day after its last
day begins in the trip's own time zone, not in yours and not the server's. That is why each trip stores a
time zone. The same rule is written twice, once for the screens and once for the database, and a test
checks that both agree one second before midnight and at midnight, for every zone in the list.

### A way back

A wrong end date, or a trip that ran longer, would lock the plan for good. So the owner can move the last
day, and only later. Move it to today or later and everyone can change the plan again.

### A warning is not a lock

New trip and Edit trip now say so when the last day you pick has already passed in the trip's time zone, so
nobody closes a trip without knowing. Your phone works the line out as you pick. That is quick, but it is
only a hint, because a phone's clock can be wrong. It never stops the save, and the server still decides
with its own clock whether the trip is over.

### Your action items

- Before the merge, on the staging site: open a trip that is over, look at all four tabs and Trip settings,
  move the last day to today, add an idea, then set the last day back to yesterday on Edit trip.
- After the merge, open a finished trip on the live site, see the note, and add one cost to it.
- On the staging site: on New trip pick yesterday as the last day, see the line, then pick a later day and
  see it go.

## Chapter 26: Opening your trip with no internet

### The problem

You need your trip most where the signal is worst: at the airport, on a boat, or just after landing. A
web page normally comes from the internet every time, so with no signal you get an error instead of your
flight time.

### A helper in the middle

The browser lets an app put a small helper between itself and the internet. It is like a receptionist who
passes your calls through. When the installed app asks for a page and gets no answer, or waits 8 seconds,
the helper hands over a page it set aside earlier.

### An empty page and a separate notebook

The helper keeps only an empty page: the frame of the screens, with nobody's information in it. Your trip
is saved separately, in a small storage space on the phone, and the empty page fills itself from there.
Keeping copies of the real pages would be simpler, but a saved page holds whatever was on it, and nobody
can say for sure what that was or remove just one part.

Only the installed app saves trips, and only ones that are coming up or happening now.

### Only what is on the list

What goes into the saved copy is picked fact by fact: names, dates, plans, bookings and friends' payment
details. Prices, costs and email addresses are not on the list. If the app later learns something new about
a trip, it stays off the phone until someone adds it to the list on purpose.

### Payment details have a time limit

If the phone hasn't reached Sidequest for 7 days, friends' payment details stop showing, and they are
erased the next time Sidequest is opened on that phone, even with no internet. A friend may have changed
a number since, and old details shouldn't be used to pay. They come back once the installed app reaches
Sidequest again. Turning the phone's clock back doesn't help.

### A failed answer is not an order to delete

No signal, a server having a bad moment, or a hotel's Wi-Fi sign-in page never erases anything. Otherwise
the saved trip could vanish just when you need it. Only a clear answer does: nobody is signed in, someone
else is signed in, the trip has ended, or it is no longer one of yours.

Signing out empties the phone first. If the phone can't be emptied at that moment, you are still signed
out, and the next visit to Sidequest with internet finishes the job.

### What this does not protect against

Someone holding your unlocked phone can see what is saved, so keep a screen lock on. The copy can also be
behind: a change made shortly before you lost signal may be missing.

### Your action items

- After the merge, open a trip in the installed live app and wait for "Saved on this phone".
- Turn on airplane mode, turn Wi-Fi off and open the app again. Your trip should be there.
- Turn the internet back on, sign out, go back to airplane mode and check that nothing is saved.

## Chapter 27: Notifications people choose

### The problem

A friend adds a cost you share, or moves tomorrow's boat trip, and you only find out if you happen to
open the app. Now your phone can tell you. You choose which kinds of news, which trips and which phones.

### How a message travels

Sidequest can't reach your phone directly. Every phone keeps one open line to the company that made its
software: Apple for an iPhone, Google for most Android phones. Sidequest hands the message to that
company, and the company passes it down the line.

Before it leaves, the message is locked so that only your phone can open it. Think of a sealed envelope
given to a courier: Apple or Google can see that something is going to a phone, and when, but they can't
read what is inside. Sidequest never puts an amount, an account detail or a note in it. A name a friend typed for a
cost or an idea is shown as typed.

### Saving never waits

When you add a cost, Sidequest saves it and answers you first. The messages go out afterwards. If a
delivery company is slow, Sidequest gives up after 5 seconds, and your cost is still saved. A message that
fails is not tried again later. If the company says a phone no longer exists, Sidequest forgets it.

### One buzz every 30 minutes

Someone planning a day may move ten things in a row. So schedule changes send at most one round of
messages per trip every 30 minutes, and new ideas have their own limit of the same kind. What the limit
holds back is not sent later: open the trip to see how things stand now. Costs and payments have no such
limit, because each one matters on its own.

### The phone forgets when you sign out

A notification shows a trip's name and a friend's first name on the screen, even to someone who is only
holding the phone. So signing out, or deleting your account, turns notifications off on that phone. If
that fails at the time, for example with no signal, the phone tries again the next time Sidequest is
opened on it.

### What the pair of keys is for

Sidequest has two keys that belong together. The private one stays on the server and signs every message,
like a signature only Sidequest can write. The public one is given to your phone when you turn
notifications on, so that Apple or Google accept messages for it only with that signature. The live app
has its own pair. Replacing the pair later would turn notifications off on every phone.

### Your action items

- Before the merge, make the live keys: in your own terminal, in this project's folder, run
  `node node_modules/web-push/src/cli.js generate-vapid-keys`. Save both in your password manager. Add them
  in Vercel as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, with `VAPID_SUBJECT`, for Production only.
  Never paste them in a chat.
- Before the merge, give the OK for the change to the live database.
- After the merge, try one notification on the live site: turn it on in the installed app, have a second
  person add a cost you share, check that it arrives, tap it, then sign out.

## Chapter 28: Feedback and a private inbox

### The problem

A friend finds something broken, or wishes the app did one more thing, and has to remember to tell you.
Now there is a "Send feedback" link on the main screens. What they write lands in an inbox only you can
open, and they can see what you did with it.

### How the app knows you are the owner

Every account has an id, a long code the database made for it. A setting called `OWNER_USER_ID` holds
yours. It is a setting, not something written in the code, because the code is public: nobody reading it
learns which account is yours. The live site and the test site keep different accounts, so each has its
own value. With no setting at all, nobody is the owner and the inbox stays shut.

### Why a hidden button isn't enough

Only your menu shows "Feedback inbox". But anyone can type an address by hand, so hiding a link protects
nothing. The server checks who is asking every time: before it shows the list, before it shows one
message and before it saves an answer. Everyone else is told the page could not be found.

### What goes along with a message

Your name, the screen you were on ("Costs") and a short label for the phone and browser ("Android,
Chrome"). The form lists these before anything is sent. It never includes a trip's name, its address, a
cost or your internet address. The notification you get says only that there is a new bug or suggestion
and who sent it, never the words.

### Once, and not too often

A finger can tap twice. Each message gets an id when you tap the button, and the database takes each id
only once, so the second tap adds nothing. There is also a limit of 10 messages per person in 24 hours, so
that one person or a stuck phone can't fill the inbox.

### When the signal drops

The words stay in the box and a card says you need internet. Nothing is sent later by itself. A message
leaves only when you tap, so you always know whether you sent it.

### Your action items

- Before the merge, find your live account id: in Neon, open the live `main` branch, go to SQL Editor and
  run `select id from "user" where email = '<your Google email>';`. In Vercel, add it as `OWNER_USER_ID`,
  for Production only. Never paste it in a chat. Without it the app works, but nobody can open the inbox.
- Before the merge, give the OK for the change to the live database. It must run before the new version
  goes live.
- After the merge, try it on the live site: a second person sends one suggestion. You should get a
  notification (turn it on in Profile first), open the inbox, reply and mark it. They should see your
  reply. Then have them add `/feedback/inbox` to the end of the site's address: it should not be found.

## Chapter 29: Saying what you keep

### The problem

The old privacy note was short and had grown a line at a time. The new page, "Your data and privacy",
says in one place what Sidequest keeps, who sees it, which companies help run it and how to get rid of it.

### Why it doesn't promise that nobody can look

Sidequest is run by one person, and whoever runs an app can open its database. Payment details and QR
images are locked with a separate key, but trips, costs and photos are not. So the page says what the
maker can see. A promise that nobody could ever look would be untrue, and one untrue line makes people
doubt all the others.

### Words now, links a moment later

The words are the same for everyone, so they are ready before the app knows who you are. Finding that out
takes a moment. If you are signed in, links then appear inside the cards, such as "Choose your
notifications". If you aren't, they are never sent to your phone at all: a link you can't use is only
clutter.

### Pointing at one part of a page

An address can end in `#` and a name, like `/profile#payment-details`. That means "open Profile and go to
this card". The catch: Profile's cards wait for the database, so the card may not be there yet when the
app looks for it. It looks once, gives up and leaves you wherever you were. The card above it also grows a
moment later, which pushes it further down. So a small piece of code goes to the card once it has arrived
and holds it in place for up to 3 seconds. Touch the screen, turn the wheel or press a key and it lets go
at once, because your own scrolling should always win.

### Your action items

Before the merge, check it on your phone on the test site. Claude moves the test site to this version
after your OK, once no other check is using it. Vercel's own login shows first.

1. Signed out, open `/privacy` (add it to the end of the test site's address). Every card should be there,
   with no links inside the cards.
2. Sign in and turn notifications on (on an iPhone, do this in the installed app).
3. Open `/privacy` and tap "Choose your notifications". You should land on the Notifications card.
4. Go back and tap "Check your payment details". You should land on the Payment details card.
5. If a tap lands in the wrong place, don't merge. Tell Claude where it landed.

Also check that the date at the bottom of the page is the day you merge. After the merge, do the same on
the live site: open `/privacy` signed out, then signed in, and tap those two links.

## Chapter 30: Checking your own app

### The problem

You know your app too well. You tap the buttons you built, as yourself, in the order you meant them to be
tapped. A check is the opposite: you set out to do what you never meant anyone to do.

### Be every kind of person

As the owner of a trip, almost everything should work, so it tells you little. The useful questions are
about other people: a stranger, a member, someone who left, someone who was removed, someone from another
trip. For each page and each button, you ask what that person should get, and then try it. Hiding a button
isn't enough, because a request can be made by hand.

### Why "no" should look like "doesn't exist"

If a stranger asks for a trip and is told "you're not allowed", they have learned that the trip is real.
If the answer is the same "not found" as for a made-up address, they learn nothing.

### Every sentence needs a proof

A privacy page is a list of promises. Code changes and the words stay behind, so read the page one sentence
at a time and point to what makes each one true: a piece of code, a test, or the other company's own page.

### Why the plan comes before the leak

When something leaks you are worried, rushed and on a deadline. That is a bad moment to find out where a
setting lives or who has to be told. A one-page plan, written on a calm day and printed, turns it into
steps you can follow.

### What changing a key means

A key is a secret that opens something, such as the database or the image store. If someone else may have
it, you can't take it back. You make a new one, put it where the app reads it, restart the app and switch
the old one off. It can have side effects: a new sign-in secret signs everyone out.

### Your action items

- Read the leak plan.
- Keep a printed copy off this PC.
- Know where each key is changed. The plan lists them.

## Chapter 31: Inviting people to get the app

### The problem

Sidequest can sit on a phone like any other app, but nobody knows that unless the app says so. Said at the
wrong moment, or to someone who can't do it, it is just a box in the way.

### One tap on Android, three steps on iPhone

Android's browser can tell a website "this one can be installed" and let the site open the phone's own
pop-up. It says this once and early, so Sidequest catches it as the page starts and keeps it for the
button. An iPhone offers nothing of the kind. Only the person can add the app, from Safari's or Chrome's own
menu, so the best we can do is show the three steps.

### Only where it can work

A button that can't work teaches people to stop trusting buttons. So the card shows only to someone with a
trip, on a phone that can do it, and never inside the installed app. A chat app's built-in browser can't do
it, so there the card says to open Sidequest in Safari or Chrome first.

### Remembering "no"

Closing the card should be enough. The note that remembers it is written by the server, because Safari
throws away notes a page writes for itself after a week of use without a visit. People open a trip app
rarely, so the card would keep coming back. The note says only that the card was closed, not who closed it.

### Why real phones come last

Tests and a browser on a PC can pretend to be a phone, but only by telling the site what we expect a phone
to say. They can't show the icon on a home screen, the app opening in airplane mode, or a bank app reading a
saved QR. So the real phones are tried after everything else passes, when what they find is about the phone
and not an ordinary bug. This time they are tried on the live site, after the merge, which means a problem
is found where friends would find it too.

### Your action items

- After the merge, remove any Sidequest icon that came from staging.
- Open the live site on an iPhone and on an Android phone, and get the app.
- In each, open the installed app, open a trip in airplane mode, read a saved QR with your bank app, tap a
  notification, and sign out. Try a very weak connection too, and note what happens.
- Then invite your friends.
