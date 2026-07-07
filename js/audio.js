// =========================================
// audio.js — Web Audio API setup & analysis
// =========================================

import bongSrc from '../bong.mp3';
import boomSrc from '../boom.mp3';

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

  // Play sounds using the imported Vite URLs
  playSound(bongSrc);
  playSound(boomSrc);
  isPlaying = true;
}

/**
 * Fetches and plays a sound file.
 */
function playSound(url) {
  fetch(url)
    .then(response => response.arrayBuffer())
    .then(arrayBuffer => audioContext.decodeAudioData(arrayBuffer))
    .then(audioBuffer => {
      const sourceNode = audioContext.createBufferSource();
      sourceNode.buffer = audioBuffer;
      
      // Connect to analyser for the visualizer
      sourceNode.connect(analyser);
      
      // Connect analyser to output
      const gainNode = audioContext.createGain();
      gainNode.gain.setValueAtTime(1.0, audioContext.currentTime);
      analyser.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      sourceNode.start(0);
      source = sourceNode;
    })
    .catch(e => console.error(`Error loading ${url}:`, e));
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
