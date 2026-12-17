# Changelog — AIX vs REDSCAR (Build Modular)

## Etapa 0 — Fundação Modular, Extração de Assets e Base Poki (20/11/2026)

### Backup & Referência
- Cópia de segurança preservada em `backups/Aix_vs_RedScar_Portas_44px_Chao_20px_ref.html`.
- Arquivo monolítico original `Aix vs RedScar - Portas da Arena 44px e Chao 20px.html` mantido intacto.

### Arquitetura Modular (`web/`)
- **Shell & CSS:** `index.html`, `css/game.css` (usando `@font-face` externo para `assets/fonts/AixPixel.ttf`).
- **Core (`js/core/`):**
  - `EventBus.js` — contratos de eventos da Seção 12 (`RUN_STARTED`, `ENEMY_DEFEATED`, `BOSS_DEFEATED`, `SCORE_CHANGED`, `XP_CHANGED`, `PARTS_CHANGED`, `UPGRADE_PURCHASED`, `PLAYER_HIT`, `GAME_PAUSED`, `GAME_RESUMED`, `RUN_FINISHED`).
  - `AssetLoader.js` — carregamento via manifesto `data/assets-manifest.json` com preload de críticos, carregamento progressivo em segundo plano e tratamento de erro/fallback.
  - `GameState.js` — estado compartilhado e constantes espaciais aprovadas (`LB_FLOOR=246`, `BOSS_WALL_INSET=58`, `bossFloorY=H-20`, `bossDoorFloorY=H-43`).
  - `PixelFont.js` — fonte bitmap pixel art (`PFONT`, `gtxt`, `ptw`, `ptx`).
  - `AudioEngine.js` — síntese SNES preservada + carregamento progressivo de `assets/audio/boss_theme.mp3` com fallback para `buildMusic()` e suporte a mute durante anúncios (`setAdMute`).
  - `ViewportManager.js` — casca 16:9 / 9:16, escala pixel art e fullscreen.
  - `ConfigManager.js` — preferências preservadas na chave `aixControles1`, I18N e modal de Opções.
  - `GameLoop.js` — único `requestAnimationFrame` com passo fixo de 60 Hz e pausa automática durante `PokiAdapter.inBreak`.
  - `SceneManager.js` — controle de `title` / `play` / `pause` integrado ao `PokiAdapter` e `EventBus`.
  - `InputManager.js` — teclado, ponteiro, controles de toque e gamepad.
- **Plataforma (`js/platform/`):**
  - `PokiAdapter.js` — wrapper seguro para `init()`, `gameLoadingFinished()`, `gameplayStart()`, `gameplayStop()`, `commercialBreak()` e `rewardedBreak()` com fallback local sem erros de rede.
- **Entidades, Chefe, Cenas e UI:**
  - `js/entities/Player.js`, `js/entities/Orbby.js`
  - `js/bosses/RedScar.js`
  - `js/scenes/ScenesRenderer.js`, `js/scenes/CorridorFlow.js`, `js/scenes/GameplayScene.js`, `js/scenes/MenuScene.js`
  - `js/ui/CombatHUD.js`, `js/ui/DevLabUI.js` (isolado; desabilitável com `?release` para build Poki).
- **Servidor local Windows:** `web/iniciar_servidor.ps1` e `web/abrir_jogo_local.bat` (HTTP local para módulos ES sem depender de Node/Python).

### Extração de Assets (22 arquivos + 2 tabelas de frames)
- Todos os 22 blobs Base64 extraídos do HTML de 2,82 MB para `web/assets/` (`fonts/`, `audio/`, `backgrounds/`, `spritesheets/`, `characters/`, `bosses/`, `ui/`) e indexados em `web/data/assets-manifest.json`.
- Tabelas `FR` e `FRZ` extraídas para `web/data/frames/aix-frames.json` e `web/data/frames/aiz-frames.json`.
- Preload inicial reduzido de 2,82 MB para ~298 KB críticos; `boss_theme.mp3` (1,43 MB) e assets secundários carregam progressivamente em segundo plano.

