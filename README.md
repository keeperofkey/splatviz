# Splatviz

Audio-reactive Gaussian splat visualization built with [Vite](https://vite.dev/), [Three.js](https://threejs.org/), and [Spark](https://sparkjs.dev/). The app renders a procedural flock, a captured `.ply` scene, or a conceptual quantum wave-function field, then uses microphone or audio-file FFT data to drive motion, surface flow, depth, scale, color, and opacity.

## Features

- Real-time WebGL splat rendering with `@sparkjsdev/spark`
- Procedural flock generated in code (`PackedSplats`)
- Optional captured splat scene loaded from `public/scene.ply`
- Procedural quantum-field scene using probability density, phase color, interference bands, local observation/collapse pulses, and entanglement/tunneling pulses
- Microphone input using the Web Audio API
- Local audio-file playback and analysis
- Bass / mid / high frequency meters
- Tuning controls for audio gain, attack/release, flow, swirl, lift, scale, opacity, depth, wing flap, and turn coherence
- Fly-camera navigation via Three.js `FlyControls`

## Requirements

- Node.js 20+ recommended
- npm
- A browser with WebGL and Web Audio support
- HTTPS or `localhost` for microphone access

## Getting started

```bash
npm install
npm run dev
```

Open the URL printed by Vite, usually:

```text
http://localhost:5173
```

## Scripts

```bash
npm run dev      # Start local development server
npm run build    # Build production files into dist/
npm run preview  # Preview the production build locally
```

## Controls

### UI

- **Enable microphone**: asks for mic permission and uses live input to animate the splats.
- **Load audio file**: plays a local audio file and uses it as the animation source.
- **Use captured scene / Use procedural flock**: switches between the generated flock and `public/scene.ply`.
- **Quantum field**: switches to a conceptual wave-function scene where opacity is `|ψ|²`, hue is phase, and dark bands are destructive interference. In this mode bass breathes probability shells, mids precess/rotate the lobes, and highs add decoherence-like scintillation.
- **Observe / collapse**: sends a local measurement pulse through the quantum scene.
- **Entangle / tunnel**: creates two mirrored probability wells and a temporary bridge between them.
- **Tuning sliders**: adjust audio response and animation behavior live.

### Keyboard / mouse

- Press **T** to toggle between the flock and captured scene.
- Press **Q** to enter the quantum field.
- Press **C** to observe/collapse the quantum field locally.
- Press **E** to trigger the entanglement/tunneling pulse.
- Use the mouse with drag-to-look enabled by `FlyControls`.
- FlyControls movement uses the browser-focused keyboard input provided by Three.js.

## Project structure

```text
.
├── index.html          # Vite HTML entry point
├── public/
│   ├── favicon.svg
│   ├── icons.svg
│   ├── scene.ply       # Captured Gaussian splat scene loaded at /scene.ply
│   └── scene_NOMEN.ply # Additional captured scene asset
├── src/
│   ├── main.js         # App, Three.js/Spark setup, audio analysis, animation logic
│   ├── style.css       # Overlay and page styles
│   └── counter.js      # Unused Vite starter helper
├── package.json
└── README.md
```

## How it works

1. `src/main.js` creates a Three.js scene, camera, renderer, and Spark renderer.
2. A procedural `SplatMesh` is generated with 16,000 elongated splats that read as a flock.
3. A second `SplatMesh` loads `/scene.ply` from the `public` directory.
4. A third `SplatMesh` procedurally samples orbital-like probability clouds and uses a separate Dyno modifier to animate phase, interference, decoherence, observation, entanglement, and tunneling-like bridges.
5. Web Audio FFT data is split into bass, mid, and high bands.
6. Smoothed frequency bands update Spark Dyno uniforms every frame.
7. Dyno `worldModifier`s deform splat positions, rotations, scales, color, and opacity on the GPU.

## Captured scene assets

The captured scene is expected at:

```text
public/scene.ply
```

Because Vite serves the `public` directory at the site root, the app loads it as:

```js
url: "/scene.ply"
```

To replace the scene, put a compatible `.ply` Gaussian splat file at `public/scene.ply` and restart or refresh the app.

## Notes

- Microphone access will not work from a plain non-local HTTP origin; use `localhost` during development or deploy over HTTPS.
- The `.ply` assets are large, so production builds will also contain large copied files.
- `dist/` is generated output and is ignored by git.
