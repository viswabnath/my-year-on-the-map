# My year on the map

Turns a Google Maps Timeline export into a vertical travel video. A plain static site: no build step, no server, no database. The visitor's file never leaves their browser.

## Put it online

    cd my-year-on-the-map
    npx vercel --prod

Or push the folder to GitHub and import it in Vercel with the framework preset "Other". Any static host works. It needs HTTPS for video export and sharing.

## Run it on your computer

    npx serve .

Opening index.html directly from the folder does not work, because browsers block modules and data files there.

## Test it

    node --test

Needs Node 22.12 or later. Test data is made up, in fixtures/. TESTING.md is the checklist for real phones.

## Files

- index.html: page, styles, Android and iPhone steps, privacy text
- app.js: file picking, trip editor, saving, sharing, caption
- trips.js: reads the export, finds home and trips, names places, works out travel modes
- film.js: draws every frame and writes the MP4
- map/: satellite map sheets, whole world at low zoom and India in detail
- cities.csv: place names. Add a row to teach it a place it gets wrong.

## Credits to keep on the site

Satellite pictures: NASA Blue Marble, through FreeTiler. Place names: GeoNames, CC BY 4.0. MP4 writer: mp4-muxer, MIT.

## Known limits

- Outside India, detailed map pictures come from raw.githubusercontent.com. For heavy traffic, copy the tiles you need to your own storage and change REMOTE in film.js.
- A trip that Google recorded with bad GPS points can get a wrong name or distance. Visitors can rename or untick it.
