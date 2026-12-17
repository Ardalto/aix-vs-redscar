# AIX vs REDSCAR — Ambiente BETA (`beta/`)

> **Criado em:** 05/12/2026
> **Base clonada:** `web/` (build modular após Fase 1 completa — 78 arquivos)
> **Porta padrão do servidor Beta:** `8081` (permite rodar lado a lado com a pasta principal `web/` na porta `8080`).

## Regra de Fluxo (Beta → Principal)
1. **Todas as novas atualizações** (Fase 2, Fase 3, Fase 4 e experimentos futuros) são implementadas e testadas **exclusivamente em `beta/`**.
2. A pasta principal **`web/`** permanece protegida e estável.
3. Somente após validação e aprovação explícita no PC e no celular, as mudanças aprovadas em `beta/` são promovidas para `web/` (e o pacote portátil `.zip` é regerado).

## Fila de Testes na Pasta Beta
- [ ] **Fase 2 — RPG & Inventário:**
  - `UPD-08`: Bolsa / Inventário do jogador (armaduras, armas, materiais, decorações + comparação + equipar rápido)
  - `UPD-12`: Sistema de Atributos (`FOR`, `AGI`, `INT`, `DEX`, `LUK`) com curva matemática normalizada Nv 1–50
- [ ] **Fase 3 — Sala do Laboratório (`512×288`) antes da Leaderboard Room:**
  - `UPD-09` + `UPD-10`: 5 estações interativas (Cápsula de Armaduras, Criação de Armas, Treino de Habilidades, Atributos, Ornamentação da Sala do Jogador)
- [ ] **Fase 4 — Sala do Jogador:**
  - `UPD-11`: Construção e ornamentação livre em grid pixel art + troféus de mérito competitivo
