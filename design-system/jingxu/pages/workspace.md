# Workspace page overrides

The generated master (`../MASTER.md`) remains the visual starting point. For the
desktop project workspace, these page-specific rules take precedence where they
differ:

## Layout

- Use the **App Shell** pattern only: top project bar, collapsible tag sidebar,
  virtualised asset browser, collapsible inspector, and a resizable timeline
  docked at the bottom.
- Do not add landing-page heroes, trial CTAs, carousels, or scroll-triggered
  reveals inside the workspace.
- Minimum desktop window: 1024 × 700. At widths below 1280px the inspector is a
  right-side drawer with a backdrop; the tag sidebar remains an in-flow pane
  that the user can close or reopen from the toolbar.

## Colour and surface

- Use the semantic variables in `src/styles.css`. Light and dark are both
  supported and default follows the operating system.
- Keep the generated flat character: surfaces are separated by borders and
  subtle surface steps. Do not add decorative gradients, glass effects, or
  large elevation shadows. Shadows are limited to menus, dialogs and drawers.
- Teal = active/filtered/info. Orange = primary action and selected timeline
  clip outline. Never rely on either colour alone; every state also has text or
  an icon.
- Tag colours come from user data and are applied only to dots, thin borders
  and low-percentage tints; text always stays on a contrast-checked semantic
  colour.

## Typography

- UI font: Plus Jakarta Sans for Latin/digits (self-hosted) with the local CJK
  system fallback; no Google Fonts request at runtime.
- Use tabular numerals for timecodes, duration, counts and timeline ticks.
- Do not use display-size headings inside the dense workspace: section titles
  are 11–19px and asset names 12.5–15px. Very small durations on thumbnail
  overlays are redundant with the surrounding accessible label and inspector.

## Interaction

- Asset cards are selectable buttons with a separate checkbox control. Enter
  opens the selected asset with the system player; Space toggles selection;
  Shift/Ctrl/Cmd support range/toggle selection. Do not require a mouse drag to
  select or tag.
- Show explicit focus rings. Filter chips, tag pills and list cells must not
  depend on hover only to expose important information: the inspector always
  shows full names, tags and metadata.
- Use icons from Lucide only. Icon-only controls have accessible names.
- Progress and selected counts are textual as well as visual. Use a single
  contextual success toast (new success replaces previous success); keep
  error alerts until dismissed.

## Timeline specifics

- Time is linear. Lanes are allocated deterministically using the interval
  partition rule in `src-tauri/src/timeline.rs`; lanes mean time conflicts,
  never inferred cameras.
- Filters hide clips but do not reflow lanes.
- Provide buttons and Ctrl/Cmd+wheel for zoom, a fit-all button, native
  horizontal and vertical scrollbars, keyboard-operable height resizing, and
  visible labels in tooltips/ARIA. No animated position transitions on clips.
- Above the timeline, include small helper copy explaining automatic lane
  allocation rather than expecting users to infer the rule.

## Deliberate deviations from the generated master

- Added a manually checked dark theme (the generator's master emits light only).
- Font files are local; no remote `@import`.
- The generated scroll-reveal GSAP snippet is intentionally not used.
- Mobile breakpoints (< 900px) are out of scope for this desktop app; browser
  preview may stack the home page, but the minimum supported Tauri window is
  1024 × 700.
