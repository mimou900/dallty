# Dallty UI kit

Read this before changing any screen. It is the one source for how Dallty looks and works.
If something here and the code disagree, fix one of them in the same change.

The people who use Dallty, customers and salons, are mostly not technical. Every screen should
feel like an app they already know. Copy what the big apps do; do not invent.

## 1. Colours

Tokens live in `src/styles.css`. Never write a hex colour in a page. Never add a colour to
"tell things apart": use words, order or an icon.

| Colour       | Token                                        | Means                                                | Never                                   |
| ------------ | -------------------------------------------- | ---------------------------------------------------- | --------------------------------------- |
| Forest green | `primary`                                    | Selected, confirmed, solid buttons, brand areas      | Text or backgrounds just for decoration |
| Pale green   | `primary-surface`                            | The selected line or tile, a confirmed appointment   | Large panels                            |
| Lime         | `lime`                                       | The **one** button we want pressed on the page       | Repeated in a list, icons, text         |
| Pink         | `pink`, `pink-soft`                          | Small accent and at most one panel per customer page | Status, salon dashboard lists           |
| Yellow       | `wait`, `wait-foreground`, `wait-strong`     | Waiting for an answer                                | Anything else                           |
| Red          | `destructive`                                | Cancelled, no-show, delete, error                    | Decoration                              |
| Grey         | `secondary`, `muted`                         | Finished, quiet tiles, initials                      |                                         |
| Neutral      | `background`, `card`, `foreground`, `border` | Everything else, about 90% of a screen               | Tinted greens                           |

Signs everyone knows keep their usual colour: blue verified badge, red heart, red alert count,
yellow stars, network logos.

**Buttons in a repeated list** use `default` (green) or `secondary`, never lime.

## 2. Status

Always `StatusPill` or `StatusBanner` from `features/booking/components/booking-status.tsx`: a shape, a
colour and plain words together. Confirmed = green + check. Pending = yellow + hourglass.
Finished = grey + calendar. Cancelled and no-show = red.
The calendar follows Fresha: one colour per person (`colorOf`), hours down the side, one column per
person in Day, one per day in 3 days and Week, a red line for now, stripes when closed. Text on a
block: time, client, service. Waiting = dashed edge and hourglass. Finished = faded and a check.

## 3. Icons or props?

**Ask: can people tap it, or is it one of many? Then it is an icon.**

| Icon (`@/components/icons`)        | Prop, a 3D object (`PropImage`)        |
| ---------------------------------- | -------------------------------------- |
| Menus, tabs, buttons               | Kinds of service: hair, nails, spa…    |
| Settings, filters, amenities       | A page with nothing in it              |
| Lists, rows, calendar, forms       | Success, waiting and error screens     |
| Next to text, any size under 48 px | One large picture at the top of a page |

Props never go in the calendar, in forms, in filters, in settings or next to section titles.
One prop per screen, except the service categories, the wilayas and the steps and panels of the home page.

### Icons

Phosphor, one family. Outline is the normal look, `weight="fill"` is **selected** (and stars),
`weight="duotone"` is inside an `IconTile`, `weight="bold"` is for 16 px and smaller.
Sizes: 16, 20, 24, 32. An arrow that points along the text needs `rtl:rotate-180`.
No sparkle or magic-wand icon: they read as "made by AI". A kind of work gets its own tool (hair
dryer, scissors, hand, brush).

To add one: one line in `scripts/icons.mjs`, then `node scripts/icons.mjs`. No other icon package.

### Props

One object, one meaning, one place. Do not reuse one because it is there: make a new one.
Files are 480 px WebP on a transparent background in `public/props`. They are cached for 30 days,
so **a changed picture needs a new file name**.

