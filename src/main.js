import "./style.css"

import * as THREE from "three"
import { FlyControls } from "three/examples/jsm/controls/FlyControls.js"
import { PackedSplats, SparkRenderer, SplatMesh, dyno } from "@sparkjsdev/spark"

// -----------------------------------------------------------------------------
// Basic page chrome
// -----------------------------------------------------------------------------

const app = document.querySelector("#app")
app.innerHTML = `
  <div id="viewport"></div>
  <div id="overlay">
    <div class="panel">
      <h1>Audio Splat Viz</h1>
      <p>
        Mic drives bass / mid / high reactivity. Press <kbd>T</kbd> to switch
        between the procedural flock and <code>/scene.ply</code>.
      </p>
      <div class="controls">
        <button id="mic-button">Enable microphone</button>
        <button id="toggle-button">Use captured scene</button>
        <label class="file-picker">
          <span>Load audio file</span>
          <input id="file-input" type="file" accept="audio/*" />
        </label>
      </div>
      <div class="meters">
        <div><span>Bass</span><strong id="bass-readout">0.00</strong></div>
        <div><span>Mid</span><strong id="mid-readout">0.00</strong></div>
        <div><span>High</span><strong id="high-readout">0.00</strong></div>
      </div>
      <div class="tuning" id="tuning-panel">
        <label><span>Bass gain</span><input id="bass-gain" type="range" min="0" max="4" step="0.01" value="2.2" /></label>
        <label><span>Mid gain</span><input id="mid-gain" type="range" min="0" max="4" step="0.01" value="1.8" /></label>
        <label><span>High gain</span><input id="high-gain" type="range" min="0" max="4" step="0.01" value="1.25" /></label>
        <label><span>Audio attack</span><input id="audio-attack" type="range" min="0.01" max="1.5" step="0.01" value="0.14" /></label>
        <label><span>Audio release</span><input id="audio-release" type="range" min="0.03" max="3" step="0.01" value="0.85" /></label>
        <label><span>Flow velocity</span><input id="flow-amount" type="range" min="0" max="3" step="0.01" value="1.45" /></label>
        <label><span>Surface flow</span><input id="surface-flow" type="range" min="0" max="3" step="0.01" value="0.75" /></label>
        <label><span>Flow rotation</span><input id="flow-rotation" type="range" min="0" max="2" step="0.01" value="0.55" /></label>
        <label><span>Swirl amount</span><input id="swirl-amount" type="range" min="0" max="3" step="0.01" value="1.1" /></label>
        <label><span>Lift amount</span><input id="lift-amount" type="range" min="0" max="3" step="0.01" value="0.55" /></label>
        <label><span>Scale response</span><input id="scale-amount" type="range" min="0" max="1.5" step="0.01" value="0.08" /></label>
        <label><span>Opacity response</span><input id="opacity-amount" type="range" min="0" max="2" step="0.01" value="0.35" /></label>
        <label><span>Depth spread</span><input id="depth-spread" type="range" min="0" max="3" step="0.01" value="1.35" /></label>
        <label><span>Wing flap</span><input id="wing-flap" type="range" min="0" max="2" step="0.01" value="0.65" /></label>
        <label><span>Turn coherence</span><input id="turn-coherence" type="range" min="0" max="2" step="0.01" value="1.15" /></label>
      </div>
      <p id="status">Default source: procedural flock. Audio idle until mic or file playback starts.</p>
    </div>
  </div>
  <audio id="audio-element" crossorigin="anonymous" loop></audio>
`

const viewport = document.querySelector("#viewport")
const statusEl = document.querySelector("#status")
const toggleButton = document.querySelector("#toggle-button")
const micButton = document.querySelector("#mic-button")
const fileInput = document.querySelector("#file-input")
const audioElement = document.querySelector("#audio-element")
const bassReadout = document.querySelector("#bass-readout")
const midReadout = document.querySelector("#mid-readout")
const highReadout = document.querySelector("#high-readout")

