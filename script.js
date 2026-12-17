(() => {
  "use strict";

  const GAME_CONFIG = Object.freeze({
    backgroundColor: "#0c1112",
    gridColor: "rgba(181, 167, 127, 0.09)",
    gridSize: 54,
    maxPixelRatio: 2,
  });

  const LEVELS = [
    {
      name: "DAWNFALL REACH",
      subtitle: "THE FIRST ALIGNMENT",
      description: "Bring the dormant heliostat field online and establish a clean beam to the receiver tower.",
    },
    {
      name: "BLACKGLASS BASIN",
      subtitle: "THE MIRROR MAZE",
      description: "Navigate a fractured mirror field and find a stable path through the basin.",
    },
    {
      name: "THE CRUCIBLE",
      subtitle: "THE FINAL TRANSFER",
      description: "Coordinate the full array and deliver a steady transfer to the Crucible.",
    },
  ];

  const VIEW_DETAILS = {
    play: { counter: "MENU // 01", footer: "MAIN MENU", announcement: "Main menu" },
    briefing: { counter: "BRIEFING // 02", footer: "MISSION BRIEFING", announcement: "Mission briefing" },
    levels: { counter: "ROUTES // 03", footer: "LEVEL SELECTION", announcement: "Level selection" },
    settings: { counter: "SYSTEMS // 04", footer: "SETTINGS", announcement: "Settings" },
    instructions: { counter: "FIELD MANUAL // 05", footer: "INSTRUCTIONS", announcement: "Instructions" },
  };

  class Game {
    constructor(canvas, config, shell) {
      this.canvas = canvas;
      this.context = canvas.getContext("2d");
      this.config = config;
      this.shell = shell;
      this.width = 0;
      this.height = 0;
      this.pixelRatio = 1;
      this.frameId = null;
      this.motionEnabled = true;
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.onVisibilityChange = () => {
        if (document.hidden) {
          cancelAnimationFrame(this.frameId);
          this.frameId = null;
        } else if (this.frameId === null) {
          this.frameId = requestAnimationFrame((time) => this.render(time));
        }
      };
    }

    start() {
      this.resizeObserver.observe(this.shell);
      document.addEventListener("visibilitychange", this.onVisibilityChange);
      this.resize();
      this.frameId = requestAnimationFrame((time) => this.render(time));
    }

    setMotionEnabled(enabled) {
      this.motionEnabled = enabled;
    }

    resize() {
      const bounds = this.shell.getBoundingClientRect();
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.config.maxPixelRatio);

      this.width = bounds.width;
      this.height = bounds.height;
      this.canvas.width = Math.round(this.width * this.pixelRatio);
      this.canvas.height = Math.round(this.height * this.pixelRatio);
      this.context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    }

    render(timestamp = 0) {
      const { context, width, height, config } = this;
      const time = this.motionEnabled ? timestamp / 1000 : 0;
      context.fillStyle = config.backgroundColor;
      context.fillRect(0, 0, width, height);

      const sunX = width * 0.76;
      const sunY = height * 0.36;
      const sunRadius = Math.min(width, height) * 0.19;
      const glow = context.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunRadius * 2.3);
      glow.addColorStop(0, "rgba(198, 155, 79, 0.17)");
      glow.addColorStop(0.42, "rgba(151, 119, 62, 0.07)");
      glow.addColorStop(1, "rgba(12, 17, 18, 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);

      this.drawGrid();
      this.drawSun(sunX, sunY, sunRadius, time);
      this.drawHeliostatField(sunX, sunY, sunRadius, time);
      this.drawIndustrialHorizon(time);

      this.frameId = requestAnimationFrame((nextTime) => this.render(nextTime));
    }

    drawGrid() {
      const { context, width, height, config } = this;
      context.beginPath();
      context.strokeStyle = config.gridColor;
      context.lineWidth = 0.7;
      for (let x = config.gridSize; x < width; x += config.gridSize) {
        context.moveTo(x, 0);
        context.lineTo(x, height);
      }
      for (let y = config.gridSize; y < height; y += config.gridSize) {
        context.moveTo(0, y);
        context.lineTo(width, y);
      }
      context.stroke();

      const horizon = height * 0.7;
      context.beginPath();
      context.strokeStyle = "rgba(181, 167, 127, 0.1)";
      context.moveTo(0, horizon);
      context.lineTo(width, horizon);
      for (let x = -width; x <= width * 2; x += 95) {
        context.moveTo(width * 0.7, horizon);
        context.lineTo(x, height);
      }
      context.stroke();
    }

    drawSun(x, y, radius, time) {
      const { context } = this;
      const pulse = this.motionEnabled ? Math.sin(time * 0.65) * 2 : 0;

      context.save();
      context.translate(x, y);
      context.rotate(-0.2);
      context.strokeStyle = "rgba(215, 168, 90, 0.12)";
      context.lineWidth = 1;
      context.beginPath();
      context.ellipse(0, 0, radius * 1.8, radius * 0.66, 0, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.ellipse(0, 0, radius * 1.5, radius * 0.49, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      const disc = context.createRadialGradient(x, y, radius * 0.08, x, y, radius + pulse);
      disc.addColorStop(0, "rgba(241, 201, 123, 0.26)");
      disc.addColorStop(0.66, "rgba(215, 168, 90, 0.08)");
      disc.addColorStop(1, "rgba(215, 168, 90, 0)");
      context.fillStyle = disc;
      context.beginPath();
      context.arc(x, y, radius + pulse, 0, Math.PI * 2);
      context.fill();

      context.strokeStyle = "rgba(223, 185, 112, 0.45)";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(x, y, radius * 0.48, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.arc(x, y, radius * 0.34, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "rgba(240, 197, 116, 0.62)";
      context.beginPath();
      context.arc(x, y, 2, 0, Math.PI * 2);
      context.fill();

      const scanY = y + Math.sin(time * 0.45) * radius * 0.28;
      context.strokeStyle = "rgba(235, 192, 112, 0.22)";
      context.beginPath();
      context.moveTo(x - radius * 0.34, scanY);
      context.lineTo(x + radius * 0.34, scanY);
      context.stroke();
    }

    drawHeliostatField(sunX, sunY, radius, time) {
      const { context, width, height } = this;
      const fieldX = width * 0.77;
      const fieldY = height * 0.64;
      const arrayRadius = Math.min(width, height) * 0.16;
      const beamPulse = this.motionEnabled ? 0.13 + (Math.sin(time * 1.1) + 1) * 0.06 : 0.16;

      context.save();
      context.setLineDash([4, 8]);
      context.strokeStyle = `rgba(218, 172, 92, ${beamPulse})`;
      context.beginPath();
      context.moveTo(sunX, sunY + radius * 0.48);
      context.lineTo(fieldX, fieldY);
      context.lineTo(width * 0.91, height * 0.81);
      context.stroke();
      context.restore();

      context.strokeStyle = "rgba(213, 171, 100, 0.26)";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(fieldX, fieldY, arrayRadius, 0, Math.PI * 2);
      context.stroke();

      for (let index = 0; index < 8; index += 1) {
        const angle = (Math.PI * 2 * index) / 8 + Math.PI / 8;
        const mirrorX = fieldX + Math.cos(angle) * arrayRadius;
        const mirrorY = fieldY + Math.sin(angle) * arrayRadius * 0.55;

        context.save();
        context.translate(mirrorX, mirrorY);
        context.rotate(angle * 0.32 - 0.18);
        context.fillStyle = "rgba(26, 34, 31, 0.76)";
        context.strokeStyle = index % 2 === 0 ? "rgba(221, 177, 97, 0.46)" : "rgba(163, 169, 148, 0.24)";
        context.lineWidth = 1;
        context.fillRect(-12, -5, 24, 10);
        context.strokeRect(-12, -5, 24, 10);
        context.beginPath();
        context.moveTo(0, 5);
        context.lineTo(0, 14);
        context.stroke();
        context.restore();

        context.strokeStyle = "rgba(196, 159, 91, 0.13)";
        context.beginPath();
        context.moveTo(mirrorX, mirrorY);
        context.lineTo(fieldX, fieldY);
        context.stroke();
      }

      context.fillStyle = "#d5a856";
      context.beginPath();
      context.arc(fieldX, fieldY, 2.4, 0, Math.PI * 2);
      context.fill();
    }

    drawIndustrialHorizon(time) {
      const { context, width, height } = this;
      const ground = height * 0.82;
      const pulse = this.motionEnabled ? 0.45 + (Math.sin(time * 1.8) + 1) * 0.18 : 0.5;

      context.fillStyle = "rgba(8, 13, 14, 0.88)";
      context.beginPath();
      context.moveTo(0, height);
      context.lineTo(0, ground + height * 0.06);
      context.lineTo(width * 0.12, ground + height * 0.035);
      context.lineTo(width * 0.19, ground + height * 0.044);
      context.lineTo(width * 0.25, ground - height * 0.005);
      context.lineTo(width * 0.33, ground + height * 0.02);
      context.lineTo(width * 0.43, ground - height * 0.018);
      context.lineTo(width * 0.52, ground + height * 0.025);
      context.lineTo(width * 0.63, ground - height * 0.015);
      context.lineTo(width * 0.72, ground + height * 0.015);
      context.lineTo(width * 0.81, ground - height * 0.02);
      context.lineTo(width * 0.91, ground + height * 0.01);
      context.lineTo(width, ground - height * 0.01);
      context.lineTo(width, height);
      context.closePath();
      context.fill();

      const towerX = width * 0.91;
      const towerTop = height * 0.61;
      context.strokeStyle = "rgba(190, 166, 115, 0.36)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(towerX - 18, height);
      context.lineTo(towerX, towerTop);
      context.lineTo(towerX + 18, height);
      context.moveTo(towerX - 12, height * 0.85);
      context.lineTo(towerX + 12, height * 0.85);
      context.moveTo(towerX - 9, height * 0.76);
      context.lineTo(towerX + 9, height * 0.76);
      context.moveTo(towerX - 5, height * 0.68);
      context.lineTo(towerX + 5, height * 0.68);
      context.stroke();

      context.fillStyle = `rgba(239, 191, 105, ${pulse})`;
      context.fillRect(towerX - 2, towerTop - 2, 4, 4);
      context.fillStyle = "rgba(214, 172, 98, 0.24)";
      context.fillRect(width * 0.27, ground - 20, 2, 20);
      context.fillRect(width * 0.275, ground - 20, 15, 2);
      context.fillRect(width * 0.64, ground - 30, 2, 30);
      context.fillRect(width * 0.645, ground - 30, 18, 2);
    }
  }

  function initializeGame() {
    const shell = document.querySelector(".game-shell");
    const canvas = document.querySelector("#game-canvas");
    if (!(shell instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Could not find the game shell or canvas.");
    }

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser could not initialize a 2D canvas context.");
    }

    const game = new Game(canvas, GAME_CONFIG, shell);
    game.start();

    const views = Array.from(document.querySelectorAll(".view[id$='-view']"));
    const navButtons = Array.from(document.querySelectorAll(".nav-button[data-view]"));
    const pageCounter = document.querySelector("#page-counter");
    const footerView = document.querySelector("#footer-view");
    const announcer = document.querySelector("#view-announcer");
    const screenContainer = document.querySelector("#screen-container");
    const reducedMotion = document.querySelector("#reduced-motion");
    const accentLevel = document.querySelector("#accent-level");
    const selectedLevelName = document.querySelector("#selected-level-name");
    const selectedLevelSubtitle = document.querySelector("#selected-level-subtitle");
    const levelSelectionName = document.querySelector("#level-selection-name");
    const briefingSector = document.querySelector("#briefing-sector");
    const briefingLevel = document.querySelector("#briefing-level");
    const briefingDescription = document.querySelector("#briefing-description");
    const deploymentNote = document.querySelector("#deployment-note");
    const localTime = document.querySelector("#local-time");
    let activeLevelIndex = 0;
    let activeViewName = "play";

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    function setMotionPreference(enabled) {
      reducedMotion.checked = enabled;
      shell.classList.toggle("motion-reduced", enabled);
      game.setMotionEnabled(!enabled);
    }

    function updateLevel(levelIndex) {
      activeLevelIndex = levelIndex;
      const level = LEVELS[levelIndex];

      document.querySelectorAll(".level-card").forEach((card) => {
        const isSelected = Number(card.dataset.level) === levelIndex;
        card.classList.toggle("is-selected", isSelected);
        card.setAttribute("aria-pressed", String(isSelected));
      });

      selectedLevelName.textContent = level.name;
      selectedLevelSubtitle.innerHTML = `SECTOR ${String(levelIndex + 1).padStart(2, "0")} <i>/</i> ${level.subtitle}`;
      levelSelectionName.textContent = level.name;
      briefingSector.textContent = String(levelIndex + 1).padStart(2, "0");
      briefingLevel.textContent = level.name;
      briefingDescription.textContent = level.description;
      deploymentNote.hidden = true;
    }

    function changeView(viewName, moveFocus) {
      const viewDetails = VIEW_DETAILS[viewName];
      const activeView = document.querySelector(`#${viewName}-view`);
      if (!viewDetails || !activeView) {
        throw new Error(`Unknown menu view: ${viewName}`);
      }

      activeViewName = viewName;
      views.forEach((view) => {
        const isActive = view === activeView;
        view.classList.toggle("is-active", isActive);
        view.setAttribute("aria-hidden", String(!isActive));
        view.inert = !isActive;
      });

      const selectedNavigationView = viewName === "briefing" ? "play" : viewName;
      navButtons.forEach((button) => {
        const isActive = button.dataset.view === selectedNavigationView;
        button.classList.toggle("is-active", isActive);
        if (isActive) {
          button.setAttribute("aria-current", "page");
        } else {
          button.removeAttribute("aria-current");
        }
      });

      pageCounter.textContent = viewDetails.counter;
      footerView.textContent = viewDetails.footer;
      announcer.textContent = viewDetails.announcement;

      if (moveFocus) {
        const heading = activeView.querySelector("h1, h2");
        if (heading) {
          heading.setAttribute("tabindex", "-1");
          heading.focus({ preventScroll: true });
        } else {
          screenContainer.focus({ preventScroll: true });
        }
      }
    }

    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      const viewButton = target.closest("[data-view]");
      if (viewButton instanceof HTMLButtonElement) {
        changeView(viewButton.dataset.view, true);
        return;
      }

      const homeButton = target.closest("[data-action='home']");
      if (homeButton) {
        event.preventDefault();
        changeView("play", true);
        return;
      }

      const levelButton = target.closest(".level-card");
      if (levelButton instanceof HTMLButtonElement) {
        updateLevel(Number(levelButton.dataset.level));
        announcer.textContent = `${LEVELS[activeLevelIndex].name} selected`;
        return;
      }

      const deploymentButton = target.closest("[data-action='deployment']");
      if (deploymentButton instanceof HTMLButtonElement) {
        deploymentNote.hidden = false;
        announcer.textContent = "Deployment queued. Field simulation initialization is next.";
      }
    });

    reducedMotion.addEventListener("change", () => {
      setMotionPreference(reducedMotion.checked);
    });

    accentLevel.addEventListener("input", () => {
      const intensity = Number(accentLevel.value) / 100;
      shell.style.setProperty("--accent-strength", String(intensity));
      accentLevel.nextElementSibling.value = `${accentLevel.value}%`;
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && activeViewName !== "play") {
        changeView("play", true);
      }
    });

    function updateLocalTime() {
      localTime.textContent = new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    }

    updateLevel(activeLevelIndex);
    setMotionPreference(motionPreference.matches);
    updateLocalTime();
    window.setInterval(updateLocalTime, 1000);
  }

  initializeGame();
})();