| Prop                                                                               | Only used for                                       |
| ---------------------------------------------------------------------------------- | --------------------------------------------------- |
| `hair` `barber` `nails` `makeup` `skin` `massage` `spa` `waxing` `lashes` `beauty` | That kind of service (`beauty` when we do not know) |
| `celebrate`, `chair`                                                               | Booking confirmed (`chair` for men's salons)        |
| `no-bookings`                                                                      | Customer without bookings                           |
| `calendar`                                                                         | Bookings, but none with this filter                 |
| `no-results`                                                                       | A search that found nothing                         |
| `no-saved`                                                                         | No favourites                                       |
| `no-alerts`                                                                        | No notifications                                    |
| `map`                                                                              | Map                                                 |
| `key`                                                                              | Sign in                                             |
| `lock`                                                                             | New password                                        |
| `lost`                                                                             | Page not found                                      |
| `shop-closed`                                                                      | Salon hidden or gone                                |
| `error`                                                                            | Something failed                                    |
| `shop`                                                                             | Open your salon with us                             |
| `opening`                                                                          | Salon created, salon online                         |
| `waiting`                                                                          | We are checking it                                  |
| `agenda`                                                                           | The salon's day                                     |
| `free-day`                                                                         | A day without appointments                          |
| `price-list`                                                                       | No services yet                                     |
| `team`                                                                             | No team yet, joined a team                          |
| `tools`                                                                            | Professional sign-up                                |
| `clients`                                                                          | No clients yet                                      |
| `calls`                                                                            | No calls to make                                    |
| `paid`, `purse`                                                                    | Everyone has paid, no payments yet                  |
| `reviews`                                                                          | No reviews yet                                      |
| `w-alger` `w-oran` … (`WILAYA_PROPS`)                                              | That wilaya, by its monument                        |

**The two big scenes** (`public/hero`): `tools-*` is the client home, `salon-*` is the page for salons.
Each has its backdrop colour in `styles.css` (`--hero`, `--hero-salon`).

**A salon without a photo** shows the object of its service on pink (`coverFor` in
`lib/stock-photo.ts`). Never a stock photo: people would take it for the real place.

**A listed salon that has not joined** (no owner, a phone number) takes bookings and
shows no reviews. It lists the services and prices the salon
publishes itself; where it publishes no price, `price` is 0 and the page says "Price on request".
Never make up a service or a price for a real salon.

Words to generate one, always the same so they match:

> Realistic studio product photograph of [object], slight three-quarter view, soft light, crisp
> real materials. Deep forest green #0E5A43 as the main colour, fresh lime #C6E83A for one small
> detail, bright pink #FF78DB for one tiny detail, chrome, white and cream. No other colours.
> Pure flat white background. No text, letters, logos, people or hands.

## 4. Choosing something

| Choices                                  | Use                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------- |
| On or off                                | Switch                                                                |
| 2 to 4                                   | All visible: chips (`Choice`, `Tabs`)                                 |
| 5 to 12                                  | `SelectField`                                                         |
| More                                     | `SelectField` with `search`                                           |
| Might not be in the list, such as a town | `SelectField` with `search allowOther`                                |
| A day                                    | Row of days, or the phone's own date field. A birthday is three lists |

`components/shared/select-field.tsx` is the only select. On phones it slides up from the bottom,
on a computer it opens under the field. It opens on the chosen line, which has a check. Never
use `<select>` or `<datalist>`.

## 5. Forms

- `field` class for every input: 48 px high, 16 px text (smaller makes iPhones zoom).
- The label is always visible above the field. A placeholder is an example, never the label.
- One column on phones. Ask only what is needed now.
- Say what is wrong under the field, in plain words, after they leave it, not while typing.
- Phone numbers: `PhoneField`. Codes: six boxes. Birthday: `BirthdayField`.

**Google and Apple buttons** (`features/auth/components/social-buttons.tsx`) follow their owners'
rules, not ours: do not recolour, reword or shrink them.

- Sign-in pages fit on one phone screen: the choice, the field, and "Continue" at the bottom
  (`QuickSignIn page`). Do not add a block there without taking one away.
- A photo that can change always has a "Change photo" button in words, beside "Adjust".

- What must be filled has a red star (`Star`, or `required` on the field). A button is never just
  grey: pressing it goes to the first missing field and says there what is missing (`useMissing`).
- Hours are day tiles, then a start and an end (`hours-pick.tsx`) chosen from `SelectField`, every half
  hour. Always 24 hours, never AM and PM: so not the phone's own time field. No slider, no grid. The same for every day unless the owner says otherwise.
- Leaving a form with changes asks "Save?" (`useUnsaved`). A switch that changes something for
  clients asks yes or no, then acts at once: it has no Save button.

## 6. Windows and pages

- Clients: `ResponsiveSheet` is the only window: from the bottom on phones, centred on a computer.
- Salons (everything under `/admin`): no window and no drawer. Adding, changing or opening something
  is a `FullPage`: arrow and title at the top, and the phone's Back button closes it. A yes or no
  question is an `AlertDialog`.
- A photo with a fixed frame (profile, logo, cover, professional) always goes through `PhotoEditor`:
  move, zoom, turn, then use. `ImageDrop` does it by itself.
- A list of pages (the salon menu, the settings) is `RowGroup` with `RowBody`: name, and a few plain
  words on what it is for. A client's own profile has no save button: it saves with `useAutosave`.
- Women or men (`features/business/audience.ts`) shows only where it helps to choose: chips and the
  filter in search, the badge on the salon's own page, the names "Coiffure femmes" and "Barbier
  hommes" (`categoryName`), and a question when a salon opens. Not on the homepage or on cards. A
  salon that has not said it and whose type does not tell (a spa) has no badge and stays in both.
- Booking, in this order (`booking-steps.ts`): service, person, date, time, sign in (or create an
  account, on the same page), full name and phone if missing, payment, confirmation. A client who
  is signed in and complete goes from the time straight to payment. The coupon is a small button on
  the payment step.
- Ways to pay are one list, `PaymentOptions`. What cannot be used says why: "Soon" without its key,
  "After the salon confirms" where requests are approved. Paying online happens on `/pay`, after
  the appointment is made, and "Pay online" in the booking's details opens the same page.
- Leaving a booking that has begun asks "Are you sure you want to leave?" (`LeaveBookingDialog`),
  whatever the way out: arrow, Back button, link. Closing the tab gets the browser's own question.
- Maps are Mapbox, always made with `createMap` (`lib/dallty-map.ts`), which gives them our
  colours. A salon is a photo pin (`photoPin`), close ones are two photos and a number. A salon
  places its own pin with `MapPinPicker`: tap the door, or drag.
- Places: a pin or a distance only from the salon's real `latitude` and `longitude`, never guessed
  from its town. The visitor's position is asked only when they tap. Towns live in
  `features/search/arab-cities.ts`; a commune also finds the salons whose `area` is that commune.
- The clients' bottom bar (`bottom-nav.tsx`) shrinks to its icons when scrolling down and grows
  back when scrolling up. Anything floating above it uses `above-nav`, so it follows.
- Search: categories and filters are two slim rows of small chips, never big buttons. The first
  salon must be in sight right away.
- A salon's picture comes from `useBusinessGalleries`, everywhere. The drawn object (`coverFor`) is
  only for a salon with no photo at all.
- The main button (Save, Next, Add) goes in an `ActionBar`, last in its form or list, so it is
  always in sight. `aboveTabs` on pages with the tab bar. While someone types, the tab bar goes; on
  Android the button sits on the keyboard, on iPhone it waits under the last field (`useKeyboard`).
- Two sign-in pages: `/auth` for clients, `/business/login` for salons. Links on the salon side go
  to the second one. Opening or joining a salon goes through `AccountGate`, which asks a signed-in
  client which account to use.
- A salon's owner never asks to join a salon as staff: `/staff/signup` says so and the database
  refuses it. Someone waiting for an owner's yes has the real dashboard with `WaitingDesk` in it.
  Each salon a professional works in has its own services and prices (`/admin/my-salons`).
- Photos are the one exception: `PhotoViewer` (`features/business/components/photo-viewer.tsx`)
  opens them full screen, with swipe, pinch zoom and, on Android, the Back button to close.
- Going back is `BackButton`: the arrow and the word, in every language. Never an arrow alone.
- The plus in the salon's bar opens a list of what can be added (`add-menu.tsx`), not one form.
- Small labels on a client (new, regular, paid) come from `client-book.ts`, from real visits only.
- A refused location opens the help window every time someone asks for it (`useLocationHelp`).
- Light only. There is no dark theme and no button for one.

- Ask before deleting with `DeleteButton`, never the browser's pop-up.
- Corners: 14 px fields, 24 px cards (`rounded-3xl`), 32 px windows (`rounded-4xl`).
- Cards are white with a thin border. Glass only for the floating bar at the top.
- Anything you tap is at least 44 px, main buttons 52 px.
- One title, one main button. On the salon side nothing hides under "More": every option is on the
  page, the important ones first, short fields side by side (price and special price).
- Name suggestions (`features/desk/service-names.ts`) are one row of small chips under the field:
  the salon's own types, filtered by what is typed. Never big buttons above it.
- A salon's page: name, then services and Book. Its words, links and address come after.
- A salon we list that has not joined (`owner_id` empty) is booked and paid like any other. Its
  status is "being confirmed" until the team has its answer. Never say more than that to clients.
- Text: `text-h1`, `text-h2`, `text-h3`, body 16 px or more in the dashboard 18 px.
- Empty list: `EmptyState` (customers) or `ListState` (salons): picture, one line, one button.
- People are a photo or an initial (`Avatar`), always grey.

- **Plans** are drawn by `PlanCards` everywhere (salon page, `/admin/billing`): what differs is the
  number of people. Prices and offers only come from the database.
- **The first-months offer** is packaged as a reduction: usual price crossed out, "−94 %" (`lessBy`,
  never rounded up), small price. What is paid at once and the price after are always next to it.
- **The map** opens around the visitor: them in the middle, their closest salons whole on the
  screen. A place they chose is shown instead. Once they move the map, it is theirs.
- **Search on a phone**: two cards, What and Where. The open one is large, the other one line.
- **"In demand"** (`DemandNote`) and "Client favourite" (`isFavourite`) are read from the calendar
  and the reviews. Below the limits written there we say nothing. Never an invented number.
- A drawing of the app on a public page (`salon-preview.tsx`) says "Example".

## 7. Words

Short, plain, in French, Arabic and English together (`locales/`). Say what happens next. No
technical words, no exclamation marks. After adding keys run
`node -e "import('./src/lib/i18n/generate-keys.ts').then(m=>m.generateKeysFile())"`.

Arabic is written, not translated word for word: what an Algerian salon would say. زبون for a
client, موعد for an appointment, حجز for a booking. The name stays "Dallty", in Latin letters. A
number whose word would change with it goes after a label: «الأيام المتبقية: 9».

## 8. Emails

One template, `lib/email-templates/message.tsx`, sent with `sendEmail`. The code is in the
subject. Always in the person's language.

## 9. Before finishing a screen

- 320, 390 and 1440 px wide, in Arabic too: nothing cut, nothing scrolling sideways.
- Works with the keyboard. Dark mode is readable.
- One lime button. No prop used for a second meaning. No new colour.