const tuningInputs = {
    bassGain: document.querySelector("#bass-gain"),
    midGain: document.querySelector("#mid-gain"),
    highGain: document.querySelector("#high-gain"),
    audioAttack: document.querySelector("#audio-attack"),
    audioRelease: document.querySelector("#audio-release"),
    flowAmount: document.querySelector("#flow-amount"),
    surfaceFlow: document.querySelector("#surface-flow"),
    flowRotation: document.querySelector("#flow-rotation"),
    swirlAmount: document.querySelector("#swirl-amount"),
    liftAmount: document.querySelector("#lift-amount"),
    scaleAmount: document.querySelector("#scale-amount"),
    opacityAmount: document.querySelector("#opacity-amount"),
    depthSpread: document.querySelector("#depth-spread"),
    wingFlap: document.querySelector("#wing-flap"),
    turnCoherence: document.querySelector("#turn-coherence"),
}

// -----------------------------------------------------------------------------
// Three.js + Spark setup
// -----------------------------------------------------------------------------

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x050816)
scene.fog = new THREE.Fog(0x050816, 6, 18)

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100)
camera.position.set(0, 0.6, 4.5)

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
viewport.appendChild(renderer.domElement)

camera.lookAt(0, 0, 0)

const controls = new FlyControls(camera, renderer.domElement)
controls.movementSpeed = 2.8
controls.rollSpeed = 0.55
controls.dragToLook = true
controls.autoForward = false

const sparkRenderer = new SparkRenderer({
    renderer,
    onDirty: () => {
        // Spark may update sorting / LOD work outside the main animation loop.
        // Rendering already runs continuously here, so this callback is only kept
        // to show the intended integration point.
    },
})
sparkRenderer.frustumCulled = false
scene.add(sparkRenderer)

const ambient = new THREE.AmbientLight(0xffffff, 0.35)
scene.add(ambient)

// -----------------------------------------------------------------------------
// Audio analysis state
// -----------------------------------------------------------------------------

const FFT_SIZE = 256
let audioContext = null
let analyser = null
let audioData = null
let sourceNode = null
let microphoneStream = null

const audioLevels = {
    bass: 0,
    mid: 0,
    high: 0,
}

const tuning = {
    bassGain: 2.2,
    midGain: 1.8,
    highGain: 1.25,
    audioAttack: 0.14,
    audioRelease: 0.85,
    flowAmount: 1.45,
    surfaceFlow: 0.75,
    flowRotation: 0.55,
    swirlAmount: 1.1,
    liftAmount: 0.55,
    scaleAmount: 0.08,
    opacityAmount: 0.35,
    depthSpread: 1.35,
    wingFlap: 0.65,
    turnCoherence: 1.15,
}

function syncTuning() {
    for (const [key, input] of Object.entries(tuningInputs)) {
        tuning[key] = Number(input.value)
        const label = input.parentElement?.querySelector("span")
        if (label) {
            const base = label.textContent.split(":")[0]
            label.textContent = `${base}: ${tuning[key].toFixed(2)}`
        }
    }
}

for (const input of Object.values(tuningInputs)) {
    input.addEventListener("input", syncTuning)
}

syncTuning()

function setStatus(message) {
    statusEl.textContent = message
}

function getAverageRange(data, start, end) {
    let sum = 0
    const clampedEnd = Math.min(end, data.length)

    for (let i = start; i < clampedEnd; i += 1) {
        sum += data[i]
    }

    const count = Math.max(1, clampedEnd - start)
    return sum / count / 255
}

async function ensureAudioContext() {
    if (audioContext) {
        if (audioContext.state === "suspended") {
            await audioContext.resume()
        }
        return audioContext
    }

    audioContext = new window.AudioContext()
    analyser = audioContext.createAnalyser()
    analyser.fftSize = FFT_SIZE
    analyser.smoothingTimeConstant = 0.75
    audioData = new Uint8Array(analyser.frequencyBinCount)

    return audioContext
}