### Ajustes pontuais registrados
- Texto legado `"VESSEL DERROTADO"` no overlay de vitória atualizado para `"REDSCAR DERROTADO"`.
- **Colisor do personagem e do chefe (paredes, teto, chão, escudo e projéteis):**
  - Limites da arena consolidados em [GameState.js](js/core/GameState.js): `BOSS_WALL_INSET = 64` (face interna real das paredes/portas da arena), `BOSS_CEILING = 21` (base inferior exata da faixa amarela e preta do teto da arena), `TUT_CEILING = 24` (base inferior da faixa amarela e preta da sala de tutorial), `LB_CEILING = 17` (base inferior da faixa amarela e preta da Leaderboard Room), `PLAYER_HALF_W = 16`, `PLAYER_HEAD_H = 38`, `BOSS_HALF_W = 32` (largura opaca real de 29 px + 3 px de inclinação de dash) e `BOSS_HEAD_H = 58` (altura opaca real do `redscar_v2.png` acima de `v.y`).
  - Hitbox `vb()` sincronizada com a inclinação visual (`bossLeanX`) e altura total até os pés (`h = 58`), além do helper `bossShieldBox()` para manter o escudo do chefe (`bar`) dentro das paredes tanto na colisão quanto na renderização.
  - Em [RedScar.js](js/bosses/RedScar.js): clamp vertical global de teto (`BOSS_CEILING + BOSS_HEAD_H`) e chão (`FY`) em `updV()` (fora de `drop`/`dead`), ajuste do ataque de garra no teto (`cr`) para `ceilY = BOSS_CEILING + BOSS_HEAD_H + 2` mantendo cabeça e garra abaixo dos canos/barras de HP, e clamp imediato de `v.x`/`p.x` durante a perseguição/agarrão (`ch`/`gr`).
  - Em [GameplayScene.js](js/scenes/GameplayScene.js): projéteis do chefe (`G.eb`) colidem com as paredes/teto reais da arena (bombas rebatem para dentro das paredes; demais projéteis dissipam na face interna), chamas no chão (`G.fires`) encerram em `BOSS_WALL_INSET + 5` sem atravessar as portas, colisão do escudo usa `bossShieldBox()` e `dthStep()` preserva o clamp de teto do chefe.
  - Em [CorridorFlow.js](js/scenes/CorridorFlow.js) e [DevLabUI.js](js/ui/DevLabUI.js): spawn do jogador e do RedScar clampados aos limites internos da arena e alinhados ao piso real `bossFloorY()` (corrigindo a posição inicial do RedScar e do jogador na Sala de Testes).
- **Sala de Tutorial interativa com detecção dinâmica de entrada:**
  - Novo módulo [InputHints.js](js/core/InputHints.js): detecta automaticamente em tempo real o dispositivo ativo (`TECLADO`, `CONTROLE` Xbox / `PLAYSTATION` com ícones pixel art `× ○ □ △` / `NINTENDO` ou `TOQUE`), lê os remapeamentos atuais de `CFG` (incluindo idioma PT/EN, layout canhoto e nomes de botões de toque) e desenha badges pixel art nítidos no Canvas.
  - Novo módulo [TutorialScene.js](js/scenes/TutorialScene.js): câmara de treinamento pixel art pré-Leaderboard (`ph = 'tutorial'`) com 2 plataformas, paredes de wall-jump, alvo holográfico de treino, porta comum de saída à direita e checklist interativo de 6 etapas guiado pelo Orbby (**Mover**, **Pulo Duplo**, **Dash**, **Pulo na Parede**, **Tiro Normal** e **Tiro Carregado**).
  - Opção de pular a qualquer momento via botão `[PULAR >>]` clicável/tocável no canto superior direito, tecla `Tab` (teclado) ou botão `Select/View/Share` (gamepad), levando diretamente para a entrada da Leaderboard Room sem quebrar nenhuma sequência existente.
  - Integrado em [GameState.js](js/core/GameState.js), [InputManager.js](js/core/InputManager.js), [Player.js](js/entities/Player.js), [GameplayScene.js](js/scenes/GameplayScene.js), [MenuScene.js](js/scenes/MenuScene.js) e [main.js](js/main.js).
- **Hologramas da Leaderboard Room + Sistema de Pontuação e Ranking Local (offline):**
  - Integrados os dois spritesheets oficiais (12 quadros de 128×190 px cada) em `web/assets/spritesheets/leaderboard_podium.png` (`lbHologramPodium`) e `web/assets/spritesheets/leaderboard_board.png` (`lbHologramBoard`), registrados no [assets-manifest.json](data/assets-manifest.json).
  - Novo módulo [LeaderboardSystem.js](js/systems/LeaderboardSystem.js) com persistência local separada (`aixLeaderboard1`, sem tocar em `aixControles1`), pontuação em tempo real por dano/stagger/vitória/velocidade/vida/no-damage via `EventBus` (`SCORE_CHANGED`, `BOSS_DEFEATED`, `PLAYER_HIT`, `RUN_STARTED`), placar Top 5 local e cronômetro de combate.
  - Renderização dos dois hologramas animados atrás do jogador na Leaderboard Room (e preservados na transição contínua para o corredor em [ScenesRenderer.js](js/scenes/ScenesRenderer.js)), além de HUD compacto de `SCORE / TEMPO` no topo central da arena ([CombatHUD.js](js/ui/CombatHUD.js)) e resumo de pontuação/novo recorde no overlay de vitória ([GameplayScene.js](js/scenes/GameplayScene.js)).
