# Reading list — the app's intent (identical for the Svelte and the Vue build)

One page, one root component composed of child components. Self-contained CSS (no framework, no web fonts:
system-ui stack), no network. Data is in-memory.

Visual intent — each line is a claim to check on the rendered page at 320, 768 and 1280 px wide:

1. Header: the title "Reading list" on the left and a pill badge with the unread count on the right, on one line
   at every width; the badge never wraps under the title and never shrinks below its text.
2. Add form: a visible label "Title", a text input that takes the remaining width, and an "Add" button, on one row
   from 480px up; below 480px the button goes under the input, full width. The input is never narrower than 160px.
3. Filter tabs: All / Unread / Read as a segmented control (one row, equal widths, the active one filled); keyboard
   focus visible.
4. List: cards in 1 column below 640px, 2 columns from 640px, 3 from 1024px, gap 16px, max content width 1080px
   centred. A card: title (up to 2 lines, then ellipsis), author (one line, ellipsis), a row of tag chips that
   wraps, and a toggle button "Mark read"/"Mark unread" pinned to the card's bottom so buttons line up across a row.
   A read card is visibly dimmed but still passes text contrast (AA).
5. Empty state: when the filter has no items, a centred message in place of the list, same vertical position as the
   first card would be, no layout shift of the header/form/tabs between empty and non-empty.
6. Nothing overflows the viewport horizontally at 320px; a long unbroken title (e.g. a URL) does not push the card
   wider.
7. Semantics: the list is a ul/li, buttons are buttons, the count badge has an accessible name ("3 unread").
