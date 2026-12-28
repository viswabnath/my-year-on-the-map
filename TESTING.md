# Testing on real phones

Use your own export for this. Keep it on the phone: do not send it to anyone or copy it into this folder.

The page must be opened over **HTTPS** (a deployed link). A `http://192.168…` address from your laptop will not do: browsers hide the video encoder there.

For each phone, note the model, OS version, browser, file size, number of trips, export time and MP4 size.

## Both phones

- [ ] Page loads on mobile data; the sample film plays smoothly
- [ ] Choose the export; note how long "Reading" takes
- [ ] Home town is right, and trips start at the town centre, not at your house
- [ ] Trip names, travel modes and km look right; note any wrong ones
- [ ] Rename a trip, untick one, change year, length and title, 15 times in all: no reload or blank globe
- [ ] "No file? Type your trips" works with the on-screen keyboard
- [ ] Make a 59 s video in Full HD: finishes, plays, no black or frozen frames
- [ ] Repeat with "Smaller file, 720p" and compare the time (on a laptop it was slower)
- [ ] During an export, switch to another app for 10 s and come back
- [ ] During an export, leave the phone alone: the screen stays on
- [ ] Save video, then find it in the gallery or Files
- [ ] Share to WhatsApp Status and Instagram Reels; text is not hidden under their buttons
- [ ] Copy caption
- [ ] A trip outside India shows detailed map pictures
- [ ] Open the link from inside WhatsApp and Instagram and see what happens

## Android (Chrome, then Samsung Internet if available)

- [ ] Export from Settings > Location > Location services > Timeline; the on-page steps match
- [ ] The file picker finds Timeline.json in Downloads
- [ ] Try a phone with 4 GB of memory or less

## iPhone (Safari, then Chrome)

- [ ] Export from Google Maps; the on-page steps match (this format has never been tested with a real file)
- [ ] location-history.json can be chosen from Files
- [ ] Note the iOS version: export needs a recent one
- [ ] "Save video" ends up somewhere you can find; "Share" offers Save Video
- [ ] The preview video plays inside the page, not only full screen

## If something fails

Note the message on screen and the step. Do not send the Timeline file.
