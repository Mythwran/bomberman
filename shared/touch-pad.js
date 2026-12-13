(() => {
  'use strict';

  /**
   * Shows a compact temporary toast message (e.g. iOS Add-to-Home-Screen fullscreen tip).
   */
  function showToast(message, durationMs = 3600) {
    let toast = document.getElementById('bm-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'bm-toast';
      Object.assign(toast.style, {
        position: 'fixed',
        left: '50%',
        bottom: 'max(18px, env(safe-area-inset-bottom))',
        transform: 'translateX(-50%) translateY(12px)',
        background: 'rgba(15, 23, 42, 0.94)',
        color: '#f8fafc',
        border: '1px solid rgba(255, 107, 53, 0.55)',
        borderRadius: '12px',
        padding: '10px 16px',
        fontSize: '13px',
        fontWeight: '600',
        lineHeight: '1.35',
        textAlign: 'center',
        maxWidth: 'min(92vw, 360px)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.55)',
        zIndex: '9999',
        opacity: '0',
        pointerEvents: 'none',
        transition: 'opacity 0.2s ease, transform 0.2s ease',
      });
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateX(-50%) translateY(0)';
    });

    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(-50%) translateY(12px)';
    }, durationMs);
  }

  function isFullscreenSupported() {
    const el = document.documentElement;
    return !!(
      document.fullscreenEnabled ||
      document.webkitFullscreenEnabled ||
      el.requestFullscreen ||
      el.webkitRequestFullscreen
    );
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function isTouchDevice() {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  }

  function lockLandscape() {
    if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
      try {
        const p = screen.orientation.lock('landscape');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {
        // Ignore unsupported orientation lock
      }
    }
  }

  function enterFullscreen() {
    if (getFullscreenElement()) {
      lockLandscape();
      return Promise.resolve(true);
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return Promise.resolve(false);
    try {
      const result = req.call(el, { navigationUI: 'hide' });
      if (result && typeof result.then === 'function') {
        return result
          .then(() => {
            lockLandscape();
            return true;
          })
          .catch(() => false);
      }
      lockLandscape();
      return Promise.resolve(true);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function exitFullscreen() {
    if (!getFullscreenElement()) return Promise.resolve(true);
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (!ex) return Promise.resolve(false);
    try {
      const result = ex.call(document);
      if (result && typeof result.then === 'function') {
        return result.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  /**
   * Android & iOS multi-touch virtual analog joystick + Bomb button + Fullscreen helper.
   */
  window.initMobileControls = function initMobileControls({
    joystickEl,
    dpadEl,
    bombEl,
    fullscreenBtn,
    onDirChange,
    onBomb,
    onAudioUnlock,
    onPortraitLock,
  }) {
    const padEl = joystickEl || dpadEl;
    const knobEl = padEl ? padEl.querySelector('.joystick-knob') : null;
    const dirMarks = padEl
      ? {
          up: padEl.querySelector('[data-dir="up"]'),
          down: padEl.querySelector('[data-dir="down"]'),
          left: padEl.querySelector('[data-dir="left"]'),
          right: padEl.querySelector('[data-dir="right"]'),
        }
      : {};

    let activePointerId = null;
    let currentDir = null;
    let originX = 0;
    let originY = 0;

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

    function applyDir(nextDir) {
      if (nextDir === currentDir) return;
      currentDir = nextDir;

      Object.entries(dirMarks).forEach(([dir, el]) => {
        if (el) el.classList.toggle('active', dir === currentDir);
      });

      if (currentDir) vibrate(6);
      if (typeof onDirChange === 'function') {
        onDirChange(currentDir);
      }
    }

    function setKnobPosition(dx, dy, instant) {
      if (!knobEl) return;
      knobEl.style.transition = instant ? 'none' : '';
      knobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }

    function updateJoystickFromPoint(clientX, clientY) {
      const rect = padEl.getBoundingClientRect();
      const maxRadius = Math.max(24, Math.min(rect.width, rect.height) * 0.34);
      const deadzone = maxRadius * 0.24;

      const rawDx = clientX - originX;
      const rawDy = clientY - originY;
      const dist = Math.hypot(rawDx, rawDy);

      let clampedDx = rawDx;
      let clampedDy = rawDy;
      if (dist > maxRadius) {
        const scale = maxRadius / dist;
        clampedDx = rawDx * scale;
        clampedDy = rawDy * scale;
      }

      setKnobPosition(clampedDx, clampedDy, true);

      if (dist < deadzone) {
        applyDir(null);
        return;
      }

      if (Math.abs(rawDx) > Math.abs(rawDy)) {
        applyDir(rawDx > 0 ? 'right' : 'left');
      } else {
        applyDir(rawDy > 0 ? 'down' : 'up');
      }
    }

    if (padEl) {
      padEl.addEventListener('contextmenu', (e) => e.preventDefault());

      padEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        unlockAudio();
        if (activePointerId !== null) return;
        activePointerId = e.pointerId;
        padEl.classList.add('active');

        const rect = padEl.getBoundingClientRect();
        originX = rect.left + rect.width / 2;
        originY = rect.top + rect.height / 2;

        try {
          padEl.setPointerCapture(e.pointerId);
        } catch (_) {
          // Ignore synthetic pointer capture errors
        }
        updateJoystickFromPoint(e.clientX, e.clientY);
      });

      padEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        e.preventDefault();
        updateJoystickFromPoint(e.clientX, e.clientY);
      });

      const releaseJoystick = (e) => {
        if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
        activePointerId = null;
        padEl.classList.remove('active');
        setKnobPosition(0, 0, false);
        applyDir(null);
      };

      padEl.addEventListener('pointerup', releaseJoystick);
      padEl.addEventListener('pointercancel', releaseJoystick);
      padEl.addEventListener('lostpointercapture', releaseJoystick);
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

    // Fullscreen button & auto-fullscreen support
    const syncFullscreenBtn = () => {
      if (!fullscreenBtn) return;
      const inFs = !!getFullscreenElement();
      fullscreenBtn.textContent = inFs ? '✕' : '⛶';
      fullscreenBtn.title = inFs ? 'Tam Ekrandan Çık' : 'Tam Ekran';
      fullscreenBtn.setAttribute('aria-label', inFs ? 'Tam Ekrandan Çık' : 'Tam Ekran');
      fullscreenBtn.classList.toggle('fs-active', inFs);
    };

    if (fullscreenBtn) {
      syncFullscreenBtn();
      fullscreenBtn.addEventListener('click', async () => {
        unlockAudio();
        if (getFullscreenElement()) {
          await exitFullscreen();
          syncFullscreenBtn();
          return;
        }
        const ok = await enterFullscreen();
        syncFullscreenBtn();
        if (!ok) {
          const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
          if (isIOS) {
            showToast("iOS Safari tam ekranı desteklemez. Tam ekran için: Paylaş → Ana Ekrana Ekle");
          } else {
            showToast('Tarayıcınız tam ekran modunu desteklemiyor.');
          }
        }
      });

      document.addEventListener('fullscreenchange', syncFullscreenBtn);
      document.addEventListener('webkitfullscreenchange', syncFullscreenBtn);
    }

    // Prevent accidental pull-to-refresh / browser bar pull on gameplay surface
    document.addEventListener(
      'touchmove',
      (e) => {
        // Allow scrolling inside overlays on tiny screens
        if (e.target && e.target.closest && e.target.closest('.overlay')) return;
        e.preventDefault();
      },
      { passive: false }
    );

    // Unlock audio on any first interaction (iOS Safari requirement)
    const firstUnlock = () => {
      unlockAudio();
      window.removeEventListener('touchstart', firstUnlock);
      window.removeEventListener('pointerdown', firstUnlock);
    };
    window.addEventListener('touchstart', firstUnlock, { passive: true });
    window.addEventListener('pointerdown', firstUnlock, { passive: true });

    // Prevent stuck directions when switching tabs / locking phone / rotating to portrait
    const clearAll = () => {
      activePointerId = null;
      if (padEl) padEl.classList.remove('active');
      setKnobPosition(0, 0, false);
      applyDir(null);
      if (bombEl) bombEl.classList.remove('pressed');
    };
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAll();
    });

    const portraitMq = window.matchMedia(
      '(pointer: coarse) and (orientation: portrait), (max-width: 760px) and (orientation: portrait)'
    );
    const handleOrientationChange = () => {
      if (portraitMq.matches) {
        clearAll();
        if (typeof onPortraitLock === 'function') {
          onPortraitLock();
        }
      }
    };
    if (typeof portraitMq.addEventListener === 'function') {
      portraitMq.addEventListener('change', handleOrientationChange);
    } else if (typeof portraitMq.addListener === 'function') {
      portraitMq.addListener(handleOrientationChange);
    }

    return {
      clear: clearAll,
      requestMobileFullscreen: () => {
        if (isTouchDevice() && isFullscreenSupported() && !getFullscreenElement()) {
          return enterFullscreen();
        }
        return Promise.resolve(false);
      },
    };
  };
})();