function disconnectCurrentSource() {
    if (sourceNode) {
        sourceNode.disconnect()
        sourceNode = null
    }
}

async function useMicrophone() {
    try {
        await ensureAudioContext()

        if (microphoneStream) {
            microphoneStream.getTracks().forEach((track) => track.stop())
            microphoneStream = null
        }

        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        disconnectCurrentSource()
        sourceNode = audioContext.createMediaStreamSource(microphoneStream)
        sourceNode.connect(analyser)

        if (!audioElement.paused) {
            audioElement.pause()
        }

        setStatus("Microphone active. Bass drives forward gusts, mids bank the flock, highs flutter opacity.")
    } catch (error) {
        console.error(error)
        setStatus("Microphone permission failed. Load an audio file to drive the splats instead.")
    }
}

async function useAudioFile(file) {
    if (!file) return

    try {
        await ensureAudioContext()

        disconnectCurrentSource()

        if (audioElement.src.startsWith("blob:")) {
            URL.revokeObjectURL(audioElement.src)
        }

        audioElement.src = URL.createObjectURL(file)
        audioElement.load()

        sourceNode = audioContext.createMediaElementSource(audioElement)
        sourceNode.connect(analyser)
        analyser.connect(audioContext.destination)

        await audioElement.play()
        setStatus(`Playing audio file: ${file.name}`)
    } catch (error) {
        console.error(error)
        setStatus("Could not play the selected audio file.")
    }
}

function envelopeFollow(current, target, deltaSeconds) {
    const timeConstant = target > current ? tuning.audioAttack : tuning.audioRelease
    const coefficient = 1 - Math.exp(-deltaSeconds / Math.max(0.001, timeConstant))
    return THREE.MathUtils.lerp(current, target, coefficient)
}

function updateAudioLevels(deltaSeconds) {
    if (!analyser || !audioData) {
        audioLevels.bass = envelopeFollow(audioLevels.bass, 0, deltaSeconds)
        audioLevels.mid = envelopeFollow(audioLevels.mid, 0, deltaSeconds)
        audioLevels.high = envelopeFollow(audioLevels.high, 0, deltaSeconds)
        return
    }

    analyser.getByteFrequencyData(audioData)

    const bass = getAverageRange(audioData, 0, 4)
    const mid = getAverageRange(audioData, 4, 16)
    const high = getAverageRange(audioData, 16, 32)

    audioLevels.bass = envelopeFollow(audioLevels.bass, bass, deltaSeconds)
    audioLevels.mid = envelopeFollow(audioLevels.mid, mid, deltaSeconds)
    audioLevels.high = envelopeFollow(audioLevels.high, high, deltaSeconds)
}

// -----------------------------------------------------------------------------
// Shared Dyno world modifier for both splat sources
// -----------------------------------------------------------------------------

const bassUniform = dyno.dynoFloat(0, "audioBass")
const midUniform = dyno.dynoFloat(0, "audioMid")
const highUniform = dyno.dynoFloat(0, "audioHigh")
const timeUniform = dyno.dynoFloat(0, "audioTime")
const flowAmountUniform = dyno.dynoFloat(tuning.flowAmount, "flowAmount")
const surfaceFlowUniform = dyno.dynoFloat(tuning.surfaceFlow, "surfaceFlow")
const flowRotationUniform = dyno.dynoFloat(tuning.flowRotation, "flowRotation")
const swirlAmountUniform = dyno.dynoFloat(tuning.swirlAmount, "swirlAmount")
const liftAmountUniform = dyno.dynoFloat(tuning.liftAmount, "liftAmount")
const scaleAmountUniform = dyno.dynoFloat(tuning.scaleAmount, "scaleAmount")
const opacityAmountUniform = dyno.dynoFloat(tuning.opacityAmount, "opacityAmount")
const depthSpreadUniform = dyno.dynoFloat(tuning.depthSpread, "depthSpread")
const wingFlapUniform = dyno.dynoFloat(tuning.wingFlap, "wingFlap")
const turnCoherenceUniform = dyno.dynoFloat(tuning.turnCoherence, "turnCoherence")

