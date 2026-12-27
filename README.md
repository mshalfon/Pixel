# Air drums

A drum kit you play in the air. The page watches you through the webcam, follows
your hands and feet, and plays a kit drawn over the live picture.

## Run it

    npm start        # serves http://localhost:8000 (needs Python 3)
    npm test         # stroke detection tests (needs Node 20+)

There is nothing to install or build. Browsers allow the camera only on
`localhost` or `https://`, so opening `index.html` as a file does not work.
Video is processed in the browser and is never uploaded.

## Play it

1. Press **Start camera** and stand or sit facing it, in good light, with your
   whole body in the picture. Hold still for a second while the kit fits to you.
2. Swing your hands. A drum sounds when a fast downward stroke stops at it.
3. Tap your right foot (or lift and drop the knee) for the kick. The left foot
   works the hi-hat pedal: keep it raised for an open hi-hat.

Use wired headphones or speakers. Bluetooth adds a delay you will notice.

Mouse and touch work too, as do keys: Space kick, F snare, J hi-hat, U / I / K
toms, Y crash, L ride.

## How it works

| File | Role |
| --- | --- |
| `js/app.js` | Camera, body tracking, fitting the kit, drawing |
| `js/strokes.js` | Turns movement into drum strokes; tune thresholds here |
| `js/kit.js` | Kit layout and synthesised sounds |
| `vendor/mediapipe/` | Google MediaPipe tasks-vision 1.4.0 and its pose model (Apache 2.0) |
