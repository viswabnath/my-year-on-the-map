# My year on the map

Turns a Google Maps Timeline export into a 9:16 travel video, entirely in the browser.
Static site, no build step. See README.md for the file list.

## Rules that must not break

1. The visitor's Timeline file never leaves their device. No uploads, and no analytics that capture locations, place names or file contents.
2. Trips start and end at the town centre, never at the person's house.
3. Use only free map imagery and keep the NASA, FreeTiler and GeoNames credits. Road and rail routes come from OpenStreetMap: keep its credit and the ODbL note.
4. Keep it static, with plain JavaScript modules and no framework, unless there is a strong reason to change.
5. It must work well on ordinary Android phones and iPhones, not only laptops.
6. Never commit a real Timeline file. Use made-up data for tests.

## Video style to keep

Spinning globe, zoom to the home town, one colour per trip, moving train/car/plane/boat marker, running km counter, then a closing map with totals by travel mode.

## Product

Name: "My year on the map". Made by OneMark, Kakinada, Andhra Pradesh (https://onemark.co.in/, https://www.instagram.com/onemark.digi).
OneMark is a unit of Sintry Creative Technologies Private Limited. The white logo (onemark-mark-white.png) is faded on every video frame above the map credits, with the company name under it as readable text (`watermark` in film.js); the website footer uses the same pair, and the header shows the logo alone; the logo is introduced by "Video made with the help of", and the closing map also says "Follow @onemark.digi".

## Working here

- Show a short plan before each phase. Make small commits. Show screenshots of visual changes. Ask when scope or design is unclear.
- Ask before deploying. Pushing to `main` on GitHub deploys to production, so work on a branch and merge only after approval.
- Run: `python3 -I -m http.server 8765 --bind 127.0.0.1` in this folder.
- Test: `node --test` (Node 22.12 or later, no dependencies).
