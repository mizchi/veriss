// Practical lint output on top of an adapter's result: the recommended rule set (rules whose verdicts the Chromium
// e2e and the differential fuzz harnesses check), one message per finding with a source line in the component and
// the template states it holds in, and an info line for everything not checked (Unknown) or assumed.

// The recommended rules: code → severity and a fix. Errors are failures in the browser; warnings are likely bugs.
export const recommended = {
  // Layout: boxes that do not fit (cut off, covered or sticking out — invisible regions).
  // The component (or a module it imports) does not compile: the framework's compiler rejects it, so it does not build.
  E_ADAPTER_COMPILE: ['error', 'fix the error the compiler reports at this position, so the component builds'],
  E_LAYOUT_ITEM_SIZE: ['error', 'give the box room (a flexible track, max-width: 100%, min-width: 0) or let it shrink'],
  E_LAYOUT_TRACKS: ['error', 'use flexible tracks (minmax(0, 1fr)) or fewer columns at this width'],
  E_LAYOUT_CONTENT: ['error', 'let the content wrap (overflow-wrap: anywhere) or give the box more room'],
  E_LAYOUT_PAGE_OVERFLOW: ['error', 'keep the box inside the viewport width'],
  // A child component given a width its summary does not verify (ADR-0031): it overflows inside, at the child's reason.
  E_LAYOUT_CHILD_HOST: ['error', 'give the child at least the width its summary verifies, or let the child fit narrower'],
  // Component scope: a component's selectors and the parent-child relations they rely on stay inside it.
  E_SCOPE_GLOBAL: ['error', 'scope the stylesheet (<style scoped>, a CSS module, a CSS-in-JS class) or select through a class this component owns'],
  E_SCOPE_OUTSIDE: ['error', 'keep the relation inside the component (a class or prop on its own root), or pass the context in as a custom property'],
  E_SCOPE_REACHES: ['error', 'style the child component\'s elements in that component (a class or variant prop it exposes); name this component\'s own class here'],
  E_LAYOUT_ABSOLUTE_CLIPPED: ['error', 'move overflow: hidden off the menu\'s containing block (onto an inner wrapper), render the menu outside it (a portal), or keep it inside'],
  W_LAYOUT_FIXED_TRAPPED: ['warning', 'render the fixed box outside the transformed / backdrop-filtered box (a portal to the end of body), or drop that property'],
  // A CSS authoring error the analysis rejects (a shorthand and another declaration writing one longhand in one rule).
  E_CSS_SHORTHAND_CONFLICT: ['error', 'put the shorthand and the longhand in separate rules (the later rule wins), or write only longhands (font: inherit, then font-size in another rule)'],
  W_CSS_SHORTHAND_CONFLICT: ['warning', 'the later declaration wins within the rule; to make the override explicit, move it to a rule of its own or write only longhands'],
  E_SCOPE_CONTRACT: ['error', 'declare noshift inside the child component, or wrap it in an element of this component and mark that'],
  // Layout shift: an element the component marks noshift (data-veriss) moves or resizes between its states.
  E_LAYOUT_NOSHIFT: ['error', 'reserve the space the changing content needs (a fixed track or min-height), overlay it (position: absolute), or limit the contract to the states it should hold in (noshift-on)'],
  E_SCOPE_ESCAPE: ['error', 'drop :global/:deep/:slotted: style each element in the component that renders it'],
  E_A11Y_FIXED_HIDES: ['error', 'offset the content by the fixed bar\'s size (padding or margin), as the rest of the page is'],
  E_A11Y_TEXT_RESIZE: ['error', 'let the box grow with its text (no fixed height, min-width: 0, wrapping) so it holds at 200% text size'],
  E_A11Y_PAGE_CLIPPED: ['error', 'let the content fit the viewport (min-width: 0, max-width: 100%, wrapping) instead of hiding the overflow'],
  E_A11Y_TEXT_START_OBSCURED: ['error', 'move the covering box off the text, or give the text room (padding) beside it'],
  E_A11Y_PAGE_START_UNREACHABLE: ['error', 'center tall content safely (safe center, or margin: auto), or use min-height instead of height so the page can grow'],
  E_A11Y_BEHIND_BACKGROUND: ['error', 'give the ancestor isolation: isolate (or position: relative; z-index: 0), or drop the negative z-index'],
  E_A11Y_SCROLL_START_UNREACHABLE: ['error', 'align overflowing content safely (justify-content: safe center, or auto margins) so it never lands before the scroll container\'s start'],
  E_A11Y_SCROLL_END_COVERED: ['error', 'give the scroll container a padding-bottom at least as tall as the box over its end, so its last item scrolls clear of it'],
  E_A11Y_FIXED_HIDES_PART: ['error', 'offset this content by the fixed sidebar\'s width (padding or margin), as the rest of the page is'],
  E_A11Y_IMAGE_ALT: ['error', 'add an alt attribute: the image\'s text equivalent, or alt="" when it is decorative'],
  E_A11Y_ROLE_FOCUS: ['error', 'make the element focusable (tabindex="0") or use the native element (button, input type="checkbox")'],
  W_A11Y_PLACEHOLDER_LABEL: ['warning', 'give the field a visible label (label for=, or aria-labelledby): the placeholder disappears as soon as the user types'],
  E_A11Y_TEXT_LINE_OBSCURED: ['error', 'give the text room beside the covering box (padding on that side, or a grid column for the button)'],
  // The constraints the author writes (data-veriss, @veriss): one that does not parse, or two sources that disagree.
  // lines: N: a string the max-length allows takes more lines than N at some width.
  E_LAYOUT_TEXT_LINES: ['error', 'give the text more room, allow more lines, or lower its max-length'],
  E_CONTRACT_SYNTAX: ['error', 'write a known constraint (max-length, chars, lines, noshift, …) with a value it takes, in data-veriss (or @veriss for the text names, outside @media and without states)'],
  // A CSS module read for a class it does not define: the element gets no class from it.
  E_CSS_MODULE_CLASS: ['error', 'name a class the module defines (or add the rule to the module)'],
  E_CONTRACT_CONFLICT: ['error', 'give the constraint in one place (data-veriss or @veriss), or the same value in both'],
  W_CONTRACT_UNMATCHED: ['warning', 'fix the selector so it selects an element of the template, or remove the rule'],
  W_TEXT_DYNAMIC_UNBOUNDED: ['warning', 'bound the text (max-length in data-veriss or @veriss), truncate it (overflow: hidden; text-overflow: ellipsis) or let it wrap'],
  W_A11Y_COLOR_ONLY_STATE: ['warning', 'add a cue besides color (font weight, an underline, an icon or a border), or make the two colors contrast 3:1'],
  E_A11Y_FOCUS_OFFSCREEN: ['error', 'take the off-screen element out of the focus order while it is hidden (visibility: hidden, display: none or inert), or bring it into view when it is focused'],
  E_LAYOUT_IMAGE_UNRESERVED: ['error', 'add width and height attributes (or aspect-ratio) so the image reserves its box'],
  E_LAYOUT_IMAGE_RATIO: ['error', 'make the reserved ratio match the file'],
  E_LAYOUT_IMAGE_SIZE_UNDECLARED: ['error', 'declare the image\'s size: width and height attributes (the file\'s size), or a definite width (or height) and an aspect-ratio'],
  W_A11Y_PLACEHOLDER_CLIPPED: ['warning', 'shorten the placeholder (or put the hint in a label) or widen the field'],
  W_A11Y_IMAGE_FALLBACK_CONTRAST: ['warning', 'give the image\'s box a background-color that keeps the text readable without the image'],
  W_A11Y_CONTRAST_UNPLACED: ['warning', 'raise the contrast of the text against its background (judged over its ancestors\' backgrounds: the layout was not analysed)'],
  W_LAYOUT_DECLARATION_INERT: ['warning', 'remove it, or change the parent display it needs'],
  W_LAYOUT_FOCUS_SHIFT: ['warning', 'draw focus with outline or box-shadow, or keep the size (change border-color, not border-width)'],
  W_LAYOUT_CONTAINER_COLLAPSE: ['warning', 'give the query container a width, flex: 1 or a flex-basis'],
  W_LAYOUT_STICKY_NO_INSET: ['warning', 'add top: 0 (or the edge it should stick to)'],
  W_CSS_FONT_NO_GENERIC: ['warning', 'end the font-family list with a generic family (sans-serif, serif, monospace, system-ui)'],
  W_LAYOUT_MIN_ABOVE_MAX: ['warning', 'swap the min and max values (the max must be at least the min)'],
  W_CSS_KEYFRAMES_MISSING: ['warning', 'fix the animation name (it is case-sensitive) or add the @keyframes rule'],
  W_CSS_ANIMATION_NO_DURATION: ['warning', 'give the animation a duration (animation: name 1s)'],
  W_CSS_VAR_INVALID: ['warning', 'define the custom property, or give var() a fallback (var(--x, value))'],
  W_CSS_DUPLICATE_DECLARATION: ['warning', 'remove the declaration that never applies'],
  W_CSS_TRANSITION_AUTO: ['warning', 'animate a length instead (max-height, or grid-template-rows: 0fr to 1fr)'],
  W_CSS_PSEUDO_NO_CONTENT: ['warning', 'add content: "" (or the text the pseudo-element shows)'],
  W_CSS_TRANSITION_NO_DURATION: ['warning', 'give the transition a duration (transition: opacity .2s)'],
  W_CSS_BORDER_NO_STYLE: ['warning', 'add border-style: solid (or write border: 2px solid)'],
  W_CSS_STATE_UNREACHABLE: ['warning', 'make the element focusable (or drop pointer-events: none), or move the state rule to an element that gets it'],
  W_CSS_VISITED_IGNORED: ['warning', 'change only colors in :visited (color, background-color, border and outline colors)'],
  W_CSS_MARKER_IGNORED: ['warning', 'style the list item, or draw your own marker with ::before'],
  W_A11Y_SUMMARY_INDICATOR: ['warning', 'show the open state: a ::before that turns with details[open], or an icon'],
  W_CSS_SELECTOR_IMPLIED_PARENT: ['warning', 'write the implied element in the selector (table > tbody > tr), or use a descendant combinator'],
  W_HTML_RESTRUCTURED: ['warning', 'write the structure the HTML parser keeps (the fix of each finding names it)'],
  // Checklist J3-J5: placement the browsers act on (measured in Chromium, Firefox and WebKit).
  W_HTML_SUMMARY_OUTSIDE: ['warning', 'put the <summary> as the first child of its <details>'],
  W_HTML_LEGEND_OUTSIDE: ['warning', 'put the <legend> as the first child of its <fieldset>'],
  W_HTML_LABEL_EXTRA_CONTROL: ['warning', 'give each control its own <label> (wrap it, or use for= with its id)'],
  W_HTML_ATTRIBUTE_INERT: ['warning', 'set it in CSS (width, height, background-color, border)'],
  W_LAYOUT_CONTENTS_REMOVED: ['warning', 'use display: block or inline-block; display: contents removes a replaced element or form control'],
  W_CSS_PSEUDO_NOT_RENDERED: ['warning', 'put the ::before / ::after on a wrapper or label; images and text fields render no pseudo-elements'],
  W_CSS_CHILD_INDEX_HIDDEN_SIBLING: ['warning', 'use :first-of-type / :last-of-type / :nth-of-type, or move the template or script out of the list'],
  W_LAYOUT_AUTO_MARGIN_ABSOLUTE: ['warning', 'set both insets (inset: 0) and a size for margin: auto to centre the box'],
  W_CSS_SELECTION_IGNORED: ['warning', '::selection takes only paint (color, background-color, text-decoration, text-shadow): remove the box properties'],
  W_CSS_PLACEHOLDER_IGNORED: ['warning', 'style the field itself: ::placeholder ignores margin, height, display and position'],
  W_CSS_GRID_AREAS_INVALID: ['warning', 'give every row the same number of cells and make each area one rectangle'],
  W_CSS_LANG_CODE: ['warning', 'use the language code (ja, zh, cs, el, da, uk), not the country code'],
  W_REACT_PROP_LEAK: ['warning', 'keep the prop off the DOM: a transient $prop or shouldForwardProp for a styled component, data-* for data, the React name for a misspelled attribute'],
  W_HTML_ATTRIBUTE_NOT_HTML: ['warning', 'set the DOM property in script (indeterminate), or use the HTML form (textarea content, option selected, value, checked)'],
  W_LAYOUT_NEGATIVE_Z_BEHIND: ['warning', 'give the parent isolation: isolate so a negative z-index stays inside it'],
  W_LAYOUT_MARGIN_COLLAPSE_THROUGH: ['warning', 'give the parent padding (or display: flow-root) so the child margin stays inside its background'],
  W_CSS_MEDIA_VAR: ['warning', 'write the length in the media query: var() is not substituted there'],
  W_CSS_MEDIA_INVALID_LENGTH: ['warning', 'give the media query length a unit with no space before it (600px): otherwise the query never matches'],
  W_CSS_MEDIA_AND_SPACE: ['warning', 'put a space after and in the media query: and( is read as a function and the query never matches'],
  W_CSS_IMPORTANT_TYPO: ['warning', 'spell !important correctly: any other !word makes the browser drop the whole declaration'],
  W_CSS_CALC_OPERATOR_SPACE: ['warning', 'put spaces on both sides of + and - in calc() / min() / max() / clamp(): without them the browser drops the declaration'],
  W_CSS_STYLE_ATTRIBUTE_DROPPED: ['warning', 'write only declarations in the style attribute, separated by semicolons; move rules and at-rules to a stylesheet'],
  W_CSS_UNITLESS_LENGTH: ['warning', 'give the length a unit (100px): a bare number other than 0 makes the browser drop the declaration'],
  W_CSS_FONT_INVALID: ['warning', 'quote a family name that has a word starting with a digit, and give the font shorthand both a size and a family: otherwise the browser drops the declaration'],
  W_CSS_COLOR_INVALID: ['warning', 'fix the color: 3, 4, 6 or 8 hex digits; the comma form keeps every value the same kind (hsl saturation and lightness in %); the space form puts the alpha after /'],
  W_CSS_KEYWORD_INVALID: ['warning', 'use a keyword the property takes (text-align: center, white-space: nowrap, flex-direction: column): any other drops the declaration'],
  W_CSS_SUPPORTS_INVALID: ['warning', 'put a space between and / or / not and the parenthesis in @supports: and( is read as a function and the rules never apply'],
  W_CSS_PROPERTY_INVALID: ['warning', 'fix the @property rule: a quoted syntax, inherits: true or false, and an initial-value (an absolute length for <length>)'],
  W_CSS_LAYER_OVERRIDDEN: ['warning', 'a later or unlayered rule beats an earlier cascade layer whatever the specificity: move the rule into the same layer, or reorder the layers'],
  W_CSS_FONT_FACE_INVALID: ['warning', 'give @font-face a quoted font-family and a src of url() / local() items, and font-display one of auto, block, swap, fallback, optional'],
  W_CSS_TIMING_INVALID: ['warning', 'write transition / animation as property duration easing delay, with units on every time (300ms), at most two times, and a known easing'],
  W_CSS_BACKGROUND_INVALID: ['warning', 'write background as image position / size repeat color: the color in the last layer, quotes around a URL with spaces, a position before the /'],
  W_CSS_WRAP_RESTORED: ['warning', 'write text-wrap-style: balance (or pretty) to change how wrapping text breaks: the text-wrap shorthand also sets text-wrap-mode: wrap and undoes white-space: nowrap'],
  W_CSS_BR_STYLED: ['warning', 'space the lines with margin or padding on the elements around the <br>: its margin works in Firefox only, its line-height in Safari only, the rest nowhere'],
  W_CSS_SIZE_BROWSER_DEPENDENT: ['warning', 'write fit-content, or -webkit-fill-available then stretch: some browsers drop stretch, -moz-available, -webkit-fit-content and intrinsic'],
  W_CSS_ISOLATION_SELF: ['warning', 'put isolation: isolate on the parent: on the blended element itself it does not stop that element from blending with the page'],
  W_CSS_MEDIA_EM_ROOT: ['warning', 'write em / rem breakpoints for 16px: in a media query they ignore the root font-size'],
  W_CSS_OVERFLOW_PROMOTED: ['warning', 'write overflow-x: clip (or overflow-y: clip) to cut one axis: with hidden / auto / scroll, the other axis cannot stay visible'],
  W_CSS_BOX_SIZING_NOT_INHERITED: ['warning', 'add *, *::before, *::after { box-sizing: inherit }: box-sizing on html or body alone is not inherited'],
  W_CSS_MARGIN_PERCENT_WIDTH: ['warning', 'use a length (or vh / cqh) for a vertical margin: a % margin-top / margin-bottom is a share of the width'],
  W_CSS_DIALOG_NOT_CENTRED: ['warning', 'add dialog { margin: auto } after a margin reset: the browser centres a dialog with margin: auto'],
  W_CSS_SCROLLBAR_WEBKIT_IGNORED: ['warning', 'style scrollbars with scrollbar-width / scrollbar-color: Chrome ignores ::-webkit-scrollbar on an element that sets them'],
  W_CSS_SCROLLBAR_FIREFOX_SHOWN: ['warning', 'add scrollbar-width: none: Firefox does not take ::-webkit-scrollbar'],
  W_CSS_STATE_SHADOWED: ['warning', 'put the :hover / :focus / :active rule after the rules it overrides (links: :link, :visited, :hover, :active), or make it more specific'],
  W_CSS_CONTAINER_UNIT_VIEWPORT: ['warning', 'give the ancestor it should measure container-type: inline-size (size for cqh / cqb), or write the svw / svh unit if the viewport is meant: with no container the unit is the small viewport'],
  W_CSS_SELECTOR_LIST_VENDOR: ['warning', 'put a -moz- / -ms- selector in a rule of its own: browsers that do not know it drop the whole selector list'],
  W_CSS_GRID_TRACKS_INVALID: ['warning', 'fix the grid track list: repeat(auto-fill) takes fixed sizes (minmax(200px, 1fr)), minmax() cannot start with fr, and a repeat count is a positive whole number'],
  W_CSS_COUNTER_UNUSED: ['warning', 'show the counter with content: counter(name), or remove the counter-reset / -increment / -set'],
  W_LAYOUT_ALIGN_BROWSER_DEPENDENT: ['warning', 'centre a block with margin-inline: auto (and a width), or make the parent a grid: justify-self / justify-items in block layout work in Chromium and Safari only'],
  W_LAYOUT_SELECT_INDENT: ['warning', 'use padding-inline-start on a select (and text-indent: 0): Firefox applies its text-indent twice'],
  W_CSS_EMPTY_WHITESPACE: ['warning', 'remove the whitespace in the element, or use :not(:has(*))'],
  W_CSS_MEDIA_NEVER: ['warning', 'check the order of the bounds: min-width below max-width'],
  W_LAYOUT_SCROLLBAR_SHIFT: ['warning', 'keep the scrollbar gutter with html { scrollbar-gutter: stable }'],
  W_LAYOUT_BALANCE_LINES: ['warning', 'bound the text length (max-length in data-veriss), or use text-wrap: pretty'],
  W_A11Y_TRANSITION_MOTION: ['warning', 'set transition: none (or a short duration) under @media (prefers-reduced-motion: reduce)'],
  W_CSS_IMPORT_IGNORED: ['warning', 'move @import to the top of the sheet (before every other rule)'],
  W_CSS_KEYFRAME_IMPORTANT: ['warning', 'remove !important from the keyframe (it makes the declaration invalid there)'],
  W_CSS_TRANSITION_DISPLAY: ['warning', 'add transition-behavior: allow-discrete (and @starting-style), or transition opacity and visibility'],
  W_LAYOUT_SCROLL_NEVER: ['warning', 'give the scrolling box a max-height (or height) so it scrolls instead of growing'],
  W_CSS_MEDIA_GAP: ['warning', 'make the breakpoints meet: max-width 0.02px below the min-width, or a range query (width < N)'],
  W_LAYOUT_INLINE_GAP: ['warning', 'lay the items out with display: flex and gap instead of inline-block'],
  W_LAYOUT_IMAGE_BASELINE_GAP: ['warning', 'give the image display: block (or vertical-align: top)'],
  W_LAYOUT_STICKY_SCROLLER: ['warning', 'use overflow-x: clip on the ancestor, or move the sticky box out'],
  W_LAYOUT_STICKY_INERT: ['warning', 'make it a child of the scrolling content'],
  W_LAYOUT_ABSOLUTE_PAGE: ['warning', 'give the box it belongs to position: relative'],
  W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE: ['warning', 'give the row it sits in (inside the scroll container) position: relative, or move the box out of the scroll container'],
  W_LAYOUT_MARKER_HIDDEN: ['warning', 'give the list padding-inline-start (or list-style-position: inside)'],
  W_LAYOUT_FULL_WIDTH_MARGIN: ['warning', 'drop width: 100% (a grid or flex item stretches) or use calc(100% - the margins)'],
  W_LAYOUT_CONTENT_BOX_FULL: ['warning', 'use box-sizing: border-box'],
  W_LAYOUT_MEDIA_NO_MAX: ['warning', 'add max-width: 100%; height: auto'],
  W_LAYOUT_SOURCE_SHADOWED: ['warning', 'order the picture sources from the most specific media to the least'],
  W_LAYOUT_IMAGE_UPSCALED: ['warning', 'cap the image at its file width (max-width) or add a wider srcset candidate'],
  W_LAYOUT_SVG_UNSIZED: ['warning', 'give the svg width and height (attributes or CSS)'],
  W_LAYOUT_EMBED_NO_RATIO: ['warning', 'add aspect-ratio (e.g. 16 / 9) or a height to the iframe'],
  W_LAYOUT_CONTENT_VISIBILITY_SIZE: ['warning', 'add contain-intrinsic-size: auto <its usual height>'],
  W_LAYOUT_DIALOG_CLOSED_SHOWN: ['warning', 'put the display on dialog[open] so the closed dialog stays hidden'],
  W_LAYOUT_SIZES_MISSING: ['warning', 'add a sizes attribute with the width the image takes at each breakpoint'],
  W_LAYOUT_LONG_WORD: ['warning', 'use overflow-wrap: anywhere for URLs and long words'],
  W_LAYOUT_GRID_AREA_UNKNOWN: ['warning', 'use a name from the parent\'s grid-template-areas'],
  W_LAYOUT_FIXED_TRACKS: ['warning', 'use repeat(N, minmax(0, 1fr)) or fewer columns under a query'],
  W_LAYOUT_VW_SCROLLBAR: ['warning', 'use 100% instead of 100vw'],
  W_LAYOUT_IMAGE_DISTORTED: ['warning', 'use object-fit: cover (or contain), or let one size be auto'],
  W_LAYOUT_CONTROL_FONT: ['warning', 'add button, input, select, textarea { font: inherit }'],
  W_LAYOUT_FONT_ZOOM: ['warning', 'add a rem part that grows with zoom'],
  W_LAYOUT_ROOT_FONT_FIXED: ['warning', 'use a percentage or rem on html/body'],
  W_LAYOUT_LINE_HEIGHT_FIXED: ['warning', 'use a unitless line-height'],
  W_LAYOUT_HEIGHT_FIXED_TEXT: ['warning', 'use min-height (or padding)'],
  W_LAYOUT_PHYSICAL_IN_RTL: ['warning', 'use the inline-start/end sides'],
  W_CSS_CONTAINER_QUERY_NEVER: ['warning', 'give an ancestor container-type (and the container-name), or fix the size'],
  W_CSS_SELECTOR_UNMATCHED: ['warning', 'remove the selector or fix its class name'],
  W_CSS_SELECTOR_RELATION: ['warning', 'make the selector match the template structure'],
  // Accessibility.
  E_A11Y_NAME: ['error', 'give the control a name (text, aria-label or aria-labelledby)'],
  E_A11Y_CONTRAST: ['error', 'raise the contrast of the text against its background'],
  E_A11Y_OCCLUDED: ['error', 'keep the control uncovered, or give the cover pointer-events: none'],
  E_A11Y_INVISIBLE_BLOCKER: ['error', 'give the box that paints nothing pointer-events: none, or display: none while it shows nothing'],
  E_A11Y_CLICK_SHADOWED: ['error', 'keep the control above the see-through layer (z-index), or give the layer pointer-events: none'],
  E_A11Y_DEAD_FRAME: ['error', 'remove the frame (or hide it) when its content closes or does not load'],
  E_A11Y_CLICK_TRAP: ['error', 'give the layer a close button that shows and takes focus (a <button> with a name) in or above it, or do not show the layer'],
  E_A11Y_SCROLL_BLOCKED: ['error', 'register the touch / wheel listener with { passive: true }, or remove it once it is no longer needed'],
  W_A11Y_SCROLL_BLOCKED: ['warning', 'allow vertical panning (touch-action: pan-y), or keep touch-action: none to a smaller box'],
  E_A11Y_LABEL: ['error', 'label the field'],
  E_A11Y_CONTROL_HIDDEN: ['error', 'hide the field visually (opacity: 0 or a clip), not with display: none'],
  E_A11Y_FOCUS_VISIBLE: ['error', 'keep a visible focus indicator'],
  E_A11Y_TARGET_SIZE: ['error', 'make the target at least 24×24 px'],
  W_A11Y_BAR_COVERED: ['warning', 'give the bar a z-index'],
  E_A11Y_TARGET_OFFSCREEN: ['error', 'keep the fixed control inside the viewport (a fixed box never scrolls into view)'],
  W_A11Y_TARGET_PARTLY_OFFSCREEN: ['warning', 'move the fixed control fully inside the viewport (its outside part is cut off for good)'],
  W_A11Y_SAFE_AREA_TARGET: ['warning', 'offset the fixed control by env(safe-area-inset-*) (calc(env(safe-area-inset-top) + 8px))'],
  W_A11Y_HINGE_TARGET: ['warning', 'keep the control in one viewport segment (@media (horizontal-viewport-segments: 2))'],
  W_A11Y_INERT_SHOWN: ['warning', 'remove inert while the control is shown on top (an inert box takes no click: it reaches what is under it), or hide it'],
  W_A11Y_BAR_TRANSPARENT: ['warning', 'give the bar an opaque background'],
  W_A11Y_LABEL_POINTER: ['warning', 'remove pointer-events: none from the label'],
  W_A11Y_CARET_HIDDEN: ['warning', 'leave caret-color auto, or give it a visible color'],
  W_A11Y_TABINDEX_REMOVED: ['warning', 'drop the negative tabindex'],
  E_A11Y_ICON_CONTRAST: ['error', 'draw the icon in a color with 3:1 against the control background (fill: currentColor and a contrasting color)'],
  E_A11Y_CONTENTS_FOCUS: ['error', 'give the link or button a box (display: grid/flex/block) instead of display: contents'],
  W_A11Y_LIVE_HIDDEN: ['warning', 'keep the live region rendered'],
  W_A11Y_AUTOFOCUS_HIDDEN: ['warning', 'autofocus an element that is shown at this size'],
  W_A11Y_SELECT_INDICATOR: ['warning', 'draw an arrow for the select'],
};

