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

// Controle por jogador (em memória) para evitar spam de comandos
const mayflyState = new Map(); // player.id -> "supported" | "unsupported"
const flightEnabled = new Map(); // player.id -> boolean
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

function safeSpawnParticle(dimension, particleId, location) {
  try {
    dimension.spawnParticle(particleId, location);
  } catch {
    // Ignora caso o chunk não esteja carregado ou a partícula esteja indisponível
  }
}

function spawnThrusterParticles(player, isBoosting) {
  const dim = player.dimension;
  const loc = player.location;
  const rot = player.getRotation();
  const yawRad = (rot.y * Math.PI) / 180;

  // Vetores unitários no plano horizontal (frente e direita do jogador no Bedrock)
  const fwdX = -Math.sin(yawRad);
  const fwdZ = Math.cos(yawRad);
  const rightX = -Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  // Offset lateral para pés e mãos
  const footSpread = 0.2;
  const handSpread = 0.42;
  const behindFoot = 0.12;
  const behindHand = 0.15;

  const leftFoot = {
    x: loc.x - rightX * footSpread - fwdX * behindFoot,
    y: loc.y + 0.05,
    z: loc.z - rightZ * footSpread - fwdZ * behindFoot,
  };
  const rightFoot = {
    x: loc.x + rightX * footSpread - fwdX * behindFoot,
    y: loc.y + 0.05,
    z: loc.z + rightZ * footSpread - fwdZ * behindFoot,
  };
  const leftHand = {
    x: loc.x - rightX * handSpread - fwdX * behindHand,
    y: loc.y + 0.85,
    z: loc.z - rightZ * handSpread - fwdZ * behindHand,
  };
  const rightHand = {
    x: loc.x + rightX * handSpread - fwdX * behindHand,
    y: loc.y + 0.85,
    z: loc.z + rightZ * handSpread - fwdZ * behindHand,
  };

  // Fogo nos propulsores dos pés
  safeSpawnParticle(dim, "minecraft:basic_flame_particle", leftFoot);
  safeSpawnParticle(dim, "minecraft:basic_flame_particle", rightFoot);

  // Brilho azul/ciano (repulsores Stark) nas mãos
  safeSpawnParticle(dim, "minecraft:blue_flame_particle", leftHand);
  safeSpawnParticle(dim, "minecraft:blue_flame_particle", rightHand);

  // Fumaça intercalada para manter boa performance
  if (isBoosting || tickCounter.value % 2 === 0) {
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", leftFoot);
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", rightFoot);
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", leftHand);
    safeSpawnParticle(dim, "minecraft:basic_smoke_particle", rightHand);
  }
}

function handleFallbackFlight(player) {
  const mode = getPlayerGameMode(player);
  if (mode === GameMode.Creative || mode === GameMode.Spectator) return false;

  const isOnGround = player.isOnGround;
  const isJumping = player.isJumping;
  const isSneaking = player.isSneaking;
  const isSprinting = player.isSprinting;
  const view = player.getViewDirection();

  if (isOnGround) {
    return false;
  }

  // Evita dano de queda e dá planagem suave no ar
  player.addEffect("slow_falling", FALL_DURATION_TICKS, {
    amplifier: 0,
    showParticles: false,
  });

  if (isJumping) {
    // Propulsão para cima + avanço suave na direção do olhar
    const forwardSpeed = isSprinting ? 0.62 : 0.34;
    const verticalLift = Math.max(0.28, Math.min(0.65, 0.36 + view.y * 0.3));
    player.applyKnockback(
      { x: view.x * forwardSpeed, z: view.z * forwardSpeed },
      verticalLift
    );
    return true;
  }

  if (isSneaking) {
    // Descida controlada para pouso suave
    const glide = 0.08;
    player.applyKnockback(
      { x: view.x * glide, z: view.z * glide },
      -0.08
    );
    return false;
  }

  if (isSprinting) {
    // Voo horizontal rápido ao correr no ar
    const cruiseSpeed = 0.72;
    const levelLift = Math.max(0.08, Math.min(0.45, view.y * 0.42 + 0.1));
    player.applyKnockback(
      { x: view.x * cruiseSpeed, z: view.z * cruiseSpeed },
      levelLift
    );
    return true;
  }

  return false;
}

function updatePlayer(player) {
  if (!player.isValid) return;

  const id = player.id;
  const wearing = isWearingMark85(player);
  const wasActive = flightEnabled.get(id) === true;

  if (wearing) {
    // Ativa resistência contínua sem partículas de poção atrapalhando a visão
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
          ? "§bMark 85 Ativada §7— §eVoo (2x Pulo) & Resistência III"
          : "§bMark 85 Ativada §7— §ePropulsores (Segure Pular) & Resistência III"
      );
    }

    const mode = getPlayerGameMode(player);
    let isBoosting = false;

    if (mayflyState.get(id) === "supported") {
      // Se tiver mayfly, evita dano de queda apenas caso esteja caindo fora do modo criativo
      if (
        !player.isOnGround &&
        mode !== GameMode.Creative &&
        mode !== GameMode.Spectator
      ) {
        isBoosting = player.isFlying || player.isSprinting;
      }
    } else {
      isBoosting = handleFallbackFlight(player);
    }

    // Garante resistência a queda enquanto estiver voando/no ar com a armadura
    if (!player.isOnGround && !player.isInWater) {
      spawnThrusterParticles(player, isBoosting);
    } else if (wasActive && player.isOnGround) {
      try {
        player.removeEffect("slow_falling");
      } catch {
        // Ignora se o efeito não estiver ativo
      }
    }
  } else if (wasActive || player.hasTag(FLIGHT_TAG)) {
    flightEnabled.set(id, false);
    player.removeTag(FLIGHT_TAG);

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
    } catch {
      // Ignora caso não haja efeitos ativos
    }

    player.onScreenDisplay.setActionBar("§7Mark 85 Desativada");
  }
}

world.afterEvents.playerLeave.subscribe((event) => {
  mayflyState.delete(event.playerId);
  flightEnabled.delete(event.playerId);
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
