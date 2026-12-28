# Air drums

Drums and guitar that you play in the air. The page watches you through the webcam,
follows your hands and feet, and plays recorded instruments.

## Run it

    npm start        # serves http://localhost:8000 (needs Python 3)
    npm test         # stroke detection tests (needs Node 20+)

There is nothing to install or build. Browsers allow the camera only on
`localhost` or `https://`, so opening `index.html` as a file does not work.
Video is processed in the browser and is never uploaded.

## Android app

`android/` wraps the same page in an app that works offline and asks only for the
camera. With the Android SDK installed (or in Android Studio):

    cd android && ./gradlew assembleDebug

The APK lands in `android/app/build/outputs/apk/debug/`. Debug builds are signed
with a key made on the computer that built them, so Android will not install a
build from another computer over it: uninstall the old one first.

## Play the drums

1. Press **Start camera** and stand or sit facing it, in good light, with your
   whole body in the picture.
2. The screen is split into four zones that meet at your chest. Strike down with
   either hand inside a zone to play its drum: the zone lights up and counts the hit.
   Choose the drum for each zone in the bar below the picture.
3. Tap your right foot (or lift and drop the knee) for the kick. The left foot
   works the hi-hat pedal: keep it raised for an open hi-hat.

With **Click** on, **Snap to click** puts your hits on the beat, down to quarter beats.
A camera always sees a hit a moment late, so single hits sound that much late. Once
you repeat a drum evenly three times, the next hits sound exactly on the click, as
your hand comes down. Press **Match my timing** once and strike on every click, so
that the app knows your delay.

If it feels late, look at the number of pictures a second at the top. Brighter
light helps, because cameras slow down in the dark.

Use wired headphones or speakers. Bluetooth adds a delay you will notice.

Mouse and touch work too, as do keys: Space kick, H pedal, F snare, J hi-hat,
U / I / K toms, Y crash, L ride.

## Play the guitar

Choose **Guitar** under Play, then a key and scale. Sit close, so that the camera
sees you from the head to the hips.

- **Chord hand:** hold it up as if on a neck. The app compares your fingers with the
  seven chords of the scale and picks the closest. The bars show how sure it is.
- **Strumming hand:** move it down or up in front of your belly. Every strum plays
  the whole chord; there is no picking of single strings.
- **Teach my chords** records your own hand shape for each chord, which is more
  reliable than the book fingerings. Any seven different shapes will do. They are
  kept in this browser.
- **Chord from: Place on neck** ignores the fingers: slide the hand toward your body
  to step from the first chord to the seventh.

Keys 1 to 7 strum a chord; the up and down arrows strum the current one.

## How it works

| File | Role |
| --- | --- |
| `js/app.js` | Camera, zones, drawing |
| `js/guitar.js` | Guitar mode: choosing, strumming, teaching, sound, drawing |
| `js/chords.js` | Scales, fingerings, and guessing a chord from a hand |
| `js/tracker.js` | Finds the body and fingers in each picture, in workers |
| `js/strokes.js` | Turns movement into drum strokes; tune thresholds here |
| `js/grid.js` | Snaps hits to the click |
| `js/body.js` | Measures the player and places the zones around them |
| `js/kit.js` | The drums, sample playback and the synthesised drum machine |
| `sounds/` | Recordings of real instruments (public domain, see its README) |
| `fonts/` | Outfit and Shrikhand (SIL Open Font License) |
| `vendor/mediapipe/` | Google MediaPipe tasks-vision 1.4.0 and its body and hand models (Apache 2.0). Its usage reports to Google are blocked in `js/tracker.js` |
