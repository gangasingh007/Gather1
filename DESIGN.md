---
version: alpha
name: Gather
description: Design system for Gather, a live event discovery, booking and operations platform.
colors:
  primary: "#150f23"
  ink: "#1f1633"
  ink-press: "#1a1a1a"
  on-primary: "#ffffff"
  on-dark-muted: "rgba(255,255,255,0.72)"
  on-dark-faint: "rgba(255,255,255,0.18)"
  accent-lime: "#c2ef4e"
  accent-pink: "#fa7faa"
  accent-violet: "#6a5fc1"
  accent-violet-deep: "#422082"
  accent-violet-mid: "#79628c"
  surface-canvas-dark: "#1f1633"
  surface-night: "#150f23"
  surface-canvas-light: "#ffffff"
  surface-press-light: "#f0f0f0"
  hairline-violet: "#362d59"
  hairline-cool: "#cfcfdb"
  hairline-cloud: "#e5e7eb"
  text-muted-light: "#5f5a6e"
  danger: "#c0264b"
  ring-focus: "rgba(59,130,246,0.5)"
typography:
  display-hero: { fontFamily: Space Grotesk, fontSize: 88px, fontWeight: 700, lineHeight: 1.15 }
  display-large: { fontFamily: Space Grotesk, fontSize: 60px, fontWeight: 500, lineHeight: 1.1 }
  heading-xl: { fontFamily: Space Grotesk, fontSize: 30px, fontWeight: 500, lineHeight: 1.2 }
  heading-md: { fontFamily: Rubik, fontSize: 24px, fontWeight: 500, lineHeight: 1.25 }
  heading-sm: { fontFamily: Rubik, fontSize: 20px, fontWeight: 600, lineHeight: 1.25 }
  body-lg: { fontFamily: Rubik, fontSize: 16px, fontWeight: 400, lineHeight: 2 }
  body-md: { fontFamily: Rubik, fontSize: 16px, fontWeight: 500, lineHeight: 1.5 }
  button-cap: { fontFamily: Rubik, fontSize: 14px, fontWeight: 700, lineHeight: 1.14, letterSpacing: 0.2px }
  caption: { fontFamily: Rubik, fontSize: 14px, fontWeight: 400, lineHeight: 1.43 }
  code: { fontFamily: "Monaco, Menlo, Ubuntu Mono, monospace", fontSize: 16px, fontWeight: 400, lineHeight: 1.5 }
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  xl: 12px
  xxl: 18px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  section: 96px
---

## Overview

Gather looks like a debugging console wearing a leather jacket: a violet-midnight canvas, electric lime keyword chips, hot pink punctuation and uppercase console-style labels. It should feel like the energy of a live event run by precise software.

- **Two canvases.** Dark for discovery and marketing. Light for dense or transactional work: How It Works, Footer, checkout, forms and organizer tables. One canvas per band.
- **Lime is scarce.** One headline chip per viewport. The seat map is the exception.
- **One primary CTA** per view.
- **State is never colour alone.** Pair it with an icon, pattern or label.

## Colors

- **Canvas:** `{colors.surface-canvas-dark}` for dark pages, `{colors.surface-night}` for cards on them, `{colors.surface-canvas-light}` for light pages.
- **Text:** `{colors.on-primary}` and `{colors.on-dark-muted}` on dark, `{colors.ink}` and `{colors.text-muted-light}` on light.
- **Lime** `{colors.accent-lime}`: keyword chips, selected seats, footer squiggle. Never body text or a button background.
- **Pink** `{colors.accent-pink}`: urgency and decoration on dark. Never text on light.
- **Danger** `{colors.danger}`: errors and destructive actions on light. On dark, use a pink icon with white text.
- **Violet** `{colors.accent-violet}`: links on light. Links on dark are white and underlined.
- **Focus** `{colors.ring-focus}`: visible on every interactive element.

## Typography

