/**
 * hand-tracker.js — MediaPipe Hand Landmarker integration
 *
 * Handles:
 *  - CDN loading and HandLandmarker initialization
 *  - Webcam stream management via getUserMedia
 *  - Frame processing for hand landmark detection
 *  - Gesture classification (swipe, fist, open palm)
 *  - Camera PIP overlay rendering
 *  - Graceful degradation when camera / CDN unavailable
 *
 * Exposes window.HandTracker with:
 *  init(videoContainerId, pipCanvasId) → Promise<boolean>
 *  start(), stop(), isAvailable(), onGesture(callback), getLastGestureName()
 */
(function () {
  'use strict';

  const HandTracker = {
    _available: false,
    _started: false,
    _videoElement: null,
    _pipCanvas: null,
    _pipCtx: null,
    _stream: null,
    _handLandmarker: null,
    _gestureCallback: null,
    _lastGestureName: 'none',
    _gestureCooldown: 0,
    _landmarkHistory: [],  // rolling window of hand x positions
    _processing: false,
    _animationId: null,

    // ── Configuration ──
    SWIPE_THRESHOLD: 0.015,
    FIST_THRESHOLD: 0.08,
    GESTURE_DEBOUNCE: 200, // ms
    HISTORY_SIZE: 5,

    /**
     * Initialize hand tracking.
     * Returns true if MediaPipe + camera are available, false for graceful degradation.
     */
    init: async function (/* videoContainerId, pipCanvasId */) {
      var pipCanvasId = arguments[1] || 'pipCanvas';
      this._pipCanvas = document.getElementById(pipCanvasId);
      if (this._pipCanvas) {
        this._pipCtx = this._pipCanvas.getContext('2d');
      }

      // Try to access camera
      try {
        this._stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
        });
      } catch (e) {
        console.warn('HandTracker: Camera unavailable —', e.message);
        this._available = false;
        this._showCameraBanner();
        return false;
      }

      if (!this._stream) {
        this._available = false;
        this._showCameraBanner();
        return false;
      }

      // Create hidden video element
      this._videoElement = document.createElement('video');
      this._videoElement.srcObject = this._stream;
      this._videoElement.setAttribute('playsinline', '');
      this._videoElement.style.display = 'none';
      document.body.appendChild(this._videoElement);
      await this._videoElement.play();

      // Try to load MediaPipe
      try {
        await this._loadMediaPipe();
      } catch (e) {
        console.warn('HandTracker: MediaPipe not available —', e.message);
        this._available = false;
        // Still show camera PIP even without MediaPipe
        this._startPIPLoop();
        return false;
      }

      this._available = true;
      this._startPIPLoop();
      return true;
    },

    /**
     * Load MediaPipe HandLandmarker from CDN.
     */
    _loadMediaPipe: async function () {
      if (typeof FilesetResolver === 'undefined') {
        throw new Error('FilesetResolver not loaded (CDN may be blocked)');
      }

      var vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm/'
      );

      this._handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker_lite/float16/latest/hand_landmarker_lite.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    },

    /**
     * Start processing frames.
     */
    start: function () {
      if (!this._available && !this._stream) return;
      this._started = true;
    },

    /**
     * Stop processing.
     */
    stop: function () {
      this._started = false;
      if (this._animationId) {
        cancelAnimationFrame(this._animationId);
        this._animationId = null;
      }
    },

    /**
     * Check if hand tracking is operational.
     */
    isAvailable: function () {
      return this._available;
    },

    /**
     * Register gesture callback.
     */
    onGesture: function (callback) {
      this._gestureCallback = callback;
    },

    /**
     * Get the last detected gesture name for UI display.
     */
    getLastGestureName: function () {
      return this._lastGestureName;
    },

    /**
     * Clean up resources.
     */
    dispose: function () {
      this.stop();
      if (this._handLandmarker) {
        this._handLandmarker.close();
        this._handLandmarker = null;
      }
      if (this._stream) {
        this._stream.getTracks().forEach(function (t) { t.stop(); });
        this._stream = null;
      }
      if (this._videoElement) {
        this._videoElement.remove();
        this._videoElement = null;
      }
      this._available = false;
    },

    // ── Internal: PIP camera loop ─────────────────────────────────────
    _startPIPLoop: function () {
      var self = this;
      var frameSkip = 0;

      function loop() {
        if (!self._started) {
          self._animationId = requestAnimationFrame(loop);
          return;
        }

        if (self._videoElement && self._videoElement.readyState >= 2) {
          // Draw camera feed on PIP canvas
          if (self._pipCtx && self._pipCanvas) {
            self._pipCtx.drawImage(
              self._videoElement,
              0, 0,
              self._pipCanvas.width, self._pipCanvas.height
            );
          }

          // Process hand landmarks every other frame if MediaPipe is available
          frameSkip++;
          if (self._available && self._handLandmarker && frameSkip % 2 === 0) {
            self._detectLandmarks();
          }
        }

        self._animationId = requestAnimationFrame(loop);
      }

      self._animationId = requestAnimationFrame(loop);
    },

    /**
     * Run MediaPipe Hand Landmarker on current video frame.
     */
    _detectLandmarks: function () {
      if (!this._handLandmarker || !this._videoElement || this._processing) return;

      this._processing = true;

      try {
        var result = this._handLandmarker.detectForVideo(
          this._videoElement,
          performance.now()
        );

        if (result.landmarks && result.landmarks.length > 0) {
          var landmarks = result.landmarks[0];
          this._classifyGesture(landmarks);

          // Draw landmarks on PIP canvas
          this._drawLandmarks(landmarks);
        }
      } catch (e) {
        // Silently skip frame errors
      } finally {
        this._processing = false;
      }
    },

    /**
     * Classify gesture from 21 hand landmarks.
     */
    _classifyGesture: function (landmarks) {
      // Wrist landmark (0)
      var wrist = landmarks[0];

      // Update rolling window of wrist x positions
      this._landmarkHistory.push(wrist.x);
      if (this._landmarkHistory.length > this.HISTORY_SIZE) {
        this._landmarkHistory.shift();
      }

      // Debounce
      this._gestureCooldown = Math.max(0, this._gestureCooldown - 16);
      if (this._gestureCooldown > 0) return;

      // ── Swipe detection ──
      if (this._landmarkHistory.length >= this.HISTORY_SIZE) {
        var first = this._landmarkHistory[0];
        var last = this._landmarkHistory[this._landmarkHistory.length - 1];
        var delta = last - first;

        if (delta > this.SWIPE_THRESHOLD) {
          // Right swipe → attack
          this._emitGesture('right_swipe');
          return;
        } else if (delta < -this.SWIPE_THRESHOLD) {
          // Left swipe → dodge
          this._emitGesture('left_swipe');
          return;
        }
      }

      // ── Static gesture detection ──
      // Calculate distances from wrist to each fingertip
      var fingertipIndices = [4, 8, 12, 16, 20]; // thumb, index, middle, ring, pinky
      var extended = 0;
      var curled = 0;

      for (var i = 0; i < fingertipIndices.length; i++) {
        var tip = landmarks[fingertipIndices[i]];
        // MCP joint (base of finger) is at index-3 or index-4 depending on finger
        var mcpIdx = fingertipIndices[i] === 4 ? 2 : fingertipIndices[i] - 3;
        var mcp = landmarks[mcpIdx];
        var dist = Math.sqrt(
          Math.pow(tip.x - mcp.x, 2) + Math.pow(tip.y - mcp.y, 2)
        );

        if (dist > this.FIST_THRESHOLD) {
          extended++;
        } else {
          curled++;
        }
      }

      // Fist: most fingers curled
      if (curled >= 4) {
        this._emitGesture('fist');
        return;
      }

      // Open palm: all fingers extended
      if (extended >= 5) {
        this._emitGesture('open_palm');
        return;
      }
    },

    /**
     * Emit a gesture event.
     */
    _emitGesture: function (type) {
      this._gestureCooldown = this.GESTURE_DEBOUNCE;
      this._lastGestureName = type;

      // Call registered callback
      if (typeof this._gestureCallback === 'function') {
        this._gestureCallback({
          type: type,
          timestamp: Date.now(),
        });
      }

      // Also dispatch DOM event for game.js
      window.dispatchEvent(new CustomEvent('gestureEvent', {
        detail: { type: type, timestamp: Date.now() },
      }));
    },

    /**
     * Draw hand landmarks on the PIP canvas.
     */
    _drawLandmarks: function (landmarks) {
      if (!this._pipCtx || !this._pipCanvas) return;

      var ctx = this._pipCtx;
      var w = this._pipCanvas.width;
      var h = this._pipCanvas.height;

      // Draw connections
      var connections = [
        [0, 1], [1, 2], [2, 3], [3, 4],           // thumb
        [0, 5], [5, 6], [6, 7], [7, 8],           // index
        [0, 9], [9, 10], [10, 11], [11, 12],      // middle
        [0, 13], [13, 14], [14, 15], [15, 16],    // ring
        [0, 17], [17, 18], [18, 19], [19, 20],    // pinky
        [5, 9], [9, 13], [13, 17],                // palm
      ];

      ctx.strokeStyle = '#00ff00';
      ctx.lineWidth = 1;

      for (var i = 0; i < connections.length; i++) {
        var start = landmarks[connections[i][0]];
        var end = landmarks[connections[i][1]];
        ctx.beginPath();
        ctx.moveTo(start.x * w, start.y * h);
        ctx.lineTo(end.x * w, end.y * h);
        ctx.stroke();
      }

      // Draw landmarks
      ctx.fillStyle = '#00ff00';
      for (var j = 0; j < landmarks.length; j++) {
        var lm = landmarks[j];
        ctx.beginPath();
        ctx.arc(lm.x * w, lm.y * h, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    },

    /**
     * Show camera unavailable banner.
     */
    _showCameraBanner: function () {
      var banner = document.getElementById('cameraBanner');
      if (banner) {
        banner.style.display = 'block';
      }
    },
  };

  window.HandTracker = HandTracker;

  // ── Auto-init on load ──────────────────────────────────────────────────
  function autoInit() {
    HandTracker.init('videoContainer', 'pipCanvas').then(function (available) {
      if (available) {
        HandTracker.start();
        // Update game state camera flag
        var gs = window.__GAME_STATE__;
        if (gs) gs.cameraAvailable = true;
      } else {
        var gs = window.__GAME_STATE__;
        if (gs) gs.cameraAvailable = false;
      }
    }).catch(function () {
      var gs = window.__GAME_STATE__;
      if (gs) gs.cameraAvailable = false;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit);
  } else {
    setTimeout(autoInit, 100);
  }
})();
