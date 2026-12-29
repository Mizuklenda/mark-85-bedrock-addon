import {
  EntityComponentTypes,
  EquipmentSlot,
  GameMode,
  system,
  world,
} from "@minecraft/server";

const ARMOR_ID = "imb:reator_arc";
const RESISTANCE_AMPLIFIER = 2; // Resistência III
const EFFECT_DURATION_TICKS = 40;
const FALL_DURATION_TICKS = 30;
const FLIGHT_TAG = "imb_mark85_active";
const ANIM_CONTROLLER = "imb_mark85_flight";

// Velocidades ajustadas para voo rápido estilo Homem de Ferro
const FLY_FORWARD_SPEED = 1.05;     // Segurando Pular no ar
const FLY_SPRINT_SPEED = 1.85;      // Correndo no ar (turbo)
const FLY_UP_BOOST = 0.62;          // Sustentação mínima ao segurar Pular
const FLY_UP_MAX = 1.15;            // Subida máxima ao olhar para cima + Pular
const FLY_DESCEND_GLIDE = 0.18;     // Deslocamento horizontal leve ao pousar

// Estado em memória por jogador
const mayflyState = new Map();       // player.id -> "supported" | "unsupported"
const flightEnabled = new Map();     // player.id -> boolean
const flyingAnimActive = new Map();  // player.id -> boolean
const tickCounter = { value: 0 };

function isWearingMark85(player) {
  const equippable = player.getComponent(EntityComponentTypes.Equippable);
  if (!equippable) return false;
  const chestItem = equippable.getEquipment(EquipmentSlot.Chest);
  return chestItem?.typeId === ARMOR_ID;
}

function getPlayerGameMode(player) {
  try {
    return player.getGameMode();
  } catch {
    return GameMode.Survival;
  }
}

function trySetMayfly(player, enable) {
  const id = player.id;
  if (mayflyState.get(id) === "unsupported") return false;

  try {
    const res = player.runCommand(`ability @s mayfly ${enable ? "true" : "false"}`);
    if (res && res.successCount > 0) {
      mayflyState.set(id, "supported");
      return true;
    }
    mayflyState.set(id, "unsupported");
    return false;
  } catch {
    mayflyState.set(id, "unsupported");
    return false;
  }
}

function setFlightAnimation(player, shouldFly) {
  const id = player.id;
  const wasFlying = flyingAnimActive.get(id) === true;
  if (shouldFly === wasFlying) return;

  flyingAnimActive.set(id, shouldFly);
  try {
    if (shouldFly) {
      player.playAnimation("animation.mark_85.flying", {
        controller: ANIM_CONTROLLER,
        blendOutTime: 0.22,
        stopExpression: "query.is_on_ground || query.is_in_water || query.is_riding",
      });
    } else {
      player.playAnimation("animation.mark_85.idle", {
        controller: ANIM_CONTROLLER,
        blendOutTime: 0.2,
        stopExpression: "1",
      });
    }
  } catch {
    // Fallback silencioso caso o cliente/versão não aceite playAnimation
  }
}

function safeSpawnParticle(dimension, particleId, location) {
  try {
    dimension.spawnParticle(particleId, location);
  } catch {
    // Ignora caso o chunk não esteja carregado
  }
}

function spawnThrusterParticles(player, isBoosting) {
  const dim = player.dimension;
  const loc = player.location;
  const rot = player.getRotation();
  const yawRad = (rot.y * Math.PI) / 180;

  // Vetores unitários no plano horizontal
  const fwdX = -Math.sin(yawRad);
  const fwdZ = Math.cos(yawRad);
  const rightX = -Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  // Propulsores posicionados atrás/abaixo do corpo horizontalizado
  const footSpread = 0.22;
  const handSpread = 0.44;
  const backOffsetFoot = isBoosting ? 0.9 : 0.45;
  const backOffsetHand = isBoosting ? 0.55 : 0.3;

  const leftFoot = {
    x: loc.x - rightX * footSpread - fwdX * backOffsetFoot,
    y: loc.y + (isBoosting ? 0.55 : 0.15),
    z: loc.z - rightZ * footSpread - fwdZ * backOffsetFoot,
  };
  const rightFoot = {
    x: loc.x + rightX * footSpread - fwdX * backOffsetFoot,
    y: loc.y + (isBoosting ? 0.55 : 0.15),
    z: loc.z + rightZ * footSpread - fwdZ * backOffsetFoot,
  };
  const leftHand = {
    x: loc.x - rightX * handSpread - fwdX * backOffsetHand,
    y: loc.y + (isBoosting ? 0.95 : 0.8),
    z: loc.z - rightZ * handSpread - fwdZ * backOffsetHand,
  };
  const rightHand = {
    x: loc.x + rightX * handSpread - fwdX * backOffsetHand,
    y: loc.y + (isBoosting ? 0.95 : 0.8),
    z: loc.z + rightZ * handSpread - fwdZ * backOffsetHand,
  };

  // Fogo nos pés e brilho azul (repulsores Stark) nas mãos
  safeSpawnParticle(dim, "minecraft:basic_flame_particle", leftFoot);
  safeSpawnParticle(dim, "minecraft:basic_flame_particle", rightFoot);
  safeSpawnParticle(dim, "minecraft:blue_flame_particle", leftHand);
  safeSpawnParticle(dim, "minecraft:blue_flame_particle", rightHand);

  if (isBoosting || tickCounter.value % 3 === 0) {
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", leftFoot);
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", rightFoot);
  }
}

