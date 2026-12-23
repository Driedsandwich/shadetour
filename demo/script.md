# Shadetour: demo video script
<!-- language: en -->
<!-- target_seconds: 135 -->
<!-- pace_min: 100 -->
<!-- pace_max: 150 -->

## S01: Thirty-six more metres, 877 fewer in the sun
- Seconds: 17
- Narration:
  Shadetour compares walking routes by metres in the sun. This is noon in July, in Midtown Manhattan. The shortest walk has one thousand one hundred and fifty-three metres in the sun. This one is thirty-six metres longer, with two hundred and seventy-six in the sun.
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
  Now I change the time. The page works out where the sun is and where each building throws its shadow, and both bars change. Back at noon, here is another walk, up Sixth Avenue. The tool found no route up to ten percent longer with less sun, and it says so.
- On-screen text:
  12:00 → 15:00 / back at 12:00, 442 m in sun, no better route found within 10%
- Sources:
  engine result, 6th Avenue from 36th to 45th Street at noon
- Must-keep conditions:
- Screen action:
  Drag the slider. Then an example with no better route.

## S04: An ordinary walk gains less
- Seconds: 27
- Narration:
  That first walk is unusual. I tried two hundred random pairs at the same hour, and only one saved as much. The median saving was one hundred and forty-three metres of sun, and the median extra distance was eleven metres. For thirty-five pairs, it found no better route.
- On-screen text:
  200 random pairs, noon, 21 July / 1 saved 877 m or more / median 143 m less sun, 11 m longer / 35 with no gain
- Sources:
  RESULT.md, 10% detour cap
- Must-keep conditions:
- Screen action:
  A plain table with the figures.

## S05: A second program gave the same shadows
- Seconds: 20
- Narration:
  I checked the shadows with a separate Python program and other libraries. Both agreed on sun or shade at all three hundred and eighty-four street points, at each of four times. They use the same building data.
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