- **Sistema de Progressão (XP, Peças e Upgrades) + Oficina de Melhorias:**
  - Novo módulo [ProgressionSystem.js](js/systems/ProgressionSystem.js) persistido em `localStorage` na chave separada `aixProgress1` (preservando `aixControles1`, `aixLeaderboard1` e `G.parts` para partículas visuais), integrado ao `EventBus` (`XP_CHANGED`, `PARTS_CHANGED`, `UPGRADE_PURCHASED`).
  - Recompensas de XP e Peças a cada acerto/stagger/vitória contra o RedScar (mantendo os ganhos mesmo em caso de derrota e concedendo bônus de nível e *No Damage*), exibidas no overlay de fim de luta em [GameplayScene.js](js/scenes/GameplayScene.js).
  - 4 melhorias permanentes com 3 níveis cada (**Buster Overdrive**, **Carga Turbo**, **Blindagem** e **Propulsor Dash**) aplicadas em tempo real em [Player.js](js/entities/Player.js), [CombatHUD.js](js/ui/CombatHUD.js) e [TutorialScene.js](js/scenes/TutorialScene.js).
  - Novo módulo [UpgradeShopUI.js](js/ui/UpgradeShopUI.js): terminal pixel art na Leaderboard Room (à esquerda dos hologramas), faixa superior de `NV / XP / PEÇAS` e modal interativo `OFICINA DE MELHORIAS` com suporte completo a teclado (`E / ↓`), gamepad (`↑ / ↓`, `A/B`) e clique/toque.
- **Game Feel & Combate (Seção 2.1 do Documento Mestre):**
  - **Coyote time** (6 frames no chão e 5 frames em parede para wall-jump suave) e **Jump buffer** (6 frames memorizando aperto de pulo antes do pouso/parede) implementados em [Player.js](js/entities/Player.js).
  - **Hitstop curto** (`triggerHitstop` em [GameState.js](js/core/GameState.js) e [GameplayScene.js](js/scenes/GameplayScene.js), preservando `G.PK` sem perder inputs): 3 frames em tiro carregado nível 2 e dano no jogador, 5 frames em stagger (`vul`), 2 frames em reflexão de carga e 6 frames no golpe final em RedScar.
  - **Telegraphing pixel art** em [RedScar.js](js/bosses/RedScar.js): chevrons direcionais e poeira antes do dash (`dh`), setas ciano antes do salto de garra no teto (`cr`), marcadores em arco no antiaéreo (`aa`) e estrelas pixel art sobre o chefe no estado vulnerável (`vul`, 2x dano).