function handleFallbackFlight(player) {
  const mode = getPlayerGameMode(player);
  if (mode === GameMode.Creative || mode === GameMode.Spectator) return false;

  if (player.isOnGround) return false;

  const isJumping = player.isJumping;
  const isSneaking = player.isSneaking;
  const isSprinting = player.isSprinting;
  const view = player.getViewDirection();

  if (isJumping && isSprinting) {
    // Modo TURBO supersônico
    const verticalLift = Math.max(0.35, Math.min(FLY_UP_MAX, 0.45 + view.y * 0.95));
    player.applyKnockback(
      { x: view.x * FLY_SPRINT_SPEED, z: view.z * FLY_SPRINT_SPEED },
      verticalLift
    );
    return true;
  }

  if (isJumping) {
    // Subida + avanço rápido na direção do olhar
    const verticalLift = Math.max(FLY_UP_BOOST, Math.min(FLY_UP_MAX, 0.65 + view.y * 0.55));
    player.applyKnockback(
      { x: view.x * FLY_FORWARD_SPEED, z: view.z * FLY_FORWARD_SPEED },
      verticalLift
    );
    return true;
  }

  if (isSprinting) {
    // Cruzeiro rápido horizontal na direção do olhar
    const levelLift = Math.max(0.05, Math.min(0.85, view.y * 1.05 + 0.14));
    player.applyKnockback(
      { x: view.x * FLY_SPRINT_SPEED, z: view.z * FLY_SPRINT_SPEED },
      levelLift
    );
    return true;
  }

  if (isSneaking) {
    // Descida controlada para pouso
    player.addEffect("slow_falling", FALL_DURATION_TICKS, {
      amplifier: 0,
      showParticles: false,
    });
    player.applyKnockback(
      { x: view.x * FLY_DESCEND_GLIDE, z: view.z * FLY_DESCEND_GLIDE },
      -0.14
    );
    return false;
  }

  // Sem apertar boost: planagem segura sem dano de queda
  player.addEffect("slow_falling", FALL_DURATION_TICKS, {
    amplifier: 0,
    showParticles: false,
  });
  return false;
}

function updatePlayer(player) {
  if (!player.isValid) return;

  const id = player.id;
  const wearing = isWearingMark85(player);
  const wasActive = flightEnabled.get(id) === true;

  if (wearing) {
    player.addEffect("resistance", EFFECT_DURATION_TICKS, {
      amplifier: RESISTANCE_AMPLIFIER,
      showParticles: false,
    });

    if (!wasActive) {
      flightEnabled.set(id, true);
      player.addTag(FLIGHT_TAG);
      const grantedMayfly = trySetMayfly(player, true);
      player.onScreenDisplay.setActionBar(
        grantedMayfly
          ? "§bMark 85 Ativada §7— §eVoo Rápido (2x Pulo / Correr) & Resistência III"
          : "§bMark 85 Ativada §7— §eTurbo (Pular / Correr no ar) & Resistência III"
      );
    }

    const mode = getPlayerGameMode(player);
    const airborne = !player.isOnGround && !player.isInWater;
    let isBoosting = false;

    if (mayflyState.get(id) === "supported") {
      if (airborne && mode !== GameMode.Creative && mode !== GameMode.Spectator) {
        const view = player.getViewDirection();
        if (player.isFlying && player.isSprinting) {
          // Impulso extra mesmo no modo mayfly ao correr voando!
          player.applyKnockback(
            { x: view.x * 1.4, z: view.z * 1.4 },
            Math.max(-0.2, Math.min(0.8, view.y * 0.9))
          );
          isBoosting = true;
        } else {
          isBoosting = player.isFlying;
        }
      }
    } else {
      isBoosting = handleFallbackFlight(player);
    }

    // Anima o JOGADOR + armadura juntos como um único corpo
    const shouldPlayFlightPose = airborne && !player.isRiding;
    setFlightAnimation(player, shouldPlayFlightPose);

    if (airborne) {
      // Remove slow_falling durante boost para nunca segurar a velocidade
      if (isBoosting) {
        try {
          player.removeEffect("slow_falling");
        } catch {}
      }
      spawnThrusterParticles(player, isBoosting);
    } else {
      try {
        player.removeEffect("slow_falling");
      } catch {}
    }
  } else if (wasActive || player.hasTag(FLIGHT_TAG)) {
    flightEnabled.set(id, false);
    player.removeTag(FLIGHT_TAG);
    setFlightAnimation(player, false);

    const mode = getPlayerGameMode(player);
    if (
      mode !== GameMode.Creative &&
      mode !== GameMode.Spectator &&
      mayflyState.get(id) === "supported"
    ) {
      trySetMayfly(player, false);
    }

    try {
      player.removeEffect("resistance");
      player.removeEffect("slow_falling");
    } catch {}

    player.onScreenDisplay.setActionBar("§7Mark 85 Desativada");
  }
}

world.afterEvents.playerLeave.subscribe((event) => {
  mayflyState.delete(event.playerId);
  flightEnabled.delete(event.playerId);
  flyingAnimActive.delete(event.playerId);
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    tickCounter.value = (tickCounter.value + 1) % 2000;
    const players = world.getAllPlayers();
    for (const player of players) {
      updatePlayer(player);
    }
  }, 1);
});
