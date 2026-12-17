(() => {
  "use strict";

  const GAME_CONFIG = Object.freeze({
    backgroundColor: "#101416",
    gridColor: "rgba(187, 153, 94, 0.08)",
    gridSize: 48,
    maxPixelRatio: 2,
  });

  class Game {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.context = canvas.getContext("2d");
      this.config = config;
      this.width = 0;
      this.height = 0;
      this.frameId = null;
      this.resizeObserver = new ResizeObserver(() => this.resize());
    }

    start() {
      this.resizeObserver.observe(this.canvas);
      this.resize();
      this.frameId = requestAnimationFrame(() => this.render());
    }

    resize() {
      const bounds = this.canvas.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, this.config.maxPixelRatio);

      this.width = bounds.width;
      this.height = bounds.height;
      this.canvas.width = Math.round(this.width * pixelRatio);
      this.canvas.height = Math.round(this.height * pixelRatio);
      this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    render() {
      const { context, width, height, config } = this;
      context.fillStyle = config.backgroundColor;
      context.fillRect(0, 0, width, height);

      context.beginPath();
      context.strokeStyle = config.gridColor;
      context.lineWidth = 1;
      for (let x = config.gridSize; x < width; x += config.gridSize) {
        context.moveTo(x, 0);
        context.lineTo(x, height);
      }
      for (let y = config.gridSize; y < height; y += config.gridSize) {
        context.moveTo(0, y);
        context.lineTo(width, y);
      }
      context.stroke();

      this.frameId = requestAnimationFrame(() => this.render());
    }
  }

  function initializeGame() {
    const canvas = document.querySelector("#game-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Could not find the game canvas.");
    }

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser could not initialize a 2D canvas context.");
    }

    new Game(canvas, GAME_CONFIG).start();
  }

  initializeGame();
})();