const cleanLabel = label => String(label ?? '').replace(/\.__(?:text|ph)\d+/g, '');
const describe = (states, total) => {
  if (!states || states.length === total) return 'every state';
  const keys = new Set(states.flatMap(s => Object.keys(s)));
  // A key whose value is the same in every listed state is the condition; list those.
  const fixed = [...keys].filter(k => states.every(s => s[k] === states[0][k])).map(k => `${k.replace(/^#(?:each|for|map) /, '')}${k.startsWith('#') ? ` ×${states[0][k]}` : `=${JSON.stringify(states[0][k])}`}`);
  return fixed.length ? fixed.join(', ') : `${states.length} of ${total} states`;
};
import { parseFragment } from 'parse5';
// The source line of a finding's box: adapters given sourceLines mark each element with data-veriss-src-line; the box path
// (name/0/… : html, body, then the component's elements) leads to it in the state's markup.
const nodeAt = (html, path) => {
  if (!html || !path) return undefined;
  const steps = path.split('/').slice(2).map(Number);
  let node = parseFragment(html);
  for (const i of steps) { node = (node.childNodes ?? []).filter(c => c.tagName)[i]; if (!node) return undefined; }
  return node;
};
const lineAt = (html, path) => { const line = nodeAt(html, path)?.attrs?.find(a => a.name === 'data-veriss-src-line')?.value; return line ? Number(line) : undefined; };
// A box of a child component expanded in place (ADR 0022) is reported at the child's tag; data-veriss-src-in names the
// child's file and line, which the message adds.
const located = (f, at = nodeAt) => { const where = at(f.html, f.path)?.attrs?.find(a => a.name === 'data-veriss-src-in')?.value; return where ? `${f.message} (inside ${where})` : f.message; };
// A fix that depends on the element: a table's columns are sized by its cells, not by grid tracks.
// The spec tier: WAI-ARIA / HTML conformance errors in the markup alone. No rendering shows them (Chromium draws a
// switch without aria-checked like any other), so no browser oracle confirms them: they are warnings tagged
// tier: 'spec', separate from the recommended rules' errors, and their message says so.
export const specRules = {
  E_A11Y_ROLE: 'use a WAI-ARIA role (or remove the role attribute)',
  E_A11Y_ROLE_ATTR: 'add the attribute the role requires (a switch needs aria-checked, a slider aria-valuenow)',
  E_A11Y_ARIA_ATTR: 'fix the attribute name (it is not an ARIA attribute)',
  E_A11Y_ARIA_VALUE: 'use one of the attribute\'s allowed values',
  E_A11Y_REFERENCE: 'point the reference at an id that exists in the document',
  E_A11Y_DUPLICATE_ID: 'give each element a unique id',
  E_A11Y_ROLE_CHILDREN: 'put only the children the role allows inside it (a list holds listitems)',
  E_A11Y_ROLE_PARENT: 'put the element inside the parent its role requires',
  E_A11Y_NESTED_INTERACTIVE: 'do not nest a control inside another (move it out of the link or button)',
  E_A11Y_PRESENTATION_CONFLICT: 'drop role="presentation"/"none" from a focusable element or one with global ARIA attributes',
  E_A11Y_LIST: 'put only li (and script/template) directly inside ul/ol',
  E_A11Y_DL: 'put only dt/dd groups (or div wrapping them) directly inside dl',
  E_A11Y_SCOPE: 'use scope only on th, with row, col, rowgroup or colgroup',
  E_A11Y_EMPTY_TH: 'give the header cell text (or make it a td)',
  E_A11Y_TABLE_HEADERS_REF: 'point headers at th ids in the same table',
  E_A11Y_LABEL_FOR: 'point the label\'s for at a labelable element\'s id',
  E_A11Y_AUTOCOMPLETE: 'use a valid autocomplete token for the field',
  E_A11Y_LANG_VALID: 'use a valid BCP 47 language tag',
  E_A11Y_INPUT_BUTTON_NAME: 'give the input button a value (its visible text and name)',
  E_A11Y_INPUT_IMAGE_ALT: 'give the image input an alt',
  E_A11Y_HIDDEN_FOCUSABLE: 'make the focusable element inside aria-hidden unfocusable (tabindex="-1", inert) or unhide it',
  E_HTML_PARAGRAPH_CONTENT: 'use a <div> as the container, or <span> inside the paragraph',
};
// The strict profile: recommended, plus the rules of best-practice markup the browsers do not act on (checklist J6: the
// HTML content model, which the browsers keep as written and render). Warnings with the structure to write; what
// recommended reports as an error stays the same error.
export const strict = {
  ...recommended,
  W_HTML_CONTENT_MODEL: ['warning', 'write the structure the content model allows (the fix of each finding names it)'],
};
// A flex row's items are not tracks.
const fixFor = (code, fix, html, path, layout) => code !== 'E_LAYOUT_TRACKS' ? fix
  : nodeAt(html, path)?.tagName === 'table' ? 'let the cells wrap (no white-space: nowrap, shorter headers), or scroll the table inside a wrapper with overflow-x: auto'
  : layout === 'flex' ? 'let the items shrink (flex-shrink: 1 with min-width: 0 and a flexible width), wrap them (flex-wrap: wrap), or scroll the row (overflow-x: auto)' : fix;
