# Mark 85 (imb) — Addon para Minecraft Bedrock

Addon completo de Minecraft Bedrock consolidando a armadura do **Homem de Ferro Mark 85** em um único item de peitoral (`imb:reator_arc`), com modelo 3D, animação de voo, resistência e propulsores via Script API (`@minecraft/server` `2.0.0`).

## Download

**[Clique aqui para baixar `Mark85_imb.mcaddon`](https://github.com/Mizuklenda/mark-85-bedrock-addon/raw/main/Mark85_imb.mcaddon)**

Depois de baixar, abra o arquivo `Mark85_imb.mcaddon` para importar automaticamente o Behavior Pack e o Resource Pack no Minecraft Bedrock.

## Recursos (v1.1.0)

- **Item único (`imb:reator_arc`)**: slot nativo `slot.armor.chest`, proteção `20` (equivalente ao conjunto completo de Netherite), indestrutível (`damage_chance: 0`), resistente a fogo e encantável (`armor_torso`).
- **Receita (Mesa de Trabalho)**:
  ```text
  G  I  G    (G = Barra de Ouro, I = Barra de Ferro)
  D  R  D    (D = Diamante, R = Redstone)
  G  I  G
  ```
- **Script API (`@minecraft/server` `2.0.0`)**:
  - Resistência III contínua enquanto equipado.
  - Voo nativo (`mayfly`) quando Education Edition estiver ativo, ou voo rápido por propulsão via script (`applyKnockback` + `slow_falling` apenas quando não está em boost) no Sobrevivência padrão: segure **Pular** (`1.05`) ou **Correr** no ar (`1.85` turbo) e **Agachar** para pousar suavemente.
  - Animação de voo (`animation.mark_85.flying`) aplicada diretamente no jogador (`root` + `head` + membros) para que o boneco e a armadura se movam perfeitamente juntos.
  - Partículas de propulsor (fogo nos pés, brilho azul de repulsor nas mãos e fumaça) enquanto no ar.
- **Modelo 3D e Textura HD**:
  - Textura HD `128×128` com camada dupla (base + overlay 3D) mapeada em `geometry.mark_85` (`texture_width/height: 64`, escala automática HD no Bedrock).
  - Material `entity_alphatest` e margens de `inflate` escalonadas para evitar z-fighting (piscar) e sobreposição entre pernas.
  - Localização em `pt_BR` e `en_US`: **Reator Arc (Mark 85)**.

## Compatibilidade

- Minecraft Bedrock `1.21.90` ou superior (incluindo `26.x`).
- Script API estável (`@minecraft/server` `2.0.0`) — não requer Beta APIs.

## Personalizar modelo/texturas

Para substituir os assets incluídos pelos seus próprios arquivos:
1. `Mark85_RP/models/entity/mark_85.geo.json` (mantenha o `identifier`: `"geometry.mark_85"`).
2. `Mark85_RP/textures/entity/mark_85.png` (textura 3D).
3. `Mark85_RP/textures/items/reator_arc.png` (ícone 2D do item).
4. Recompacte as pastas `Mark85_BP/` e `Mark85_RP/` diretamente na raiz de um `.zip` e renomeie para `.mcaddon`.
