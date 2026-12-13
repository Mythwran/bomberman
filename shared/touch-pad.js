(() => {
  'use strict';

  /**
   * Android & iOS multi-touch, slide-friendly D-Pad + Bomb button controller.
   * Allows sliding thumb smoothly between directions without lifting,
   * while simultaneously tapping the bomb button with the other thumb.
   */
  window.initMobileControls = function initMobileControls({
    dpadEl,
    bombEl,
    onDirChange,
    onBomb,
    onAudioUnlock,
  }) {
    let activePointerId = null;
    let currentDir = null;

    const unlockAudio = () => {
      if (typeof onAudioUnlock === 'function') {
        try {
          onAudioUnlock();
        } catch (_) {
          // Ignore audio unlock errors
        }
      }
    };

    const vibrate = (ms) => {
      if (navigator.vibrate) {
        try {
          navigator.vibrate(ms);
        } catch (_) {
          // Ignore unsupported environments
        }
      }
    };

    const dirButtons = dpadEl
      ? {
          up: dpadEl.querySelector('[data-dir="up"]'),
          down: dpadEl.querySelector('[data-dir="down"]'),
          left: dpadEl.querySelector('[data-dir="left"]'),
          right: dpadEl.querySelector('[data-dir="right"]'),
        }
      : {};

    function applyDir(nextDir) {
      if (nextDir === currentDir) return;
      currentDir = nextDir;

      Object.entries(dirButtons).forEach(([dir, btn]) => {
        if (btn) btn.classList.toggle('pressed', dir === currentDir);
      });

      if (currentDir) vibrate(6);
      if (typeof onDirChange === 'function') {
        onDirChange(currentDir);
      }
    }

    function resolveDirFromPoint(clientX, clientY, targetEl) {
      // On initial press directly over a button, honor that button immediately
      if (targetEl) {
        const btn = targetEl.closest && targetEl.closest('[data-dir]');
        if (btn && dpadEl.contains(btn)) {
          return btn.dataset.dir;
        }
      }

      const rect = dpadEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const deadzone = Math.min(rect.width, rect.height) * 0.1;

      if (Math.hypot(dx, dy) < deadzone) {
        return null;
      }

      if (Math.abs(dx) > Math.abs(dy)) {
        return dx > 0 ? 'right' : 'left';
      }
      return dy > 0 ? 'down' : 'up';
    }

    if (dpadEl) {
      dpadEl.addEventListener('contextmenu', (e) => e.preventDefault());

      dpadEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        unlockAudio();
        if (activePointerId !== null) return;
        activePointerId = e.pointerId;
        try {
          dpadEl.setPointerCapture(e.pointerId);
        } catch (_) {
          // Ignore capture errors on synthetic events
        }
        const dir = resolveDirFromPoint(e.clientX, e.clientY, e.target);
        applyDir(dir);
      });

      dpadEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        e.preventDefault();
        const dir = resolveDirFromPoint(e.clientX, e.clientY, null);
        applyDir(dir);
      });

      const releaseDpad = (e) => {
        if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
        activePointerId = null;
        applyDir(null);
      };

      dpadEl.addEventListener('pointerup', releaseDpad);
      dpadEl.addEventListener('pointercancel', releaseDpad);
      dpadEl.addEventListener('lostpointercapture', releaseDpad);
    }

    if (bombEl) {
      let bombPointerId = null;
      bombEl.addEventListener('contextmenu', (e) => e.preventDefault());

      bombEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        unlockAudio();
        bombPointerId = e.pointerId;
        bombEl.classList.add('pressed');
        try {
          bombEl.setPointerCapture(e.pointerId);
        } catch (_) {
          // Ignore
        }
        vibrate(14);
        if (typeof onBomb === 'function') {
          onBomb();
        }
      });

      const releaseBomb = (e) => {
        if (e && bombPointerId !== null && e.pointerId !== bombPointerId) return;
        bombPointerId = null;
        bombEl.classList.remove('pressed');
      };

      bombEl.addEventListener('pointerup', releaseBomb);
      bombEl.addEventListener('pointercancel', releaseBomb);
      bombEl.addEventListener('lostpointercapture', releaseBomb);
    }

    // Unlock audio on any first interaction (iOS Safari requirement)
    const firstUnlock = () => {
      unlockAudio();
      window.removeEventListener('touchstart', firstUnlock);
      window.removeEventListener('pointerdown', firstUnlock);
    };
    window.addEventListener('touchstart', firstUnlock, { passive: true });
    window.addEventListener('pointerdown', firstUnlock, { passive: true });

    // Prevent stuck directions when switching tabs / locking phone
    const clearAll = () => {
      activePointerId = null;
      applyDir(null);
      if (bombEl) bombEl.classList.remove('pressed');
    };
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAll();
    });

    return {
      clear: clearAll,
    };
  };
})();
