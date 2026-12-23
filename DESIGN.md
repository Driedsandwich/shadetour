# Shadetour design

How much sun can I avoid on this walk, and how much farther would I walk?

## Comparison hierarchy

- The direct-sun metres are the largest type. Total distance sits beside each result.
- Read from the shortest route through the trade to the route with less sun.
- Both bars read from the start on the left to the end on the right. Their ends and the common axis show relative distance.
- A solid line identifies the shortest route and a dashed line identifies the alternative.
- Amber indicates sun. Deep blue and diagonal hatching indicate shade in the bars and along the map routes.
- The map gives the bars a location. The time slider sits immediately below the comparison.

## Colour roles

- White `#FFFFFF` is the page, sunlit map ground and route casing. Cool neutral `#F3F4F6` backs the trade, table heading and the ground beyond the mapped area.
- Saturated amber `#F5A300` represents sun. On its own it is 2.07:1 against white, so a charcoal border defines the bars and a charcoal casing defines the map routes.
- Deep blue `#123867` represents shade and colours the main action, links and focus. The cool blue suggests the subject directly and is dark enough to separate shade from amber by lightness and keep white button text legible. Blue `#6987AE` hatches the shade pieces.
- Charcoal `#191F21` is primary type, the route keys and the selection outline. Slate `#495461` is supporting text. `#D3D7DE` separates groups, and `#656E78` defines controls, the map frame and the scale.
- Buildings use light grey `#E8EAEE` and a faint `#DEE2E8` outline. Building shadows use softened blue `#7F95B7` on white streets. The amber or deep-blue route strokes sit above both layers with white casings.
- A selected map section gains a charcoal outline. Its core is amber for sun and light blue `#9FBEE8` for shade.

## Type and spacing

- System sans throughout, with tabular digits for calculated values and times.
- Type steps are 16 for body and controls, 18 for route labels and the trade, 24 for section headings and clock, 32 for the name, and 52 for direct-sun metres (44 on narrow screens).
- Spacing starts at 4 px. Use 8 for related labels, 16 within groups, 24 between groups, and 40 for desktop gutters.

## What moved out of the first view

- Moved examples, clearing and map settings into Route options to give the walk inputs a single row.
- Moved the measurement table, modelling notes and timings into Route details so direct-sun metres lead the comparison.
- Collapsed the licence text to keep credit and height coverage visible alongside the map.

## Contrast and interaction

- Primary and supporting text on white measure 16.68:1 and 7.71:1. Supporting text on the cool neutral measures 7.01:1. White on deep blue measures 11.75:1.
- Control edges on white measure 5.18:1. Amber measures 2.07:1 against white, so it always has a charcoal edge (8.04:1 against amber). Amber measures 5.66:1 against deep blue. Hatching measures 3.18:1 against the shade fill. Shadows measure 3.05:1 on the white street. The amber and light-blue highlight cores measure 5.08:1 and 8.74:1 against charcoal.
- The map takes 40 percent of the desktop comparison. It opens around the two routes with a margin. The whole-area control switches to the data bounds. The dashed route uses one continuous dash pattern across changes between sun and shade.
- Tab to either bar. Arrow keys move between sections and Home or End jumps to either end. The outline tracks the current section, and focus follows the distance along the route when a time change redraws the pieces.
- The time slider updates the clock immediately. The map and comparison update together as the worker completes calculations. While a calculation runs, only the latest additional request is held. Play runs from 10:00 to 16:00 in about six seconds. Reduced motion uses hourly steps with no animation.
- Forced colours use system colours for route lines, hatching, controls and focus.
