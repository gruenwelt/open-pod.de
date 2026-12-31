(function () {
  "use strict";

  /* ---------- Appearance (System / Light / Dark) ---------- */
  var root = document.documentElement;
  var THEME_KEY = "openpod-theme";
  var themeRadios = Array.prototype.slice.call(
    document.querySelectorAll('input[name="theme"]')
  );

  function applyTheme(theme) {
    if (theme === "light" || theme === "dark") {
      root.setAttribute("data-theme", theme);
    } else {
      root.removeAttribute("data-theme");
      theme = "system";
    }
    themeRadios.forEach(function (radio) {
      radio.checked = radio.value === theme;
    });
  }

  var savedTheme = "system";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "system";
  } catch (err) {
    /* storage unavailable — stay on system */
  }
  applyTheme(savedTheme);

  themeRadios.forEach(function (radio) {
    radio.addEventListener("change", function () {
      if (!radio.checked) return;
      try {
        localStorage.setItem(THEME_KEY, radio.value);
      } catch (err) {
        /* ignore */
      }
      applyTheme(radio.value);
    });
  });

  /* ---------- Highlights rail ---------- */
  var rail = document.querySelector("[data-rail]");
  if (!rail) return;

  var cards = Array.prototype.slice.call(
    rail.querySelectorAll(".highlight-card")
  );
  var controls = document.querySelector("[data-rail-controls]");
  var dots = Array.prototype.slice.call(
    document.querySelectorAll(".rail-dots button")
  );
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (!cards.length) return;

  rail.setAttribute("data-enhanced", "");

  var current = 0;
  var hold = false;
  var autoTimer = null;
  var scrollIdle = null;
  var tick = 0;

  function setCurrent(index) {
    if (index === current && cards[index].classList.contains("is-current")) {
      return;
    }
    current = index;
    cards.forEach(function (card, i) {
      card.classList.toggle("is-current", i === index);
    });
    dots.forEach(function (dot, i) {
      if (i === index) {
        dot.setAttribute("aria-current", "true");
      } else {
        dot.removeAttribute("aria-current");
      }
    });
  }

  function updateCurrent() {
    var railRect = rail.getBoundingClientRect();
    var mid = railRect.left + railRect.width / 2;
    var best = current;
    var bestDistance = Infinity;
    cards.forEach(function (card, i) {
      var rect = card.getBoundingClientRect();
      var distance = Math.abs((rect.left + rect.right) / 2 - mid);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    });
    setCurrent(best);
  }

  function scrollToCard(index) {
    var card = cards[index];
    var railRect = rail.getBoundingClientRect();
    var cardRect = card.getBoundingClientRect();
    var target =
      rail.scrollLeft +
      (cardRect.left - railRect.left) -
      (rail.clientWidth - card.offsetWidth) / 2;
    rail.scrollTo({
      left: target,
      behavior: reducedMotion.matches ? "auto" : "smooth"
    });
  }

  function schedule() {
    clearTimeout(autoTimer);
    if (!controls) return;

    if (reducedMotion.matches || hold || cards.length < 2) {
      controls.setAttribute("data-hold", "true");
      return;
    }
    controls.setAttribute("data-hold", "false");
    var myTick = ++tick;
    autoTimer = setTimeout(function () {
      if (myTick !== tick || hold || document.hidden) return;
      goTo(current + 1);
    }, 5600);
  }

  function goTo(index) {
    var next = (index + cards.length) % cards.length;
    setCurrent(next);
    scrollToCard(next);
    schedule();
  }

  function setHold(value) {
    if (hold === value) return;
    hold = value;
    if (controls) controls.setAttribute("data-hold", value ? "true" : "false");
    schedule();
  }

  if (controls) {
    controls.setAttribute("data-auto", "on");
    controls.hidden = cards.length < 2;
  }

  dots.forEach(function (dot, i) {
    dot.addEventListener("click", function () {
      goTo(i);
    });
  });

  rail.addEventListener(
    "scroll",
    function () {
      window.requestAnimationFrame(updateCurrent);
      clearTimeout(scrollIdle);
      scrollIdle = setTimeout(function () {
        updateCurrent();
        schedule();
      }, 140);
    },
    { passive: true }
  );

  rail.addEventListener("keydown", function (event) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(current + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(current - 1);
    }
  });

  rail.addEventListener("pointerenter", function () {
    setHold(true);
  });
  rail.addEventListener("pointerleave", function () {
    setHold(false);
  });
  rail.addEventListener("pointerdown", function () {
    setHold(true);
  });
  window.addEventListener("pointerup", function () {
    if (hold) setHold(false);
  });
  rail.addEventListener("focusin", function () {
    setHold(true);
  });
  rail.addEventListener("focusout", function () {
    setHold(false);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      clearTimeout(autoTimer);
    } else {
      schedule();
    }
  });

  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", schedule);
  }

  setCurrent(0);
  schedule();
})();