// The source line of a box or selector: the first line that mentions its first class, or the selector text. Comments
// do not count (an HTML comment that names the old class, a CSS comment, a // line in the script): they are blanked out,
// line breaks kept, before searching. Strings are searched (class="…" and css`…` are strings).
const commentFree = new Map();
const uncommented = source => {
  if (!commentFree.has(source)) {
    if (commentFree.size > 64) commentFree.clear();
    commentFree.set(source, source.replace(/<!--[\s\S]*?(?:-->|(?![\s\S]))|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|^[ \t]*\/\/.*$/gm, m => m.replace(/[^\n]/g, ' ')));
  }
  return commentFree.get(source);
};
const lineOf = (source, needle) => {
  if (!needle) return undefined;
  const text = uncommented(source), index = text.indexOf(needle);
  return index < 0 ? undefined : text.slice(0, index).split('\n').length;
};
// The line of a rule whose selector is `selector` as written: the selector standing whole (after the start of a line,
// an opening <style> tag, `{`, `}`, `;` or `,`, and before `{` or `,`), so `.title` is found at `.title {` and not inside `.list :deep(.title)`
// or the template's class="title". Scope findings name the selector of a rule; their line is that rule's.
const selectorLineOf = (source, selector) => {
  if (!selector) return undefined;
  const text = uncommented(source), escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const m = new RegExp(`(?:^|[{};,]|<style\\b[^>]*>)[ \\t]*(?:\\n[ \\t]*)*(${escaped})\\s*[{,]`, 'm').exec(text);
  return m ? text.slice(0, m.index + m[0].indexOf(m[1])).split('\n').length : undefined;
};

