// =========================================
// navigation.js — Sticky nav, smooth scroll,
// section management, visualizer lifecycle
// =========================================

import { pauseVisualizer, resumeVisualizer } from './visualizer.js';

let nav = null;
let overlay = null;
let sections = [];
let navLinks = [];
let isOverlayDismissed = false;

/**
 * Initialize navigation system.
 */
export function initNavigation() {
  nav = document.getElementById('main-nav');
  overlay = document.getElementById('landing-overlay');
  sections = document.querySelectorAll('.section');
  navLinks = document.querySelectorAll('.nav__link');

  // Smooth scroll for nav links
  navLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = link.getAttribute('href').slice(1);
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  // Scroll listener for nav visibility + active section
  window.addEventListener('scroll', onScroll, { passive: true });

  // IntersectionObserver for visualizer pause/resume
  setupVisualizerObserver();
}

/**
 * Dismiss the landing overlay and show the main site.
 */
export function dismissOverlay() {
  if (!overlay) return;

  isOverlayDismissed = true;

  overlay.classList.add('hidden');
  document.getElementById('hud-status').textContent = '[ ACTIVE ]';

  // Show nav
  setTimeout(() => {
    if (nav) nav.classList.add('visible');
  }, 400);

  // After transition, remove overlay from DOM to free memory
  setTimeout(() => {
    // Don't destroy visualizer — keep it running in background
    // The canvas stays in the overlay which is hidden but still exists
  }, 1000);
}

function onScroll() {
  if (!isOverlayDismissed) return;

  // Highlight active section in nav
  let currentSection = '';
  sections.forEach((section) => {
    const rect = section.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.5) {
      currentSection = section.id;
    }
  });

  navLinks.forEach((link) => {
    link.classList.toggle(
      'active',
      link.getAttribute('href') === `#${currentSection}`
    );
  });
}

function setupVisualizerObserver() {
  const canvas = document.getElementById('canvas-container');
  if (!canvas) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          resumeVisualizer();
        } else {
          pauseVisualizer();
        }
      });
    },
    { threshold: 0.1 }
  );

  observer.observe(canvas);
}