const audioWorldModifier = dyno.dynoBlock(
    { gsplat: dyno.Gsplat },
    { gsplat: dyno.Gsplat },
    ({ gsplat }) => {
        const { center, scales, quaternion, opacity, index } = dyno.splitGsplat(gsplat).outputs
        const centerParts = dyno.split(center).outputs
        const scaleParts = dyno.split(scales).outputs
        const indexFloat = dyno.float(index)

        // Subgroup turns: each bird belongs to a coherent local packet that banks
        // together, while still riding a larger wind field.
        const subgroup = dyno.floor(dyno.div(indexFloat, dyno.dynoConst("float", 220.0)))
        const subgroupPhase = dyno.mul(subgroup, dyno.dynoConst("float", 0.37))

        const timeA = dyno.mul(timeUniform, dyno.dynoConst("float", 0.38))
        const timeB = dyno.mul(timeUniform, dyno.dynoConst("float", 0.61))
        const timeC = dyno.mul(timeUniform, dyno.dynoConst("float", 0.24))

        const phaseA = dyno.add(
            dyno.add(timeA, dyno.mul(indexFloat, dyno.dynoConst("float", 0.006))),
            dyno.add(dyno.mul(centerParts.x, dyno.dynoConst("float", 1.65)), subgroupPhase),
        )
        const phaseB = dyno.add(
            dyno.sub(timeB, dyno.mul(indexFloat, dyno.dynoConst("float", 0.0035))),
            dyno.add(
                dyno.mul(centerParts.z, dyno.dynoConst("float", 1.2)),
                dyno.mul(subgroupPhase, dyno.dynoConst("float", 0.7)),
            ),
        )
        const phaseC = dyno.add(
            timeC,
            dyno.add(
                dyno.mul(centerParts.y, dyno.dynoConst("float", 2.35)),
                dyno.mul(subgroupPhase, dyno.dynoConst("float", 1.2)),
            ),
        )

        const windField = dyno.combine({
            vectorType: "vec3",
            x: dyno.add(dyno.dynoConst("float", 1.0), dyno.mul(dyno.sin(phaseA), dyno.dynoConst("float", 0.5))),
            y: dyno.add(
                dyno.mul(dyno.sin(dyno.add(phaseB, phaseC)), dyno.dynoConst("float", 0.18)),
                dyno.mul(dyno.cos(phaseA), dyno.dynoConst("float", 0.1)),
            ),
            z: dyno.add(
                dyno.mul(dyno.cos(phaseB), dyno.dynoConst("float", 0.85)),
                dyno.mul(dyno.sin(phaseC), dyno.dynoConst("float", 0.22)),
            ),
        })
        const windDirection = dyno.normalize(
            dyno.add(windField, dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001))),
        )

        const subgroupTurn = dyno.combine({
            vectorType: "vec3",
            x: dyno.mul(dyno.cos(dyno.add(phaseA, subgroupPhase)), dyno.dynoConst("float", 0.55)),
            y: dyno.mul(dyno.sin(dyno.add(phaseB, subgroupPhase)), dyno.dynoConst("float", 0.12)),
            z: dyno.mul(dyno.sin(dyno.add(phaseC, subgroupPhase)), dyno.dynoConst("float", 0.55)),
        })
        const subgroupDirection = dyno.normalize(
            dyno.add(subgroupTurn, dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001))),
        )

        const bankField = dyno.combine({
            vectorType: "vec3",
            x: dyno.mul(centerParts.z, dyno.dynoConst("float", -0.35)),
            y: dyno.mul(dyno.sin(dyno.add(phaseA, phaseB)), dyno.dynoConst("float", 0.14)),
            z: dyno.mul(centerParts.x, dyno.dynoConst("float", 0.35)),
        })
        const bankDirection = dyno.normalize(
            dyno.add(bankField, dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001))),
        )

        // Bass drives macro motion only. Keep this fully gated by bass + Flow so
        // setting the controls to 0 leaves the splats perfectly still.
        const bassMotion = dyno.mul(bassUniform, flowAmountUniform)
        const windPush = dyno.mul(windDirection, dyno.mul(bassMotion, dyno.dynoConst("float", 0.38)))

        // Mid now drives steering / coordination only.
        const subgroupPush = dyno.mul(subgroupDirection, dyno.mul(midUniform, dyno.mul(turnCoherenceUniform, dyno.dynoConst("float", 0.45))))
        const bankPush = dyno.mul(bankDirection, dyno.mul(midUniform, dyno.mul(swirlAmountUniform, dyno.dynoConst("float", 0.35))))

        // Surface-flow metric: a scalar field over the original splat positions.
        // Audio only controls the energy; the spatial field controls direction, so
        // motion reads as sliding/rolling across the surface instead of pulsing.
        const surfacePhase = dyno.add(
            dyno.add(
                dyno.mul(centerParts.x, dyno.dynoConst("float", 1.7)),
                dyno.mul(centerParts.y, dyno.dynoConst("float", 0.9)),
            ),
            dyno.add(
                dyno.mul(centerParts.z, dyno.dynoConst("float", 1.25)),
                dyno.add(dyno.mul(timeUniform, dyno.dynoConst("float", 0.32)), subgroupPhase),
            ),
        )
        const surfaceMetric = dyno.add(
            dyno.mul(dyno.sin(surfacePhase), dyno.dynoConst("float", 0.68)),
            dyno.mul(dyno.cos(dyno.add(phaseA, dyno.mul(centerParts.z, dyno.dynoConst("float", 0.7)))), dyno.dynoConst("float", 0.32)),
        )
        const surfaceTangent = dyno.normalize(
            dyno.add(
                dyno.combine({
                    vectorType: "vec3",
                    x: dyno.add(dyno.mul(dyno.cos(surfacePhase), dyno.dynoConst("float", 0.72)), dyno.mul(dyno.sin(phaseB), dyno.dynoConst("float", 0.18))),
                    y: dyno.mul(dyno.sin(dyno.add(surfacePhase, phaseC)), dyno.dynoConst("float", 0.22)),
                    z: dyno.add(dyno.mul(dyno.sin(surfacePhase), dyno.dynoConst("float", -0.72)), dyno.mul(dyno.cos(phaseA), dyno.dynoConst("float", 0.18))),
                }),
                dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001)),
            ),
        )
        const surfaceEnergy = dyno.mul(
            surfaceFlowUniform,
            dyno.add(dyno.mul(bassUniform, dyno.dynoConst("float", 0.38)), dyno.mul(midUniform, dyno.dynoConst("float", 0.48))),
        )
        const surfaceOffset = dyno.mul(surfaceTangent, dyno.mul(surfaceMetric, dyno.mul(surfaceEnergy, dyno.dynoConst("float", 0.22))))

        const rotationAxis = dyno.normalize(
            dyno.add(
                dyno.combine({
                    vectorType: "vec3",
                    x: dyno.mul(dyno.split(surfaceTangent).outputs.z, dyno.dynoConst("float", -1.0)),
                    y: dyno.dynoConst("float", 0.28),
                    z: dyno.split(surfaceTangent).outputs.x,
                }),
                dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001)),
            ),
        )
        const rotationAngle = dyno.mul(
            surfaceMetric,
            dyno.mul(
                flowRotationUniform,
                dyno.add(dyno.mul(bassUniform, dyno.dynoConst("float", 0.16)), dyno.mul(midUniform, dyno.dynoConst("float", 0.34))),
            ),
        )
        const halfRotationAngle = dyno.mul(rotationAngle, dyno.dynoConst("float", 0.5))
        const rotationSin = dyno.sin(halfRotationAngle)
        const rotationAxisParts = dyno.split(rotationAxis).outputs
        const flowQuaternion = dyno.combine({
            vectorType: "vec4",
            x: dyno.mul(rotationAxisParts.x, rotationSin),
            y: dyno.mul(rotationAxisParts.y, rotationSin),
            z: dyno.mul(rotationAxisParts.z, rotationSin),
            w: dyno.cos(halfRotationAngle),
        })
        const animatedQuaternion = dyno.transformQuat(quaternion, { rotate: flowQuaternion })

        // Depth layering: driven primarily by bass so the flock surges in space
        // instead of pulsing in place.
        const depthWave = dyno.sin(dyno.add(phaseB, dyno.mul(timeUniform, dyno.dynoConst("float", 0.9))))
        const depthOffset = dyno.combine({
            vectorType: "vec3",
            x: dyno.dynoConst("float", 0.0),
            y: dyno.dynoConst("float", 0.0),
            z: dyno.mul(depthWave, dyno.mul(depthSpreadUniform, dyno.mul(bassUniform, dyno.dynoConst("float", 0.16)))),
        })

        const lift = dyno.combine({
            vectorType: "vec3",
            x: dyno.dynoConst("float", 0.0),
            y: dyno.mul(
                dyno.add(
                    dyno.mul(bassUniform, dyno.mul(liftAmountUniform, dyno.dynoConst("float", 0.12))),
                    dyno.mul(midUniform, dyno.mul(dyno.sin(dyno.add(phaseA, phaseC)), dyno.dynoConst("float", 0.025))),
                ),
                dyno.dynoConst("float", 1.0),
            ),
            z: dyno.dynoConst("float", 0.0),
        })
        const animatedCenter = dyno.add(
            center,
            dyno.add(windPush, dyno.add(subgroupPush, dyno.add(bankPush, dyno.add(surfaceOffset, dyno.add(depthOffset, lift))))),
        )

        // Wing flap is high-only so bass/mid don't read as size pulsing.
        const flapPhase = dyno.add(
            dyno.mul(timeUniform, dyno.dynoConst("float", 8.0)),
            dyno.add(dyno.mul(indexFloat, dyno.dynoConst("float", 0.045)), subgroupPhase),
        )
        const flap = dyno.sin(flapPhase)
        const forwardScale = dyno.add(
            dyno.dynoConst("float", 1.0),
            dyno.mul(
                wingFlapUniform,
                dyno.mul(highUniform, dyno.mul(flap, dyno.dynoConst("float", 0.22))),
            ),
        )
        const wingWidthScale = dyno.clamp(
            dyno.add(
                dyno.dynoConst("float", 1.0),
                dyno.mul(
                    wingFlapUniform,
                    dyno.mul(highUniform, dyno.mul(dyno.cos(flapPhase), dyno.dynoConst("float", -0.16))),
                ),
            ),
            dyno.dynoConst("float", 0.72),
            dyno.dynoConst("float", 1.18),
        )
        const bodyThicknessScale = dyno.clamp(
            dyno.add(
                dyno.dynoConst("float", 1.0),
                dyno.mul(scaleAmountUniform, dyno.mul(highUniform, dyno.dynoConst("float", 0.025))),
            ),
            dyno.dynoConst("float", 0.9),
            dyno.dynoConst("float", 1.1),
        )
        const animatedScales = dyno.combine({
            vectorType: "vec3",
            x: dyno.mul(scaleParts.x, forwardScale),
            y: dyno.mul(scaleParts.y, wingWidthScale),
            z: dyno.mul(scaleParts.z, bodyThicknessScale),
        })

        // Depth + flutter opacity: nearer and more energetic birds read brighter.
        const depthTone = dyno.clamp(
            dyno.add(dyno.dynoConst("float", 0.42), dyno.mul(depthWave, dyno.dynoConst("float", 0.22))),
            dyno.dynoConst("float", 0.18),
            dyno.dynoConst("float", 0.88),
        )
        const opacityFlutter = dyno.add(
            dyno.dynoConst("float", 0.84),
            dyno.mul(
                dyno.sin(dyno.add(phaseB, dyno.mul(timeUniform, dyno.dynoConst("float", 4.0)))),
                dyno.dynoConst("float", 0.16),
            ),
        )
        const animatedOpacity = dyno.clamp(
            dyno.mul(
                opacity,
                dyno.add(
                    dyno.dynoConst("float", 1.0),
                    dyno.mul(opacityAmountUniform, dyno.mul(highUniform, dyno.sub(opacityFlutter, dyno.dynoConst("float", 1.0)))),
                ),
            ),
            dyno.dynoConst("float", 0.03),
            dyno.dynoConst("float", 1.0),
        )

        return {
            gsplat: dyno.combineGsplat({
                gsplat,
                center: animatedCenter,
                scales: animatedScales,
                quaternion: animatedQuaternion,
                // Do not override rgb: this preserves vertex colors from /scene.ply.
                opacity: animatedOpacity,
            }),
        }
    },
    {
        globals: () => [dyno.defineGsplat],
    },
)