/**
 * Lint messages for an adapter result.
 * @returns {{file, line?, severity: 'error'|'warning'|'info', code, message, fix?, states?}[]}
 */
// Rules about a whole page (its h1, main landmark, skip link, text outside landmarks): a component is not a page, so
// they are left out unless page: true.
const pageRules = new Set(['W_A11Y_PAGE_H1', 'W_A11Y_NO_MAIN', 'W_A11Y_MULTIPLE_MAIN', 'W_A11Y_REGION', 'W_A11Y_BYPASS', 'W_A11Y_LANDMARK_TOP_LEVEL', 'W_A11Y_DUPLICATE_LANDMARK']);
// Messages as an author reads them: the adapter's internal text markers removed, exact fractions as px decimals.
const readable = message => message.replace(/\.__(?:text|ph)\d+|\[data-v-[0-9a-f]{8}\]/g, '').replace(/(\d+)\/(\d+)(?=px)/g, (m, a, b) => String(Math.round(Number(a) / Number(b) * 100) / 100));
// A compile error's fix. Svelte rejects an element the HTML parser would close early (`</p>` after a <div> inside it:
// element_invalid_closing_tag_autoclosed), naming the two tags; the fix is the content model. Otherwise the compiler's
// own message is the instruction.
function compileFix({ message }) {
  const [, inner, outer] = /cannot nest `<([\w-]+)>` inside `<([\w-]+)>`/.exec(message) ?? [];
  if (outer === 'p') return `a <p> holds phrasing content only (text, <span>, <a>, <strong>, <img>…), so the HTML parser closes it before the <${inner}>: make the <p> a <div> container, or make the <${inner}> inside it a <span>`;
  if (outer) return `the HTML parser closes <${outer}> before a <${inner}>, which its content model does not allow: change the outer <${outer}> to an element that may hold a <${inner}>, or the <${inner}> to one a <${outer}> may hold`;
  return recommended.E_ADAPTER_COMPILE[1];
}

