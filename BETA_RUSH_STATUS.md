# PROJECT X BATTLE RUSH — Build Beta 3D (`beta_rush/`)

> **Criado em:** 15/12/2026
> **Porta do servidor:** `8082` (independente de `web/` na `8080` e `beta/` na `8081`)
> **Base integrada:** `beta/` (todas as atualizações da Fase 1) + `Project_RUSH_Integrado.zip`

## O que foi integrado nesta pasta (`beta_rush/`)
1. **Novo Menu & Abertura "Limbo Virtual 3D" ([MenuScene.js](js/scenes/MenuScene.js), [LimboBackground.js](js/vfx/LimboBackground.js), [LogoIntroVFX.js](js/vfx/LogoIntroVFX.js)):**
   - Fundo Limbo Virtual 3D com grade em profundidade, códigos caindo e partículas.
   - Montagem direta por fragmentos da silhueta da nova logo `Logo_principal.png` + detonação + brilho polido.
   - Menu Principal com **Orbby** (`orbby_rush.png`) e acesso real ao modal de **Opções** (`ConfigManager`).
   - Seleção de Personagem com carrossel 3D (`Card Rosa` para **Aix**, `Card Azul` para **Aiz**), painel sci-fi chanfrado expansível com grade técnica, modal de confirmação e burst luminoso.
   - Seleção das **4 Dificuldades Competitivas** (`Fácil ×0.75`, `Normal ×1.00`, `Difícil ×1.50`, `Caçador ×2.25`) + **Cadastro de Jogador** com **Teclado Inteligente** (auto-show em touch/mobile e gamepad, auto-hide em teclado+mouse + ícone clicável).
2. **Novo Formato de Cenário: Caixa 3D + 2 Ruas + Câmera 3D ([RushStage3D.js](js/core/RushStage3D.js)):**
   - Todos os 4 cenários atuais adaptados para a Caixa 3D em perspectiva (`Rua 1 • Frente` ciano e `Rua 2 • Fundo` magenta):
     - **Tutorial 3D** (com plataformas em 2 ruas e nova etapa de **Trocar de Rua**).
     - **Leaderboard Room 3D** (fundo oficial `leaderboard_room.png`, hologramas com Ligas clicáveis `GER|CAC|DIF|NOR|FAC`, Rank Mundial no rodapé e Terminal da Oficina).
     - **Corredor 3D** (fundo oficial `corridor_v1.png`, painel 16q, Orbby e cancelamento/reativação em ~38 px com indicador `[!]`/`<<`).
     - **Arena do RedScar 3D** (fundos oficiais `boss_arena_a/b.png` ou Parallax Lua no Calibrador, plataformas 3D opcionais, RedScar com 9 spritesheets + 7 VFX 16-bit perseguindo entre Rua 1 e Rua 2).
   - **Troca de Rua:** `↑/W + Dash (C/Shift)` → Rua 2, `↓/S + Dash` → Rua 1, tecla rápida `F`, botão `LB/L1` no controle ou botão touch **`RUA`** no celular.
   - **Painel de Calibração 3D (`Tab` ou botão `Calibrar 3D`)** com os 4 presets (*Seu Padrão*, *Sem Giro*, *Moderado*, *Original Áudio*), sliders em tempo real e opções de Arena Oficial vs Parallax Lua e Plataformas 3D.
3. **Todas as Atualizações da Fase 1 Preservadas:**
   - Carga sem disparo inicial + **Full Charge Vermelho (`#ff2a2a`)** + **Perfect Release (+15% dano)**
   - **Rank Temporal `1:30 SSS` (-30s)** + HUD de Rank Ao Vivo + barra regressiva
   - **Pontuação por Dificuldade + No-Damage (+20%) + Fraqueza (+10%)**
   - **Servidor portátil PC + Celular** na porta `8082` (`abrir_jogo_local.bat`).
4. **Ajuste Completo de Colisores na Caixa 3D (`RushStage3D.js`, `Player.js`, `GameplayScene.js`, `TutorialScene.js`, `ScenesRenderer.js`):**
   - **Paredes 1:1 com a Caixa 3D:** `logicalToWorld` agora mapeia os limites reais de cada sala (`Tutorial`, `Leaderboard`, `Corredor` e `Arena do RedScar`) diretamente para `±BOX_HALF_W` (eliminando paredes invisíveis internas).
   - **Escala vertical exata (`logicalSpriteScale`):** 1 px lógico de altura (pés, cabeça, plataformas e teto) coincide 1:1 com `BOX_HEIGHT`.
   - **Plataformas e Troca de Rua (`Player.js`):** margem de apoio unificada (`FOOT_HALF_W = 9`), tolerância de pouso consistente (`q.y + 4`), trava de segurança ao concluir troca de rua sobre plataforma e `wall-slide` sincronizado em todas as salas.
   - **Projéteis, Impactos e VFX 16-bit 1:1:** tiros do jogador, projéteis refletidos, efeitos de impacto (`G.fxs`) e partículas (`G.parts`) projetados individualmente no seu ponto `(x, y, z)` exato, com colisão na face interna das paredes 3D; os 7 VFX do RedScar (`BossVFXManager`) projetados no plano exato da arena da sua rua (`withLogicalArenaPlaneIn3D`).
   - **Alvo do Tutorial por Rua:** o drone holográfico acompanha a rua ativa do jogador para evitar tiros perdidos em profundidade.
   - **Visualizador de Colisores 3D ao vivo:** ative **`Guias 3D de Enquadramento`** no painel de Calibração (`Tab`) para ver as hitboxes projetadas de `PLAYER`, `REDSCAR`, `SHIELD`, `DRONE`, plataformas, `OFICINA`, `PAINEL` e projéteis em tempo real.
   - **Painéis do Leaderboard e Terminal Fixados à Sala 3D (`withBackWallPlaneIn3D`):** o Pódio TOP 3, o Placar de Ligas/Rank Mundial e o Terminal da Oficina agora ficam ancorados diretamente na parede traseira 3D (`z = BOX_Z_BACK`), acompanhando a câmera sem flutuar, com cliques/toques e proximidade convertidos exatamente para o plano da parede (`clientEventToBackWallLogical` / `backWallXToPlayerX`).
   - **Colisores das Demais Salas Corrigidos:**
     - **Leaderboard (`corr`/`open`):** a fase `open` (Orbby abrindo a porta roxa) agora permanece na renderização da Leaderboard Room sem sumir os painéis.
     - **Corredor (`hall`):** removida a parede invisível no meio da sala (`hallCamX` travado em `W` durante exploração livre), limite direito estendido até a porta roxa (`2*W - PLAYER_HALF_W`), painel de acesso fixado na parede traseira direita, pulo/wall-slide/troca de rua/tiros/partículas totalmente ativos no corredor.
     - **Tutorial (`tutorial`):** reset de rua na entrada/saída, setas guias (`↑` e `→`) ancoradas no espaço 3D da sala, saída pela porta funcionando em ambas as ruas.
     - **Arena RedScar (`boss`):** verificação de mesma rua (`sameLaneDash`) corrigida no Slash-Dash do RedScar e guias 3D completos para plataformas, projéteis inimigos e torres de chamas.