// -----------------------------------------------------------------------------
// Splat sources
// -----------------------------------------------------------------------------

function createProceduralPackedSplats(count = 16000) {
    const splats = new PackedSplats()
    const center = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    const color = new THREE.Color()
    const axis = new THREE.Vector3(1, 0, 0)

    for (let i = 0; i < count; i += 1) {
        const t = Math.random() * Math.PI * 2
        const flock = Math.floor(i / 3200)
        const flockPhase = (flock / 5) * Math.PI * 2
        const packet = i % 3200
        const packetBias = Math.floor(packet / 220) / 14
        const laneOffset = (Math.random() * 2 - 1) * 0.95
        const radiusNoise = (Math.random() * 2 - 1) * 0.52
        const verticalNoise = (Math.random() * 2 - 1) * 0.28

        const radiusX = 2.3 + 1.05 * Math.sin(t * 1.15 + flockPhase + packetBias) + radiusNoise
        const radiusZ = 1.6 + 0.95 * Math.cos(t * 0.86 - flockPhase * 0.55 + packetBias) + radiusNoise * 0.75

        center.set(
            Math.cos(t + flockPhase * 0.24) * radiusX + laneOffset * 0.48,
            Math.sin(t * 1.7 + flockPhase + packetBias) * 0.82 + verticalNoise,
            Math.sin(t * 0.88 - flockPhase * 0.35) * radiusZ + laneOffset,
        )

        tangent
            .set(
                -Math.sin(t + flockPhase * 0.24) * radiusX,
                Math.cos(t * 1.7 + flockPhase + packetBias) * 1.2,
                Math.cos(t * 0.88 - flockPhase * 0.35) * radiusZ,
            )
            .normalize()
        quaternion.setFromUnitVectors(axis, tangent)

        // Make each splat read more like a tiny bird silhouette than a blob.
        const length = THREE.MathUtils.lerp(0.045, 0.12, Math.random())
        const width = THREE.MathUtils.lerp(0.0018, 0.0065, Math.random())
        const thickness = THREE.MathUtils.lerp(0.0014, 0.005, Math.random())
        scale.set(length, width, thickness)

        const tone = THREE.MathUtils.lerp(0.22, 0.8, Math.random())
        color.setRGB(tone, tone, tone)

        const opacity = THREE.MathUtils.lerp(0.12, 0.68, Math.random())
        splats.pushSplat(center, scale, quaternion, opacity, color)
    }

    return splats
}

