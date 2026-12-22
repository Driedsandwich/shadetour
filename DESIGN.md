# Shadetour design

How much sun can I avoid on this walk, and how much farther would I walk?

## Greyscale hierarchy

- The direct-sun metres are the largest type. Total distance sits beside each result.
- Read from the shortest route through the trade to the route with less sun.
- Both bars start at zero. Their ends and the common axis show relative distance.
- A solid line identifies the shortest route and a dashed line identifies the alternative.
- Sun uses a light fill. Shade uses a darker fill with diagonal stripes.
- The map gives the bars a location. The time slider sits immediately below the comparison.

## Colour roles

- White `#FFFFFF` is the page, sun fill and route casing.
- Charcoal `#191F21` is primary type, the solid route and the highlight outline. `#4E5B5E` is supporting text.
- Deep teal `#075B55` represents shade. It carries the dashed route, main action, links and focus. `#43837B` stripes the shade fill. `#86CEBC` marks a highlighted shade segment inside its charcoal outline.
- Neutral `#F3F5F5` backs the trade and table heading. `#CFD6D6` separates groups. `#6E7C7E` defines controls, legend edges, map frame and scale.
- The map uses `#F1F3F3` for ground, `#E1E6E5` for buildings, `#B4BFBD` for their outlines and `#737F7D` for shadows.

## Type and spacing

- System sans throughout, with tabular digits for calculated values and times.
- Type steps are 16 for body and controls, 18 for route labels and the trade, 24 for section headings and clock, 32 for the name, and 52 for direct-sun metres (44 on narrow screens).
- Spacing starts at 4 px. Use 8 for related labels, 16 within groups, 24 between groups, and 40 for desktop gutters.

## What moved out of the first view

- Moved examples, clearing and map settings into Route options to give the walk inputs a single row.
- Moved the measurement table, modelling notes and timings into Route details so direct-sun metres lead the comparison.
- Collapsed the licence text to keep credit and height coverage visible alongside the map.

## Contrast and interaction

- Primary text on white is 16.68:1. Supporting text is 7.04:1 on white and 6.44:1 on the light surface. White on teal is 7.96:1.
- Control edges on white are 4.33:1. The lightest shade stripe against sun is 4.40:1. Map shadows against buildings are 3.29:1. The highlighted shade against its outline is 9.19:1.
- Tab to either bar. Arrow keys move between sections and Home or End jumps to either end. A high-contrast outline tracks the current section.
- Forced colours use system colours for the route styles and stripes. Updates have no animation.

