// =========================================
// app.js — Main entry point
// Wires together visualizer, audio, and nav
// =========================================

import { initVisualizer, updateAudioData } from './visualizer.js';
import { initAudio, loadAudioFile, getFrequencyData, getIsPlaying } from './audio.js';
import { initNavigation, dismissOverlay } from './navigation.js';

// =========================================
// BOOT
// =========================================
function boot() {
  // 1. Start the visualizer immediately (runs without audio)
  initVisualizer();

  // 2. Initialize navigation
  initNavigation();

  // 3. Wire up the ENTER button
  const enterBtn = document.getElementById('enter-btn');
  if (enterBtn) {
    enterBtn.addEventListener('click', handleEnter);
  }

  // 4. Start the audio data pump loop
  pumpAudioData();
}

// =========================================
// ENTER HANDLER
// =========================================
function handleEnter() {
  // Initialize audio (requires user gesture)
  initAudio();

  // Dismiss the overlay
  dismissOverlay();
}

// =========================================
// AUDIO DATA PUMP
// Runs every frame, feeds frequency data
// from audio.js into visualizer.js
// =========================================
function pumpAudioData() {
  requestAnimationFrame(pumpAudioData);

  if (getIsPlaying()) {
    const { bass, mid, high } = getFrequencyData();
    updateAudioData(bass, mid, high);
  }
}

// =========================================
// GO
// =========================================
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
