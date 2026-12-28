# Frames per second

## Method

`globe.measureFps()` turns the Earth at 36 degrees per second and asks for a new picture at every frame of the browser. The first 2 seconds are thrown away, the next 10 are counted.

- **Average**: frames divided by time.
- **Slowest 1%**: average speed of the slowest frame out of every hundred. This is what you feel as a stutter.

The same measure in three places:

- in the page: add `?fps` to the address and press the button;
- in your code: `await globe.measureFps({ seconds: 10 })`;
- from a terminal: `npm run fps`. It runs three rounds for each case, with the built-in pictures and no network, and prints the middle one.

## Results

24 December 2026, version 1.0.0. A cloud machine with **no graphics card**: 2 threads of an Intel Xeon at 2.30 GHz, Chromium 159, WebGL drawn by the processor (llvmpipe). This is the worst case, not a typical computer.

| Case | Pixels drawn | Quality chosen | Average | Slowest 1% |
|---|---|---|---|---|
| Computer, 1280×720 | 960×540 | minimal | 6.5 | 5.2 |
| Computer, 1280×720, medium quality forced | 1280×720 | medium | 4.4 | 4.2 |
| Phone screen, 390×844 | 292×633 | minimal | 13.8 | 11.5 |

28 December 2026, published demo, in the page with `?fps`: one round on a laptop with an **integrated graphics card** (Intel HD Graphics 620), in a small window.

| Case | Window | Quality chosen | Average | Slowest 1% |
|---|---|---|---|---|
| Laptop, small window | 404×610 | phone | 55.5 | 13.2 |

The average is smooth, but 13.2 means that a few frames arrive late. I have no numbers yet from a full-size window on a real graphics card or from a real phone. Open the demo with `?fps`, press the button, and send me yours in an issue.

## At rest

The number that matters more is what happens when nobody touches the globe: it draws **zero** frames. After 30 seconds without input the drawing loop stops, and one frame a minute moves the shadow of the night. A browser test checks it: no new frames in 3 seconds.