- **Pacote de VFX Procedurais 16-Bit do RedScar (28/11/2026 — integração dos 10 HTMLs do Google Drive):**
  - Novos módulos isolados em `web/js/vfx/`:
    - [FireImpactCache.js](js/vfx/FireImpactCache.js) — cache pré-renderizado dos 10 quadros 40×40 do impacto frontal 16-bit (`REF_FRAMES`).
    - [ThrusterVFX16Bit.js](js/vfx/ThrusterVFX16Bit.js) — propulsor duplo 16-bit (`Chamas_Turbinas_JetBack.html` / `efeito_chamas_Jato_de_Costas-Cod.html`) com 5 estados (`IDLE`, `IGNITION`, `THRUST_TO_GROUND`, `CLIMB_JET`, `FALL_STALL`), queimaduras no chão, 3 falhas ao perder altitude, fumaça sincronizada e correção do recorte de piso (`clearRect(0, GROUND_Y, ...)`).
    - [FireballVFX16Bit.js](js/vfx/FireballVFX16Bit.js) — bola de fogo em gota (`Fire-Ball.html` / `Fire-Ball-Cod.html`) com partículas convergentes, chamas arrastadas, ondas de energia, fumaça orgânica em lóbulos e impacto com ondas laterais 5px + 5–7 faíscas variadas (usada no tiro final de `cr`, centro do leque `aa` e arco de `bomb`).
    - [FireShootVFX.js](js/vfx/FireShootVFX.js) — disparo oval 8px giratório + explosão de impacto de 10 quadros (`Fire_Shoot.html`), aplicado aos tiros `bullet` de `cr` e `aa`.
    - [FlameTowerVFX.js](js/vfx/FlameTowerVFX.js) — torres gêmeas de fogo subindo 44px no chão (`Flame_tower.html`) substituindo os retângulos antigos de `G.fires`, com queimaduras orgânicas, partículas traseiras variadas, fumaça e explosão frontal de 10 quadros ao colidir com o jogador ou paredes.
    - [FireDashVFX.js](js/vfx/FireDashVFX.js) — estocada com lâmina de fogo viva de 39px (`Fire_Dash.html`): canalização com orbe 12×12 + 11 chamas espirais durante antecipação de `dh`, lâmina emergente + recuo + rastro vermelho dissolvente em `dh`/`ch` e faíscas de impacto.
    - [ElectroPlasmaVFX.js](js/vfx/ElectroPlasmaVFX.js) — esfera de plasma 12×12 ciano (`Eletro_Plasma_Esphere.html`) com anel inteiro pulsante e raios elétricos amarelos puxando de volta, aplicada aos projéteis `spark`.
    - [LavaArchBarrierVFX.js](js/vfx/LavaArchBarrierVFX.js) — barreira vulcânica de lava em arco (`Barreira_de_lava_em_arco_.html`) sincronizada com a animação `Defence-Position` (surge no frame 9, mantém no loop 9–14 e dispersa violentamente no frame 15).
    - [BossVFXManager.js](js/vfx/BossVFXManager.js) — orquestrador unificado dos 7 VFX procedurais com recorte estrito aos limites internos da arena (`BOSS_WALL_INSET`, `BOSS_CEILING`, `FY`), adaptação automática 16:9 / 9:16 e early-out quando ocioso.
  - Botões dedicados adicionados à Sala de Testes ([DevLabUI.js](js/ui/DevLabUI.js) e [index.html](index.html)): **Fire Shoot**, **Bola de Fogo**, **Tri-Shoot**, **Flame Tower**, **Slash Dash**, **Propulsor/Teto** e **Barreira Lava**.
- **Animações Oficiais do RedScar Sincronizadas Quadro-a-Quadro (29–30/11/2026):**
  - 9 spritesheets oficiais integrados em `web/assets/bosses/` (`redscar_idle.png`, `redscar_defence.png`, `redscar_slash_dash.png`, `redscar_fire_shoot.png`, `redscar_climb_fire.png`, `redscar_ignition.png`, `redscar_tri_shoot.png`, `redscar_flame_tower.png`, `redscar_defeated.png`) e registrados em [assets-manifest.json](data/assets-manifest.json).
  - [RedScar.js](js/bosses/RedScar.js): orientação nativa corrigida e reprodução fiel às regras de frames do PDF (loops exatos de `Defence-Position` 9–14 / saída 15, `Slash Dash` frame 6 / loop 9–11, `Fire Shoot` frame 8 / loop 7–10, `Climb-Up-Fire` por ângulo horizontal/45°/90°, `Ignition Breath of Fire` estágios 1–4 do JetPack / loop pendurado 11–17 / pouso 18–22, `Tri-Shoot` disparo frame 13 / loop 10–15 e `Flame Tower` frame 8 + torres no ponto exato do impacto).
- **Cadastro de Jogador, XP/Rank (C..SSS), Peças Elementais (5 Slots) e Sala de Reparo (29–30/11/2026):**
  - [MenuScene.js](js/scenes/MenuScene.js) e [ConfigManager.js](js/core/ConfigManager.js): nova tela **Cadastro de Jogador** logo após selecionar a dificuldade (`diff` → `reg` → `char`), com ID único aleatório `PLAYERxxxx`, teclado direto + teclado arcade na tela (mouse/toque/gamepad) e persistência em `aixPlayerProfile1`.
  - [ProgressionSystem.js](js/systems/ProgressionSystem.js): progressão iniciando em `0 XP` com curva dobrando a cada nível (`100 × 2^(nv-1)`), cálculo consolidado no final da luta (`100 XP` base + `% extra` por velocidade + até `+10%` por dano com elemento fraqueza do chefe → Rank `C, B, A, S, SS, SSS`), elemento nativo do RedScar (`FOGO`, fraqueza `GELO`), drop aleatório de peças do elemento do chefe em 5 slots (**Capacete**, **Peitoral**, **Braços**, **Pernas**, **Arma** `Buster`/`Espada`) e XP automático por uso em cada peça equipada.
  - [LeaderboardSystem.js](js/systems/LeaderboardSystem.js): ranking local TOP 3 / Top 5 baseado em **XP Total** e **Rank (C..SSS)** exibindo o nome cadastrado do jogador nos hologramas da Leaderboard Room e HUD elemental + cronômetro na arena.
  - [UpgradeShopUI.js](js/ui/UpgradeShopUI.js) e [GameplayScene.js](js/scenes/GameplayScene.js): terminal atualizado para **Sala de Reparo / Laboratório** com abas `PEÇAS (5)` (troca de peças + elemento + barra de XP de cada peça) e `EVOLUCAO` (árvore de melhorias), além da nova tela de resultados pós-vitória exibindo Rank, breakdown de XP, peça dropada e barras de desenvolvimento do jogador e das 5 peças equipadas.
