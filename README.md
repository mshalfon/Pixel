# Air drums

A drum kit you play in the air. The page watches you through the webcam, follows
your hands and feet, and plays a kit drawn over the live picture.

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

## Play it

1. Press **Start camera** and stand or sit facing it, in good light, with your
   whole body in the picture.
2. The screen is split into four zones that meet at your chest. Strike down with
   either hand inside a zone to play its drum: the zone lights up and counts the hit.
   Choose the drum for each zone in the bar below the picture.
3. Tap your right foot (or lift and drop the knee) for the kick. The left foot
   works the hi-hat pedal: keep it raised for an open hi-hat.

If it feels late, look at the number of pictures a second at the top. Brighter
light helps, because cameras slow down in the dark.

Use wired headphones or speakers. Bluetooth adds a delay you will notice.

Mouse and touch work too, as do keys: Space kick, H pedal, F snare, J hi-hat,
U / I / K toms, Y crash, L ride.

## How it works

| File | Role |
| --- | --- |
| `js/app.js` | Camera, zones, drawing |
| `js/tracker.js` | Finds the body in each picture, in a worker |
| `js/strokes.js` | Turns movement into drum strokes; tune thresholds here |
| `js/body.js` | Measures the player and places the zones around them |
| `js/kit.js` | The drums, sample playback and the synthesised drum machine |
| `sounds/` | Recordings of a real drum kit (public domain, see its README) |
| `fonts/` | Outfit and Shrikhand (SIL Open Font License) |
| `vendor/mediapipe/` | Google MediaPipe tasks-vision 1.4.0 and its pose model (Apache 2.0) |