- **Space Grotesk** for display headings, **Rubik** for all UI text, **Monaco** for booking IDs, ticket codes and countdowns.
- Hero uses `{typography.display-hero}` on marketing only. Other pages stop at `{typography.display-large}`.
- Marketing prose uses `{typography.body-lg}`. Product UI uses `{typography.body-md}`.
- Buttons and eyebrows are uppercase `{typography.button-cap}`.
- Prices and countdowns use tabular figures.

## Layout

- 8px base unit. Content max width 1152px, 12 columns.
- Bands are separated by `{spacing.section}` on desktop and 32 to 48px on mobile.
- Marketing is spacious. Checkout and dashboards are dense.
- Breakpoints: 640, 768, 992, 1152, 1440px.
- Event grid: 3 columns on desktop, 2 on tablet, 1 on mobile.
- Seat map: pan and zoom on small screens, with the booking summary as a bottom sheet.
- Organizer tables scroll horizontally inside their own container.
- Touch targets are at least 44px, including seats at default zoom.

## Elevation & Depth

- Flat by default. Dark cards use a 1px `{colors.hairline-violet}` border and no shadow.
- Light floating cards and modals: `0 10px 15px -3px rgba(0,0,0,0.1)`.
- Hero depth comes from a faint starfield image.

## Shapes

`{rounded.xs}` chips and badges, `{rounded.sm}` inputs, `{rounded.md}` buttons, `{rounded.xl}` cards, `{rounded.xxl}` images and feature panels, `{rounded.full}` avatars.

## Components

### Core
- **Primary button:** `{colors.primary}` on light, white with `{colors.ink}` text on dark. Padding 12px 16px. Pressed: `{colors.surface-press-light}` with `{colors.ink-press}` text.
- **Ghost button:** `{colors.on-dark-faint}` fill, white text.
- **Disabled button:** `{colors.hairline-cloud}` fill, `{colors.text-muted-light}` text.
- **Input:** white, 1px `{colors.hairline-cool}` border, `{rounded.sm}`, 44px tall. Errors show a `{colors.danger}` border and message.
- **Keyword chip:** lime behind one headline word, `{colors.ink}` text, `{rounded.xs}`.
- **Navbar:** matches the page canvas. Collapses to a menu below 768px.

### Events and booking
- **Event card:** image, date badge, title, venue, starting price and availability. `{rounded.xl}`.
- **Availability badge:** "Selling fast" (pink outline), "Sold out" (muted), "Waitlist open" (violet fill).
- **Ticket tier card:** name, price, perks, seats left and CTA. The featured tier inverts to `{colors.surface-night}`.
- **Seat:** states below, always shown with a legend.

| State | Look on dark canvas |
|---|---|
| Available | White outline |
| Selected or held by you | Lime fill with a check |
| Held by someone else | Mid violet with diagonal hatching |
| Booked | Violet hairline with a cross |

- **Hold timer:** Monaco countdown beside the total. Turns pink with a warning icon in the last 60 seconds. On expiry, explain what happened and offer to reselect.
- **QR ticket:** black QR on white with a quiet zone on every theme, ticket code in Monaco, perforated stub edge.
- **Check-in result:** full-screen "Admitted", "Already used" or "Invalid", each with a distinct icon and large label.

### Organizer
- **Stat card:** label, large figure, change over time.
- **Data table:** light canvas, `{colors.hairline-cloud}` dividers, sticky header.
- **Announcement toast:** live messages, announced politely to screen readers.

### Decoration
- Ticket-stub, wristband and spotlight stickers may overlap section edges. Keep them out of cards and hide most below 640px.
- Lime squiggle above the footer.

### States
Every data view needs loading (skeleton), empty (one line and an action), error (cause and retry) and offline or reconnecting states.

## Do's and Don'ts

- **Do** keep dark and light as separate bands.
- **Do** confirm a seat only after the server accepts the hold.
- **Do** respect `prefers-reduced-motion`.
- **Don't** add accent colours beyond the tokens above.
- **Don't** put shadows on dark cards.
- **Don't** let decoration compete with the seat map or checkout.