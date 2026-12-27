(function () {
  "use strict";

  /*
   * ============================================================
   * מוזיקת רקע
   * שם הקובץ בתיקיית האתר. כדי להחליף רצועה, החליפו את הקובץ
   * או עדכנו את השם כאן. מחרוזת ריקה משאירה את האתר בלי מוזיקה.
   * ============================================================
   */
  var BACKGROUND_MUSIC_SRC = "background_music.mp3";

  /*
   * רשימת המסכים לפי הסדר.
   * להוספת מסך: הוסיפו אובייקט עם id התואם ל-data-screen ב-HTML.
   * המסך הראשון הוא התצוגה הקיימת של החדר.
   */
  var SCREENS = [
    { id: "home" },
    { id: "opening" },
    { id: "missions" }
  ];

  var DEFAULT_MUSIC_VOLUME = 0.5;
  var MUSIC_DUCK_RATIO = 0.15;
  var FADE_MS = 700;

  var gravityVideo = document.getElementById("gravity-video");
  var openingVideo = document.getElementById("opening-video");
  var openingIdle = document.getElementById("opening-idle");
  var openingControls = document.getElementById("opening-controls");
  var playOpeningBtn = document.getElementById("play-opening");
  var pauseOpeningBtn = document.getElementById("opening-pause");
  var restartOpeningBtn = document.getElementById("opening-restart");
  var navForward = document.getElementById("nav-forward");
  var navBack = document.getElementById("nav-back");
  var musicControl = document.getElementById("music-control");
  var musicToggle = document.getElementById("music-toggle");
  var musicVolume = document.getElementById("music-volume");
  var screenLayers = document.querySelectorAll(".screen-layer");

  var currentIndex = 0;
  var music = null;
  var musicFadeTimer = null;
  var musicStarted = false;
  var userInteracted = false;
  var musicEnabled = true;
  var operatorVolume = DEFAULT_MUSIC_VOLUME;
  var musicDucked = false;

  function currentScreen() {
    return SCREENS[currentIndex];
  }

  function openingIsPlaying() {
    return currentScreen().id === "opening" &&
      openingVideo.classList.contains("is-visible") &&
      !openingVideo.paused &&
      !openingVideo.ended;
  }

  function nudgeGravity() {
    var p = gravityVideo.play();
    if (p && p.catch) p.catch(function () {});
  }

  function showScreenLayers() {
    var id = currentScreen().id;
    for (var i = 0; i < screenLayers.length; i++) {
      var layer = screenLayers[i];
      if (layer.getAttribute("data-screen") === id) {
        layer.hidden = false;
      } else {
        layer.hidden = true;
      }
    }
  }

  function updateNav() {
    navBack.disabled = currentIndex <= 0;
    navForward.disabled = currentIndex >= SCREENS.length - 1;
  }

  function goTo(index) {
    if (index < 0 || index >= SCREENS.length || index === currentIndex) return;
    var leaving = currentScreen().id;
    currentIndex = index;
    if (leaving === "opening") {
      resetOpeningVideo();
    }
    if (leaving === "missions" && window.MoonTrajectory) {
      window.MoonTrajectory.stop();
    }
    showScreenLayers();
    updateNav();
    if (currentScreen().id === "opening") {
      showOpeningIdle();
    }
    syncMusicForScreen();
  }

  function goForward() {
    goTo(currentIndex + 1);
  }

  function goBack() {
    goTo(currentIndex - 1);
  }

  function showOpeningIdle() {
    openingVideo.classList.remove("is-visible");
    openingIdle.hidden = false;
    openingControls.hidden = true;
    pauseOpeningBtn.classList.remove("is-paused");
    pauseOpeningBtn.setAttribute("aria-label", "השהיה");
    pauseOpeningBtn.setAttribute("title", "השהיה");
  }

  function showOpeningPlayback(paused) {
    openingVideo.classList.add("is-visible");
    openingIdle.hidden = true;
    openingControls.hidden = false;
    if (paused) {
      pauseOpeningBtn.classList.add("is-paused");
      pauseOpeningBtn.setAttribute("aria-label", "המשך");
      pauseOpeningBtn.setAttribute("title", "המשך");
    } else {
      pauseOpeningBtn.classList.remove("is-paused");
      pauseOpeningBtn.setAttribute("aria-label", "השהיה");
      pauseOpeningBtn.setAttribute("title", "השהיה");
    }
  }

  function resetOpeningVideo() {
    openingVideo.pause();
    try {
      openingVideo.currentTime = 0;
    } catch (err) {}
    openingVideo.classList.remove("is-visible");
    showOpeningIdle();
    restoreMusicAfterOpening();
  }

  function startOpeningVideo() {
    markInteraction();
    openingVideo.muted = false;
    openingVideo.volume = 1;
    var p = openingVideo.play();
    if (p && p.then) {
      p.then(function () {
        showOpeningPlayback(false);
        duckMusicForOpening();
      }).catch(function () {});
    } else {
      showOpeningPlayback(false);
      duckMusicForOpening();
    }
  }

  function toggleOpeningPause() {
    if (openingVideo.paused) {
      var p = openingVideo.play();
      if (p && p.catch) p.catch(function () {});
      showOpeningPlayback(false);
      duckMusicForOpening();
    } else {
      openingVideo.pause();
      showOpeningPlayback(true);
    }
  }

  function restartOpeningVideo() {
    try {
      openingVideo.currentTime = 0;
    } catch (err) {}
    startOpeningVideo();
  }

  function markInteraction() {
    userInteracted = true;
    startMusicIfNeeded();
  }

  function duckedVolume() {
    return Math.max(0, Math.min(1, operatorVolume * MUSIC_DUCK_RATIO));
  }

  function targetMusicVolume() {
    if (!musicEnabled) return 0;
    if (musicDucked || openingIsPlaying()) return duckedVolume();
    return operatorVolume;
  }

  function updateMusicUi() {
    musicVolume.value = String(Math.round(operatorVolume * 100));
    if (musicEnabled) {
      musicControl.classList.remove("is-off");
      musicToggle.setAttribute("aria-pressed", "true");
      musicToggle.setAttribute("aria-label", "כיבוי מוזיקת הרקע");
      musicToggle.setAttribute("title", "כיבוי מוזיקת הרקע");
    } else {
      musicControl.classList.add("is-off");
      musicToggle.setAttribute("aria-pressed", "false");
      musicToggle.setAttribute("aria-label", "הפעלת מוזיקת הרקע");
      musicToggle.setAttribute("title", "הפעלת מוזיקת הרקע");
    }
  }

  function setupMusic() {
    updateMusicUi();
    if (!BACKGROUND_MUSIC_SRC) {
      musicControl.hidden = true;
      return;
    }
    music = new Audio();
    music.src = BACKGROUND_MUSIC_SRC;
    music.loop = true;
    music.preload = "auto";
    music.volume = operatorVolume;
    music.addEventListener("error", function () {
      music = null;
    });
    var attempt = music.play();
    if (attempt && attempt.then) {
      attempt.then(function () {
        musicStarted = true;
        applyMusicState(false);
      }).catch(function () {
        musicStarted = false;
      });
    }
  }

  function startMusicIfNeeded() {
    if (!music || !musicEnabled) return;
    if (musicStarted && !music.paused) return;
    var attempt = music.play();
    if (attempt && attempt.then) {
      attempt.then(function () {
        musicStarted = true;
        applyMusicState(false);
      }).catch(function () {});
    }
  }

  function fadeMusicTo(target, done) {
    if (!music) {
      if (done) done();
      return;
    }
    if (musicFadeTimer) {
      clearInterval(musicFadeTimer);
      musicFadeTimer = null;
    }
    var start = music.volume;
    var delta = target - start;
    if (Math.abs(delta) < 0.01) {
      music.volume = target;
      if (done) done();
      return;
    }
    var startedAt = Date.now();
    musicFadeTimer = setInterval(function () {
      var t = Math.min(1, (Date.now() - startedAt) / FADE_MS);
      music.volume = Math.max(0, Math.min(1, start + delta * t));
      if (t >= 1) {
        clearInterval(musicFadeTimer);
        musicFadeTimer = null;
        music.volume = target;
        if (done) done();
      }
    }, 40);
  }

  function applyMusicState(fade) {
    if (!music) return;
    if (!musicEnabled) {
      musicDucked = openingIsPlaying();
      var finishOff = function () {
        if (music && !musicEnabled) music.pause();
      };
      if (fade) fadeMusicTo(0, finishOff);
      else {
        if (musicFadeTimer) {
          clearInterval(musicFadeTimer);
          musicFadeTimer = null;
        }
        music.volume = 0;
        finishOff();
      }
      return;
    }
    musicDucked = openingIsPlaying();
    if (music.paused && (musicStarted || userInteracted)) {
      var attempt = music.play();
      if (attempt && attempt.then) {
        attempt.then(function () {
          musicStarted = true;
        }).catch(function () {});
      }
    }
    var target = targetMusicVolume();
    if (fade) fadeMusicTo(target);
    else {
      if (musicFadeTimer) {
        clearInterval(musicFadeTimer);
        musicFadeTimer = null;
      }
      music.volume = target;
    }
  }

  function duckMusicForOpening() {
    musicDucked = true;
    if (!musicEnabled) return;
    applyMusicState(true);
  }

  function restoreMusicAfterOpening() {
    musicDucked = false;
    if (!musicEnabled) {
      applyMusicState(false);
      return;
    }
    applyMusicState(true);
  }

  function syncMusicForScreen() {
    if (openingIsPlaying()) duckMusicForOpening();
    else restoreMusicAfterOpening();
  }

  function setMusicEnabled(on) {
    musicEnabled = !!on;
    updateMusicUi();
    if (musicEnabled) {
      markInteraction();
      applyMusicState(true);
    } else {
      applyMusicState(true);
    }
  }

  function setOperatorVolume(percent) {
    var next = Math.max(0, Math.min(100, Number(percent) || 0)) / 100;
    operatorVolume = next;
    updateMusicUi();
    if (!music || !musicEnabled) return;
    applyMusicState(false);
  }

  function isMusicControlEvent(event) {
    var target = event.target;
    if (!target) return false;
    if (target === musicVolume || target === musicToggle) return true;
    return !!(target.closest && target.closest("#music-control"));
  }

  gravityVideo.addEventListener("loadeddata", nudgeGravity);
  document.addEventListener("click", nudgeGravity);
  nudgeGravity();

  playOpeningBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    startOpeningVideo();
  });

  pauseOpeningBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    toggleOpeningPause();
  });

  restartOpeningBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    restartOpeningVideo();
  });

  openingVideo.addEventListener("ended", function () {
    resetOpeningVideo();
  });

  openingVideo.addEventListener("click", function () {
    if (!openingVideo.classList.contains("is-visible")) return;
    toggleOpeningPause();
  });

  navForward.addEventListener("click", function (event) {
    event.stopPropagation();
    markInteraction();
    goForward();
  });

  navBack.addEventListener("click", function (event) {
    event.stopPropagation();
    markInteraction();
    goBack();
  });

  musicToggle.addEventListener("click", function (event) {
    event.stopPropagation();
    setMusicEnabled(!musicEnabled);
  });

  musicVolume.addEventListener("input", function (event) {
    event.stopPropagation();
    markInteraction();
    setOperatorVolume(musicVolume.value);
  });

  musicVolume.addEventListener("keydown", function (event) {
    event.stopPropagation();
  });

  musicControl.addEventListener("keydown", function (event) {
    event.stopPropagation();
  });

  musicControl.addEventListener("pointerdown", function (event) {
    event.stopPropagation();
    markInteraction();
  });

  document.addEventListener("keydown", function (event) {
    if (isMusicControlEvent(event)) return;
    var key = event.key;
    if (key === "ArrowLeft" || key === "PageDown") {
      event.preventDefault();
      markInteraction();
      goForward();
    } else if (key === "ArrowRight" || key === "PageUp") {
      event.preventDefault();
      markInteraction();
      goBack();
    }
  });

  document.addEventListener("pointerdown", markInteraction);
  document.addEventListener("keydown", markInteraction);

  if (window.MoonTrajectory) window.MoonTrajectory.bind();

  showScreenLayers();
  updateNav();
  setupMusic();
})();
