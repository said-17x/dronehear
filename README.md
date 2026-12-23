# dronehear

Turns a phone or laptop into a listener that warns you when it hears a drone.

**[Open it](https://said-17x.github.io/dronehear/)**, press Listen and leave the page open.

![dronehear showing a large "Drone heard" sign above a picture of the sound](docs/preview.png)

Sound is analysed on your device. Nothing is recorded, stored or sent. When a drone is heard, the last 12 seconds stay in memory so that you can save them if you want to. It also works offline after the first visit, and it can check a recording you already have.

## Read this first

**It has only been tested with calculated drone sounds, not with real drones.** The detector is built on how propellers are known to sound, but nobody has measured how often it is right in a real field. Try it with a drone you know before you rely on it, and never treat silence as proof that there is none.

- It will miss gliders and fixed-wing drones with quiet motors, and any drone hidden by louder noise.
- Small fans, hair dryers and other multi-propeller machines may set it off.
- It cannot tell whose drone it is or where it is.
- Phones stop the microphone when the screen turns off, so the page keeps the screen on.

## How it works

A propeller with two blades pushes the air twice per turn, 100 to 700 times a second. That gives a hum with many evenly spaced overtones. Six times a second, dronehear:

1. Finds the pitch whose overtones best explain the sound.
2. Checks that it goes on for seconds without gaps or glides, which rules out voices and most music.
3. Checks that the overtones are blurred. Several propellers never turn at exactly the same speed, so they smear. Ringtones and mains hum have thin ones.
4. Looks for a deeper pitch underneath, which means an engine.

It is all in [`docs/detect.js`](docs/detect.js), about 200 lines with no dependencies and no trained model.

### Results on calculated sounds

| Sound | Result |
|---|---|
| Hovering, moving, racing and six-rotor drones, as loud as the background or louder | heard, within 6 seconds |
| Drones at half the loudness of the background | mostly missed |
| Wind, rain, mains hum, motorbike, generator, car, fan, music, siren, crickets | no false alarms |

It was also played three computer voices reading a text and 23 Windows alarm and ringtone sounds, with no false alarms.

## Help wanted

Real recordings matter more than code here. If you have a drone, press "Save sound" when it is heard, or record it when it is missed, and open an issue with the drone model and the distance.

## Run it yourself

```
npm install
npm start
```

`npm test` checks the detector. `npm run test:browser` plays drone and engine sounds into Chrome's microphone.

## Licence

MIT