5. **Fases 2, 3 e 4 Aplicadas na Versão 3D (`beta_rush/`):**
   - **Fase 2 — Bolsa (`InventoryBagUI.js`) + Atributos `FOR/AGI/INT/DEX/LUK` (`AttributesSystem.js`):**
     - Bolsa acessível por tecla `B`/`I` ou botão `BOLSA [B]` no HUD (PC e celular), com 5 abas (`Armaduras`, `Armas`, `Materiais`, `Decoração`, `Consumíveis`).
     - Atributos `FOR`, `AGI`, `INT`, `DEX`, `LUK` com curva normalizada oficial Nv 1–50 (`1..4`, `5..90`, `135`, `200..7M`, `10M..70M`, `100M..200M`), pontos ao subir de nível e vencer chefes, Respec 100% gratuito e impacto real em combate (dano, velocidade, tempo de carga, bônus elemental, crítico técnico `CRIT!`, janela *Perfect Release* e sorte de drop).
   - **Fase 3 — Sala do Laboratório Interativa 3D (`LabRoomScene.js`, `LabModalsUI.js`):**
     - Posicionada antes da Leaderboard Room (`Sala do Jogador ◀─▶ Laboratório ◀─▶ Leaderboard ◀─▶ Corredor ◀─▶ Arena`), com as mesmas dimensões da Caixa 3D e 2 Ruas.
     - 5 áreas totalmente interativas: **Cápsula de Armaduras**, **Forja de Criação de Armas** (`Buster Volt`, `Lâmina Cryo`, `Espada Solar`, `Canhão Nova`), **Área de Treino de Habilidades** (boneco holográfico com DPS/Crítico/Fraqueza ao vivo), **Central de Atributos** e **Oficina de Ornamentação**.
   - **Fase 4 — Sala Personalizável do Jogador 3D (`PlayerRoomScene.js`, `RoomDecorSystem.js`):**
     - Modo Construção (`G` ou botão `CONSTRUIR [G]` no HUD) com total liberdade para posicionar, remover e trocar rua de móveis 3D, itens de parede e **blocos sólidos puláveis** (`Bloco Plataforma`, `Ponte Neon`) + 5 temas visuais completos, salvos em `localStorage` (`aixPlayerRoom1`).
6. **Fase 3 Aprofundada — Laboratório Interativo 2.0 (`beta_rush/`):**
   - **Cápsula de Armaduras 2.0 (`UpgradeShopUI.js` + `LabRoomScene.js`):** sprite real do personagem flutuando na cápsula de vidro com scanner elemental, painel de preview ao vivo, bônus de Sinergia de Set (2+/4 peças elementais) e botão direto `+NV` com Peças de Oficina.
   - **Forja & Fusão Elemental 2.0 (`LabModalsUI.js` + `ProgressionSystem.js`):** nova arma suprema `Buster Eclipse`, preview pixel-art das armas e aba **Fusão Elemental** para infundir núcleos (`Plasma/Pyro/Cryo/Volt`) dando `+NV` e Overclock (`+8%` ATQ por nível até +3).
   - **Treino de Habilidades & Desafios Cronometrados (`LabRoomScene.js`):** além do modo Livre, 3 desafios com cronômetro, Rank/Recordes salvos e recompensas em Pontos de Atributo + Peças (`Desafio DPS 15s`, `Mestre Perfect Release 30s [5/5]` e `Troca de Rua & Precisão 20s [8/8]` com alvo teleportando entre Rua 1 e Rua 2).
   - **Central de Atributos 2.0 (`AttributesSystem.js` + `LabModalsUI.js`):** 4 presets de auto-distribuição em 1 clique (`Guerreiro`, `Velocista`, `Elemental`, `Equilibrado`) e comparação ao vivo `ATUAL → PRÓXIMO`.
   - **Oficina de Ornamentação 2.0 (`LabModalsUI.js`):** miniaturas pixel-art reais de cada item, filtros (`TODOS | BLOCOS | PISO | PAREDE`) e atalho direto `IR P/ SALA →`.
