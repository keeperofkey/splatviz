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
    <div class="panel" id="control-panel">
      <div class="panel-body" id="panel-body">
        <div class="controls">
          <button id="mic-button">Enable microphone</button>
          <button id="midi-button">Enable MIDI</button>
          <button id="toggle-button">Use captured scene</button>
          <button id="quantum-button">Quantum field</button>
          <button id="collapse-button">Observe / collapse</button>
          <button id="entangle-button">Entangle / tunnel</button>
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
        <p id="status">Default source: procedural flock. Audio idle until mic or file playback starts. Press Q for the quantum field, C to observe/collapse, E to entangle/tunnel. Click MIDI learn beside any parameter to bind an OP-1 control.</p>
      </div>
    </div>
  </div>
  <audio id="audio-element" crossorigin="anonymous" loop></audio>
`

const viewport = document.querySelector("#viewport")
const controlPanel = document.querySelector("#control-panel")
const statusEl = document.querySelector("#status")
const toggleButton = document.querySelector("#toggle-button")
const quantumButton = document.querySelector("#quantum-button")
const collapseButton = document.querySelector("#collapse-button")
const entangleButton = document.querySelector("#entangle-button")
const micButton = document.querySelector("#mic-button")
const midiButton = document.querySelector("#midi-button")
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

const tuningMeta = Object.fromEntries(
    Object.entries(tuningInputs).map(([key, input]) => [
        key,
        {
            label: input.parentElement?.querySelector("span")?.textContent ?? key,
            min: input.min,
            max: input.max,
            step: input.step,
        },
    ]),
)

let panelCollapsed = false
let popoutWindow = null
let popupInputs = new Map()
let popupMeters = null

// -----------------------------------------------------------------------------
// MIDI learn / parameter binding
// -----------------------------------------------------------------------------

const MIDI_BINDINGS_STORAGE_KEY = "splatviz-midi-bindings-v1"
let midiAccess = null
let midiLearningKey = null
const midiBindings = new Map()

function normalizeTuningValue(key, value) {
    const meta = tuningMeta[key]
    const min = Number(meta.min)
    const max = Number(meta.max)
    const step = Number(meta.step)
    let nextValue = THREE.MathUtils.clamp(Number(value), min, max)

    if (Number.isFinite(step) && step > 0) {
        nextValue = Math.round((nextValue - min) / step) * step + min
    }

    return Number(nextValue.toFixed(6))
}

function loadMidiBindings() {
    try {
        const rawBindings = JSON.parse(localStorage.getItem(MIDI_BINDINGS_STORAGE_KEY) ?? "[]")
        for (const [key, binding] of rawBindings) {
            if (tuningMeta[key] && binding?.signature && binding?.label) {
                midiBindings.set(key, binding)
            }
        }
    } catch (error) {
        console.warn("Could not load MIDI bindings", error)
    }
}

function saveMidiBindings() {
    try {
        localStorage.setItem(MIDI_BINDINGS_STORAGE_KEY, JSON.stringify(Array.from(midiBindings.entries())))
    } catch (error) {
        console.warn("Could not save MIDI bindings", error)
    }
}

function formatMidiBinding(key) {
    if (midiLearningKey === key) return "Listening..."
    const binding = midiBindings.get(key)
    return binding ? binding.label : "Not bound"
}

function refreshMidiBindingUi(key = null) {
    const keys = key ? [key] : Object.keys(tuningMeta)
    const roots = [document]

    if (popoutWindow && !popoutWindow.closed) {
        roots.push(popoutWindow.document)
    }

    for (const root of roots) {
        for (const tuningKey of keys) {
            const status = root.querySelector(`[data-midi-status="${tuningKey}"]`)
            if (status) status.textContent = formatMidiBinding(tuningKey)

            const bindButton = root.querySelector(`[data-midi-bind="${tuningKey}"]`)
            if (bindButton) bindButton.textContent = midiLearningKey === tuningKey ? "Move control..." : "MIDI learn"

            const clearButton = root.querySelector(`[data-midi-clear="${tuningKey}"]`)
            if (clearButton) clearButton.disabled = !midiBindings.has(tuningKey)
        }
    }
}

function addMidiBindingControls(rootDocument, key, hostLabel) {
    const actions = rootDocument.createElement("div")
    actions.className = "midi-binding"
    actions.innerHTML = `
      <button type="button" data-midi-bind="${key}">MIDI learn</button>
      <button type="button" data-midi-clear="${key}">Clear</button>
      <small data-midi-status="${key}">${formatMidiBinding(key)}</small>
    `
    hostLabel.appendChild(actions)
}

function wireMidiBindingControls(rootDocument) {
    rootDocument.querySelectorAll("[data-midi-bind]").forEach((button) => {
        button.addEventListener("click", () => beginMidiLearn(button.dataset.midiBind))
    })

    rootDocument.querySelectorAll("[data-midi-clear]").forEach((button) => {
        button.addEventListener("click", () => clearMidiBinding(button.dataset.midiClear))
    })
}

function updateMidiButtonLabels() {
    const inputCount = midiAccess ? Array.from(midiAccess.inputs.values()).filter((input) => input.state !== "disconnected").length : 0
    const label = midiAccess ? `MIDI enabled (${inputCount})` : "Enable MIDI"
    midiButton.textContent = label

    if (popoutWindow && !popoutWindow.closed) {
        const popupMidiButton = popoutWindow.document.querySelector("#popup-midi-button")
        if (popupMidiButton) popupMidiButton.textContent = label
    }
}

function attachMidiInputs() {
    if (!midiAccess) return

    for (const input of midiAccess.inputs.values()) {
        input.onmidimessage = handleMidiMessage
    }

    updateMidiButtonLabels()
}

async function enableMidi() {
    if (!navigator.requestMIDIAccess) {
        setStatus("Web MIDI is not available in this browser. Try Chrome or Edge on HTTPS/localhost.")
        return null
    }

    if (midiAccess) {
        attachMidiInputs()
        setStatus("MIDI is already enabled. Use MIDI learn beside any parameter, then move a control on your OP-1.")
        return midiAccess
    }

    try {
        midiAccess = await navigator.requestMIDIAccess({ sysex: false })
        midiAccess.addEventListener("statechange", () => {
            attachMidiInputs()
            const names = Array.from(midiAccess.inputs.values()).map((input) => input.name).filter(Boolean)
            setStatus(names.length ? `MIDI inputs: ${names.join(", ")}` : "MIDI enabled, but no inputs are connected yet.")
        })
        attachMidiInputs()

        const names = Array.from(midiAccess.inputs.values()).map((input) => input.name).filter(Boolean)
        setStatus(names.length ? `MIDI ready: ${names.join(", ")}. Click MIDI learn beside a parameter, then move a control.` : "MIDI enabled, but no inputs are connected yet.")
        return midiAccess
    } catch (error) {
        console.error(error)
        setStatus("MIDI permission failed. Check browser permissions and reconnect your device.")
        return null
    }
}

async function beginMidiLearn(key) {
    if (!tuningMeta[key]) return

    const access = await enableMidi()
    if (!access) return

    midiLearningKey = key
    refreshMidiBindingUi()
    setStatus(`MIDI learn: move a control to bind ${tuningMeta[key].label}.`)
}

function clearMidiBinding(key) {
    if (!tuningMeta[key]) return

    if (midiLearningKey === key) {
        midiLearningKey = null
    }

    midiBindings.delete(key)
    saveMidiBindings()
    refreshMidiBindingUi(key)
    setStatus(`Cleared MIDI binding for ${tuningMeta[key].label}.`)
}

function parseMidiMessage(data) {
    const [status, data1 = 0, data2 = 0] = data
    const command = status & 0xf0
    const channel = (status & 0x0f) + 1

    switch (command) {
        case 0x80:
            return { signature: `note:${channel}:${data1}`, normalized: 0, label: `Ch ${channel} Note ${data1}` }
        case 0x90:
            return { signature: `note:${channel}:${data1}`, normalized: data2 / 127, label: `Ch ${channel} Note ${data1}` }
        case 0xa0:
            return { signature: `poly:${channel}:${data1}`, normalized: data2 / 127, label: `Ch ${channel} Poly pressure ${data1}` }
        case 0xb0:
            return { signature: `cc:${channel}:${data1}`, normalized: data2 / 127, label: `Ch ${channel} CC ${data1}` }
        case 0xc0:
            return { signature: `program:${channel}`, normalized: data1 / 127, label: `Ch ${channel} Program change` }
        case 0xd0:
            return { signature: `pressure:${channel}`, normalized: data1 / 127, label: `Ch ${channel} Pressure` }
        case 0xe0: {
            const value14 = (data2 << 7) | data1
            return { signature: `bend:${channel}`, normalized: value14 / 16383, label: `Ch ${channel} Pitch bend` }
        }
        default:
            return null
    }
}

function applyMidiToParameter(key, normalized) {
    const meta = tuningMeta[key]
    if (!meta) return

    const min = Number(meta.min)
    const max = Number(meta.max)
    setTuningValue(key, min + THREE.MathUtils.clamp(normalized, 0, 1) * (max - min))
}

function handleMidiMessage(message) {
    const midiEvent = parseMidiMessage(message.data)
    if (!midiEvent) return

    if (midiLearningKey) {
        const key = midiLearningKey
        midiLearningKey = null
        midiBindings.set(key, { signature: midiEvent.signature, label: midiEvent.label })
        saveMidiBindings()
        refreshMidiBindingUi()
        applyMidiToParameter(key, midiEvent.normalized)
        setStatus(`${tuningMeta[key].label} bound to ${midiEvent.label}.`)
        return
    }

    for (const [key, binding] of midiBindings) {
        if (binding.signature === midiEvent.signature) {
            applyMidiToParameter(key, midiEvent.normalized)
        }
    }
}

loadMidiBindings()

function updateTuningLabel(input, key) {
    const label = input.parentElement?.querySelector("span")
    if (label) {
        label.textContent = `${tuningMeta[key].label}: ${tuning[key].toFixed(2)}`
    }
}

function setTuningValue(key, value, { syncMain = true, syncPopup = true } = {}) {
    tuning[key] = normalizeTuningValue(key, value)

    if (syncMain && tuningInputs[key]) {
        tuningInputs[key].value = tuning[key]
        updateTuningLabel(tuningInputs[key], key)
    }

    if (syncPopup && popoutWindow && !popoutWindow.closed && popupInputs.has(key)) {
        const input = popupInputs.get(key)
        input.value = tuning[key]
        const label = input.parentElement?.querySelector("span")
        if (label) {
            label.textContent = `${tuningMeta[key].label}: ${tuning[key].toFixed(2)}`
        }
    }
}

function syncTuning() {
    for (const [key, input] of Object.entries(tuningInputs)) {
        setTuningValue(key, input.value, { syncMain: false })
        updateTuningLabel(input, key)
    }
}

for (const [key, input] of Object.entries(tuningInputs)) {
    input.addEventListener("input", () => {
        setTuningValue(key, input.value, { syncMain: false })
        updateTuningLabel(input, key)
    })
}

for (const [key, input] of Object.entries(tuningInputs)) {
    addMidiBindingControls(document, key, input.parentElement)
}

wireMidiBindingControls(document)
refreshMidiBindingUi()

syncTuning()

function setStatus(message) {
    statusEl.textContent = message
    if (popoutWindow && !popoutWindow.closed) {
        const popupStatus = popoutWindow.document.querySelector("#popup-status")
        if (popupStatus) popupStatus.textContent = message
    }
}

function updatePanelCollapsed() {
    controlPanel.classList.toggle("is-collapsed", panelCollapsed)
}

function openControlPopout() {
    if (popoutWindow && !popoutWindow.closed) {
        popoutWindow.focus()
        return
    }

    popoutWindow = window.open("", "splatviz-controls", "width=440,height=760")
    if (!popoutWindow) {
        setStatus("Pop-up blocked. Allow pop-ups for this site to use detached controls.")
        return
    }

    const tuningMarkup = Object.entries(tuningMeta)
        .map(
            ([key, meta]) => `
              <label>
                <span>${meta.label}: ${tuning[key].toFixed(2)}</span>
                <input data-key="${key}" type="range" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${tuning[key]}" />
                <div class="midi-binding">
                  <button type="button" data-midi-bind="${key}">MIDI learn</button>
                  <button type="button" data-midi-clear="${key}">Clear</button>
                  <small data-midi-status="${key}">${formatMidiBinding(key)}</small>
                </div>
              </label>`,
        )
        .join("")

    popoutWindow.document.write(`<!doctype html>
      <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>Splatviz Controls</title>
          <style>
            :root { color: #e8edf8; background: #050816; font-family: Inter, system-ui, sans-serif; }
            * { box-sizing: border-box; }
            body { margin: 0; padding: 14px; background: #050816; }
            button, input, label { font: inherit; }
            .controls { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
            button, .file-picker { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 14px; border: 1px solid rgba(255,255,255,.14); border-radius: 10px; background: rgba(255,255,255,.08); color: #fff; cursor: pointer; }
            button:disabled { opacity: .45; cursor: default; }
            .file-picker input { display: none; }
            .meters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
            .meters div { padding: 10px 12px; border-radius: 10px; background: rgba(255,255,255,.06); }
            .meters span, .tuning span { display: block; font-size: .78rem; color: rgba(232,237,248,.72); }
            .meters strong { display: block; margin-top: 2px; font-size: 1.15rem; }
            .tuning { display: grid; grid-template-columns: 1fr; gap: 10px; }
            .tuning label { display: grid; gap: 6px; }
            input[type='range'] { width: 100%; }
            .midi-binding { display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: 6px; }
            .midi-binding button { min-height: 28px; padding: 0 8px; font-size: .72rem; }
            .midi-binding small { color: rgba(232,237,248,.58); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            p { line-height: 1.45; color: rgba(232,237,248,.8); }
          </style>
        </head>
        <body>
          <div class="controls">
            <button id="popup-mic-button">Enable microphone</button>
            <button id="popup-midi-button">${midiButton.textContent}</button>
            <button id="popup-toggle-button">${toggleButton.textContent}</button>
            <button id="popup-quantum-button">Quantum field</button>
            <button id="popup-collapse-button">Observe / collapse</button>
            <button id="popup-entangle-button">Entangle / tunnel</button>
            <label class="file-picker">
              <span>Load audio file</span>
              <input id="popup-file-input" type="file" accept="audio/*" />
            </label>
          </div>
          <div class="meters">
            <div><span>Bass</span><strong id="popup-bass-readout">0.00</strong></div>
            <div><span>Mid</span><strong id="popup-mid-readout">0.00</strong></div>
            <div><span>High</span><strong id="popup-high-readout">0.00</strong></div>
          </div>
          <div class="tuning">${tuningMarkup}</div>
          <p id="popup-status">${statusEl.textContent}</p>
        </body>
      </html>`)
    popoutWindow.document.close()

    popupInputs = new Map(
        Array.from(popoutWindow.document.querySelectorAll("input[data-key]")).map((input) => [input.dataset.key, input]),
    )
    popupMeters = {
        bass: popoutWindow.document.querySelector("#popup-bass-readout"),
        mid: popoutWindow.document.querySelector("#popup-mid-readout"),
        high: popoutWindow.document.querySelector("#popup-high-readout"),
    }

    for (const [key, input] of popupInputs) {
        input.addEventListener("input", () => {
            setTuningValue(key, input.value, { syncPopup: false })
            const label = input.parentElement?.querySelector("span")
            if (label) label.textContent = `${tuningMeta[key].label}: ${tuning[key].toFixed(2)}`
        })
    }

    wireMidiBindingControls(popoutWindow.document)
    refreshMidiBindingUi()
    updateMidiButtonLabels()
    updateSourceVisibility()

    popoutWindow.document.querySelector("#popup-mic-button").addEventListener("click", useMicrophone)
    popoutWindow.document.querySelector("#popup-midi-button").addEventListener("click", enableMidi)
    popoutWindow.document.querySelector("#popup-toggle-button").addEventListener("click", toggleSource)
    popoutWindow.document.querySelector("#popup-quantum-button").addEventListener("click", activateQuantumScene)
    popoutWindow.document.querySelector("#popup-collapse-button").addEventListener("click", observeQuantumField)
    popoutWindow.document.querySelector("#popup-entangle-button").addEventListener("click", entangleQuantumField)
    popoutWindow.document.querySelector("#popup-file-input").addEventListener("change", async (event) => {
        const [file] = event.target.files ?? []
        await useAudioFile(file)
    })
    popoutWindow.addEventListener("beforeunload", () => {
        popupInputs = new Map()
        popupMeters = null
    })

    panelCollapsed = true
    updatePanelCollapsed()
    popoutWindow.focus()
}

function toggleControlPanel() {
    panelCollapsed = !panelCollapsed
    updatePanelCollapsed()

    if (!panelCollapsed) {
        setMeterText(bassReadout, lastMeterText.bass || audioLevels.bass.toFixed(2))
        setMeterText(midReadout, lastMeterText.mid || audioLevels.mid.toFixed(2))
        setMeterText(highReadout, lastMeterText.high || audioLevels.high.toFixed(2))
    }
}

updatePanelCollapsed()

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
const quantumCollapseUniform = dyno.dynoFloat(0, "quantumCollapse")
const quantumEntangleUniform = dyno.dynoFloat(0, "quantumEntangle")
const quantumMeasurementUniform = dyno.dynoVec3(new THREE.Vector3(0, 0, 0), "quantumMeasurement")
const quantumPairUniform = dyno.dynoVec3(new THREE.Vector3(0, 0, 0), "quantumPair")
const quantumCoherenceUniform = dyno.dynoFloat(1, "quantumCoherence")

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

const quantumWorldModifier = dyno.dynoBlock(
    { gsplat: dyno.Gsplat },
    { gsplat: dyno.Gsplat },
    ({ gsplat }) => {
        const { center, scales, quaternion, opacity, index } = dyno.splitGsplat(gsplat).outputs
        const centerParts = dyno.split(center).outputs
        const scaleParts = dyno.split(scales).outputs
        const indexFloat = dyno.float(index)
        const safeCenter = dyno.add(center, dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001)))
        const radius = dyno.length(safeCenter)
        const direction = dyno.normalize(safeCenter)
        const bassEnergy = dyno.clamp(bassUniform, dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.0))
        const midEnergy = dyno.clamp(midUniform, dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.0))
        const highEnergy = dyno.clamp(highUniform, dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.0))

        // A visual wave function: three coherent components of psi overlap in
        // the original probability cloud. Squaring the summed amplitude creates
        // bright constructive bands and nearly empty destructive nodes.
        const phaseA = dyno.add(
            dyno.add(
                dyno.mul(centerParts.x, dyno.dynoConst("float", 3.1)),
                dyno.mul(centerParts.z, dyno.dynoConst("float", 1.7)),
            ),
            dyno.add(dyno.mul(timeUniform, dyno.dynoConst("float", -1.15)), dyno.mul(indexFloat, dyno.dynoConst("float", 0.0017))),
        )
        const phaseB = dyno.add(
            dyno.add(
                dyno.mul(centerParts.y, dyno.dynoConst("float", 2.8)),
                dyno.mul(centerParts.x, dyno.dynoConst("float", -1.35)),
            ),
            dyno.add(dyno.mul(timeUniform, dyno.dynoConst("float", 0.82)), dyno.mul(indexFloat, dyno.dynoConst("float", 0.0023))),
        )
        const phaseC = dyno.add(
            dyno.add(dyno.mul(radius, dyno.dynoConst("float", 5.2)), dyno.mul(centerParts.y, dyno.dynoConst("float", 1.6))),
            dyno.mul(timeUniform, dyno.dynoConst("float", -1.55)),
        )

        const psi = dyno.add(
            dyno.add(dyno.sin(phaseA), dyno.mul(dyno.sin(phaseB), dyno.dynoConst("float", 0.78))),
            dyno.mul(dyno.cos(phaseC), dyno.dynoConst("float", 0.46)),
        )
        const bassShell = dyno.mul(
            bassEnergy,
            dyno.mul(
                dyno.sqr(dyno.sin(dyno.sub(dyno.mul(radius, dyno.dynoConst("float", 7.1)), dyno.mul(timeUniform, dyno.dynoConst("float", 5.8))))),
                dyno.dynoConst("float", 0.16),
            ),
        )
        const probability = dyno.clamp(
            dyno.add(dyno.add(dyno.dynoConst("float", 0.045), dyno.mul(dyno.sqr(psi), dyno.dynoConst("float", 0.28))), bassShell),
            dyno.dynoConst("float", 0.025),
            dyno.dynoConst("float", 1.0),
        )

        // Coherence is high when audio is quiet; high frequencies behave like an
        // environment that gradually decoheres the phase relationship.
        const coherence = dyno.clamp(
            dyno.sub(quantumCoherenceUniform, dyno.mul(highUniform, dyno.dynoConst("float", 0.26))),
            dyno.dynoConst("float", 0.18),
            dyno.dynoConst("float", 1.0),
        )
        const superpositionPhase = dyno.add(
            dyno.mul(dyno.floor(dyno.div(indexFloat, dyno.dynoConst("float", 360.0))), dyno.dynoConst("float", 1.0472)),
            dyno.mul(timeUniform, dyno.dynoConst("float", 0.33)),
        )
        const branchOffset = dyno.mul(
            dyno.combine({
                vectorType: "vec3",
                x: dyno.mul(dyno.sin(superpositionPhase), dyno.dynoConst("float", 0.62)),
                y: dyno.mul(dyno.cos(dyno.add(superpositionPhase, phaseB)), dyno.dynoConst("float", 0.22)),
                z: dyno.mul(dyno.cos(superpositionPhase), dyno.dynoConst("float", 0.62)),
            }),
            dyno.mul(
                dyno.mul(dyno.sub(dyno.dynoConst("float", 1.0), quantumCollapseUniform), coherence),
                dyno.add(dyno.dynoConst("float", 1.0), dyno.mul(midEnergy, dyno.dynoConst("float", 0.45))),
            ),
        )

        const waveOffset = dyno.mul(
            direction,
            dyno.mul(
                dyno.sin(dyno.add(phaseC, dyno.mul(psi, dyno.dynoConst("float", 0.8)))),
                dyno.mul(dyno.add(dyno.dynoConst("float", 0.055), dyno.mul(midUniform, dyno.dynoConst("float", 0.07))), coherence),
            ),
        )
        const driftOffset = dyno.mul(
            dyno.combine({
                vectorType: "vec3",
                x: dyno.mul(dyno.sin(dyno.add(phaseB, phaseC)), dyno.dynoConst("float", 0.035)),
                y: dyno.mul(dyno.cos(dyno.add(phaseA, phaseC)), dyno.dynoConst("float", 0.025)),
                z: dyno.mul(dyno.cos(dyno.add(phaseA, phaseB)), dyno.dynoConst("float", 0.035)),
            }),
            dyno.add(dyno.dynoConst("float", 1.0), dyno.mul(bassEnergy, dyno.dynoConst("float", 1.1))),
        )
        const precessionOffset = dyno.mul(
            dyno.normalize(
                dyno.add(
                    dyno.combine({
                        vectorType: "vec3",
                        x: dyno.mul(centerParts.z, dyno.dynoConst("float", -1.0)),
                        y: dyno.mul(centerParts.y, dyno.dynoConst("float", 0.18)),
                        z: centerParts.x,
                    }),
                    dyno.dynoConst("vec3", new THREE.Vector3(0.0001, 0.0001, 0.0001)),
                ),
            ),
            dyno.mul(midEnergy, dyno.mul(dyno.sin(dyno.sub(phaseA, phaseB)), dyno.dynoConst("float", 0.18))),
        )
        const decoherenceJitter = dyno.mul(
            dyno.combine({
                vectorType: "vec3",
                x: dyno.sin(dyno.add(dyno.mul(indexFloat, dyno.dynoConst("float", 12.989)), dyno.mul(timeUniform, dyno.dynoConst("float", 19.0)))),
                y: dyno.sin(dyno.add(dyno.mul(indexFloat, dyno.dynoConst("float", 78.233)), dyno.mul(timeUniform, dyno.dynoConst("float", 23.0)))),
                z: dyno.sin(dyno.add(dyno.mul(indexFloat, dyno.dynoConst("float", 37.719)), dyno.mul(timeUniform, dyno.dynoConst("float", 17.0)))),
            }),
            dyno.mul(highEnergy, dyno.mul(dyno.sub(dyno.dynoConst("float", 1.08), coherence), dyno.dynoConst("float", 0.08))),
        )

        // Measurement is local: the scene remains wave-like except near the
        // observed point, where probability condenses into sharper events.
        const distanceToMeasurement = dyno.distance(center, quantumMeasurementUniform)
        const distanceToPair = dyno.distance(center, quantumPairUniform)
        const localObservation = dyno.mul(
            quantumCollapseUniform,
            dyno.sub(dyno.dynoConst("float", 1.0), dyno.smoothstep(dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.9), distanceToMeasurement)),
        )
        const localPair = dyno.mul(
            quantumEntangleUniform,
            dyno.sub(dyno.dynoConst("float", 1.0), dyno.smoothstep(dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.9), distanceToPair)),
        )
        const pairMidpoint = dyno.mul(dyno.add(quantumMeasurementUniform, quantumPairUniform), dyno.dynoConst("float", 0.5))
        const bridgeObservation = dyno.mul(
            quantumEntangleUniform,
            dyno.mul(
                dyno.sub(dyno.dynoConst("float", 1.0), dyno.smoothstep(dyno.dynoConst("float", 0.0), dyno.dynoConst("float", 2.35), dyno.distance(center, pairMidpoint))),
                dyno.add(dyno.dynoConst("float", 0.25), dyno.mul(probability, dyno.dynoConst("float", 0.75))),
            ),
        )
        const measurementSignal = dyno.clamp(
            dyno.add(localObservation, dyno.add(localPair, bridgeObservation)),
            dyno.dynoConst("float", 0.0),
            dyno.dynoConst("float", 1.0),
        )
        const unobservedCenter = dyno.add(
            center,
            dyno.add(branchOffset, dyno.add(waveOffset, dyno.add(driftOffset, dyno.add(precessionOffset, decoherenceJitter)))),
        )
        const collapsedCenter = dyno.add(
            quantumMeasurementUniform,
            dyno.mul(direction, dyno.mul(radius, dyno.dynoConst("float", 0.18))),
        )
        const pairedCenter = dyno.add(
            quantumPairUniform,
            dyno.mul(direction, dyno.mul(radius, dyno.dynoConst("float", 0.18))),
        )
        const bridgeCenter = dyno.add(
            pairMidpoint,
            dyno.add(dyno.mul(direction, dyno.mul(radius, dyno.dynoConst("float", 0.11))), dyno.mul(precessionOffset, dyno.dynoConst("float", 0.55))),
        )
        const observedCenter = dyno.mix(dyno.mix(unobservedCenter, collapsedCenter, localObservation), pairedCenter, localPair)
        const animatedCenter = dyno.mix(observedCenter, bridgeCenter, dyno.mul(bridgeObservation, dyno.dynoConst("float", 0.55)))

        const phaseHue = dyno.add(
            dyno.add(dyno.sub(phaseA, phaseB), dyno.mul(timeUniform, dyno.dynoConst("float", 0.42))),
            dyno.add(
                dyno.mul(midEnergy, dyno.dynoConst("float", 0.55)),
                dyno.mul(highEnergy, dyno.mul(dyno.sin(dyno.mul(indexFloat, dyno.dynoConst("float", 0.031))), dyno.dynoConst("float", 0.48))),
            ),
        )
        const colorBoost = dyno.clamp(
            dyno.add(dyno.mul(probability, dyno.dynoConst("float", 0.7)), dyno.mul(measurementSignal, dyno.dynoConst("float", 0.5))),
            dyno.dynoConst("float", 0.0),
            dyno.dynoConst("float", 1.0),
        )
        const animatedRgb = dyno.combine({
            vectorType: "vec3",
            r: dyno.clamp(
                dyno.add(dyno.dynoConst("float", 0.38), dyno.mul(dyno.sin(phaseHue), dyno.add(dyno.dynoConst("float", 0.34), dyno.mul(colorBoost, dyno.dynoConst("float", 0.25))))),
                dyno.dynoConst("float", 0.0),
                dyno.dynoConst("float", 1.0),
            ),
            g: dyno.clamp(
                dyno.add(dyno.dynoConst("float", 0.44), dyno.mul(dyno.sin(dyno.add(phaseHue, dyno.dynoConst("float", 2.094))), dyno.add(dyno.dynoConst("float", 0.34), dyno.mul(colorBoost, dyno.dynoConst("float", 0.25))))),
                dyno.dynoConst("float", 0.0),
                dyno.dynoConst("float", 1.0),
            ),
            b: dyno.clamp(
                dyno.add(dyno.dynoConst("float", 0.58), dyno.mul(dyno.sin(dyno.add(phaseHue, dyno.dynoConst("float", 4.188))), dyno.add(dyno.dynoConst("float", 0.34), dyno.mul(colorBoost, dyno.dynoConst("float", 0.25))))),
                dyno.dynoConst("float", 0.0),
                dyno.dynoConst("float", 1.0),
            ),
        })

        const scaleFactor = dyno.clamp(
            dyno.add(
                dyno.add(dyno.dynoConst("float", 0.72), dyno.mul(probability, dyno.dynoConst("float", 1.28))),
                dyno.add(dyno.mul(measurementSignal, dyno.dynoConst("float", -0.42)), dyno.mul(bassEnergy, dyno.dynoConst("float", 0.12))),
            ),
            dyno.dynoConst("float", 0.32),
            dyno.dynoConst("float", 2.25),
        )
        const animatedScales = dyno.combine({
            vectorType: "vec3",
            x: dyno.mul(scaleParts.x, scaleFactor),
            y: dyno.mul(scaleParts.y, scaleFactor),
            z: dyno.mul(scaleParts.z, dyno.mul(scaleFactor, dyno.add(dyno.dynoConst("float", 1.0), dyno.mul(probability, dyno.dynoConst("float", 0.45))))),
        })
        const animatedOpacity = dyno.clamp(
            dyno.mul(
                opacity,
                dyno.add(
                    dyno.add(dyno.mul(probability, dyno.dynoConst("float", 1.85)), dyno.mul(measurementSignal, dyno.dynoConst("float", 1.2))),
                    dyno.mul(highEnergy, dyno.mul(dyno.sqr(dyno.sin(dyno.add(phaseHue, dyno.mul(indexFloat, dyno.dynoConst("float", 0.017))))), dyno.dynoConst("float", 0.28))),
                ),
            ),
            dyno.dynoConst("float", 0.018),
            dyno.dynoConst("float", 0.92),
        )

        return {
            gsplat: dyno.combineGsplat({
                gsplat,
                center: animatedCenter,
                scales: animatedScales,
                quaternion,
                rgb: animatedRgb,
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

function createQuantumPackedSplats(count = 22000) {
    const splats = new PackedSplats()
    const center = new THREE.Vector3()
    const radial = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    const color = new THREE.Color()
    const axis = new THREE.Vector3(0, 0, 1)

    let accepted = 0
    let attempts = 0
    const maxAttempts = count * 80

    while (accepted < count && attempts < maxAttempts) {
        attempts += 1

        center.set(
            THREE.MathUtils.randFloatSpread(6.2),
            THREE.MathUtils.randFloatSpread(4.8),
            THREE.MathUtils.randFloatSpread(6.2),
        )

        const r = Math.max(center.length(), 0.0001)
        const invR2 = 1 / (r * r + 0.12)
        const invR4 = invR2 * invR2
        const radialEnvelope = Math.exp(-r * 0.92)
        const pOrbital = radialEnvelope * (
            0.16 +
            1.9 * center.y * center.y * invR2 +
            1.25 * (center.x * center.x - center.z * center.z) * (center.x * center.x - center.z * center.z) * invR4
        )
        const interference = Math.pow(
            0.5 + 0.5 * Math.sin(center.x * 3.0 + center.z * 1.65) * Math.cos(center.y * 2.7 - center.x * 0.8),
            2,
        )
        const shell = Math.pow(Math.sin(r * 3.25), 2) * Math.exp(-Math.abs(r - 1.9) * 0.42)
        const probability = Math.min(1, 0.12 * radialEnvelope + 0.32 * pOrbital + 0.22 * interference + 0.18 * shell)

        if (Math.random() > probability) continue

        radial.copy(center).normalize()
        tangent.set(-radial.z, 0.18 + radial.y * 0.25, radial.x).normalize()
        quaternion.setFromUnitVectors(axis, tangent)

        const uncertainty = THREE.MathUtils.lerp(0.008, 0.038, Math.random()) * THREE.MathUtils.lerp(0.75, 1.65, probability)
        scale.set(uncertainty * 1.35, uncertainty * THREE.MathUtils.lerp(0.55, 1.1, Math.random()), uncertainty * 0.72)

        const phase = Math.atan2(
            Math.sin(center.x * 2.4 - center.z * 1.8),
            Math.cos(center.y * 2.1 + center.x * 0.7),
        )
        color.setHSL(THREE.MathUtils.euclideanModulo(phase / (Math.PI * 2), 1), 0.82, THREE.MathUtils.lerp(0.38, 0.68, probability))

        splats.pushSplat(center, scale, quaternion, THREE.MathUtils.lerp(0.08, 0.5, probability), color)
        accepted += 1
    }

    return splats
}

function createQuantumMesh() {
    const mesh = new SplatMesh({
        packedSplats: createQuantumPackedSplats(),
        worldModifier: quantumWorldModifier,
    })

    mesh.name = "quantum-field-splats"
    mesh.visible = false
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
let quantumMesh = null
scene.add(proceduralMesh)

let activeSource = "procedural"
let quantumCollapseLevel = 0
let quantumEntangleLevel = 0
const quantumMeasurementPoint = new THREE.Vector3(0, 0, 0)
const quantumPairPoint = new THREE.Vector3(0, 0, 0)

function ensureCapturedMesh() {
    if (!capturedMesh) {
        capturedMesh = createCapturedMesh()
        scene.add(capturedMesh)
    }

    return capturedMesh
}

function ensureQuantumMesh() {
    if (!quantumMesh) {
        quantumMesh = createQuantumMesh()
        scene.add(quantumMesh)
    }

    return quantumMesh
}

function updateSourceVisibility() {
    const proceduralVisible = activeSource === "procedural"
    const capturedVisible = activeSource === "captured"
    const quantumVisible = activeSource === "quantum"

    proceduralMesh.visible = proceduralVisible

    if (capturedMesh) {
        capturedMesh.visible = capturedVisible
    }

    if (quantumMesh) {
        quantumMesh.visible = quantumVisible
    }

    const label = proceduralVisible ? "Use captured scene" : "Use procedural flock"
    toggleButton.textContent = label
    quantumButton.textContent = quantumVisible ? "Quantum active" : "Quantum field"
    collapseButton.disabled = !quantumVisible
    entangleButton.disabled = !quantumVisible

    if (popoutWindow && !popoutWindow.closed) {
        const popupToggleButton = popoutWindow.document.querySelector("#popup-toggle-button")
        if (popupToggleButton) popupToggleButton.textContent = label

        const popupQuantumButton = popoutWindow.document.querySelector("#popup-quantum-button")
        if (popupQuantumButton) popupQuantumButton.textContent = quantumVisible ? "Quantum active" : "Quantum field"

        const popupCollapseButton = popoutWindow.document.querySelector("#popup-collapse-button")
        if (popupCollapseButton) popupCollapseButton.disabled = !quantumVisible

        const popupEntangleButton = popoutWindow.document.querySelector("#popup-entangle-button")
        if (popupEntangleButton) popupEntangleButton.disabled = !quantumVisible
    }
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

function activateQuantumScene() {
    activeSource = "quantum"
    ensureQuantumMesh()
    updateSourceVisibility()
    setStatus("Quantum field: bass breathes probability shells, mids precess the lobes, highs decohere into scintillation. Press C to collapse, E to entangle/tunnel.")
}

function setQuantumAimPoint(target, distanceBias = 0) {
    const rayDirection = new THREE.Vector3()
    camera.getWorldDirection(rayDirection)
    const rayDistance = THREE.MathUtils.clamp(-camera.position.dot(rayDirection) + distanceBias, 1.2, 6)
    target.copy(rayDirection).multiplyScalar(rayDistance).add(camera.position)
    return target
}

function observeQuantumField() {
    if (activeSource !== "quantum") {
        activateQuantumScene()
    }

    setQuantumAimPoint(quantumMeasurementPoint)
    quantumCollapseLevel = 1
    setStatus("Observation pulse: local probability condenses, while audio keeps the wider field breathing, precessing, and decohering.")
}

function entangleQuantumField() {
    if (activeSource !== "quantum") {
        activateQuantumScene()
    }

    setQuantumAimPoint(quantumMeasurementPoint, -0.45)
    quantumPairPoint.copy(quantumMeasurementPoint).multiplyScalar(-1)
    quantumEntangleLevel = 1
    quantumCollapseLevel = Math.max(quantumCollapseLevel, 0.28)
    setStatus("Entanglement/tunnel pulse: two mirrored wells form and a probability bridge opens between them. Bass thickens the tunnel; mids twist it; highs make it flicker.")
}

updateSourceVisibility()

// -----------------------------------------------------------------------------
// Interaction
// -----------------------------------------------------------------------------

micButton.addEventListener("click", useMicrophone)

midiButton.addEventListener("click", enableMidi)

toggleButton.addEventListener("click", toggleSource)

quantumButton.addEventListener("click", activateQuantumScene)

collapseButton.addEventListener("click", observeQuantumField)

entangleButton.addEventListener("click", entangleQuantumField)

fileInput.addEventListener("change", async (event) => {
    const [file] = event.target.files ?? []
    await useAudioFile(file)
})

document.addEventListener("keydown", (event) => {
    if (event.repeat) return

    const target = event.target
    if (target instanceof HTMLElement && target.matches("input, textarea, select")) return

    switch (event.key.toLowerCase()) {
        case "t":
            toggleSource()
            break
        case "h":
            toggleControlPanel()
            break
        case "p":
            openControlPopout()
            break
        case "q":
            activateQuantumScene()
            break
        case "c":
            observeQuantumField()
            break
        case "e":
            entangleQuantumField()
            break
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
let lastMeterUpdate = 0
let lastMeterText = { bass: "", mid: "", high: "" }

function setMeterText(element, value) {
    if (element && element.textContent !== value) {
        element.textContent = value
    }
}

function updateMeterReadouts(elapsed) {
    if (elapsed - lastMeterUpdate < 1 / 15) return
    lastMeterUpdate = elapsed

    const nextMeterText = {
        bass: audioLevels.bass.toFixed(2),
        mid: audioLevels.mid.toFixed(2),
        high: audioLevels.high.toFixed(2),
    }

    const changed =
        nextMeterText.bass !== lastMeterText.bass ||
        nextMeterText.mid !== lastMeterText.mid ||
        nextMeterText.high !== lastMeterText.high

    if (!changed) return
    lastMeterText = nextMeterText

    if (!panelCollapsed) {
        setMeterText(bassReadout, nextMeterText.bass)
        setMeterText(midReadout, nextMeterText.mid)
        setMeterText(highReadout, nextMeterText.high)
    }

    if (popoutWindow && !popoutWindow.closed && popupMeters) {
        setMeterText(popupMeters.bass, nextMeterText.bass)
        setMeterText(popupMeters.mid, nextMeterText.mid)
        setMeterText(popupMeters.high, nextMeterText.high)
    }
}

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
    quantumCollapseLevel = Math.max(0, quantumCollapseLevel - deltaSeconds * 0.82)
    quantumEntangleLevel = Math.max(0, quantumEntangleLevel - deltaSeconds * 0.48)
    quantumCollapseUniform.value = quantumCollapseLevel
    quantumEntangleUniform.value = quantumEntangleLevel
    quantumMeasurementUniform.value.copy(quantumMeasurementPoint)
    quantumPairUniform.value.copy(quantumPairPoint)
    quantumCoherenceUniform.value = THREE.MathUtils.clamp(1 - audioLevels.high * tuning.highGain * 0.22, 0.22, 1)

    // Spark's splat pipeline needs the active mesh marked dirty when a
    // worldModifier is driven by changing uniforms. Without this, it may only
    // visibly refresh when another interaction (like camera movement) forces an
    // update. Keep inactive meshes clean so hidden sources do not do extra work.
    if (activeSource === "procedural") {
        proceduralMesh.needsUpdate = true
    } else if (activeSource === "captured" && capturedMesh) {
        capturedMesh.needsUpdate = true
    } else if (activeSource === "quantum" && quantumMesh) {
        quantumMesh.needsUpdate = true
    }

    updateMeterReadouts(elapsed)

    controls.update(deltaSeconds)
    renderer.render(scene, camera)
})
