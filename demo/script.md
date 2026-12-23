# Shadetour: demo video script
<!-- language: en -->
<!-- target_seconds: 135 -->
<!-- pace_min: 100 -->
<!-- pace_max: 150 -->

## S01: Thirty-six more metres, 877 fewer in the sun
- Seconds: 17
- Narration:
  Noon in July, in Midtown Manhattan. The shortest walk has one thousand one hundred and fifty-three metres in the sun. This one is thirty-six metres longer, with two hundred and seventy-six in the sun.
- On-screen text:
  1,153 m in sun / 276 m in sun
- Sources:
  engine result, first example
- Must-keep conditions:
- Screen action:
  Page open on the first example, both bars visible.

## S02: Each route becomes a straight bar
- Seconds: 23
- Narration:
  I stretched both routes into straight bars at the same scale. Orange is sun, blue is shade, in walking order. You can compare them without reading the map. Point at a piece and it lights up on the map.
- On-screen text:
  Sun / Shade / one scale in metres
- Sources:
  page
- Must-keep conditions:
- Screen action:
  Point at two parts of a bar; the map follows.

## S03: The shadows move with the time
- Seconds: 24
- Narration:
  Now I change the time. The page works out where the sun is and where each building throws its shadow, and both bars change. Sometimes there is no better way, and it says so.
- On-screen text:
  12:00 → 15:00
- Sources:
  engine result
- Must-keep conditions:
- Screen action:
  Drag the slider. Then an example with no better route.

## S04: An ordinary walk gains less
- Seconds: 27
- Narration:
  That first walk is one of the best here. Across two hundred random pairs at the same hour, the median walk avoided one hundred and forty-three metres of sun for eleven extra metres. Thirty-five pairs gained nothing.
- On-screen text:
  200 random pairs, noon, 21 July / median 143 m less sun, 11 m longer / 35 with no gain
- Sources:
  RESULT.md, 10% detour cap
- Must-keep conditions:
- Screen action:
  A plain table with the three figures.

## S05: A second program gave the same shadows
- Seconds: 20
- Narration:
  I checked the shadows with a separate Python program and other libraries. Both agreed at all three hundred and eighty-four street points, at each of four times. They use the same building data.
- On-screen text:
  384 points × 4 times: all agree / same building data
- Sources:
  RESULT.md
- Must-keep conditions:
- Screen action:
  The comparison output.

## S06: What the model leaves out
- Seconds: 24
- Narration:
  It leaves out trees, clouds and heat from walls. Twelve percent of the buildings have no height on the map, so they cast no shadow here. I have not compared it with shadows on the street.
- On-screen text:
  12% of buildings: no height, no shadow / not checked on the street
- Sources:
  LIMITS.md
- Must-keep conditions:
- Screen action:
  The count on the page, then the credit line for OpenStreetMap.