- **Pacote Competitivo, Controles Inteligentes e Servidor Portátil PC + Celular (02/12/2026):**
  - **Base de Dados Atualizada:** [AIX_vs_REDSCAR_Base_de_Dados.md](../Documentos%20e%20Registros/AIX_vs_REDSCAR_Base_de_Dados.md) e [game-updates-db.json](data/game-updates-db.json) com as 12 atualizações e a curva de custos de atributos (`FOR`, `AGI`, `INT`, `DEX`, `LUK`) normalizada matematicamente do Nv 1 ao 50.
  - **Carga sem Disparo Inicial + Full Charge Vermelho + Perfect Release ([Player.js](js/entities/Player.js), [GameplayScene.js](js/scenes/GameplayScene.js), [CombatHUD.js](js/ui/CombatHUD.js), [TutorialScene.js](js/scenes/TutorialScene.js), [ScenesRenderer.js](js/scenes/ScenesRenderer.js), [MenuScene.js](js/scenes/MenuScene.js)):** toque curto dispara tiro normal ao soltar; segurar carrega silenciosamente sem disparo inicial; cor do carregamento máximo alterada de rosa (`#ff9ee0`) para **vermelho** (`#ff2a2a`); janela **Perfect Release** (~0,35s) com flash branco-vermelho concedendo `+15%` de dano, projétil mais rápido e hitstop ampliado.
  - **Teclado Inteligente na Tela de Cadastro ([MenuScene.js](js/scenes/MenuScene.js), [InputManager.js](js/core/InputManager.js)):** aparece automaticamente em dispositivos touch/mobile e quando um gamepad/joystick é detectado, oculta por padrão em teclado+mouse e inclui ícone pixel art clicável ao lado do nome para alternar manualmente.
  - **Cancelamento na Entrada da Sala do Chefe ([CorridorFlow.js](js/scenes/CorridorFlow.js), [ScenesRenderer.js](js/scenes/ScenesRenderer.js)):** após cancelar o diálogo do Orbby, recuar ~38 px já reativa o painel sem sair do corredor (compatível com 16:9 e 9:16), com indicador pulsante `[!]` / `<<` acima do painel.
  - **Rank Temporal 1:30 SSS (-30s), 4 Dificuldades, Ligas e Rank Mundial ([GameState.js](js/core/GameState.js), [ConfigManager.js](js/core/ConfigManager.js), [ProgressionSystem.js](js/systems/ProgressionSystem.js), [LeaderboardSystem.js](js/systems/LeaderboardSystem.js), [GameplayScene.js](js/scenes/GameplayScene.js)):** Rank `SSS` (≤ 1:30) reduzindo a cada 30s (`SS`, `S`, `A`, `B`, `C`) com HUD de Rank Ao Vivo + barra regressiva na arena; 4 dificuldades multiplicando pontos (`Fácil ×0.75`, `Normal ×1.0`, `Difícil ×1.5`, `Caçador ×2.25`) + bônus No-Damage (`+20%`) e Fraqueza (`+10%`); abas clicáveis de Ligas (`GER | CAC | DIF | NOR | FAC`, ou tecla `Q`) e rodapé do holograma verde/ciano exibindo a colocação do jogador no **Rank Mundial** (substituindo o nome solto).
  - **Compatibilidade Portátil PC + Celular ([iniciar_servidor.ps1](iniciar_servidor.ps1), [abrir_jogo_local.bat](abrir_jogo_local.bat), [index.html](index.html), [ViewportManager.js](js/core/ViewportManager.js)):** servidor HTTP puro em PowerShell (`TcpListener` em `0.0.0.0`, sem precisar de Admin/Node/Python), fallback automático de porta livre, suporte a `Range` para áudio MP3 em iOS/Android, detecção automática do IP Wi-Fi para teste no celular e pacote portátil `AIX_vs_REDSCAR_Portatil_PC_e_Celular.zip`.

### Validação executada
- Auditoria estática de todos os 35 módulos JS e 33 assets do manifesto: 0 imports quebrados, 0 símbolos ausentes, 0 assets faltando.
- Servidor local ativo em `http://localhost:8091/` com teste visual no navegador assumido pelo usuário.
