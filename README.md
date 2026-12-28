# My year on the map

Turn a Google Maps Timeline export into a vertical 9:16 travel video, entirely in your browser.

**Try it: https://my-year-on-the-map.vercel.app**

![My year on the map](og.jpg)

## What it does

- Reads Timeline exports from Android, iPhone and older Google Takeout, or lets you type your trips
- Finds your home town and each trip, and works out road, train, air or boat
- Draws a spinning globe, one colour per trip, a moving marker, a km counter and a closing map with totals
- Exports an MP4 for Reels, Stories and WhatsApp Status
- Lets you rename trips, untick them, and add towns where the recorded line is wrong
- Lets you add trips the file missed, with an optional month, and warns about likely repeats

## Privacy

- The Timeline file is read on your device. There is no upload, server code, database or analytics, and the site's security policy blocks scripts from sending data elsewhere.
- Trips start and end at the town centre, never at your house.
- Map pictures for India come with the site. Elsewhere they are fetched from GitHub or jsDelivr, which can see which map squares were requested, but not your file. Fonts come from Google Fonts.

**Please never attach your Timeline file to an issue or pull request.** It is your location history.

## Run it

    git clone https://github.com/viswabnath/my-year-on-the-map.git
    cd my-year-on-the-map
    python3 -m http.server 8765     # or: npx serve .

Open http://localhost:8765. Opening index.html straight from the folder does not work, because browsers block modules and data files there. Video export needs `localhost` or HTTPS.

## Test it

    node --test

Needs Node 22.12 or later, with no dependencies. Test data is made up, in `fixtures/`. `TESTING.md` is the checklist for real phones.

## How it is built

Plain JavaScript modules, no framework and no build step.

| File | Job |
|---|---|
| `index.html` | Page, styles, export steps and privacy text |
| `app.js` | File picking, trip editor, typed trips, saving, sharing, caption |
| `trips.js` | Reads the export, removes GPS jumps, finds home, trips, places and travel modes |
| `film.js` | Draws each 1080x1920 frame on canvas with a WebGL2 globe and writes the MP4 with WebCodecs |
| `map/` | Satellite map sheets: the world at low zoom, India in detail |
| `cities.csv` | Place names. Add a row to teach it a place it gets wrong |

## Put your own copy online

It is a static site, so any static host with HTTPS works. On Vercel, import the repository with the framework preset "Other". `vercel.json` holds the security headers. Change the address in `index.html`, `robots.txt` and `sitemap.xml` to yours.

## Known limits

- Where the file has no points, the line runs straight, so it can cross water. Visitors can add a town on the way.
- A flight can show as road if the phone was off long enough that the hop looks slow.
- A GPS error that lasts more than two hours can still appear as a trip.
- Outside India, detailed map pictures come from raw.githubusercontent.com. For heavy traffic, host the tiles yourself and change `REMOTE` in `film.js`.

## Credits

Please keep these if you reuse the project.

- Satellite pictures: NASA Blue Marble, through [FreeTiler](https://github.com/freetiler/nasa-bluemarble)
- Place names: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- MP4 writer: [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), MIT (`vendor/`)

## Licence

[MIT](LICENSE). Made by [OneMark](https://onemark.co.in/), Kakinada, a unit of Sintry Creative Technologies Private Limited. Instagram: [@onemark.digi](https://www.instagram.com/onemark.digi).