// Another file than the component's (a CSS module): as it is named, relative to the working directory when absolute;
// null when it is the component's file (named as the caller named it).
const elsewhere = (other, file) => {
  if (!other || other === file || other === '<css>') return null;
  const plain = String(file).replace(/^\.\//, '');
  if (other.endsWith(`/${plain}`)) return null;
  const cwd = typeof process !== 'undefined' && process.cwd ? `${process.cwd()}/` : null;
  return cwd && other.startsWith(cwd) ? other.slice(cwd.length) : other;
};

export function lint(result, { file = '<component>', source = '', profile = 'recommended', page = false } = {}) {
  // Box paths are counted in the markup as analysed (text runs wrapped in spans): a state's analysedHtml, when it has one.
  const analysedOf = new Map((result.states ?? []).filter(s => s.analysedHtml).map(s => [s.html, s.analysedHtml]));
  const at = (html, path) => nodeAt(analysedOf.get(html) ?? html, path);
  const total = result.states.length, out = [];
  // A component that does not compile does not build: an error at the compiler's position, whatever the profile. When
  // the parser could not recover (no states), nothing else in the file was checked.
  for (const c of result.compileErrors ?? []) out.push({ file: c.file ?? file, ...(c.line ? { line: c.line } : {}), ...(c.column ? { column: c.column } : {}), severity: 'error', code: 'E_ADAPTER_COMPILE',
    message: `${c.file ? `${c.file}, imported by ${file},` : 'the component'} does not compile${c.code ? ` (${c.code})` : ''}: ${c.message.replace(/\.$/, '')}${total ? '' : '; nothing else in it was checked'}`, fix: compileFix(c) });
  // Checked with several UA profiles: a finding that holds in some browsers only says which.
  const inBrowsers = f => result.browsers && f.browsers && f.browsers.length < result.browsers.length ? ` (in ${f.browsers.join(', ')}; not in ${result.browsers.filter(b => !f.browsers.includes(b)).join(', ')})` : '';
  const rules = profile === 'all' ? null : profile === 'strict' ? strict : recommended;
  // One element under different class combinations (cx(a, cond && b)) is one finding: merge by code and element.
  const merged = new Map();
  for (const f of result.findings) {
    // (the template's own errors have no box of their own: each is its line and message)
    const key = `${f.code}\u0000${f.path ?? f.box}${f.box === 'template' && !f.path ? `\u0000${f.line}\u0000${f.message}` : ''}`;
    if (!merged.has(key)) merged.set(key, { ...f, states: [...f.states] });
    else merged.get(key).states.push(...f.states);
  }
  // One root cause, one finding: a box reaching past the viewport inside a box whose overflow is already reported (its
  // tracks, its size, its own page overflow) is folded into that outermost finding, and a fixed bar hiding part of a
  // text (E_A11Y_FIXED_HIDES_PART) already says its start is hidden.
  const overflowRoots = new Set(['E_LAYOUT_TRACKS', 'E_LAYOUT_ITEM_SIZE', 'E_LAYOUT_PAGE_OVERFLOW', 'E_LAYOUT_CONTENT']);
  const roots = [...merged.values()].filter(f => overflowRoots.has(f.code) && f.path && f.severity !== 'unknown');
  for (const [key, f] of merged) {
    if (f.code === 'E_LAYOUT_PAGE_OVERFLOW' && f.path) {
      const root = roots.filter(r => f.path.startsWith(`${r.path}/`)).sort((a, b) => a.path.length - b.path.length)[0];
      if (root) { root.folded = (root.folded ?? 0) + 1; merged.delete(key); }
    }
    if (f.code === 'E_A11Y_TEXT_START_OBSCURED' && [...merged.values()].some(g => g.code === 'E_A11Y_FIXED_HIDES_PART' && g.path === f.path)) merged.delete(key);
  }
  for (const f of merged.values()) if (f.folded) f.message = `${f.message} (also: ${f.folded} ${f.folded > 1 ? 'boxes' : 'box'} inside it reach${f.folded > 1 ? '' : 'es'} past the viewport)`;
  // Codes that mean the analysis did not go into a box: what is under it is not checked (never a silent pass).
  const refusals = new Set(['E_LAYOUT_CONTAINER']);
  for (const f of merged.values()) {
    if (f.severity === 'unknown' || (!page && pageRules.has(f.code))) continue;
    // Decided only by the element's place at the component's root (its parent is the caller's): not claimed.
    if (f.atRoot && !page) {
      const box = cleanLabel(f.box), firstClass = /\.([\w-]+)/.exec(box)?.[1];
      out.push({ file, line: f.line ?? lineAt(analysedOf.get(f.html) ?? f.html, f.path) ?? lineOf(source, firstClass ? firstClass : box), severity: 'info', code: f.code,
        message: `not checked: ${readable(located(f, at))} (at the component's root its parent is the caller's element, which decides this)`, states: describe(f.states, total) });
      continue;
    }
    if (rules && !rules[f.code] && specRules[f.code] && f.severity === 'error') {
      const box = cleanLabel(f.box), firstClass = /\.([\w-]+)/.exec(box)?.[1];
      out.push({ file, line: f.line ?? lineAt(analysedOf.get(f.html) ?? f.html, f.path) ?? lineOf(source, firstClass ? firstClass : box), severity: 'warning', tier: 'spec', code: f.code,
        message: `spec: ${readable(located(f, at))} (a markup conformance error; the rendering does not show it)`, fix: specRules[f.code], states: describe(f.states, total) });
      continue;
    }
    if (rules && !rules[f.code]) {
      // Outside the rule set: still listed (as info), so nothing found disappears from the output.
      const box = cleanLabel(f.box), firstClass = /\.([\w-]+)/.exec(box)?.[1];
      out.push({ file, line: f.line ?? lineAt(analysedOf.get(f.html) ?? f.html, f.path) ?? lineOf(source, firstClass ? firstClass : box), severity: 'info', code: f.code,
        message: refusals.has(f.code) ? `not checked: ${box} and what is inside it (${readable(located(f, at))}; the analysis models grid and flex containers)` : `outside the ${profile} rules: ${readable(located(f, at))}`, states: describe(f.states, total) });
      continue;
    }
    const [severity, fix] = rules?.[f.code] ?? [f.severity === 'error' ? 'error' : 'warning'];
    const box = cleanLabel(f.box), firstClass = /\.([\w-]+)/.exec(box)?.[1];
    out.push({ file, line: f.line ?? lineAt(analysedOf.get(f.html) ?? f.html, f.path) ?? (f.rule === 'component-scope' ? selectorLineOf(source, f.selector) : undefined) ?? lineOf(source, firstClass ? firstClass : box), severity, code: f.code, message: readable(located(f, at)) + inBrowsers(f), ...(f.browsers && result.browsers ? { browsers: f.browsers } : {}), ...(f.fix ?? fix ? { fix: f.fix ?? fixFor(f.code, fix, f.html, f.path, f.layout) } : {}), states: describe(f.states, total) });
  }
  for (const w of result.selectors?.warnings ?? []) {
    if (rules && !rules[w.code]) continue;
    if (/^(?:html|body|\*)/.test(w.selector)) continue;
    // a warning moved to the rule's template or module (w.nesting: the adapter's line map) is at that file and line
    const at = w.nesting && w.line ? { file: elsewhere(w.file, file) ?? file, line: w.line } : { file, line: w.sourceLine ?? lineOf(source, w.selector) ?? lineOf(source, /\.([\w-]+)/.exec(w.selector)?.[1]) };
    out.push({ ...at, severity: rules?.[w.code]?.[0] ?? 'warning', code: w.code, message: w.message, fix: rules?.[w.code]?.[1], states: 'every state' });
  }
  // Not checked: the adapter's Unknowns, each state's Unknowns, and the assumptions made.
  for (const u of result.unknowns) out.push({ file, severity: 'info', code: u.code, message: `not checked: ${readable(u.message)}` });
  const seen = new Set();
  for (const s of result.states) for (const d of s.report.diagnostics.filter(d => d.severity === 'unknown')) {
    // A box of a composed child: at the child's tag, with the child's file and line (ADR 0022).
    const inside = at(s.html, d.path)?.attrs?.find(a => a.name === 'data-veriss-src-in')?.value;
    const key = `${d.code} ${d.box} ${inside ?? ''}`; if (seen.has(key)) continue; seen.add(key);
    // An exception inside the analysis is the checker's failure, not a property of the component: a warning, so a
    // regression in the checker cannot hide among the not-checked lines.
    if (d.code === 'U_ADAPTER_ANALYSIS') { out.push({ file, severity: 'warning', code: 'W_LINT_ANALYSIS_FAILED', message: `the checker failed on this state, so nothing in it was checked: ${readable(d.message).replace(/^the analysis of this state failed: /, '')}`, fix: 'report it with the component (a bug in the checker, not in the component)', states: 'some states' }); continue; }
    out.push({ file, line: (inside ? lineAt(s.analysedHtml ?? s.html, d.path) : undefined) ?? lineOf(source, /\.([\w-]+)/.exec(cleanLabel(d.box))?.[1]), severity: 'info', code: d.code, message: `not checked: ${readable(d.message)}${inside ? ` (inside ${inside})` : ''}` });
  }
  // States whose CSS errors stopped the layout analysis (no box was laid out): everything else in them is not checked.
  const blocked = result.states.filter(s => (s.report.diagnostics ?? []).some(d => /^E_CSS_/.test(d.code)) && !(s.report.sizes ?? []).length);
  if (blocked.length) out.push({ file, severity: 'info', code: 'U_LAYOUT_NOT_ANALYZED', message: `not checked: the layout of ${blocked.length === total ? 'every state' : `${blocked.length} of ${total} states`} was not analyzed, because the CSS errors above stop the analysis; fix them and lint again` });
  for (const a of result.coverage?.assumptions ?? []) out.push({ file, severity: 'info', code: 'ASSUMPTION', message: a });
  return out.sort((a, b) => ({ error: 0, warning: 1, info: 2 })[a.severity] - ({ error: 0, warning: 1, info: 2 })[b.severity] || (a.line ?? 1e9) - (b.line ?? 1e9));
}

/** Text output: file:line[:column]  severity  code  message  (states) and the fix. */
export const formatText = messages => messages.map(m => `${m.file}${m.line ? `:${m.line}${m.column ? `:${m.column}` : ''}` : ''}  ${m.severity.padEnd(7)}  ${m.code}  ${m.message}${m.states && m.states !== 'every state' ? `  [${m.states}]` : ''}${m.fix ? `\n    fix: ${m.fix}` : ''}`).join('\n');