function createProceduralMesh() {
    const mesh = new SplatMesh({
        packedSplats: createProceduralPackedSplats(),
        worldModifier: audioWorldModifier,
    })

    mesh.name = "procedural-splats"
    return mesh
}

function createCapturedMesh() {
    const mesh = new SplatMesh({
        url: "/scene.ply",
        worldModifier: audioWorldModifier,
        onLoad: () => {
            setStatus("Captured scene loaded from /scene.ply. Press T to switch sources anytime.")
        },
    })

    mesh.name = "captured-splats"
    mesh.visible = false
    mesh.rotation.x = Math.PI

    mesh.initialized.catch((error) => {
        console.error(error)
        activeSource = "procedural"
        updateSourceVisibility()
        setStatus("Could not load /scene.ply. Keeping the procedural splat source active.")
    })

    return mesh
}

const proceduralMesh = createProceduralMesh()
let capturedMesh = null
scene.add(proceduralMesh)

let activeSource = "procedural"

function ensureCapturedMesh() {
    if (!capturedMesh) {
        capturedMesh = createCapturedMesh()
        scene.add(capturedMesh)
    }

    return capturedMesh
}

function updateSourceVisibility() {
    const proceduralVisible = activeSource === "procedural"
    proceduralMesh.visible = proceduralVisible

    if (capturedMesh) {
        capturedMesh.visible = !proceduralVisible
    }

    toggleButton.textContent = proceduralVisible ? "Use captured scene" : "Use procedural flock"
}

