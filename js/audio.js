// =========================================
// audio.js — Web Audio API setup & analysis
// =========================================

let audioContext = null;
let analyser = null;
let dataArray = null;
let source = null;
let isPlaying = false;

// Frequency band ranges (index into FFT data)
const BASS_START = 0;
const BASS_END = 10;
const MID_START = 10;
const MID_END = 100;
const HIGH_START = 100;
const HIGH_END = 256;

/**
 * Initialize the AudioContext (must be called from a user gesture).
 * Starts a demo oscillator that pumps bass so the visualizer has something to react to.
 */
export function initAudio() {
  if (audioContext) return;

  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.8;

  dataArray = new Uint8Array(analyser.frequencyBinCount);

  // Demo: create a gnarly bass oscillator chain
  startDemoOscillator();
  isPlaying = true;
}

/**
 * Creates a distorted bass oscillator for demo purposes.
 */
function startDemoOscillator() {
  // Sub bass
  const osc1 = audioContext.createOscillator();
  osc1.type = 'sawtooth';
  osc1.frequency.setValueAtTime(40, audioContext.currentTime);

  // Second oscillator for texture
  const osc2 = audioContext.createOscillator();
  osc2.type = 'square';
  osc2.frequency.setValueAtTime(80, audioContext.currentTime);

  // LFO to modulate pitch for movement
  const lfo = audioContext.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(0.3, audioContext.currentTime);
  const lfoGain = audioContext.createGain();
  lfoGain.gain.setValueAtTime(15, audioContext.currentTime);
  lfo.connect(lfoGain);
  lfoGain.connect(osc1.frequency);

  // Distortion via waveshaper
  const distortion = audioContext.createWaveShaper();
  distortion.curve = makeDistortionCurve(400);
  distortion.oversample = '4x';

  // Gain control (keep it quiet but analyzable)
  const gainNode = audioContext.createGain();
  gainNode.gain.setValueAtTime(0.08, audioContext.currentTime);

  // Routing
  osc1.connect(distortion);
  osc2.connect(distortion);
  distortion.connect(analyser);
  analyser.connect(gainNode);
  gainNode.connect(audioContext.destination);

  osc1.start();
  osc2.start();
  lfo.start();

  source = { osc1, osc2, lfo };
}

/**
 * Generate a distortion curve for the WaveShaperNode.
 */
function makeDistortionCurve(amount) {
  const samples = 44100;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Load and play a user-provided audio file.
 */
export function loadAudioFile(file) {
  if (!audioContext) initAudio();

  // Stop demo oscillator
  if (source && source.osc1) {
    source.osc1.stop();
    source.osc2.stop();
    source.lfo.stop();
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    audioContext.decodeAudioData(e.target.result, (buffer) => {
      const bufferSource = audioContext.createBufferSource();
      bufferSource.buffer = buffer;
      bufferSource.loop = true;
      bufferSource.connect(analyser);

      const gainNode = audioContext.createGain();
      gainNode.gain.setValueAtTime(0.5, audioContext.currentTime);
      analyser.connect(gainNode);
      gainNode.connect(audioContext.destination);

      bufferSource.start(0);
      source = bufferSource;
      isPlaying = true;
    });
  };
  reader.readAsArrayBuffer(file);
}

/**
 * Get current frequency analysis data.
 * Returns { bass, mid, high, raw } with values normalized 0-1.
 */
export function getFrequencyData() {
  if (!analyser || !dataArray) {
    return { bass: 0, mid: 0, high: 0, raw: new Uint8Array(256) };
  }

  analyser.getByteFrequencyData(dataArray);

  const bass = getAverage(dataArray, BASS_START, BASS_END) / 255;
  const mid = getAverage(dataArray, MID_START, MID_END) / 255;
  const high = getAverage(dataArray, HIGH_START, HIGH_END) / 255;

  return { bass, mid, high, raw: dataArray };
}

function getAverage(arr, start, end) {
  let sum = 0;
  for (let i = start; i < end && i < arr.length; i++) {
    sum += arr[i];
  }
  return sum / (end - start);
}

export function getIsPlaying() {
  return isPlaying;
}
