# dronehear

Turns a phone or laptop into a listener that warns you when it hears a drone.

**[Open it](https://said-17x.github.io/dronehear/)**, press Listen and leave the page open.

![dronehear showing a large "Drone heard" sign above a picture of the sound](docs/preview.png)

Sound is analysed on your device. Nothing is recorded, stored or sent. When a drone is heard, the last 12 seconds stay in memory so that you can save them if you want to. It also works offline after the first visit, and it can check a recording you already have.

## Read this first

**It hears small drones up to about 50 metres away, and that is measured on recordings, not live in a field.** Try it with a drone you know before you rely on it, and never treat silence as proof that there is none.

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

### Results on real recordings

78 recordings from [batear-datasets](https://github.com/batear-io/batear-datasets), most of them a minute long and made in open countryside with the drone's distance logged.

| Recording | Alarm in | Alarm on |
|---|---|---|
| DJI Mini 4 Pro, mostly closer than 50 m | 7 of 7 | 49% of the time |
| DJI Mini 4 Pro, 60 to 170 m | 0 of 11 | never |
| DJI Mavic Pro, passing closer than 20 m | 6 of 7 | 28% of the time |
| DJI Mavic Pro, 350 to 800 m | 0 of 18 | never |
| Racing drone, 4 inch | 6 of 6 | 66% of the time |
| Racing drone, 5 inch, clips of a few seconds | 3 of 11 | 11% of the time |
| Countryside, other days | 0 of 6 | never |
| Same field, no drone in the flight log | 4 of 12 | 5% of the time |

What to know about these numbers:

- **They flatter the detector.** Its rules were adjusted on these same recordings, so expect somewhat worse elsewhere.
- The alarms in the last row may not all be false. At least one has the same pitch and overtones as the Mavic flown minutes earlier, so the log may have a gap. They are counted as false here because nothing proves otherwise.
- A drone passing by is heard for part of a minute, which is why "on" is well below 100%. Hard turns also break the steady hum it listens for.
- The one close Mavic that was missed stood 12 m away for the whole recording. No hum is audible to the detector there, so its motors may have been off.

### Results on calculated sounds

| Sound | Result |
|---|---|
| Hovering, moving, racing and six-rotor drones, as loud as the background or louder | heard, within 6 seconds |
| Drones at half the loudness of the background | mostly missed |
| Wind, rain, mains hum, motorbike, generator, car, fan, music, siren, crickets | no false alarms |

It was also played three computer voices reading a text and 23 Windows alarm and ringtone sounds, with no false alarms.

## Help wanted

Real recordings matter more than code here, above all from 50 to 150 metres and in towns. If you have a drone, press "Save sound" when it is heard, or record it when it is missed, and open an issue with the drone model and the distance.

## Run it yourself

```
npm install
npm start
```

`npm test` checks the detector on calculated sounds and on short real recordings. `npm run test:browser` plays drone and engine sounds into Chrome's microphone.

## Licence

MIT. The clips in `test/real` come from [batear-datasets](https://github.com/batear-io/batear-datasets) (MIT, © 2026 batear.io).