function toggleSource() {
    if (activeSource === "procedural") {
        activeSource = "captured"
        ensureCapturedMesh()
        updateSourceVisibility()
        setStatus("Loading captured scene from /scene.ply...")
    } else {
        activeSource = "procedural"
        updateSourceVisibility()
        setStatus("Switched to procedural flock.")
    }
}

updateSourceVisibility()

// -----------------------------------------------------------------------------
// Interaction
// -----------------------------------------------------------------------------

micButton.addEventListener("click", useMicrophone)

toggleButton.addEventListener("click", toggleSource)

fileInput.addEventListener("change", async (event) => {
    const [file] = event.target.files ?? []
    await useAudioFile(file)
})

document.addEventListener("keydown", (event) => {
    if (event.repeat) return
    if (event.key.toLowerCase() === "t") {
        toggleSource()
    }
})

window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
})

// -----------------------------------------------------------------------------
// Render loop
// -----------------------------------------------------------------------------

const clock = new THREE.Clock()

renderer.setAnimationLoop(() => {
    const deltaSeconds = clock.getDelta()
    const elapsed = clock.elapsedTime

    // Pull the latest FFT data and update the shared Dyno uniforms before Spark
    // renders the splats this frame.
    updateAudioLevels(deltaSeconds)
    bassUniform.value = audioLevels.bass * tuning.bassGain
    midUniform.value = audioLevels.mid * tuning.midGain
    highUniform.value = audioLevels.high * tuning.highGain
    timeUniform.value = elapsed
    flowAmountUniform.value = tuning.flowAmount
    surfaceFlowUniform.value = tuning.surfaceFlow
    flowRotationUniform.value = tuning.flowRotation
    swirlAmountUniform.value = tuning.swirlAmount
    liftAmountUniform.value = tuning.liftAmount
    scaleAmountUniform.value = tuning.scaleAmount
    opacityAmountUniform.value = tuning.opacityAmount
    depthSpreadUniform.value = tuning.depthSpread
    wingFlapUniform.value = tuning.wingFlap
    turnCoherenceUniform.value = tuning.turnCoherence

    // Spark's splat pipeline needs the active mesh marked dirty when a
    // worldModifier is driven by changing uniforms. Without this, it may only
    // visibly refresh when another interaction (like camera movement) forces an
    // update. Keep inactive meshes clean so hidden sources do not do extra work.
    if (activeSource === "procedural") {
        proceduralMesh.needsUpdate = true
    } else if (capturedMesh) {
        capturedMesh.needsUpdate = true
    }

    bassReadout.textContent = audioLevels.bass.toFixed(2)
    midReadout.textContent = audioLevels.mid.toFixed(2)
    highReadout.textContent = audioLevels.high.toFixed(2)

    controls.update(deltaSeconds)
    renderer.render(scene, camera)
})
