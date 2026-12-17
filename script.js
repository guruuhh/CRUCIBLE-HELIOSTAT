(() => {
  "use strict";

  const GAME_CONFIG = Object.freeze({
    backgroundColor: "#0c1112",
    gridColor: "rgba(181, 167, 127, 0.09)",
    gridSize: 54,
    maxPixelRatio: 2,
    fixedStep: 1 / 60,
    maxFrameDelta: 0.1,
    maxSubSteps: 6,
    collisionCellSize: 96,
    ambientEmberCount: 28,
  });

  const GRAVITY_DIRECTIONS = [
    { name: "DOWN", x: 0, y: 1 },
    { name: "LEFT", x: -1, y: 0 },
    { name: "UP", x: 0, y: -1 },
    { name: "RIGHT", x: 1, y: 0 },
  ];

  const LEVELS = [
    {
      name: "DAWNFALL REACH",
      subtitle: "THE FIRST ALIGNMENT",
      description: "Bring the dormant heliostat field online and establish a clean beam to the receiver tower.",
      objective: "HOLD THE RECEIVER + COLLECTOR 01",
      initialEnergy: 100,
      timeLimit: 180,
      targetHold: 3,
      requiredTargets: [0],
      requiredCollectors: ["collector-01"],
      collectorHold: 2,
    },
    {
      name: "CRUCIBLE OVERLOAD",
      subtitle: "DUAL COLLECTOR TRANSFER",
      description: "Split the light across the moving collector fleet while managing gravity and cooling-crust hazards.",
      objective: "STABILIZE COLLECTORS 01 + 02",
      initialEnergy: 72,
      timeLimit: 150,
      targetHold: 4,
      requiredTargets: [0, 1],
      requiredCollectors: ["collector-01", "collector-02"],
      collectorHold: 3,
    },
  ];

  const VIEW_DETAILS = {
    play: { counter: "MENU // 01", footer: "MAIN MENU", announcement: "Main menu" },
    briefing: { counter: "BRIEFING // 02", footer: "MISSION BRIEFING", announcement: "Mission briefing" },
    levels: { counter: "ROUTES // 03", footer: "LEVEL SELECTION", announcement: "Level selection" },
    settings: { counter: "SYSTEMS // 04", footer: "SETTINGS", announcement: "Settings" },
    instructions: { counter: "FIELD MANUAL // 05", footer: "INSTRUCTIONS", announcement: "Instructions" },
    foundry: { counter: "ENVIRONMENT // 06", footer: "THE FOUNDRY", announcement: "Foundry environment active" },
  };

  class Entity {
    constructor({
      id,
      x = 0,
      y = 0,
      width = 0,
      height = 0,
      velocityX = 0,
      velocityY = 0,
      lifetime = Infinity,
      kind = "generic",
      collidable = false,
      collisionLayer = 1,
      collisionMask = 0,
      data = {},
      update = null,
      onCollision = null,
    }) {
      if (!id) {
        throw new Error("Entities require a unique id.");
      }

      this.id = id;
      this.x = x;
      this.y = y;
      this.previousX = x;
      this.previousY = y;
      this.width = width;
      this.height = height;
      this.velocityX = velocityX;
      this.velocityY = velocityY;
      this.lifetime = lifetime;
      this.age = 0;
      this.kind = kind;
      this.collidable = collidable;
      this.collisionLayer = collisionLayer;
      this.collisionMask = collisionMask;
      this.data = data;
      this.updateHandler = update;
      this.onCollision = onCollision;
      this.active = true;
    }

    update(deltaTime) {
      if (!this.active) {
        return;
      }

      this.previousX = this.x;
      this.previousY = this.y;
      this.age += deltaTime;
      if (this.age >= this.lifetime) {
        this.active = false;
        return;
      }

      this.x += this.velocityX * deltaTime;
      this.y += this.velocityY * deltaTime;
      if (this.updateHandler) {
        this.updateHandler(deltaTime, this);
      }
    }
  }

  class EntityManager {
    constructor() {
      this.entities = new Map();
    }

    add(entity) {
      if (!(entity instanceof Entity)) {
        throw new Error("EntityManager can only manage Entity instances.");
      }
      if (this.entities.has(entity.id)) {
        throw new Error(`Entity id already exists: ${entity.id}`);
      }

      this.entities.set(entity.id, entity);
      return entity;
    }

    get(id) {
      return this.entities.get(id) || null;
    }

    getAll() {
      return Array.from(this.entities.values());
    }

    countByKind(kind) {
      let count = 0;
      for (const entity of this.entities.values()) {
        if (entity.active && entity.kind === kind) {
          count += 1;
        }
      }
      return count;
    }

    update(deltaTime) {
      for (const entity of this.entities.values()) {
        entity.update(deltaTime);
      }
      this.removeInactive();
    }

    removeInactive() {
      for (const [id, entity] of this.entities) {
        if (!entity.active) {
          this.entities.delete(id);
        }
      }
    }
  }

  class CollisionSystem {
    constructor(cellSize) {
      this.cellSize = cellSize;
      this.lastCollisions = [];
    }

    detect(entities) {
      const cells = new Map();
      const pairs = new Set();
      const collisions = [];

      for (const entity of entities) {
        if (!entity.active || !entity.collidable || entity.width <= 0 || entity.height <= 0) {
          continue;
        }

        const minCellX = Math.floor(entity.x / this.cellSize);
        const maxCellX = Math.floor((entity.x + entity.width) / this.cellSize);
        const minCellY = Math.floor(entity.y / this.cellSize);
        const maxCellY = Math.floor((entity.y + entity.height) / this.cellSize);

        for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
          for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
            const key = `${cellX}:${cellY}`;
            const bucket = cells.get(key) || [];

            for (const other of bucket) {
              if (!other.active || !this.canCollide(entity, other)) {
                continue;
              }

              const pairKey = entity.id < other.id
                ? `${entity.id}|${other.id}`
                : `${other.id}|${entity.id}`;
              if (pairs.has(pairKey) || !this.overlaps(entity, other)) {
                continue;
              }

              pairs.add(pairKey);
              const collision = { first: entity, second: other };
              collisions.push(collision);
              if (entity.onCollision) {
                entity.onCollision(other, collision);
              }
              if (other.active && other.onCollision) {
                other.onCollision(entity, collision);
              }
            }

            bucket.push(entity);
            cells.set(key, bucket);
          }
        }
      }

      this.lastCollisions = collisions;
      return collisions;
    }

    canCollide(first, second) {
      return (first.collisionMask & second.collisionLayer) !== 0
        && (second.collisionMask & first.collisionLayer) !== 0;
    }

    overlaps(first, second) {
      return first.x < second.x + second.width
        && first.x + first.width > second.x
        && first.y < second.y + second.height
        && first.y + first.height > second.y;
    }
  }

  class AnimationSystem {
    constructor() {
      this.animations = new Map();
      this.nextId = 0;
      this.enabled = true;
    }

    add({ target, property, from, to, duration, loop = true, yoyo = false }) {
      if (!target || !property || duration <= 0) {
        throw new Error("Animations require a target, property, and positive duration.");
      }

      const id = this.nextId;
      this.nextId += 1;
      this.animations.set(id, {
        target,
        property,
        from,
        to,
        duration,
        elapsed: 0,
        loop,
        yoyo,
      });
      target[property] = from;
      return id;
    }

    cancel(id) {
      return this.animations.delete(id);
    }

    update(deltaTime) {
      if (!this.enabled) {
        return;
      }

      for (const [id, animation] of this.animations) {
        animation.elapsed += deltaTime;
        while (animation.elapsed >= animation.duration) {
          animation.elapsed -= animation.duration;
          if (animation.yoyo) {
            [animation.from, animation.to] = [animation.to, animation.from];
          } else if (!animation.loop) {
            animation.target[animation.property] = animation.to;
            this.animations.delete(id);
            break;
          }
        }

        if (!this.animations.has(id)) {
          continue;
        }

        const progress = animation.elapsed / animation.duration;
        const easedProgress = progress * progress * (3 - 2 * progress);
        animation.target[animation.property] = animation.from + (animation.to - animation.from) * easedProgress;
      }
    }
  }

  class HeliostatSystem {
    constructor(animationSystem) {
      this.animationSystem = animationSystem;
      this.width = 0;
      this.height = 0;
      this.selectedIndex = 0;
      this.animationIds = new Map();
      this.obstacles = [];
      this.levelIndex = 0;
      this.mirrors = [
        { id: "01", x: 0.68, y: 0.61, angle: -0.3 },
        { id: "02", x: 0.55, y: 0.61, angle: 0.12 },
        { id: "03", x: 0.88, y: 0.61, angle: 0.52 },
      ];
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
      this.obstacles = this.createObstacles();
    }

    createObstacles() {
      const feedThickness = Math.max(7, this.width * 0.014) + 8;
      const dropThickness = Math.max(5, this.width * 0.009) + 8;
      const transferThickness = Math.max(6, this.width * 0.011) + 8;
      return [
        {
          name: "FEED PIPE",
          x: this.width * 0.05,
          y: this.height * 0.55 - feedThickness * 0.5,
          width: this.width * 0.12,
          height: feedThickness,
        },
        {
          name: "FEED PIPE",
          x: this.width * 0.17 - feedThickness * 0.5,
          y: this.height * 0.44,
          width: feedThickness,
          height: this.height * 0.11,
        },
        {
          name: "SUSPENSION PIPE",
          x: this.width * 0.51 - dropThickness * 0.5,
          y: this.height * 0.27,
          width: dropThickness,
          height: this.height * 0.15,
        },
        {
          name: "GEAR TRAIN",
          x: this.width * 0.29,
          y: this.height * 0.45,
          width: this.width * 0.1,
          height: this.height * 0.2,
        },
        {
          name: "TRANSFER PIPE",
          x: this.width * 0.9 - transferThickness * 0.5,
          y: this.height * 0.47,
          width: transferThickness,
          height: this.height * 0.13,
        },
        {
          name: "TRANSFER PIPE",
          x: this.width * 0.78,
          y: this.height * 0.6 - transferThickness * 0.5,
          width: this.width * 0.12 + transferThickness * 0.5,
          height: transferThickness,
        },
      ];
    }

    getMirrors() {
      return this.mirrors;
    }

    getSelectedMirror() {
      return this.mirrors[this.selectedIndex];
    }

    resetMirrors() {
      const initialAngles = [-0.3, 0.12, 0.52];
      this.mirrors.forEach((mirror, index) => {
        const animationId = this.animationIds.get(mirror.id);
        if (animationId !== undefined) {
          this.animationSystem.cancel(animationId);
          this.animationIds.delete(mirror.id);
        }
        mirror.angle = initialAngles[index];
      });
      this.selectedIndex = 0;
    }

    getSun() {
      return { x: this.width * 0.12, y: this.height * 0.13 };
    }

    getReceiver() {
      return {
        x: this.width * 0.69,
        y: this.height * 0.527,
        radius: Math.max(12, Math.min(this.width, this.height) * 0.026),
      };
    }

    getReceivers() {
      const receivers = [this.getReceiver()];
      if (this.levelIndex === 1) {
        receivers.push({
          x: this.width * 0.82,
          y: this.height * 0.36,
          radius: Math.max(10, Math.min(this.width, this.height) * 0.021),
        });
      }
      return receivers;
    }

    getMirrorReceiver(mirror) {
      const receivers = this.getReceivers();
      return receivers[this.levelIndex === 1 && mirror.id === "02" ? 1 : 0];
    }

    getLayout(mirror) {
      const pivotX = this.width * mirror.x;
      const pivotY = this.height * mirror.y;
      const panelWidth = Math.max(40, Math.min(76, this.width * 0.075));
      const panelHeight = panelWidth * 0.44;
      return {
        pivotX,
        pivotY,
        panelX: pivotX,
        panelY: pivotY - panelHeight * 0.6,
        panelWidth,
        panelHeight,
        baseY: this.height * 0.69,
      };
    }

    select(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.mirrors.length) {
        return null;
      }

      this.selectedIndex = index;
      return this.getSelectedMirror();
    }

    selectAt(x, y) {
      let nearest = null;
      let nearestDistance = Infinity;

      this.mirrors.forEach((mirror, index) => {
        const layout = this.getLayout(mirror);
        const dx = x - layout.panelX;
        const dy = y - layout.panelY;
        const localX = dx * Math.cos(mirror.angle) + dy * Math.sin(mirror.angle);
        const localY = -dx * Math.sin(mirror.angle) + dy * Math.cos(mirror.angle);
        const withinPanel = Math.abs(localX) <= layout.panelWidth * 0.6
          && Math.abs(localY) <= layout.panelHeight * 0.9;
        const distance = Math.hypot(x - layout.pivotX, y - layout.pivotY);
        const withinMount = distance <= 24;
        if ((withinPanel || withinMount) && distance < nearestDistance) {
          nearest = index;
          nearestDistance = distance;
        }
      });

      return nearest === null ? null : this.select(nearest);
    }

    rotateSelected(direction) {
      return this.rotateBy(this.selectedIndex, direction * (Math.PI / 36), true, 0.24);
    }

    rotateBy(index, delta, animate, duration = 0.24) {
      const mirror = this.mirrors[index];
      if (!mirror || !Number.isFinite(delta)) {
        return false;
      }

      const activeAnimation = this.animationIds.get(mirror.id);
      if (activeAnimation !== undefined) {
        this.animationSystem.cancel(activeAnimation);
        this.animationIds.delete(mirror.id);
      }

      if (animate && this.animationSystem.enabled) {
        const animationId = this.animationSystem.add({
          target: mirror,
          property: "angle",
          from: mirror.angle,
          to: mirror.angle + delta,
          duration,
          loop: false,
        });
        this.animationIds.set(mirror.id, animationId);
      } else {
        mirror.angle += delta;
      }
      return true;
    }

    alignSelected() {
      const mirror = this.getSelectedMirror();
      const layout = this.getLayout(mirror);
      const sun = this.getSun();
      const receiver = this.getMirrorReceiver(mirror);
      const incidentAngle = Math.atan2(layout.panelY - sun.y, layout.panelX - sun.x);
      const targetAngle = Math.atan2(receiver.y - layout.panelY, receiver.x - layout.panelX);
      let surfaceAngle = (incidentAngle + targetAngle) * 0.5;
      surfaceAngle += Math.round((mirror.angle - surfaceAngle) / Math.PI) * Math.PI;
      return this.rotateBy(
        this.selectedIndex,
        surfaceAngle - mirror.angle,
        true,
        0.62,
      );
    }

    getBeamState(mirror) {
      const layout = this.getLayout(mirror);
      const sun = this.getSun();
      const receiver = this.getMirrorReceiver(mirror);
      const receivers = this.getReceivers();
      const incomingX = layout.panelX - sun.x;
      const incomingY = layout.panelY - sun.y;
      const incomingLength = Math.hypot(incomingX, incomingY) || 1;
      const incidentX = incomingX / incomingLength;
      const incidentY = incomingY / incomingLength;
      const normalX = -Math.sin(mirror.angle);
      const normalY = Math.cos(mirror.angle);
      const incidence = incidentX * normalX + incidentY * normalY;
      const reflectedX = incidentX - 2 * incidence * normalX;
      const reflectedY = incidentY - 2 * incidence * normalY;
      const targetX = receiver.x - layout.panelX;
      const targetY = receiver.y - layout.panelY;
      const targetLength = Math.hypot(targetX, targetY) || 1;
      const alignment = Math.max(
        0,
        Math.min(1, reflectedX * (targetX / targetLength) + reflectedY * (targetY / targetLength)),
      );

      const incomingDirection = { x: incidentX, y: incidentY };
      const incomingObstacle = this.findFirstObstacle(sun, incomingDirection, incomingLength);
      const incomingBlocked = incomingObstacle !== null
        && incomingObstacle.distance < incomingLength - 2;
      const incomingEnd = incomingBlocked
        ? this.pointAlongRay(sun, incomingDirection, incomingObstacle.distance)
        : { x: layout.panelX, y: layout.panelY };
      const reflectedDirection = { x: reflectedX, y: reflectedY };
      const rayLimit = this.distanceToCanvasEdge(layout.panelX, layout.panelY, reflectedDirection);
      const reflectedObstacle = incomingBlocked
        ? null
        : this.findFirstObstacle(
          { x: layout.panelX, y: layout.panelY },
          reflectedDirection,
          rayLimit,
        );
      let targetReading = null;
      if (!incomingBlocked) {
        for (const [targetIndex, target] of receivers.entries()) {
          const distance = this.rayCircleDistance(
            { x: layout.panelX, y: layout.panelY },
            reflectedDirection,
            target,
          );
          if (distance !== null && (!targetReading || distance < targetReading.distance)) {
            targetReading = { distance, targetIndex };
          }
        }
      }
      const targetDistance = targetReading ? targetReading.distance : null;
      const reflectedBlocked = reflectedObstacle !== null
        && (targetDistance === null || reflectedObstacle.distance < targetDistance - 2);
      const targetHit = targetDistance !== null && !reflectedBlocked;
      const reflectedEndDistance = targetHit
        ? targetDistance
        : reflectedBlocked
          ? reflectedObstacle.distance
          : rayLimit;
      const reflectedEnd = incomingBlocked
        ? { x: layout.panelX, y: layout.panelY }
        : this.pointAlongRay(
          { x: layout.panelX, y: layout.panelY },
          reflectedDirection,
          reflectedEndDistance,
        );
      const blockingObstacle = incomingBlocked ? incomingObstacle : reflectedBlocked ? reflectedObstacle : null;

      return {
        reflectedX,
        reflectedY,
        alignment,
        incomingBlocked,
        incomingObstacleName: incomingBlocked ? incomingObstacle.obstacle.name : "",
        incomingEnd,
        reflectedBlocked,
        reflectedObstacleName: reflectedBlocked ? reflectedObstacle.obstacle.name : "",
        reflectedEnd,
        targetHit,
        targetIndex: targetHit && targetReading ? targetReading.targetIndex : -1,
        blockPoint: blockingObstacle
          ? this.pointAlongRay(
            incomingBlocked ? sun : { x: layout.panelX, y: layout.panelY },
            incomingBlocked ? incomingDirection : reflectedDirection,
            blockingObstacle.distance,
          )
          : null,
      };
    }

    findFirstObstacle(origin, direction, maxDistance) {
      let nearest = null;
      for (const obstacle of this.obstacles) {
        const distance = HeliostatSystem.rayAabbDistance(origin, direction, maxDistance, obstacle);
        if (distance !== null && (!nearest || distance < nearest.distance)) {
          nearest = { distance, obstacle };
        }
      }
      return nearest;
    }

    distanceToCanvasEdge(x, y, direction) {
      const distances = [];
      if (direction.x > 0) {
        distances.push((this.width - x) / direction.x);
      } else if (direction.x < 0) {
        distances.push(-x / direction.x);
      }
      if (direction.y > 0) {
        distances.push((this.height - y) / direction.y);
      } else if (direction.y < 0) {
        distances.push(-y / direction.y);
      }
      return Math.max(0, Math.min(...distances.filter((distance) => distance >= 0)));
    }

    pointAlongRay(origin, direction, distance) {
      return {
        x: origin.x + direction.x * distance,
        y: origin.y + direction.y * distance,
      };
    }

    rayCircleDistance(origin, direction, circle) {
      const offsetX = circle.x - origin.x;
      const offsetY = circle.y - origin.y;
      const projection = offsetX * direction.x + offsetY * direction.y;
      if (projection <= 0) {
        return null;
      }

      const perpendicularSquared = offsetX * offsetX + offsetY * offsetY - projection * projection;
      const radiusSquared = circle.radius * circle.radius;
      if (perpendicularSquared > radiusSquared) {
        return null;
      }

      return projection - Math.sqrt(Math.max(0, radiusSquared - perpendicularSquared));
    }

    static rayAabbDistance(origin, direction, maxDistance, bounds) {
      let near = 0;
      let far = maxDistance;
      for (const axis of ["x", "y"]) {
        const minimum = bounds[axis];
        const maximum = minimum + bounds[axis === "x" ? "width" : "height"];
        if (Math.abs(direction[axis]) < 1e-8) {
          if (origin[axis] < minimum || origin[axis] > maximum) {
            return null;
          }
          continue;
        }

        let first = (minimum - origin[axis]) / direction[axis];
        let second = (maximum - origin[axis]) / direction[axis];
        if (first > second) {
          [first, second] = [second, first];
        }
        near = Math.max(near, first);
        far = Math.min(far, second);
        if (near > far) {
          return null;
        }
      }

      return far < 0 || near > maxDistance ? null : Math.max(0, near);
    }

    static shortestAngleDifference(angle, previousAngle) {
      return Math.atan2(
        Math.sin(angle - previousAngle),
        Math.cos(angle - previousAngle),
      );
    }
  }

  class AudioSystem {
    constructor() {
      this.context = null;
      this.masterGain = null;
      this.ambience = null;
      this.muted = false;
      this.volume = 0.35;
    }

    start() {
      if (!this.context) {
        const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextConstructor) {
          return false;
        }

        this.context = new AudioContextConstructor();
        this.masterGain = this.context.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.context.destination);
        const lowTone = this.context.createOscillator();
        const highTone = this.context.createOscillator();
        const lowGain = this.context.createGain();
        const highGain = this.context.createGain();
        lowTone.type = "triangle";
        lowTone.frequency.value = 46;
        highTone.type = "sine";
        highTone.frequency.value = 73;
        lowGain.gain.value = 0.025;
        highGain.gain.value = 0.009;
        lowTone.connect(lowGain);
        highTone.connect(highGain);
        lowGain.connect(this.masterGain);
        highGain.connect(this.masterGain);
        lowTone.start();
        highTone.start();
        this.ambience = [lowTone, highTone];
      }

      if (this.context.state === "suspended") {
        this.context.resume().catch((error) => {
          console.error("Could not resume the game audio context.", error);
        });
      }
      return true;
    }

    setMuted(muted) {
      this.muted = muted;
      this.updateMasterGain();
    }

    setVolume(volume) {
      this.volume = Math.max(0, Math.min(1, volume));
      this.updateMasterGain();
    }

    updateMasterGain() {
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(
          this.muted ? 0 : this.volume,
          this.context.currentTime,
          0.04,
        );
      }
    }

    play(type) {
      if (!this.context || this.muted) {
        return;
      }

      const frequencies = {
        rotate: 260,
        track: 145,
        light: 620,
        hazard: 95,
        victory: 740,
        defeat: 80,
      };
      const frequency = frequencies[type];
      if (!frequency) {
        return;
      }
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      const now = this.context.currentTime;
      oscillator.type = type === "hazard" || type === "defeat" ? "sawtooth" : "sine";
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.72), now + 0.16);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      oscillator.connect(gain);
      gain.connect(this.masterGain);
      oscillator.start(now);
      oscillator.stop(now + 0.21);
    }
  }

  class Game {
    constructor(canvas, config, shell) {
      this.canvas = canvas;
      this.context = canvas.getContext("2d");
      this.backgroundCanvas = document.createElement("canvas");
      this.backgroundContext = this.backgroundCanvas.getContext("2d");
      if (!this.backgroundContext) {
        throw new Error("Could not initialize the cached canvas layer.");
      }
      this.config = config;
      this.shell = shell;
      this.width = 0;
      this.height = 0;
      this.pixelRatio = 1;
      this.frameId = null;
      this.lastFrameTimestamp = null;
      this.accumulator = 0;
      this.simulationTime = 0;
      this.interpolationAlpha = 0;
      this.motionEnabled = true;
      this.scene = "menu";
      this.backgroundCacheDirty = true;
      this.entitySequence = 0;
      this.randomState = 1717;
      this.entityManager = new EntityManager();
      this.animationSystem = new AnimationSystem();
      this.heliostat = new HeliostatSystem(this.animationSystem);
      this.collisionSystem = new CollisionSystem(config.collisionCellSize);
      this.collectors = [];
      this.audio = new AudioSystem();
      this.runState = "menu";
      this.currentLevelIndex = 0;
      this.runElapsed = 0;
      this.energy = 100;
      this.energyCapacity = 100;
      this.score = 0;
      this.actionCount = 0;
      this.gravityIndex = 0;
      this.receiverHoldDurations = [0, 0];
      this.runFeedback = "";
      this.runFeedbackTime = 0;
      this.selectedCollectorIndex = 0;
      this.hazards = [];
      this.onHudChange = () => {};
      this.onRunStateChange = () => {};
      this.onCollectorChange = () => {};
      this.pointerDrag = null;
      this.onMirrorChange = () => {};
      this.sceneEffects = {
        furnaceGlow: 0.3,
        gearRotation: 0,
        secondaryGearRotation: 0,
        slagPhase: 0,
      };
      this.installSceneAnimations();
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.onVisibilityChange = () => {
        if (document.hidden) {
          cancelAnimationFrame(this.frameId);
          this.frameId = null;
          this.lastFrameTimestamp = null;
          this.accumulator = 0;
        } else if (this.frameId === null) {
          this.frameId = requestAnimationFrame((time) => this.render(time));
        }
      };
      this.canvas.addEventListener("pointerdown", (event) => this.handleMirrorPointerDown(event));
      this.canvas.addEventListener("pointermove", (event) => this.handleMirrorPointerMove(event));
      this.canvas.addEventListener("pointerup", (event) => this.handleMirrorPointerEnd(event));
      this.canvas.addEventListener("pointercancel", (event) => this.handleMirrorPointerEnd(event));
    }

    start() {
      this.resizeObserver.observe(this.shell);
      document.addEventListener("visibilitychange", this.onVisibilityChange);
      this.resize();
      this.frameId = requestAnimationFrame((time) => this.render(time));
    }

    setMotionEnabled(enabled) {
      this.motionEnabled = enabled;
      this.animationSystem.enabled = enabled;
      this.accumulator = 0;
      this.lastFrameTimestamp = null;
    }

    setScene(scene) {
      this.scene = scene;
      if (scene === "foundry") {
        this.fillAmbientParticles();
      }
    }

    setMirrorChangeHandler(handler) {
      this.onMirrorChange = handler;
    }

    notifyMirrorChange() {
      this.onMirrorChange();
    }

    setCollectorChangeHandler(handler) {
      this.onCollectorChange = handler;
    }

    notifyCollectorChange() {
      this.onCollectorChange();
    }

    setHudChangeHandler(handler) {
      this.onHudChange = handler;
    }

    notifyHudChange() {
      this.onHudChange();
    }

    setRunStateChangeHandler(handler) {
      this.onRunStateChange = handler;
    }

    notifyRunStateChange() {
      this.onRunStateChange();
    }

    get currentLevel() {
      return LEVELS[this.currentLevelIndex];
    }

    get gravity() {
      return GRAVITY_DIRECTIONS[this.gravityIndex];
    }

    beginLevel(levelIndex) {
      if (!Number.isInteger(levelIndex) || !LEVELS[levelIndex]) {
        throw new RangeError(`Unknown level index: ${levelIndex}`);
      }

      this.currentLevelIndex = levelIndex;
      this.heliostat.levelIndex = levelIndex;
      this.heliostat.resetMirrors();
      this.runState = "playing";
      this.runElapsed = 0;
      this.energy = this.currentLevel.initialEnergy;
      this.energyCapacity = this.currentLevel.initialEnergy;
      this.score = 0;
      this.actionCount = 0;
      this.gravityIndex = 0;
      this.receiverHoldDurations = [0, 0];
      this.runFeedback = "";
      this.runFeedbackTime = 0;
      this.selectedCollectorIndex = 0;
      this.hazards = levelIndex === 0
        ? [{ x: 0.44, y: 0.625, width: 0.055, height: 0.035, cooldown: 0 }]
        : [
          { x: 0.655, y: 0.635, width: 0.075, height: 0.05, cooldown: 0 },
          { x: 0.39, y: 0.405, width: 0.06, height: 0.04, cooldown: 0 },
        ];
      for (const [index, collector] of this.collectors.entries()) {
        collector.active = true;
        collector.data.pathIndex = 0;
        collector.data.pathProgress = index * 0.62;
        collector.data.illuminated = false;
        collector.data.illuminationDuration = 0;
        collector.data.continuousIlluminationDuration = 0;
        collector.data.lastIlluminationDuration = 0;
        collector.data.health = 3;
        collector.data.hazardCooldown = 0;
        collector.data.disabledTime = 0;
        collector.data.transition = null;
      }
      this.syncCollectorsToCanvas();
      this.setScene("foundry");
      this.audio.start();
      this.notifyRunStateChange();
      this.notifyCollectorChange();
      this.notifyHudChange();
      this.notifyMirrorChange();
    }

    pause() {
      if (this.runState !== "playing") {
        return false;
      }
      this.runState = "paused";
      this.notifyRunStateChange();
      return true;
    }

    resume() {
      if (this.runState !== "paused") {
        return false;
      }
      this.runState = "playing";
      this.lastFrameTimestamp = null;
      this.notifyRunStateChange();
      return true;
    }

    restart() {
      if (this.scene === "foundry" || this.runState !== "menu") {
        this.beginLevel(this.currentLevelIndex);
      }
    }

    endRun(outcome) {
      if (this.runState !== "playing") {
        return;
      }
      this.runState = outcome;
      this.audio.play(outcome === "victory" ? "victory" : "defeat");
      this.notifyRunStateChange();
      this.notifyHudChange();
    }

    setRunFeedback(message) {
      this.runFeedback = message;
      this.runFeedbackTime = 2.4;
      this.notifyHudChange();
    }

    spendEnergy(amount) {
      if (this.runState !== "playing") {
        return false;
      }
      if (this.energy + 1e-8 < amount) {
        this.setRunFeedback("ENERGY RESERVE TOO LOW");
        this.audio.play("hazard");
        return false;
      }
      this.energy = Math.max(0, this.energy - amount);
      return true;
    }

    registerAction(message) {
      this.actionCount += 1;
      this.setRunFeedback(message);
      if (this.actionCount % 5 === 0) {
        this.gravityIndex = (this.gravityIndex + 1) % GRAVITY_DIRECTIONS.length;
        this.setRunFeedback(`GRAVITY SHIFT · ${this.gravity.name}`);
        this.audio.play("hazard");
      }
      this.notifyHudChange();
    }

    rotateMirror(direction) {
      if (!this.spendEnergy(3)) {
        return false;
      }
      const rotated = this.heliostat.rotateSelected(direction);
      if (!rotated) {
        this.energy = Math.min(this.energyCapacity, this.energy + 3);
        return false;
      }
      this.audio.play("rotate");
      this.registerAction("MIRROR ROTATED · ENERGY −3");
      this.notifyMirrorChange();
      return true;
    }

    alignMirror() {
      if (!this.spendEnergy(7)) {
        return false;
      }
      const aligned = this.heliostat.alignSelected();
      if (!aligned) {
        this.energy = Math.min(this.energyCapacity, this.energy + 7);
        return false;
      }
      this.audio.play("rotate");
      this.registerAction("MIRROR ALIGNMENT UPDATED · ENERGY −7");
      this.notifyMirrorChange();
      return true;
    }

    selectCollector(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.collectors.length) {
        return false;
      }
      this.selectedCollectorIndex = index;
      this.notifyHudChange();
      this.notifyCollectorChange();
      return true;
    }

    selectMirror(index) {
      if (
        this.runState !== "playing"
        || !Number.isInteger(index)
        || index < 0
        || index >= this.heliostat.getMirrors().length
        || index === this.heliostat.selectedIndex
      ) {
        return false;
      }
      this.heliostat.select(index);
      this.registerAction(`MIRROR ${this.heliostat.getSelectedMirror().id} SELECTED`);
      this.notifyMirrorChange();
      return true;
    }

    switchCollectorTrack() {
      if (!this.spendEnergy(4)) {
        return false;
      }
      const collector = this.collectors[this.selectedCollectorIndex];
      const previousPath = collector.data.pathIndex;
      const nextPath = (previousPath + 1) % collector.data.paths.length;
      const progressRatio = collector.data.pathProgress / collector.data.paths[previousPath].length;
      const currentX = collector.x;
      const currentY = collector.y;
      collector.data.pathIndex = nextPath;
      collector.data.pathProgress = progressRatio * collector.data.paths[nextPath].length;
      const destination = this.getCollectorPathPoint(
        collector.data.paths[nextPath],
        collector.data.pathProgress,
      );
      collector.data.transition = {
        fromX: currentX,
        fromY: currentY,
        toX: destination.x - collector.width * 0.5,
        toY: destination.y - collector.height * 0.5,
        elapsed: 0,
        duration: 0.45,
      };
      this.audio.play("track");
      this.registerAction(`COLLECTOR ${collector.id.slice(-2)} TRACK SWITCHED · ENERGY −4`);
      this.notifyHudChange();
      return true;
    }

    installCollectors() {
      const routes = [
        {
          id: "collector-01",
          speed: 0.5,
          phase: 0,
          paths: [
            [
              { x: 0.29, y: 0.33 }, { x: 0.37, y: 0.39 }, { x: 0.44, y: 0.45 },
              { x: 0.49, y: 0.53 }, { x: 0.43, y: 0.56 }, { x: 0.34, y: 0.51 },
              { x: 0.29, y: 0.42 },
            ],
            [
              { x: 0.29, y: 0.33 }, { x: 0.35, y: 0.3 }, { x: 0.42, y: 0.32 },
              { x: 0.47, y: 0.39 }, { x: 0.44, y: 0.45 }, { x: 0.35, y: 0.43 },
              { x: 0.3, y: 0.4 },
            ],
          ],
        },
        {
          id: "collector-02",
          speed: 0.42,
          phase: 0.8,
          paths: [
            [
              { x: 0.57, y: 0.51 }, { x: 0.64, y: 0.55 }, { x: 0.72, y: 0.55 },
              { x: 0.76, y: 0.62 }, { x: 0.67, y: 0.66 }, { x: 0.58, y: 0.62 },
              { x: 0.54, y: 0.56 },
            ],
            [
              { x: 0.57, y: 0.51 }, { x: 0.63, y: 0.48 }, { x: 0.7, y: 0.49 },
              { x: 0.75, y: 0.54 }, { x: 0.72, y: 0.58 }, { x: 0.64, y: 0.58 },
              { x: 0.58, y: 0.56 },
            ],
          ],
        },
        {
          id: "collector-03",
          speed: 0.47,
          phase: 1.4,
          paths: [
            [
              { x: 0.23, y: 0.2 }, { x: 0.34, y: 0.25 }, { x: 0.43, y: 0.31 },
              { x: 0.46, y: 0.38 }, { x: 0.39, y: 0.42 }, { x: 0.3, y: 0.37 },
              { x: 0.26, y: 0.29 },
            ],
            [
              { x: 0.23, y: 0.2 }, { x: 0.3, y: 0.17 }, { x: 0.38, y: 0.19 },
              { x: 0.44, y: 0.24 }, { x: 0.43, y: 0.31 }, { x: 0.34, y: 0.3 },
              { x: 0.26, y: 0.27 },
            ],
          ],
        },
      ];

      for (const route of routes) {
        const entity = new Entity({
          id: route.id,
          kind: "collector",
          width: 0,
          height: 0,
          data: {
            paths: route.paths,
            pathIndex: 0,
            pathProgress: route.phase,
            speed: route.speed,
            angle: 0,
            illuminated: false,
            illuminationDuration: 0,
            continuousIlluminationDuration: 0,
            lastIlluminationDuration: 0,
            health: 3,
            hazardCooldown: 0,
            disabledTime: 0,
          },
          update: (deltaTime, collector) => this.updateCollectorPosition(collector, deltaTime),
        });
        this.collectors.push(this.entityManager.add(entity));
      }

      this.syncCollectorsToCanvas();
    }

    syncCollectorsToCanvas() {
      const width = Math.max(32, Math.min(42, this.width * 0.042));
      const height = Math.max(18, width * 0.5);
      for (const collector of this.collectors) {
        collector.width = width;
        collector.height = height;
        const path = collector.data.paths[collector.data.pathIndex];
        const point = this.getCollectorPathPoint(path, collector.data.pathProgress);
        collector.x = point.x - width * 0.5;
        collector.y = point.y - height * 0.5;
        collector.previousX = collector.x;
        collector.previousY = collector.y;
        const nextPoint = this.getCollectorPathPoint(path, collector.data.pathProgress + 0.02);
        collector.data.angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x);
      }
    }

    updateCollectorPosition(collector, deltaTime) {
      if (collector.data.disabledTime > 0) {
        return;
      }

      const route = collector.data.paths[collector.data.pathIndex];
      collector.data.pathProgress = (collector.data.pathProgress + deltaTime * collector.data.speed) % route.length;
      const point = this.getCollectorPathPoint(route, collector.data.pathProgress);
      const nextPoint = this.getCollectorPathPoint(route, collector.data.pathProgress + 0.02);
      let x = point.x - collector.width * 0.5;
      let y = point.y - collector.height * 0.5;
      if (collector.data.transition) {
        const transition = collector.data.transition;
        transition.elapsed = Math.min(transition.duration, transition.elapsed + deltaTime);
        const progress = transition.elapsed / transition.duration;
        const eased = progress * progress * (3 - 2 * progress);
        x = transition.fromX + (x - transition.fromX) * eased;
        y = transition.fromY + (y - transition.fromY) * eased;
        if (progress === 1) {
          collector.data.transition = null;
        }
      }
      collector.x = x;
      collector.y = y;
      collector.data.angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x);
    }

    getCollectorPathPoint(points, progress) {
      const pointCount = points.length;
      const wrappedProgress = ((progress % pointCount) + pointCount) % pointCount;
      const segment = Math.floor(wrappedProgress);
      const amount = wrappedProgress - segment;
      const previous = points[(segment - 1 + pointCount) % pointCount];
      const start = points[segment];
      const end = points[(segment + 1) % pointCount];
      const next = points[(segment + 2) % pointCount];
      const amountSquared = amount * amount;
      const amountCubed = amountSquared * amount;
      const interpolate = (axis) => 0.5 * (
        2 * start[axis]
        + (-previous[axis] + end[axis]) * amount
        + (2 * previous[axis] - 5 * start[axis] + 4 * end[axis] - next[axis]) * amountSquared
        + (-previous[axis] + 3 * start[axis] - 3 * end[axis] + next[axis]) * amountCubed
      );

      return {
        x: interpolate("x") * this.width,
        y: interpolate("y") * this.height,
      };
    }

    updateCollectorIllumination(deltaTime) {
      const sun = this.heliostat.getSun();
      const segments = [];
      for (const mirror of this.heliostat.getMirrors()) {
        const layout = this.heliostat.getLayout(mirror);
        const beam = this.heliostat.getBeamState(mirror);
        segments.push({ start: sun, end: beam.incomingEnd });
        if (!beam.incomingBlocked) {
          segments.push({
            start: { x: layout.panelX, y: layout.panelY },
            end: beam.reflectedEnd,
          });
        }
      }

      for (const collector of this.collectors) {
        const wasIlluminated = collector.data.illuminated;
        const bounds = {
          x: collector.x - 4,
          y: collector.y - 4,
          width: collector.width + 8,
          height: collector.height + 8,
        };
        const illuminated = collector.data.disabledTime <= 0
          && segments.some((segment) => Game.segmentIntersectsAabb(
            segment.start,
            segment.end,
            bounds,
          ));
        if (illuminated) {
          collector.data.illuminationDuration += deltaTime;
          collector.data.continuousIlluminationDuration += deltaTime;
          this.score += deltaTime * 12;
          if (!wasIlluminated) {
            this.audio.play("light");
          }
        } else if (collector.data.illuminated) {
          collector.data.lastIlluminationDuration = collector.data.continuousIlluminationDuration;
          collector.data.continuousIlluminationDuration = 0;
        }
        collector.data.illuminated = illuminated;
      }
    }

    updateHazards(deltaTime) {
      for (const collector of this.collectors) {
        collector.data.hazardCooldown = Math.max(0, collector.data.hazardCooldown - deltaTime);
        collector.data.disabledTime = Math.max(0, collector.data.disabledTime - deltaTime);
        if (collector.data.hazardCooldown > 0 || collector.data.disabledTime > 0) {
          continue;
        }

        const hit = this.hazards.some((hazard) => {
          const bounds = {
            x: hazard.x * this.width,
            y: hazard.y * this.height,
            width: hazard.width * this.width,
            height: hazard.height * this.height,
          };
          return this.collisionSystem.overlaps(collector, bounds);
        });
        if (!hit) {
          continue;
        }

        collector.data.health = Math.max(0, collector.data.health - 1);
        collector.data.hazardCooldown = 7;
        collector.data.disabledTime = 1.5;
        collector.data.illuminated = false;
        collector.data.continuousIlluminationDuration = 0;
        this.energy = Math.max(0, this.energy - 16);
        this.score = Math.max(0, this.score - 50);
        this.audio.play("hazard");
        this.setRunFeedback(`COOLING CRUST STRIKE · ${collector.data.health} SERVICE CHARGES`);
        if (collector.data.health === 0) {
          this.endRun("defeat");
          return;
        }
      }
    }

    updateRunProgress(deltaTime) {
      this.runElapsed += deltaTime;
      this.energy = Math.min(this.energyCapacity, this.energy + deltaTime * 1.05);
      this.runFeedbackTime = Math.max(0, this.runFeedbackTime - deltaTime);
      if (this.runFeedbackTime === 0) {
        this.runFeedback = "";
      }

      const beamReadings = this.heliostat.getMirrors()
        .map((mirror) => this.heliostat.getBeamState(mirror));
      for (let targetIndex = 0; targetIndex < this.heliostat.getReceivers().length; targetIndex += 1) {
        const targetLit = beamReadings.some((beam) => beam.targetHit && beam.targetIndex === targetIndex);
        this.receiverHoldDurations[targetIndex] = targetLit
          ? this.receiverHoldDurations[targetIndex] + deltaTime
          : 0;
      }
      const targetsReady = this.currentLevel.requiredTargets.every(
        (targetIndex) => this.receiverHoldDurations[targetIndex] >= this.currentLevel.targetHold,
      );
      const collectorsReady = this.currentLevel.requiredCollectors.every((id) => {
        const collector = this.entityManager.get(id);
        return collector && collector.data.illuminationDuration >= this.currentLevel.collectorHold;
      });
      if (
        targetsReady
        && collectorsReady
        && this.actionCount > 0
      ) {
        this.score += 500;
        this.endRun("victory");
        return;
      }

      if (this.runElapsed >= this.currentLevel.timeLimit) {
        this.endRun("defeat");
      }
    }

    static segmentIntersectsAabb(start, end, bounds) {
      const directionX = end.x - start.x;
      const directionY = end.y - start.y;
      const length = Math.hypot(directionX, directionY);
      if (length < 1e-8) {
        return false;
      }

      const distance = HeliostatSystem.rayAabbDistance(
        start,
        { x: directionX / length, y: directionY / length },
        length,
        bounds,
      );
      return distance !== null && distance <= length;
    }

    getCanvasPoint(event) {
      const bounds = this.canvas.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) {
        return null;
      }

      return {
        x: ((event.clientX - bounds.left) / bounds.width) * this.width,
        y: ((event.clientY - bounds.top) / bounds.height) * this.height,
      };
    }

    handleMirrorPointerDown(event) {
      if (this.scene !== "foundry" || this.runState !== "playing" || !event.isPrimary) {
        return;
      }

      const point = this.getCanvasPoint(event);
      const collectorIndex = point
        ? this.collectors.findIndex((collector) => (
          point.x >= collector.x
          && point.x <= collector.x + collector.width
          && point.y >= collector.y
          && point.y <= collector.y + collector.height
        ))
        : -1;
      if (collectorIndex >= 0) {
        this.selectCollector(collectorIndex);
        this.setRunFeedback(`COLLECTOR ${this.collectors[collectorIndex].id.slice(-2)} SELECTED`);
        event.preventDefault();
        return;
      }
      const previousSelection = this.heliostat.selectedIndex;
      const mirror = point && this.heliostat.selectAt(point.x, point.y);
      if (!mirror) {
        return;
      }
      if (previousSelection !== this.heliostat.selectedIndex) {
        this.registerAction(`MIRROR ${mirror.id} SELECTED`);
      }

      const layout = this.heliostat.getLayout(mirror);
      this.pointerDrag = {
        pointerId: event.pointerId,
        mirrorId: mirror.id,
        lastAngle: Math.atan2(point.y - layout.pivotY, point.x - layout.pivotX),
        energySpent: 0,
        changed: false,
      };
      this.canvas.setPointerCapture(event.pointerId);
      this.notifyMirrorChange();
      event.preventDefault();
    }

    handleMirrorPointerMove(event) {
      if (!this.pointerDrag || this.pointerDrag.pointerId !== event.pointerId) {
        return;
      }

      const point = this.getCanvasPoint(event);
      const mirror = this.heliostat.getMirrors().find((item) => item.id === this.pointerDrag.mirrorId);
      if (!point || !mirror) {
        return;
      }

      const layout = this.heliostat.getLayout(mirror);
      const angle = Math.atan2(point.y - layout.pivotY, point.x - layout.pivotX);
      const delta = HeliostatSystem.shortestAngleDifference(angle, this.pointerDrag.lastAngle);
      this.pointerDrag.lastAngle = angle;
      if (Math.abs(delta) > 0.002) {
        const cost = Math.abs(delta) * 2.4;
        if (!this.spendEnergy(cost)) {
          return;
        }
        this.heliostat.rotateBy(this.heliostat.getMirrors().indexOf(mirror), delta, false);
        this.pointerDrag.energySpent += cost;
        this.pointerDrag.changed = true;
        this.notifyMirrorChange();
        this.notifyHudChange();
        event.preventDefault();
      }
    }

    handleMirrorPointerEnd(event) {
      if (!this.pointerDrag || this.pointerDrag.pointerId !== event.pointerId) {
        return;
      }

      const drag = this.pointerDrag;
      this.pointerDrag = null;
      if (drag.changed) {
        this.audio.play("rotate");
        this.registerAction(`MIRROR TURNED · ENERGY −${drag.energySpent.toFixed(1)}`);
      }
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
    }

    resize() {
      const bounds = this.shell.getBoundingClientRect();
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.config.maxPixelRatio);

      const previousWidth = this.width;
      const previousHeight = this.height;
      this.width = bounds.width;
      this.height = bounds.height;
      if (previousWidth > 0 && previousHeight > 0) {
        const scaleX = this.width / previousWidth;
        const scaleY = this.height / previousHeight;
        for (const entity of this.entityManager.getAll()) {
          if (entity.kind !== "ember") {
            continue;
          }

          entity.x *= scaleX;
          entity.previousX *= scaleX;
          entity.y *= scaleY;
          entity.previousY *= scaleY;
          entity.velocityX *= scaleX;
          entity.velocityY *= scaleY;
          entity.data.baseVelocityX *= scaleX;
          entity.data.baseVelocityY *= scaleY;
        }
      }
      this.canvas.width = Math.round(this.width * this.pixelRatio);
      this.canvas.height = Math.round(this.height * this.pixelRatio);
      this.context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
      this.backgroundCanvas.width = this.canvas.width;
      this.backgroundCanvas.height = this.canvas.height;
      this.backgroundContext = this.backgroundCanvas.getContext("2d");
      if (!this.backgroundContext) {
        throw new Error("Could not resize the cached canvas layer.");
      }
      this.backgroundContext.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
      this.backgroundCacheDirty = true;
      this.heliostat.resize(this.width, this.height);
      if (this.collectors.length === 0) {
        this.installCollectors();
      } else {
        this.syncCollectorsToCanvas();
      }
      this.syncEnvironmentColliders();
    }

    render(timestamp = 0) {
      const { context, width, height, config } = this;
      if (document.hidden) {
        this.frameId = null;
        return;
      }

      if (this.lastFrameTimestamp === null) {
        this.lastFrameTimestamp = timestamp;
      }
      const elapsed = Math.max(0, (timestamp - this.lastFrameTimestamp) / 1000);
      const frameDelta = Math.min(elapsed, config.maxFrameDelta);
      this.lastFrameTimestamp = timestamp;

      if (this.motionEnabled) {
        this.accumulator += frameDelta;
        let steps = 0;
        while (this.accumulator >= config.fixedStep && steps < config.maxSubSteps) {
          this.update(config.fixedStep);
          this.accumulator -= config.fixedStep;
          steps += 1;
        }
        if (steps === config.maxSubSteps && this.accumulator >= config.fixedStep) {
          this.accumulator = 0;
        }
        this.interpolationAlpha = this.accumulator / config.fixedStep;
      } else {
        this.accumulator = 0;
        this.interpolationAlpha = 0;
      }

      context.fillStyle = config.backgroundColor;
      context.fillRect(0, 0, width, height);

      if (this.scene === "foundry") {
        this.drawFoundry();
      } else {
        this.drawHeliostatScene(width, height, this.simulationTime);
      }

      this.frameId = requestAnimationFrame((nextTime) => this.render(nextTime));
    }

    update(deltaTime) {
      if (this.scene !== "foundry") {
        this.simulationTime += deltaTime;
        return;
      }
      if (this.runState !== "playing") {
        return;
      }

      this.simulationTime += deltaTime;
      this.animationSystem.update(deltaTime);
      this.notifyMirrorChange();
      this.entityManager.update(deltaTime);
      this.updateCollectorIllumination(deltaTime);
      this.updateHazards(deltaTime);
      if (this.runState === "playing") {
        this.updateRunProgress(deltaTime);
      }
      this.collisionSystem.detect(this.entityManager.getAll());
      this.entityManager.removeInactive();
      this.notifyCollectorChange();
      this.notifyHudChange();
      this.fillAmbientParticles();
    }

    installSceneAnimations() {
      this.animationSystem.add({
        target: this.sceneEffects,
        property: "furnaceGlow",
        from: 0.3,
        to: 1,
        duration: 1.4,
        yoyo: true,
      });
      this.animationSystem.add({
        target: this.sceneEffects,
        property: "gearRotation",
        from: 0,
        to: Math.PI * 2,
        duration: 9,
      });
      this.animationSystem.add({
        target: this.sceneEffects,
        property: "secondaryGearRotation",
        from: 0,
        to: -Math.PI * 2,
        duration: 5.5,
      });
      this.animationSystem.add({
        target: this.sceneEffects,
        property: "slagPhase",
        from: 0,
        to: 1,
        duration: 4.5,
      });
    }

    syncEnvironmentColliders() {
      if (this.width <= 0 || this.height <= 0) {
        return;
      }

      const machineWidth = Math.min(Math.max(this.width * 0.2, 105), 225);
      const machineX = this.width * 0.59;
      const machineY = this.height * 0.22;
      const machineHeight = this.height * 0.48;
      const sideWidth = Math.max(5, machineWidth * 0.16);
      const colliders = [
        { id: "catwalk-left", x: 0, y: this.height * 0.68, width: this.width * 0.22, height: this.height * 0.025 },
        { id: "catwalk-right", x: this.width * 0.82, y: this.height * 0.68, width: this.width * 0.18, height: this.height * 0.025 },
        { id: "furnace-left", x: machineX, y: machineY, width: sideWidth, height: machineHeight },
        { id: "furnace-right", x: machineX + machineWidth - sideWidth, y: machineY, width: sideWidth, height: machineHeight },
        { id: "furnace-roof", x: machineX + sideWidth, y: machineY, width: machineWidth - sideWidth * 2, height: machineHeight * 0.43 },
        { id: "furnace-base", x: machineX + sideWidth, y: machineY + machineHeight * 0.85, width: machineWidth - sideWidth * 2, height: machineHeight * 0.15 },
        { id: "slag-floor", x: 0, y: this.height * 0.96, width: this.width, height: this.height * 0.04 },
      ];

      for (const bounds of colliders) {
        const existing = this.entityManager.get(bounds.id);
        if (existing) {
          Object.assign(existing, bounds);
        } else {
          this.entityManager.add(new Entity({
            ...bounds,
            kind: "world-collider",
            collidable: true,
            collisionLayer: 2,
            collisionMask: 1,
          }));
        }
      }
    }

    fillAmbientParticles() {
      if (this.width <= 0 || this.height <= 0) {
        return;
      }

      while (this.entityManager.countByKind("ember") < this.config.ambientEmberCount) {
        this.spawnEmber();
      }
    }

    spawnEmber() {
      const size = 1.5 + this.random() * 2;
      const lifetime = 0.8 + this.random() * 1.8;
      const gravity = this.gravity;
      const x = gravity.x > 0
        ? this.width * 0.05
        : gravity.x < 0
          ? this.width * 0.95
          : this.width * (0.25 + this.random() * 0.58);
      const y = gravity.y > 0
        ? this.height * 0.18
        : gravity.y < 0
          ? this.height * 0.84
          : this.height * (0.42 + this.random() * 0.32);
      const drift = (this.random() - 0.5) * 13;
      const ember = new Entity({
        id: `ember-${this.entitySequence}`,
        kind: "ember",
        x,
        y,
        width: size,
        height: size,
        velocityX: gravity.x * this.height * 0.15 + drift,
        velocityY: gravity.y * this.height * 0.15,
        lifetime,
        collidable: true,
        collisionLayer: 1,
        collisionMask: 2,
        data: {
          size,
          phase: this.random() * Math.PI * 2,
          baseVelocityX: drift,
          baseVelocityY: (this.random() - 0.5) * 12,
        },
        update: (unusedDeltaTime, particle) => {
          particle.velocityX = particle.data.baseVelocityX
            + this.gravity.x * this.height * 0.15
            + Math.sin(particle.age * 6 + particle.data.phase) * 7;
          particle.velocityY = particle.data.baseVelocityY + this.gravity.y * this.height * 0.15;
          particle.data.opacity = Math.min(1, particle.age * 3, (particle.lifetime - particle.age) * 2);
        },
      });
      this.entitySequence += 1;
      ember.onCollision = () => {
        ember.active = false;
      };
      this.entityManager.add(ember);
    }

    random() {
      this.randomState = (this.randomState * 1664525 + 1013904223) >>> 0;
      return this.randomState / 4294967296;
    }

    drawHeliostatScene(width, height, time) {
      const { context } = this;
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
    }

    drawFoundry() {
      const { context, width, height } = this;
      this.prepareFoundryCache();
      context.drawImage(this.backgroundCanvas, 0, 0, width, height);
      this.drawFurnaceFlicker(this.sceneEffects.furnaceGlow);
      this.drawFoundryGear(
        width * 0.34,
        height * 0.56,
        Math.min(width, height) * 0.13,
        this.sceneEffects.gearRotation,
      );
      this.drawFoundryGear(
        width * 0.43,
        height * 0.62,
        Math.min(width, height) * 0.075,
        this.sceneEffects.secondaryGearRotation,
      );
      this.drawSlagChannel(this.sceneEffects.slagPhase);
      this.drawCoolingCrust();
      this.drawCollectorPaths();
      this.drawHeliostatMirrors();
      this.drawCollectors();
      this.drawFoundrySparks(this.interpolationAlpha);
    }

    drawHeliostatMirrors() {
      const { context } = this;
      const sun = this.heliostat.getSun();
      const receivers = this.heliostat.getReceivers();
      const selectedMirror = this.heliostat.getSelectedMirror();
      const beamReadings = this.heliostat.getMirrors().map((mirror) => ({
        mirror,
        beam: this.heliostat.getBeamState(mirror),
      }));
      const pulse = this.motionEnabled ? (Math.sin(this.simulationTime * 2.2) + 1) * 0.5 : 0.5;

      for (const { mirror, beam } of beamReadings) {
        const layout = this.heliostat.getLayout(mirror);
        const isSelected = mirror === selectedMirror;
        this.drawLightBeam(sun, beam.incomingEnd, isSelected, false);
        if (!beam.incomingBlocked) {
          this.drawLightBeam(
            { x: layout.panelX, y: layout.panelY },
            beam.reflectedEnd,
            isSelected,
            beam.targetHit,
          );
        }
        if (isSelected && beam.blockPoint) {
          this.drawBeamImpact(beam.blockPoint, pulse);
        }
      }

      const sourceGlow = context.createRadialGradient(sun.x, sun.y, 1, sun.x, sun.y, 24);
      sourceGlow.addColorStop(0, "rgba(255, 227, 168, 0.9)");
      sourceGlow.addColorStop(0.18, "rgba(244, 179, 91, 0.42)");
      sourceGlow.addColorStop(1, "rgba(244, 179, 91, 0)");
      context.fillStyle = sourceGlow;
      context.beginPath();
      context.arc(sun.x, sun.y, 24, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(255, 218, 155, 0.8)";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(sun.x, sun.y, 4, 0, Math.PI * 2);
      context.stroke();

      for (const [targetIndex, receiver] of receivers.entries()) {
        const targetIlluminated = beamReadings.some(
          (reading) => reading.beam.targetHit && reading.beam.targetIndex === targetIndex,
        );
        const receiverGlow = context.createRadialGradient(
          receiver.x,
          receiver.y,
          1,
          receiver.x,
          receiver.y,
          receiver.radius * 2.8,
        );
        receiverGlow.addColorStop(0, `rgba(255, 177, 80, ${targetIlluminated ? 0.5 + pulse * 0.16 : 0.12})`);
        receiverGlow.addColorStop(1, "rgba(255, 145, 55, 0)");
        context.fillStyle = receiverGlow;
        context.beginPath();
        context.arc(receiver.x, receiver.y, receiver.radius * 2.8, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = targetIlluminated
          ? `rgba(255, 211, 135, ${0.7 + pulse * 0.25})`
          : "rgba(222, 165, 90, 0.55)";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(receiver.x, receiver.y, receiver.radius, 0, Math.PI * 2);
        context.stroke();
        context.beginPath();
        context.moveTo(receiver.x - receiver.radius * 1.45, receiver.y);
        context.lineTo(receiver.x + receiver.radius * 1.45, receiver.y);
        context.moveTo(receiver.x, receiver.y - receiver.radius * 1.45);
        context.lineTo(receiver.x, receiver.y + receiver.radius * 1.45);
        context.stroke();
        if (receivers.length > 1) {
          context.fillStyle = targetIlluminated ? "#ffe0a6" : "rgba(222, 165, 90, 0.72)";
          context.font = "7px sans-serif";
          context.textAlign = "center";
          context.fillText(`T${targetIndex + 1}`, receiver.x, receiver.y - receiver.radius - 6);
        }
      }

      for (const mirror of this.heliostat.getMirrors()) {
        this.drawMirrorMount(mirror, mirror === selectedMirror);
      }
    }

    drawLightBeam(start, end, isSelected, reachesTarget) {
      const { context } = this;
      if (Math.hypot(end.x - start.x, end.y - start.y) < 1) {
        return;
      }

      context.save();
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.strokeStyle = reachesTarget
        ? "rgba(255, 208, 126, 0.52)"
        : isSelected
          ? "rgba(255, 164, 73, 0.38)"
          : "rgba(242, 181, 91, 0.19)";
      context.lineWidth = isSelected ? 9 : 5;
      context.shadowColor = reachesTarget ? "rgba(255, 204, 117, 0.95)" : "rgba(255, 153, 66, 0.74)";
      context.shadowBlur = isSelected ? 16 : 8;
      context.stroke();

      context.shadowBlur = 0;
      context.strokeStyle = reachesTarget ? "rgba(255, 241, 203, 0.95)" : "rgba(255, 209, 146, 0.78)";
      context.lineWidth = isSelected ? 1.7 : 1;
      context.stroke();

      context.setLineDash([2, 10]);
      context.lineDashOffset = this.motionEnabled ? -this.simulationTime * 30 : 0;
      context.strokeStyle = "rgba(255, 250, 225, 0.72)";
      context.lineWidth = 1;
      context.stroke();
      context.restore();
    }

    drawBeamImpact(point, pulse) {
      const { context } = this;
      const radius = 4 + pulse * 2;
      context.save();
      context.shadowColor = "rgba(255, 102, 63, 0.9)";
      context.shadowBlur = 12;
      context.strokeStyle = "rgba(255, 139, 83, 0.92)";
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      context.moveTo(point.x - radius * 1.8, point.y);
      context.lineTo(point.x + radius * 1.8, point.y);
      context.moveTo(point.x, point.y - radius * 1.8);
      context.lineTo(point.x, point.y + radius * 1.8);
      context.stroke();
      context.restore();
    }

    drawMirrorMount(mirror, isSelected) {
      const { context } = this;
      const layout = this.heliostat.getLayout(mirror);
      const halfWidth = layout.panelWidth * 0.5;
      const halfHeight = layout.panelHeight * 0.5;
      const baseWidth = Math.max(26, layout.panelWidth * 0.58);

      context.save();
      context.lineCap = "round";
      context.strokeStyle = "rgba(5, 8, 8, 0.95)";
      context.lineWidth = 8;
      context.beginPath();
      context.moveTo(layout.pivotX, layout.pivotY + 2);
      context.lineTo(layout.pivotX, layout.baseY);
      context.stroke();
      context.strokeStyle = "#69716a";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(layout.pivotX, layout.pivotY + 2);
      context.lineTo(layout.pivotX, layout.baseY);
      context.stroke();

      context.fillStyle = "#131a18";
      context.fillRect(layout.pivotX - baseWidth * 0.5, layout.baseY - 4, baseWidth, 8);
      context.fillStyle = "rgba(190, 195, 176, 0.48)";
      context.fillRect(layout.pivotX - baseWidth * 0.5, layout.baseY - 4, baseWidth, 1);
      context.fillStyle = "#ddaa5e";
      context.beginPath();
      context.arc(layout.pivotX - baseWidth * 0.32, layout.baseY, 1.5, 0, Math.PI * 2);
      context.arc(layout.pivotX + baseWidth * 0.32, layout.baseY, 1.5, 0, Math.PI * 2);
      context.fill();

      context.translate(layout.panelX, layout.panelY);
      context.rotate(mirror.angle);
      const panel = context.createLinearGradient(0, -halfHeight, 0, halfHeight);
      panel.addColorStop(0, isSelected ? "#e4c487" : "#89918a");
      panel.addColorStop(0.24, isSelected ? "#788078" : "#4d5852");
      panel.addColorStop(0.58, "#27322f");
      panel.addColorStop(1, "#111817");
      context.fillStyle = panel;
      context.fillRect(-halfWidth, -halfHeight, layout.panelWidth, layout.panelHeight);
      context.strokeStyle = isSelected ? "rgba(255, 209, 137, 0.95)" : "rgba(188, 198, 180, 0.52)";
      context.lineWidth = isSelected ? 1.5 : 1;
      context.strokeRect(-halfWidth, -halfHeight, layout.panelWidth, layout.panelHeight);
      context.strokeStyle = "rgba(222, 226, 205, 0.32)";
      context.lineWidth = 0.7;
      for (let index = 1; index < 4; index += 1) {
        const x = -halfWidth + layout.panelWidth * (index / 4);
        context.beginPath();
        context.moveTo(x, -halfHeight + 2);
        context.lineTo(x, halfHeight - 2);
        context.stroke();
      }
      context.strokeStyle = "rgba(241, 216, 167, 0.38)";
      context.beginPath();
      context.moveTo(-halfWidth * 0.72, -halfHeight * 0.18);
      context.lineTo(halfWidth * 0.72, -halfHeight * 0.18);
      context.stroke();
      context.restore();

      context.fillStyle = isSelected ? "#f2c37c" : "#a8aea0";
      context.beginPath();
      context.arc(layout.pivotX, layout.pivotY, isSelected ? 4 : 3, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(8, 11, 11, 0.85)";
      context.lineWidth = 1;
      context.stroke();
      context.fillStyle = isSelected ? "#e5bd79" : "rgba(190, 193, 176, 0.65)";
      context.font = "7px sans-serif";
      context.textAlign = "center";
      context.fillText(`M ${mirror.id}`, layout.pivotX, layout.baseY + 13);
    }

    prepareFoundryCache() {
      if (!this.backgroundCacheDirty) {
        return;
      }

      const foregroundContext = this.context;
      this.context = this.backgroundContext;
      try {
        this.context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
        this.context.clearRect(0, 0, this.width, this.height);
        this.drawFoundryBackdrop();
        this.drawFoundryLightShafts(0);
        this.drawFoundryFramework();
        this.drawFoundryPipes();
        this.drawFoundryMachinery(0);
      } finally {
        this.context = foregroundContext;
      }
      this.backgroundCacheDirty = false;
    }

    drawFoundryBackdrop() {
      const { context, width, height } = this;
      const wall = context.createLinearGradient(0, 0, 0, height);
      wall.addColorStop(0, "#0b1011");
      wall.addColorStop(0.48, "#222927");
      wall.addColorStop(1, "#101514");
      context.fillStyle = wall;
      context.fillRect(0, 0, width, height);

      const heatCenterX = width * 0.53;
      const heatCenterY = height * 0.79;
      const heatRadius = Math.max(width, height) * 0.68;
      const heat = context.createRadialGradient(heatCenterX, heatCenterY, 0, heatCenterX, heatCenterY, heatRadius);
      heat.addColorStop(0, "rgba(255, 104, 24, 0.26)");
      heat.addColorStop(0.28, "rgba(202, 71, 22, 0.14)");
      heat.addColorStop(0.68, "rgba(116, 44, 24, 0.06)");
      heat.addColorStop(1, "rgba(12, 16, 16, 0)");
      context.fillStyle = heat;
      context.fillRect(0, 0, width, height);
    }

    drawFurnaceFlicker(intensity) {
      const { context, width, height } = this;
      const machineWidth = Math.min(Math.max(width * 0.2, 105), 225);
      const machineX = width * 0.59;
      const machineY = height * 0.22;
      const machineHeight = height * 0.48;
      const openingX = machineX + machineWidth * 0.16;
      const openingY = machineY + machineHeight * 0.43;
      const openingWidth = machineWidth * 0.68;
      const openingHeight = machineHeight * 0.42;
      const centerX = openingX + openingWidth * 0.5;
      const centerY = openingY + openingHeight * 0.58;
      const glow = context.createRadialGradient(centerX, centerY, 1, centerX, centerY, openingWidth * 0.95);
      glow.addColorStop(0, `rgba(255, 207, 99, ${0.1 + intensity * 0.12})`);
      glow.addColorStop(0.42, `rgba(239, 96, 27, ${0.08 + intensity * 0.08})`);
      glow.addColorStop(1, "rgba(239, 96, 27, 0)");
      context.save();
      context.globalCompositeOperation = "screen";
      context.fillStyle = glow;
      context.fillRect(centerX - openingWidth, centerY - openingHeight, openingWidth * 2, openingHeight * 2);
      context.restore();
    }

    drawFoundryLightShafts(time) {
      const { context, width, height } = this;
      for (let index = 0; index < 4; index += 1) {
        const x = width * (0.13 + index * 0.23) + Math.sin(time * 0.18 + index) * 8;
        const shaft = context.createLinearGradient(x, 0, x + width * 0.07, height * 0.78);
        shaft.addColorStop(0, "rgba(191, 170, 123, 0.09)");
        shaft.addColorStop(0.58, "rgba(185, 140, 75, 0.035)");
        shaft.addColorStop(1, "rgba(181, 109, 49, 0)");
        context.fillStyle = shaft;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x + width * 0.045, 0);
        context.lineTo(x + width * 0.16, height * 0.8);
        context.lineTo(x - width * 0.04, height * 0.8);
        context.closePath();
        context.fill();
      }

      const haze = context.createRadialGradient(width * 0.5, height * 0.55, 1, width * 0.5, height * 0.55, Math.max(width, height) * 0.54);
      haze.addColorStop(0, "rgba(193, 111, 55, 0.035)");
      haze.addColorStop(1, "rgba(7, 10, 10, 0)");
      context.fillStyle = haze;
      context.fillRect(0, 0, width, height);
    }

    drawFoundryFramework() {
      const { context, width, height } = this;
      const beam = context.createLinearGradient(0, 0, 0, height * 0.17);
      beam.addColorStop(0, "#080c0d");
      beam.addColorStop(0.48, "#3b4542");
      beam.addColorStop(1, "#171e1d");
      context.fillStyle = beam;
      context.fillRect(0, height * 0.055, width, height * 0.065);

      context.strokeStyle = "rgba(139, 151, 139, 0.25)";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, height * 0.12);
      context.lineTo(width, height * 0.12);
      context.moveTo(0, height * 0.29);
      context.lineTo(width, height * 0.29);
      context.moveTo(0, height * 0.69);
      context.lineTo(width, height * 0.69);
      context.stroke();

      for (let index = 0; index < 6; index += 1) {
        const x = width * (0.07 + index * 0.18);
        const column = context.createLinearGradient(x, 0, x + width * 0.025, 0);
        column.addColorStop(0, "#111716");
        column.addColorStop(0.5, "#424b47");
        column.addColorStop(1, "#121817");
        context.fillStyle = column;
        context.fillRect(x, height * 0.11, Math.max(8, width * 0.018), height * 0.59);
        context.fillStyle = "rgba(176, 183, 166, 0.18)";
        context.fillRect(x + Math.max(3, width * 0.006), height * 0.12, 1, height * 0.57);
      }

      context.strokeStyle = "rgba(133, 145, 135, 0.18)";
      context.lineWidth = 1;
      context.beginPath();
      for (let index = 0; index < 8; index += 1) {
        const x = width * (index / 8);
        context.moveTo(x, height * 0.12);
        context.lineTo(x + width * 0.11, height * 0.29);
        context.moveTo(x + width * 0.11, height * 0.12);
        context.lineTo(x, height * 0.29);
      }
      context.stroke();

      const catwalk = context.createLinearGradient(0, height * 0.66, 0, height * 0.72);
      catwalk.addColorStop(0, "#49514b");
      catwalk.addColorStop(0.2, "#242b28");
      catwalk.addColorStop(1, "#101514");
      context.fillStyle = catwalk;
      context.fillRect(0, height * 0.68, width, height * 0.045);
      context.fillStyle = "rgba(173, 180, 161, 0.28)";
      context.fillRect(0, height * 0.68, width, 1);
      for (let index = 0; index < 30; index += 1) {
        context.fillStyle = index % 2 === 0 ? "rgba(9, 12, 12, 0.7)" : "rgba(186, 153, 94, 0.25)";
        context.fillRect(width * (index / 30), height * 0.69, width / 60, 2);
      }
    }

    drawFoundryPipes() {
      const { width } = this;
      this.drawPipe([[0.02, 0.23], [0.19, 0.23], [0.19, 0.39], [0.39, 0.39]], Math.max(9, width * 0.018));
      this.drawPipe([[0.43, 0.04], [0.43, 0.19], [0.56, 0.19]], Math.max(7, width * 0.012));
      this.drawPipe([[0.98, 0.2], [0.84, 0.2], [0.84, 0.34], [0.77, 0.34]], Math.max(8, width * 0.016));
      this.drawPipe([[0.05, 0.55], [0.17, 0.55], [0.17, 0.44]], Math.max(7, width * 0.014));
      this.drawPipe([[0.9, 0.47], [0.9, 0.6], [0.78, 0.6]], Math.max(6, width * 0.011));
      this.drawPipe([[0.51, 0.27], [0.51, 0.42]], Math.max(5, width * 0.009));
    }

    drawPipe(points, thickness) {
      const { context, width, height } = this;
      const path = points.map(([x, y]) => [x * width, y * height]);
      context.beginPath();
      context.moveTo(path[0][0], path[0][1]);
      for (let index = 1; index < path.length; index += 1) {
        context.lineTo(path[index][0], path[index][1]);
      }

      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "rgba(4, 7, 8, 0.95)";
      context.lineWidth = thickness + 8;
      context.stroke();

      const metal = context.createLinearGradient(0, path[0][1] - thickness, 0, path[0][1] + thickness);
      metal.addColorStop(0, "#56605b");
      metal.addColorStop(0.24, "#252d2a");
      metal.addColorStop(0.53, "#3b4540");
      metal.addColorStop(1, "#101615");
      context.strokeStyle = metal;
      context.lineWidth = thickness;
      context.stroke();

      context.strokeStyle = "rgba(217, 219, 199, 0.2)";
      context.lineWidth = Math.max(1, thickness * 0.09);
      context.stroke();

      for (let index = 1; index < path.length - 1; index += 1) {
        context.fillStyle = "#141a19";
        context.beginPath();
        context.arc(path[index][0], path[index][1], thickness * 0.65, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = "rgba(177, 184, 168, 0.35)";
        context.lineWidth = 1;
        context.stroke();
        context.fillStyle = "rgba(215, 168, 90, 0.42)";
        context.fillRect(path[index][0] - 1, path[index][1] - 1, 2, 2);
      }

      context.lineCap = "butt";
      context.lineJoin = "miter";
    }

    drawFoundryMachinery(time) {
      const { context, width, height } = this;
      const machineWidth = Math.min(Math.max(width * 0.2, 105), 225);
      const machineX = width * 0.59;
      const machineY = height * 0.22;
      const machineHeight = height * 0.48;
      const machine = context.createLinearGradient(machineX, 0, machineX + machineWidth, 0);
      machine.addColorStop(0, "#111817");
      machine.addColorStop(0.22, "#303936");
      machine.addColorStop(0.55, "#4a524c");
      machine.addColorStop(0.78, "#272f2c");
      machine.addColorStop(1, "#111716");
      context.fillStyle = machine;
      context.fillRect(machineX, machineY, machineWidth, machineHeight);

      context.fillStyle = "#0a0e0e";
      context.fillRect(machineX - 9, machineY + machineHeight - 8, machineWidth + 18, 19);
      context.fillStyle = "rgba(175, 183, 163, 0.4)";
      context.fillRect(machineX - 9, machineY + machineHeight - 8, machineWidth + 18, 2);
      context.fillStyle = "#171e1c";
      context.fillRect(machineX - 6, machineY - 8, machineWidth + 12, 10);
      context.fillStyle = "rgba(180, 186, 169, 0.32)";
      context.fillRect(machineX - 6, machineY - 8, machineWidth + 12, 2);

      const openingX = machineX + machineWidth * 0.16;
      const openingY = machineY + machineHeight * 0.43;
      const openingWidth = machineWidth * 0.68;
      const openingHeight = machineHeight * 0.42;
      const pulse = this.motionEnabled ? (Math.sin(time * 2.4) + 1) * 0.5 : 0.5;
      const furnaceGlow = context.createRadialGradient(
        openingX + openingWidth * 0.5,
        openingY + openingHeight * 0.6,
        1,
        openingX + openingWidth * 0.5,
        openingY + openingHeight * 0.6,
        openingWidth * 0.9,
      );
      furnaceGlow.addColorStop(0, `rgba(255, 206, 93, ${0.72 + pulse * 0.14})`);
      furnaceGlow.addColorStop(0.28, "rgba(239, 96, 27, 0.88)");
      furnaceGlow.addColorStop(0.72, "rgba(124, 32, 16, 0.96)");
      furnaceGlow.addColorStop(1, "#140f0e");
      context.fillStyle = "#090c0c";
      context.fillRect(openingX - 5, openingY - 5, openingWidth + 10, openingHeight + 10);
      context.fillStyle = furnaceGlow;
      context.fillRect(openingX, openingY, openingWidth, openingHeight);

      context.strokeStyle = "rgba(182, 191, 170, 0.42)";
      context.lineWidth = 2;
      context.beginPath();
      for (let index = 1; index < 5; index += 1) {
        const x = openingX + openingWidth * (index / 5);
        context.moveTo(x, openingY);
        context.lineTo(x, openingY + openingHeight);
      }
      context.stroke();

      context.strokeStyle = "rgba(9, 12, 12, 0.92)";
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(machineX + machineWidth * 0.5, machineY + 1);
      context.lineTo(machineX + machineWidth * 0.5, openingY - 8);
      context.stroke();
      context.fillStyle = "rgba(195, 199, 178, 0.34)";
      for (let index = 0; index < 4; index += 1) {
        context.fillRect(machineX + 9 + index * 8, machineY + 12, 3, 5);
      }

      for (let index = 0; index < 6; index += 1) {
        const boltY = machineY + 14 + index * (machineHeight - 28) / 5;
        context.fillStyle = "#111716";
        context.beginPath();
        context.arc(machineX + 7, boltY, 2.1, 0, Math.PI * 2);
        context.arc(machineX + machineWidth - 7, boltY, 2.1, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "rgba(206, 211, 191, 0.48)";
        context.fillRect(machineX + 6, boltY - 0.5, 2, 1);
        context.fillRect(machineX + machineWidth - 8, boltY - 0.5, 2, 1);
      }

      const exhaustX = machineX + machineWidth * 0.72;
      context.fillStyle = "#181f1d";
      context.fillRect(exhaustX, height * 0.03, machineWidth * 0.19, machineY);
      context.fillStyle = "rgba(191, 197, 179, 0.26)";
      context.fillRect(exhaustX, height * 0.03, 2, machineY);
      context.fillRect(exhaustX - 5, machineY - 3, machineWidth * 0.19 + 10, 5);
      context.fillStyle = "rgba(218, 112, 52, 0.34)";
      context.fillRect(exhaustX + 4, height * 0.03, 2, machineY * 0.3);

      const sideGradient = context.createLinearGradient(0, height * 0.28, 0, height * 0.64);
      sideGradient.addColorStop(0, "rgba(63, 72, 66, 0.75)");
      sideGradient.addColorStop(1, "rgba(17, 23, 21, 0.88)");
      context.fillStyle = sideGradient;
      context.fillRect(width * 0.24, height * 0.31, width * 0.12, height * 0.31);
      context.strokeStyle = "rgba(159, 170, 151, 0.3)";
      context.lineWidth = 2;
      context.strokeRect(width * 0.24, height * 0.31, width * 0.12, height * 0.31);
      context.strokeStyle = "rgba(178, 188, 168, 0.25)";
      context.lineWidth = 1;
      for (let index = 0; index < 5; index += 1) {
        const y = height * (0.35 + index * 0.055);
        context.beginPath();
        context.moveTo(width * 0.255, y);
        context.lineTo(width * 0.345, y);
        context.stroke();
      }
    }

    drawFoundryGear(x, y, radius, rotation) {
      const { context } = this;
      context.save();
      context.translate(x, y);
      context.rotate(rotation);
      context.beginPath();
      for (let index = 0; index < 32; index += 1) {
        const radiusScale = index % 4 === 1 || index % 4 === 2 ? 1 : 0.84;
        const angle = (Math.PI * 2 * index) / 32;
        const pointX = Math.cos(angle) * radius * radiusScale;
        const pointY = Math.sin(angle) * radius * radiusScale;
        if (index === 0) {
          context.moveTo(pointX, pointY);
        } else {
          context.lineTo(pointX, pointY);
        }
      }
      context.closePath();

      const steel = context.createLinearGradient(-radius, -radius, radius, radius);
      steel.addColorStop(0, "#525c56");
      steel.addColorStop(0.45, "#252d2a");
      steel.addColorStop(1, "#0c1110");
      context.fillStyle = steel;
      context.fill();
      context.strokeStyle = "rgba(193, 201, 180, 0.48)";
      context.lineWidth = 2;
      context.stroke();

      context.beginPath();
      context.arc(0, 0, radius * 0.65, 0, Math.PI * 2);
      context.fillStyle = "#131a18";
      context.fill();
      context.strokeStyle = "rgba(184, 191, 171, 0.3)";
      context.lineWidth = 2;
      context.stroke();
      context.beginPath();
      context.arc(0, 0, radius * 0.24, 0, Math.PI * 2);
      context.fillStyle = "#090d0d";
      context.fill();
      context.strokeStyle = "rgba(195, 203, 181, 0.42)";
      context.stroke();

      for (let index = 0; index < 8; index += 1) {
        const angle = (Math.PI * 2 * index) / 8;
        context.fillStyle = "#111715";
        context.beginPath();
        context.arc(Math.cos(angle) * radius * 0.77, Math.sin(angle) * radius * 0.77, Math.max(1.3, radius * 0.035), 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }

    drawSlagChannel(phase) {
      const { context, width, height } = this;
      const left = width * 0.2;
      const right = width * 0.86;
      const top = height * 0.77;

      context.beginPath();
      context.moveTo(left, top - height * 0.035);
      context.lineTo(right, top - height * 0.065);
      context.lineTo(width, height);
      context.lineTo(0, height);
      context.closePath();
      const trough = context.createLinearGradient(0, top, 0, height);
      trough.addColorStop(0, "#4a514b");
      trough.addColorStop(0.12, "#1c2421");
      trough.addColorStop(1, "#0a0e0e");
      context.fillStyle = trough;
      context.fill();
      context.strokeStyle = "rgba(174, 181, 161, 0.35)";
      context.lineWidth = 2;
      context.stroke();

      const liquidLeft = left + width * 0.025;
      const liquidRight = right - width * 0.02;
      const liquidTop = top + height * 0.005;
      const waveAmplitude = height * 0.009;
      const waveOffset = this.motionEnabled ? phase * Math.PI * 2 : 0;
      const pool = context.createLinearGradient(0, liquidTop, 0, height);
      pool.addColorStop(0, "#f09432");
      pool.addColorStop(0.2, "#c94a19");
      pool.addColorStop(0.64, "#661b12");
      pool.addColorStop(1, "#1c1110");

      context.save();
      context.beginPath();
      context.moveTo(liquidLeft, liquidTop);
      for (let step = 0; step <= 28; step += 1) {
        const ratio = step / 28;
        const x = liquidLeft + (liquidRight - liquidLeft) * ratio;
        const wave = Math.sin(ratio * 12 + waveOffset * 1.5) * waveAmplitude + Math.sin(ratio * 25 - waveOffset) * waveAmplitude * 0.34;
        context.lineTo(x, liquidTop + wave);
      }
      context.lineTo(liquidRight, height);
      context.lineTo(liquidLeft, height);
      context.closePath();
      context.clip();
      context.fillStyle = pool;
      context.fillRect(liquidLeft, liquidTop - waveAmplitude * 2, liquidRight - liquidLeft, height - liquidTop + waveAmplitude * 2);

      const glowX = liquidLeft + (liquidRight - liquidLeft) * 0.5;
      const glow = context.createRadialGradient(glowX, liquidTop, 0, glowX, liquidTop, width * 0.39);
      glow.addColorStop(0, "rgba(255, 207, 99, 0.52)");
      glow.addColorStop(0.45, "rgba(250, 116, 36, 0.18)");
      glow.addColorStop(1, "rgba(215, 58, 18, 0)");
      context.fillStyle = glow;
      context.fillRect(liquidLeft, liquidTop, liquidRight - liquidLeft, height - liquidTop);

      context.strokeStyle = "rgba(255, 202, 101, 0.58)";
      context.lineWidth = Math.max(1, height * 0.004);
      context.beginPath();
      for (let step = 0; step <= 28; step += 1) {
        const ratio = step / 28;
        const x = liquidLeft + (liquidRight - liquidLeft) * ratio;
        const wave = Math.sin(ratio * 12 + waveOffset * 1.5) * waveAmplitude + Math.sin(ratio * 25 - waveOffset) * waveAmplitude * 0.34;
        if (step === 0) {
          context.moveTo(x, liquidTop + wave);
        } else {
          context.lineTo(x, liquidTop + wave);
        }
      }
      context.stroke();

      for (let index = 0; index < 5; index += 1) {
        const flow = (phase + index * 0.21) % 1;
        const streakX = liquidLeft + (liquidRight - liquidLeft) * flow;
        const streakY = liquidTop + height * (0.1 + (index % 3) * 0.1);
        context.strokeStyle = `rgba(255, 195, 87, ${0.12 + (index % 2) * 0.12})`;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(streakX, streakY);
        context.lineTo(streakX + width * 0.05, streakY + height * 0.008);
        context.stroke();
      }
      context.restore();
    }

    drawCoolingCrust() {
      const { context } = this;
      const pulse = (Math.sin(this.simulationTime * 4) + 1) * 0.5;
      for (const hazard of this.hazards) {
        const x = hazard.x * this.width;
        const y = hazard.y * this.height;
        const width = hazard.width * this.width;
        const height = hazard.height * this.height;
        context.save();
        context.beginPath();
        context.moveTo(x + width * 0.12, y);
        context.lineTo(x + width * 0.82, y + height * 0.04);
        context.lineTo(x + width, y + height * 0.45);
        context.lineTo(x + width * 0.78, y + height);
        context.lineTo(x + width * 0.16, y + height * 0.9);
        context.lineTo(x, y + height * 0.42);
        context.closePath();
        const crust = context.createLinearGradient(x, y, x + width, y + height);
        crust.addColorStop(0, "#49504b");
        crust.addColorStop(0.5, "#252d29");
        crust.addColorStop(1, "#111715");
        context.fillStyle = crust;
        context.fill();
        context.strokeStyle = `rgba(246, 139, 67, ${0.22 + pulse * 0.24})`;
        context.lineWidth = 1;
        context.stroke();
        context.strokeStyle = `rgba(255, 171, 83, ${0.2 + pulse * 0.2})`;
        context.beginPath();
        context.moveTo(x + width * 0.21, y + height * 0.25);
        context.lineTo(x + width * 0.43, y + height * 0.51);
        context.lineTo(x + width * 0.33, y + height * 0.79);
        context.moveTo(x + width * 0.7, y + height * 0.15);
        context.lineTo(x + width * 0.59, y + height * 0.43);
        context.lineTo(x + width * 0.82, y + height * 0.67);
        context.stroke();
        context.fillStyle = `rgba(255, 188, 106, ${0.45 + pulse * 0.4})`;
        context.font = "bold 8px sans-serif";
        context.textAlign = "center";
        context.fillText("!", x + width * 0.5, y - 3);
        context.restore();
      }
    }

    drawCollectorPaths() {
      const { context } = this;
      context.save();
      context.lineCap = "round";
      for (const collector of this.collectors) {
        for (const [pathIndex, points] of collector.data.paths.entries()) {
          const segments = points.length * 10;
          const centers = [];
          for (let step = 0; step <= segments; step += 1) {
            centers.push(this.getCollectorPathPoint(points, (step / segments) * points.length));
          }
          const isActive = pathIndex === collector.data.pathIndex;
          const isSelected = collector === this.collectors[this.selectedCollectorIndex];
          const railGap = Math.max(2.5, Math.min(4, this.height * 0.004));
          context.setLineDash(isActive ? [] : [4, 7]);
          for (const railSide of [-1, 1]) {
            context.beginPath();
            centers.forEach((point, index) => {
              const previous = centers[(index - 1 + segments) % segments];
              const next = centers[(index + 1) % segments];
              const tangentX = next.x - previous.x;
              const tangentY = next.y - previous.y;
              const tangentLength = Math.hypot(tangentX, tangentY) || 1;
              const offsetX = -(tangentY / tangentLength) * railGap * railSide;
              const offsetY = (tangentX / tangentLength) * railGap * railSide;
              if (index === 0) {
                context.moveTo(point.x + offsetX, point.y + offsetY);
              } else {
                context.lineTo(point.x + offsetX, point.y + offsetY);
              }
            });
            context.closePath();
            context.lineWidth = isSelected && isActive ? 1.8 : 1.1;
            context.strokeStyle = isActive
              ? collector.data.illuminated
                ? "rgba(248, 192, 106, 0.46)"
                : isSelected
                  ? "rgba(199, 183, 142, 0.38)"
                  : "rgba(199, 183, 142, 0.24)"
              : "rgba(199, 183, 142, 0.12)";
            context.stroke();
          }

          if (isActive) {
            context.setLineDash([]);
            context.beginPath();
            const tieSpacing = Math.max(8, Math.floor(segments / 12));
            for (let index = 0; index < segments; index += tieSpacing) {
              const point = centers[index];
              const previous = centers[(index - 1 + segments) % segments];
              const next = centers[(index + 1) % segments];
              const tangentX = next.x - previous.x;
              const tangentY = next.y - previous.y;
              const tangentLength = Math.hypot(tangentX, tangentY) || 1;
              const offsetX = -(tangentY / tangentLength) * railGap;
              const offsetY = (tangentX / tangentLength) * railGap;
              context.moveTo(point.x - offsetX, point.y - offsetY);
              context.lineTo(point.x + offsetX, point.y + offsetY);
            }
            context.lineWidth = 1;
            context.strokeStyle = "rgba(160, 164, 146, 0.2)";
            context.stroke();
          }
        }
      }
      context.restore();
    }

    drawCollectors() {
      const { context } = this;
      for (const collector of this.collectors) {
        const x = collector.previousX + (collector.x - collector.previousX) * this.interpolationAlpha;
        const y = collector.previousY + (collector.y - collector.previousY) * this.interpolationAlpha;
        const centerX = x + collector.width * 0.5;
        const centerY = y + collector.height * 0.5;
        const isIlluminated = collector.data.illuminated;
        const glowRadius = collector.width * 0.9;

        if (isIlluminated) {
          const glow = context.createRadialGradient(centerX, centerY, 1, centerX, centerY, glowRadius);
          glow.addColorStop(0, "rgba(255, 207, 123, 0.48)");
          glow.addColorStop(0.35, "rgba(245, 163, 67, 0.2)");
          glow.addColorStop(1, "rgba(245, 140, 50, 0)");
          context.fillStyle = glow;
          context.beginPath();
          context.arc(centerX, centerY, glowRadius, 0, Math.PI * 2);
          context.fill();
        }

        context.save();
        context.translate(centerX, centerY);
        context.rotate(collector.data.angle);
        const halfWidth = collector.width * 0.5;
        const halfHeight = collector.height * 0.5;
        const chassis = context.createLinearGradient(0, -halfHeight, 0, halfHeight);
        chassis.addColorStop(0, isIlluminated ? "#d7b371" : "#7f8980");
        chassis.addColorStop(0.28, "#3d4943");
        chassis.addColorStop(1, "#111817");
        context.fillStyle = "#080c0c";
        context.fillRect(-halfWidth, -halfHeight * 0.55, collector.width, collector.height * 0.72);
        context.fillStyle = chassis;
        context.fillRect(-halfWidth * 0.84, -halfHeight * 0.5, collector.width * 0.8, collector.height * 0.52);
        context.strokeStyle = isIlluminated ? "rgba(255, 214, 137, 0.92)" : "rgba(185, 194, 177, 0.66)";
        context.lineWidth = 1;
        context.strokeRect(-halfWidth * 0.84, -halfHeight * 0.5, collector.width * 0.8, collector.height * 0.52);

        context.fillStyle = "#151c1a";
        for (const wheelX of [-halfWidth * 0.56, halfWidth * 0.43]) {
          context.beginPath();
          context.arc(wheelX, halfHeight * 0.28, Math.max(2, collector.height * 0.17), 0, Math.PI * 2);
          context.fill();
          context.strokeStyle = "rgba(187, 192, 177, 0.54)";
          context.stroke();
        }

        context.fillStyle = isIlluminated ? "#fff0bc" : "#c88646";
        context.shadowColor = isIlluminated ? "rgba(255, 194, 93, 0.95)" : "rgba(223, 128, 57, 0.55)";
        context.shadowBlur = isIlluminated ? 12 : 4;
        context.beginPath();
        context.arc(halfWidth * 0.48, -halfHeight * 0.05, Math.max(2, collector.height * 0.12), 0, Math.PI * 2);
        context.fill();
        context.restore();

        context.save();
        context.fillStyle = isIlluminated ? "#f5cc80" : "rgba(202, 202, 181, 0.74)";
        context.font = "6px sans-serif";
        context.textAlign = "center";
        const number = collector.id.slice(-2);
        const label = isIlluminated
          ? `C${number} · ${collector.data.continuousIlluminationDuration.toFixed(1)}s`
          : `C${number}`;
        context.fillText(label, centerX, y - 4);
        context.restore();
      }
    }

    drawFoundrySparks(interpolationAlpha) {
      const { context } = this;
      for (const particle of this.entityManager.getAll()) {
        if (particle.kind !== "ember" || !particle.active) {
          continue;
        }

        const x = particle.previousX + (particle.x - particle.previousX) * interpolationAlpha;
        const y = particle.previousY + (particle.y - particle.previousY) * interpolationAlpha;
        const size = particle.data.size;
        const alpha = particle.data.opacity === undefined ? 0.5 : particle.data.opacity;
        context.strokeStyle = `rgba(255, 184, 84, ${alpha * 0.6})`;
        context.lineWidth = Math.max(1, size * 0.55);
        context.beginPath();
        context.moveTo(x + size * 0.5, y + size * 0.5);
        context.lineTo(particle.previousX + size * 0.5, particle.previousY + size * 2);
        context.stroke();

        context.fillStyle = `rgba(255, 150, 64, ${alpha})`;
        context.beginPath();
        context.arc(x + size * 0.5, y + size * 0.5, size * 0.5, 0, Math.PI * 2);
        context.fill();
      }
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
    const foundrySector = document.querySelector("#foundry-sector");
    const foundryCoordinateSector = document.querySelector("#foundry-coordinate-sector");
    const foundryZoneCode = document.querySelector("#foundry-zone-code");
    const localTime = document.querySelector("#local-time");
    const mirrorSelectedLabel = document.querySelector("#mirror-selected-label");
    const mirrorAngle = document.querySelector("#mirror-angle");
    const mirrorAlignment = document.querySelector("#mirror-alignment");
    const mirrorAlignmentTrack = document.querySelector(".mirror-alignment-track");
    const mirrorAlignmentFill = document.querySelector("#mirror-alignment-fill");
    const mirrorBeamStatus = document.querySelector("#beam-status");
    const receiverTargetStatus = document.querySelector("#receiver-target-status");
    const foundryReceiverStatus = document.querySelector("#foundry-receiver-status");
    const foundryObjectiveHeading = document.querySelector("#foundry-objective-heading");
    const foundryObjectiveCopy = document.querySelector("#foundry-objective-copy");
    const collectorActiveCount = document.querySelector("#collector-active-count");
    const collectorSelectedLabel = document.querySelector("#collector-selected-label");
    const collectorReadouts = new Map(
      Array.from(document.querySelectorAll("[data-collector-status]"))
        .map((readout) => [readout.dataset.collectorStatus, readout]),
    );
    const energyValue = document.querySelector("#energy-value");
    const energyFill = document.querySelector("#energy-fill");
    const energyMeter = document.querySelector(".energy-meter");
    const scoreValue = document.querySelector("#score-value");
    const timerValue = document.querySelector("#timer-value");
    const actionValue = document.querySelector("#action-value");
    const gravityValue = document.querySelector("#gravity-value");
    const runObjective = document.querySelector("#run-objective");
    const objectiveFill = document.querySelector("#objective-fill");
    const runFeedback = document.querySelector("#run-feedback");
    const gameOverlay = document.querySelector("#game-overlay");
    const gameOverlayCode = document.querySelector("#game-overlay-code");
    const gameOverlayTitle = document.querySelector("#game-overlay-title");
    const gameOverlayCopy = document.querySelector("#game-overlay-copy");
    const gameOverlayActions = document.querySelector("#game-overlay-actions");
    const audioMuted = document.querySelector("#audio-muted");
    const audioVolume = document.querySelector("#audio-volume");
    let activeLevelIndex = 0;
    let activeViewName = "play";
    let mirrorHudState = "";
    let collectorHudState = "";
    let runHudState = "";
    let runStateCache = "";

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let motionPreferenceOverridden = false;

    function updateMirrorHud() {
      const mirror = game.heliostat.getSelectedMirror();
      const beamReadings = game.heliostat.getMirrors().map((candidate) => ({
        mirror: candidate,
        beam: game.heliostat.getBeamState(candidate),
      }));
      const beam = beamReadings[game.heliostat.selectedIndex].beam;
      const illuminatedMirror = beamReadings.find((reading) => reading.beam.targetHit);
      const receivers = game.heliostat.getReceivers();
      const litTargetCount = receivers.filter((unusedTarget, targetIndex) => beamReadings.some(
        (reading) => reading.beam.targetHit && reading.beam.targetIndex === targetIndex,
      )).length;
      const targetIlluminated = litTargetCount > 0;
      const allTargetsIlluminated = litTargetCount === receivers.length;
      const orientation = ((mirror.angle * 180 / Math.PI) % 180 + 180) % 180;
      const alignment = Math.round(beam.alignment * 100);
      const beamStatus = beam.incomingBlocked
        ? `SOURCE BLOCKED · ${beam.incomingObstacleName}`
        : beam.reflectedBlocked
          ? `REFLECTION BLOCKED · ${beam.reflectedObstacleName}`
          : beam.targetHit
            ? "TARGET ILLUMINATED"
            : alignment >= 98
              ? "CLEAR PATH · TARGET MISSED"
              : "BEAM MISALIGNED";
      const beamState = beam.incomingBlocked || beam.reflectedBlocked
        ? "blocked"
        : beam.targetHit
          ? "lit"
          : "aiming";
      const illuminatedMirrorId = illuminatedMirror ? illuminatedMirror.mirror.id : "";
      const state = `${mirror.id}:${Math.round(orientation)}:${alignment}:${beamState}:${beamStatus}:${illuminatedMirrorId}:${litTargetCount}`;
      if (state === mirrorHudState) {
        return;
      }
      mirrorHudState = state;

      mirrorSelectedLabel.textContent = `MIRROR ${mirror.id}`;
      mirrorAngle.textContent = `${String(Math.round(orientation)).padStart(3, "0")}°`;
      mirrorAlignment.textContent = `${alignment}%`;
      mirrorAlignmentTrack.setAttribute("aria-valuenow", String(alignment));
      mirrorAlignmentFill.style.width = `${alignment}%`;
      mirrorBeamStatus.dataset.state = beamState;
      mirrorBeamStatus.querySelector("span").textContent = beamStatus;
      receiverTargetStatus.dataset.state = targetIlluminated ? "lit" : "unlit";
      receiverTargetStatus.textContent = targetIlluminated
        ? receivers.length > 1
          ? `${litTargetCount}/${receivers.length} TARGETS LIT`
          : `TARGET LIT · MIRROR ${illuminatedMirror.mirror.id}`
        : "TARGETS UNLIT · NO BEAM";
      foundryReceiverStatus.textContent = `${litTargetCount}/${receivers.length} TARGET${receivers.length === 1 ? "" : "S"} ACTIVE`;
      foundryReceiverStatus.dataset.state = allTargetsIlluminated ? "lit" : targetIlluminated ? "aiming" : beamState === "blocked" ? "blocked" : "aiming";
      foundryObjectiveHeading.textContent = targetIlluminated
        ? "FURNACE RECEIVER ACTIVE."
        : "ILLUMINATE THE RECEIVER.";
      foundryObjectiveCopy.textContent = targetIlluminated
        ? "A clear beam is heating the Crucible."
        : "Find a clear route around the pipes and machinery.";
      document.querySelectorAll("[data-mirror-select]").forEach((button) => {
        const selected = Number(button.dataset.mirrorSelect) === game.heliostat.selectedIndex;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }

    game.setMirrorChangeHandler(updateMirrorHud);

    function updateCollectorHud() {
      const activeCollectors = game.collectors.filter((collector) => collector.data.illuminated);
      const state = game.collectors
        .map((collector) => `${collector.id}:${collector.data.illuminated}:${collector.data.health}:${Math.floor(collector.data.illuminationDuration * 10)}`)
        .join("|") + `:${game.selectedCollectorIndex}`;
      if (state === collectorHudState) {
        return;
      }
      collectorHudState = state;
      collectorActiveCount.textContent = `${activeCollectors.length} / ${game.collectors.length} ACTIVE`;
      const selectedCollector = game.collectors[game.selectedCollectorIndex];
      collectorSelectedLabel.textContent = `TRACK CONTROL · COLLECTOR ${selectedCollector.id.slice(-2)}`;

      for (const collector of game.collectors) {
        const readout = collectorReadouts.get(collector.id);
        const illuminated = collector.data.illuminated;
        readout.dataset.state = collector.data.health <= 0
          ? "disabled"
          : illuminated
            ? "lit"
            : "idle";
        readout.dataset.selected = String(collector === selectedCollector);
        readout.setAttribute("aria-pressed", String(collector === selectedCollector));
        readout.querySelector(".collector-state").textContent = collector.data.health <= 0
          ? "DISABLED"
          : illuminated
            ? "ILLUMINATED"
            : collector.data.disabledTime > 0
              ? "SERVICE"
              : "WAITING";
        readout.querySelector(".collector-duration").textContent = `${collector.data.illuminationDuration.toFixed(1)}s`;
      }
    }

    game.setCollectorChangeHandler(updateCollectorHud);
    updateCollectorHud();

    function updateRunHud() {
      const remaining = Math.max(0, Math.ceil(game.currentLevel.timeLimit - game.runElapsed));
      const minutes = Math.floor(remaining / 60);
      const seconds = String(remaining % 60).padStart(2, "0");
      const energyPercent = Math.round((game.energy / game.energyCapacity) * 100);
      const litTargets = game.heliostat.getReceivers().map((unusedTarget, targetIndex) => (
        game.heliostat.getMirrors().some((mirror) => {
          const beam = game.heliostat.getBeamState(mirror);
          return beam.targetHit && beam.targetIndex === targetIndex;
        })
      ));
      const targetProgress = game.currentLevel.requiredTargets.length === 0
        ? 1
        : game.currentLevel.requiredTargets.reduce(
          (total, targetIndex) => total + Math.min(
            1,
            game.receiverHoldDurations[targetIndex] / game.currentLevel.targetHold,
          ),
          0,
        ) / game.currentLevel.requiredTargets.length;
      const collectorProgress = game.currentLevel.requiredCollectors.reduce((total, id) => {
        const collector = game.entityManager.get(id);
        return total + Math.min(1, collector.data.illuminationDuration / game.currentLevel.collectorHold);
      }, 0) / game.currentLevel.requiredCollectors.length;
      const objectiveProgress = Math.min(targetProgress, collectorProgress);
      const selectedCollector = game.collectors[game.selectedCollectorIndex];
      const state = [
        energyPercent,
        Math.floor(game.score),
        minutes,
        seconds,
        game.actionCount,
        game.gravity.name,
        game.runState,
        Math.floor(objectiveProgress * 100),
        game.runFeedback,
        selectedCollector ? selectedCollector.data.pathIndex : 0,
        litTargets.join(""),
      ].join(":");
      if (state === runHudState) {
        return;
      }
      runHudState = state;
      energyValue.textContent = `${energyPercent}%`;
      energyFill.style.width = `${energyPercent}%`;
      energyMeter.setAttribute("aria-valuenow", String(energyPercent));
      scoreValue.textContent = String(Math.floor(game.score)).padStart(6, "0");
      timerValue.textContent = `${String(minutes).padStart(2, "0")}:${seconds}`;
      actionValue.textContent = `${game.actionCount % 5} / 5`;
      gravityValue.textContent = game.gravity.name;
      runObjective.textContent = game.currentLevel.objective;
      objectiveFill.style.width = `${Math.floor(objectiveProgress * 100)}%`;
      runFeedback.textContent = game.runFeedback;
    }

    function setOverlayAction(label, action, primary) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.className = primary ? "button button-primary" : "text-button";
      button.textContent = label;
      gameOverlayActions.append(button);
    }

    function updateRunOverlay() {
      if (game.runState === runStateCache) {
        return;
      }
      runStateCache = game.runState;
      if (game.runState === "paused" || game.runState === "victory" || game.runState === "defeat") {
        gameOverlay.hidden = false;
        gameOverlayActions.replaceChildren();
        if (game.runState === "paused") {
          gameOverlayCode.textContent = "PAUSED";
          gameOverlayTitle.textContent = "SHIFT PAUSED.";
          gameOverlayCopy.textContent = "The field is stable. Resume when you are ready.";
          setOverlayAction("RESUME", "resume", true);
          setOverlayAction("RESTART RUN", "restart", false);
        } else if (game.runState === "victory") {
          gameOverlayCode.textContent = "OBJECTIVE COMPLETE";
          gameOverlayTitle.textContent = "CRUCIBLE STABLE.";
          gameOverlayCopy.textContent = `Transfer complete. Final score ${Math.floor(game.score).toLocaleString("en-US")}.`;
          if (game.currentLevelIndex + 1 < LEVELS.length) {
            setOverlayAction("NEXT SECTOR", "next-level", true);
          }
          setOverlayAction("REPLAY", "restart", false);
          setOverlayAction("MENU", "exit-foundry", false);
        } else {
          gameOverlayCode.textContent = "RUN TERMINATED";
          gameOverlayTitle.textContent = "FIELD LOST.";
          gameOverlayCopy.textContent = `The transfer failed. Final score ${Math.floor(game.score).toLocaleString("en-US")}.`;
          setOverlayAction("RETRY", "restart", true);
          setOverlayAction("MENU", "exit-foundry", false);
        }
        const firstAction = gameOverlayActions.querySelector("button");
        if (firstAction) {
          firstAction.focus({ preventScroll: true });
        }
      } else {
        gameOverlay.hidden = true;
      }
    }

    game.setHudChangeHandler(updateRunHud);
    game.setRunStateChangeHandler(() => {
      runStateCache = "";
      updateRunOverlay();
      updateRunHud();
    });
    updateRunHud();
    updateRunOverlay();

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
      foundrySector.textContent = String(levelIndex + 1).padStart(2, "0");
      foundryCoordinateSector.textContent = String(levelIndex + 1).padStart(2, "0");
      foundryZoneCode.textContent = `G-17 / ${String(levelIndex + 1).padStart(2, "0")}`;
      foundryObjectiveHeading.textContent = level.objective;
      foundryObjectiveCopy.textContent = level.description;
    }

    function changeView(viewName, moveFocus) {
      const viewDetails = VIEW_DETAILS[viewName];
      const activeView = document.querySelector(`#${viewName}-view`);
      if (!viewDetails || !activeView) {
        throw new Error(`Unknown menu view: ${viewName}`);
      }

      activeViewName = viewName;
      const isFoundry = viewName === "foundry";
      game.setScene(isFoundry ? "foundry" : "menu");
      game.notifyMirrorChange();
      shell.classList.toggle("foundry-mode", isFoundry);
      views.forEach((view) => {
        const isActive = view === activeView;
        view.classList.toggle("is-active", isActive);
        view.setAttribute("aria-hidden", String(!isActive));
        view.inert = !isActive;
      });

      const selectedNavigationView = viewName === "briefing" || isFoundry ? "play" : viewName;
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

      const mirrorSelectButton = target.closest("[data-mirror-select]");
      if (mirrorSelectButton instanceof HTMLButtonElement) {
        game.selectMirror(Number(mirrorSelectButton.dataset.mirrorSelect));
        return;
      }

      const mirrorRotateButton = target.closest("[data-mirror-rotate]");
      if (mirrorRotateButton instanceof HTMLButtonElement) {
        game.rotateMirror(Number(mirrorRotateButton.dataset.mirrorRotate));
        return;
      }

      const mirrorAlignButton = target.closest("[data-action='mirror-align']");
      if (mirrorAlignButton instanceof HTMLButtonElement) {
        game.alignMirror();
        return;
      }

      const collectorReadout = target.closest("[data-collector-status]");
      if (collectorReadout instanceof HTMLElement) {
        const index = game.collectors.findIndex((collector) => collector.id === collectorReadout.dataset.collectorStatus);
        game.selectCollector(index);
        return;
      }

      const actionButton = target.closest("[data-action]");
      if (actionButton instanceof HTMLButtonElement) {
        switch (actionButton.dataset.action) {
          case "pause":
            game.pause();
            return;
          case "resume":
            game.resume();
            return;
          case "restart":
            game.restart();
            return;
          case "track-switch":
            game.switchCollectorTrack();
            return;
          case "next-level":
            if (game.currentLevelIndex + 1 < LEVELS.length) {
              updateLevel(game.currentLevelIndex + 1);
              game.beginLevel(activeLevelIndex);
              changeView("foundry", true);
            }
            return;
          default:
            break;
        }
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

      const exitButton = target.closest("[data-action='exit-foundry']");
      if (exitButton instanceof HTMLButtonElement) {
        changeView("play", true);
        return;
      }

      const deploymentButton = target.closest("[data-action='deployment']");
      if (deploymentButton instanceof HTMLButtonElement) {
        game.beginLevel(activeLevelIndex);
        changeView("foundry", true);
      }
    });

    motionPreference.addEventListener("change", (event) => {
      if (!motionPreferenceOverridden) {
        setMotionPreference(event.matches);
      }
    });

    reducedMotion.addEventListener("change", () => {
      motionPreferenceOverridden = true;
      setMotionPreference(reducedMotion.checked);
    });

    accentLevel.addEventListener("input", () => {
      const intensity = Number(accentLevel.value) / 100;
      shell.style.setProperty("--accent-strength", String(intensity));
      accentLevel.nextElementSibling.value = `${accentLevel.value}%`;
    });

    audioMuted.addEventListener("change", () => {
      game.audio.setMuted(audioMuted.checked);
    });

    audioVolume.addEventListener("input", () => {
      const volume = Number(audioVolume.value) / 100;
      game.audio.setVolume(volume);
      audioVolume.nextElementSibling.value = `${audioVolume.value}%`;
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (activeViewName === "foundry" && game.runState === "playing") {
          game.pause();
        } else if (activeViewName !== "play") {
          changeView("play", true);
        }
        return;
      }

      if (
        activeViewName !== "foundry"
        || game.runState !== "playing"
        || event.target instanceof HTMLInputElement
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "a" || key === "arrowleft") {
        game.rotateMirror(-1);
        event.preventDefault();
      } else if (key === "d" || key === "arrowright") {
        game.rotateMirror(1);
        event.preventDefault();
      } else if (key === "t") {
        game.switchCollectorTrack();
        event.preventDefault();
      } else if (key === "p") {
        game.pause();
        event.preventDefault();
      } else if (/^[1-3]$/.test(key)) {
        game.selectCollector(Number(key) - 1);
        event.preventDefault();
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
    updateMirrorHud();
    updateLocalTime();
    window.setInterval(updateLocalTime, 1000);
  }

  initializeGame();
})();