/**
 * MultiplayerLobbyUI — Lobby focado em Raid Online 2P (Supabase + WebRTC P2P automático:
 * Buscar Companheiro, Criar Sala e Convidar com Link/QR Code, Entrar com Código e Rank Global),
 * mantendo o modo Multiplayer Offline / LAN (Mesmo PC, Tela Dividida, WebHID, Celular Controle)
 * guardado em uma pequena aba discreta para quem procurar.
 */

import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { drawQRCode } from '../net/QRCodeGen.js';
import {
  getPlayerProfile,
  setPlayerName,
  sanitizePlayerName,
  openSoloRankModal,
  openDuoRankModal,
} from '../systems/LeaderboardSystem.js';
import {
  MP, syncGameStateMP, probeLanServer, getControllerQRUrl, getGuestJoinUrl, getOnlineInviteUrl,
  connectSignaling, disconnectSignaling, pairWebHIDKeyboard, resetMultiplayerSession,
  createOnlineRaidRoom, joinOnlineRaidByCode, startRaidMatchmaking, cancelRaidMatchmaking,
  syncMyOnlineProfile, sendOnlineRaidStart,
  connectPhoneController, disconnectPhoneController,
} from '../net/MultiplayerManager.js';

let _el = null;
let _open = false;
let _lobbyKind = 'multi';  // 'single' | 'multi'
let _multiTab = 'online';  // 'online' | 'offline'
let _onStartMatch = null;
let _onStartOnlineRaid = null;
let _statusTimer = null;
let _activeExplainKey = 'online:hub';
let _myChar = 'aix';

export function setMultiplayerLobbyHooks({ onStartMatch, onStartOnlineRaid } = {}) {
  if (typeof onStartMatch === 'function') _onStartMatch = onStartMatch;
  if (typeof onStartOnlineRaid === 'function') _onStartOnlineRaid = onStartOnlineRaid;
}

export function isMultiplayerLobbyOpen() {
  return _open;
}

export function refreshMultiplayerLobbyIfOpen() {
  if (_open && _el && _el._refresh) _el._refresh();
}

const EXPLANATIONS = {
  'online:hub': {
    cat: 'RAID ONLINE 2P — SUPABASE + WEBRTC P2P',
    title: 'Jogue em Dupla pela Internet',
    desc: 'Conecte-se com um amigo ou encontre um companheiro automático para derrotar RedScar juntos e entrar no Ranking Global de Duplas!',
    bullets: [
      'Buscar Companheiro: pareamento automático na fila global de Raids 2P.',
      'Criar Sala e Convidar: gera código curto (RX-XXXX), link direto e QR Code.',
      'Conexão WebRTC P2P automática (baixa latência) com reserva Supabase Realtime.',
    ],
  },
  'online:match': {
    cat: 'MATCHMAKING GLOBAL',
    title: 'Buscar Companheiro para Raid',
    desc: 'Entra na fila global do Supabase e pareia automaticamente com outro jogador online compatível com sua dificuldade.',
    bullets: [
      'O Host é definido automaticamente e a sala privada é criada na hora.',
      'Negocia WebRTC P2P sem precisar copiar ou colar códigos.',
      'A pontuação da vitória entra direto no Ranking Online de Duplas!',
    ],
  },
  'online:create': {
    cat: 'SALA PRIVADA COM CONVITE',
    title: 'Criar Sala e Convidar Colega',
    desc: 'Abre uma sala exclusiva no Supabase e gera um link de convite (?raid=RX-XXXX) + QR Code para mandar no WhatsApp ou Discord.',
    bullets: [
      'Seu colega só precisa abrir o link ou digitar os 4 caracteres do código.',
      'Assim que ele entrar, o WebRTC P2P conecta automaticamente.',
      'Você (Host) controla o início da Raid clicando em Iniciar Raid 2P.',
    ],
  },
  'online:join': {
    cat: 'ENTRAR EM SALA DE AMIGO',
    title: 'Entrar com Código da Sala',
    desc: 'Digite o código de 4 dígitos (ou RX-XXXX) enviado pelo seu colega para entrar direto no esquadrão dele.',
    bullets: [
      'Se você abriu o link de convite, a entrada acontece automaticamente.',
      'Escolha seu nome e personagem (AIX ou AIZ) antes de o Host iniciar.',
    ],
  },
  'mode:local': {
    cat: 'OFFLINE — MESMO PC',
    title: 'Mesmo PC (Local)',
    desc: 'Duas pessoas jogam juntas diretamente no mesmo computador, sem precisar de internet.',
    bullets: [
      'Tela Dividida (Horizontal/Vertical) ou Mesma Tela Co-op.',
      'Funciona com 2 teclados USB/PS2, WebHID, 2 Gamepads ou Celular como controle.',
    ],
  },
  'mode:lan': {
    cat: 'OFFLINE — REDE LOCAL (LAN)',
    title: 'Rede Offline — LAN (Cabo / Wi-Fi / Hotspot)',
    desc: 'Para jogar offline em 2 aparelhos na mesma rede local, é necessário rodar o pacote do jogo localmente com INICIAR_SERVIDOR_LAN.bat.',
    bullets: [
      'Exibe o QR Code de Conexão ao Servidor LAN para o 2º jogador.',
      'Latência ultrabaixa (~2–5 ms) sem depender de internet.',
    ],
  },
  'view:split_h': {
    cat: 'DIVISÃO DE TELA',
    title: 'Tela Dividida Horizontal (Cima / Baixo)',
    desc: 'Metade superior acompanha o Jogador 1 (AIX) e metade inferior acompanha o Jogador 2 (AIZ), cada um com sua câmera 3D.',
    bullets: ['Ideal para monitores widescreen 16:9.'],
  },
  'view:split_v': {
    cat: 'DIVISÃO DE TELA',
    title: 'Tela Dividida Vertical (Esquerda / Direita)',
    desc: 'Esquerda dedicada ao Jogador 1 e direita dedicada ao Jogador 2, com divisória neon central.',
    bullets: ['Ótimo para monitores grandes ou ultrawide.'],
  },
  'view:shared': {
    cat: 'DIVISÃO DE TELA',
    title: 'Mesma Tela (Co-op Arcade)',
    desc: 'Ambos os jogadores compartilham a mesma câmera 3D em tela cheia no estilo arcade cooperativo.',
    bullets: ['Máximo aproveitamento da tela sem divisões.'],
  },
  'p1:default': {
    cat: 'CONTROLE DO JOGADOR 1',
    title: 'Teclado / Gamepad / Touch (Padrão)',
    desc: 'Usa suas configurações normais de teclado, controle USB/Bluetooth ou toque na tela definidas em Opções.',
    bullets: [
      'No Single Player, basta clicar em Iniciar e jogar na hora.',
      'No Multiplayer Mesmo PC, usa WASD + F/G/H/R ou Gamepad #1.',
    ],
  },
  'p1:webhid': {
    cat: 'CONTROLE DO JOGADOR 1',
    title: 'Teclado USB #1 (WebHID)',
    desc: 'Vincula um teclado físico USB específico exclusivamente ao Jogador 1 (Chrome/Edge).',
    bullets: ['Permite plugar 2 teclados USB iguais no mesmo PC de forma independente.'],
  },
  'p1:phone_qr': {
    cat: 'CONTROLE PELO TELEFONE (P1)',
    title: 'Usar Telefone como Controle Sem Fio (P1)',
    desc: 'Transforma seu celular em controle gamer sem fio direto no navegador (controller.html), sem instalar app e sem precisar de servidor local!',
    bullets: [
      'Conecta automaticamente via Supabase (funciona no Wi-Fi, 4G/5G e GitHub Pages).',
      'Também aceita rede local offline se INICIAR_SERVIDOR_LAN.bat estiver aberto.',
      'Controla menus, seleção de personagem, batalha 3D e vibra ao levar dano!',
    ],
  },
  'p2:kb_split': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: '2 Teclados USB/PS2 (Zonas Isoladas)',
    desc: 'Separa as teclas em duas zonas sem conflito no mesmo PC.',
    bullets: [
      'P1: WASD + F/Espaço (Pulo) • G (Tiro) • H (Dash) • R (Rua).',
      'P2: Setas + Num 0/1 ou K (Pulo) • Num 2 ou L (Tiro) • Num 3 ou ; (Dash).',
    ],
  },
  'p2:webhid': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: 'Teclado USB #2 (WebHID)',
    desc: 'Reconhece um segundo teclado físico USB separadamente via WebHID (Chrome/Edge).',
    bullets: ['Clique em "Parear Teclado USB P2" para escolher o segundo teclado.'],
  },
  'p2:gamepad': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: '2º Controle (Gamepad USB / Bluetooth)',
    desc: 'Conecta um controle Xbox, PlayStation, Nintendo ou genérico 2.4GHz diretamente para o Jogador 2.',
    bullets: ['Com 1 gamepad conectado, P1 fica no teclado e o gamepad controla P2.'],
  },
  'p2:phone_qr': {
    cat: 'CONTROLE PELO TELEFONE (P2)',
    title: 'Telefone como Controle Sem Fio (P2)',
    desc: 'Permite que o Jogador 2 use o próprio celular como controle sem fio via QR Code no navegador.',
    bullets: [
      'Conecta automaticamente via Supabase (Wi-Fi ou 4G/5G) — basta escanear o QR Code!',
      'Se INICIAR_SERVIDOR_LAN.bat estiver aberto, usa conexão LAN offline ultrarrápida.',
    ],
  },
  'char:aiz': {
    cat: 'PERSONAGEM DO JOGADOR 2',
    title: 'AIZ — Operadora Azul',
    desc: 'O Jogador 2 entra na batalha controlando AIZ, com barra de vida azul e alta mobilidade.',
    bullets: ['Reviver cooperativo automático em 5 segundos se o parceiro continuar vivo.'],
  },
  'char:aix': {
    cat: 'PERSONAGEM DO JOGADOR 2',
    title: 'AIX — Operadora Rosa',
    desc: 'O Jogador 2 entra na batalha controlando AIX, com alto poder de fogo e buster clássico.',
    bullets: ['Marcador flutuante P2 em ciano acima da cabeça.'],
  },
};

function injectStyles() {
  if (document.getElementById('mp-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'mp-lobby-style';
  st.textContent = `
    #mp-lobby{position:fixed;inset:0;z-index:120;background:rgba(3,9,22,.91);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:14px;font-family:"Segoe UI",system-ui,sans-serif;color:#e8f6ff}
    #mp-lobby.open{display:flex}
    .mpl-shell{width:min(1100px,97vw);max-height:93vh;display:grid;grid-template-columns:1.22fr 0.88fr;gap:14px;align-items:stretch}
    @media(max-width:860px){.mpl-shell{grid-template-columns:1fr;overflow-y:auto}}
    .mpl-card,.mpl-side{background:linear-gradient(160deg,rgba(7,24,48,.98),rgba(4,12,28,.99));border:2px solid #38bdf8;border-radius:16px;box-shadow:0 0 32px rgba(56,189,248,.30);padding:16px 18px;display:flex;flex-direction:column;gap:11px;overflow-y:auto;max-height:91vh}
    .mpl-side{border-color:#7fe4ff;background:linear-gradient(165deg,rgba(8,28,56,.97),rgba(4,13,30,.99))}
    .mpl-head{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(125,211,252,.25);padding-bottom:9px;gap:8px;flex-wrap:wrap}
    .mpl-head-left{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .mpl-head h2{margin:0;font-size:18px;letter-spacing:.7px;color:#9fe6ff;text-transform:uppercase}
    .mpl-head-right{display:flex;align-items:center;gap:7px}
    .mpl-offline-tab{padding:5px 10px;border-radius:99px;border:1px solid rgba(148,163,184,.45);background:rgba(15,23,42,.75);color:#94a3b8;font-size:11px;font-weight:700;cursor:pointer;transition:all .15s}
    .mpl-offline-tab:hover,.mpl-offline-tab:focus{border-color:#7fe4ff;color:#e2f7ff;background:rgba(14,48,88,.85);outline:none}
    .mpl-offline-tab.act{border-color:#fde047;color:#fde047;background:rgba(66,32,6,.85)}
    .mpl-close{padding:6px 13px;border-radius:9px;border:1.5px solid #fb7185;background:rgba(68,14,28,.85);color:#ffe4e6;font-weight:700;font-size:12px;cursor:pointer}
    .mpl-close:hover,.mpl-close:focus{outline:2px solid #fde047;background:#881337}

    .mpl-field{background:rgba(8,22,44,.80);border:1.5px solid rgba(125,211,252,.24);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;transition:border-color .15s,box-shadow .15s}
    .mpl-field:hover,.mpl-field.active{border-color:#fde047;box-shadow:0 0 12px rgba(253,224,71,.20)}
    .mpl-field label{font-size:11.5px;font-weight:800;letter-spacing:.6px;color:#7fe4ff;text-transform:uppercase;display:flex;justify-content:space-between;align-items:center}
    .mpl-select{width:100%;padding:9px 11px;border-radius:9px;border:1.5px solid #2b6a96;background:#051326;color:#ffffff;font-size:13.5px;font-weight:700;cursor:pointer;outline:none}
    .mpl-select:focus{border-color:#fde047;box-shadow:0 0 10px rgba(253,224,71,.35);background:#092140}
    .mpl-select option{background:#06162c;color:#e8f6ff}
    .mpl-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .mpl-grid3{display:grid;grid-template-columns:1.1fr 0.9fr 1fr;gap:8px}
    @media(max-width:620px){.mpl-grid3{grid-template-columns:1fr}}
    .mpl-btn{padding:8px 12px;border-radius:8px;border:1.5px solid #38bdf8;background:rgba(14,48,88,.9);color:#fff;font-weight:700;font-size:12px;cursor:pointer;transition:all .14s}
    .mpl-btn:hover,.mpl-btn:focus{background:#0ea5e9;color:#041020;outline:2px solid #fde047}
    .mpl-btn.primary{background:linear-gradient(90deg,#0284c7,#0ea5e9);border-color:#7fe4ff;color:#031224;font-weight:900;font-size:13px;padding:10px 14px}
    .mpl-btn.primary:hover{filter:brightness(1.12)}
    .mpl-btn.magenta{background:linear-gradient(90deg,#9d174d,#db2777);border-color:#f9a8d4;color:#fff;font-weight:900;font-size:13px;padding:10px 14px}
    .mpl-btn.magenta:hover{filter:brightness(1.12)}
    .mpl-btn.danger{background:rgba(127,29,29,.9);border-color:#f87171;color:#fee2e2}
    .mpl-btn.gold{background:rgba(66,32,6,.92);border-color:#fbbf24;color:#fde047;font-weight:800}
    .mpl-btn.gold:hover{background:#f59e0b;color:#1c1917}
    .mpl-input{width:100%;padding:9px 11px;border-radius:8px;border:1.5px solid #2b5b88;background:#040d1d;color:#fff;font-size:13px;font-weight:700;font-family:Consolas,monospace;user-select:text;outline:none;box-sizing:border-box}
    .mpl-input:focus{border-color:#fde047;box-shadow:0 0 10px rgba(253,224,71,.3)}

    /* Cards de Ação Online */
    .mpl-online-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px}
    @media(max-width:580px){.mpl-online-actions{grid-template-columns:1fr}}
    .mpl-action-box{background:rgba(6,20,42,.88);border:1.5px solid rgba(56,189,248,.34);border-radius:12px;padding:11px;display:flex;flex-direction:column;gap:7px}
    .mpl-action-box.highlight{border-color:#f472b6;background:linear-gradient(155deg,rgba(44,12,48,.75),rgba(7,20,42,.92))}
    .mpl-action-title{font-size:12px;font-weight:900;letter-spacing:.5px;color:#9fe6ff;text-transform:uppercase}
    .mpl-action-sub{font-size:11.5px;color:#a5d3f2;line-height:1.35}
    .mpl-code-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#030e20;border:1.5px dashed #58f09c;border-radius:9px;padding:7px 10px}
    .mpl-code-val{font-family:Consolas,monospace;font-size:18px;font-weight:900;letter-spacing:2px;color:#58f09c}

    /* Esquadrão Raid 2P */
    .mpl-squad{display:grid;grid-template-columns:1fr 1fr;gap:9px}
    .mpl-slot{background:rgba(5,16,36,.92);border:1.5px solid rgba(125,211,252,.28);border-radius:11px;padding:9px 11px;display:flex;flex-direction:column;gap:4px}
    .mpl-slot.ready{border-color:#4ade80;box-shadow:0 0 12px rgba(74,222,128,.16)}
    .mpl-slot-top{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;font-weight:800;color:#7fe4ff;letter-spacing:.5px}
    .mpl-slot-name{font-size:15px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .mpl-slot-meta{font-size:11px;color:#a5d3f2;display:flex;align-items:center;gap:6px}
    .mpl-char-pill{padding:1px 6px;border-radius:5px;font-size:10px;font-weight:900}
    .mpl-char-pill.aix{background:rgba(244,114,182,.25);color:#f9a8d4;border:1px solid #f472b6}
    .mpl-char-pill.aiz{background:rgba(56,189,248,.25);color:#7fe4ff;border:1px solid #38bdf8}

    .mpl-note{padding:8px 11px;border-radius:9px;background:rgba(66,32,6,.55);border:1px solid rgba(251,191,36,.45);color:#fde68a;font-size:11.5px;line-height:1.4}
    .mpl-status{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 11px;border-radius:10px;background:rgba(6,20,40,.92);border:1px solid rgba(125,211,252,.3);font-size:12px;font-weight:700}
    .mpl-badge{padding:3px 9px;border-radius:99px;font-size:11px;background:#1e3a5f;color:#9fe6ff;font-weight:800}
    .mpl-badge.ok{background:#14532d;color:#86efac}
    .mpl-badge.p2p{background:#0f4c3a;color:#6ee7b7;border:1px solid #34d399}
    .mpl-badge.warn{background:#422006;color:#fde047}
    .mpl-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:7px;border-top:1px solid rgba(125,211,252,.22);margin-top:auto;flex-wrap:wrap}
    .mpl-start{padding:11px 22px;border-radius:11px;border:2px solid #86efac;background:linear-gradient(90deg,#16a34a,#22c55e);color:#04130a;font-weight:900;font-size:14.5px;letter-spacing:.6px;cursor:pointer;box-shadow:0 0 18px rgba(74,222,128,.40)}
    .mpl-start:hover,.mpl-start:focus{filter:brightness(1.1);outline:2px solid #fde047}
    .mpl-start:disabled{opacity:.55;cursor:not-allowed;filter:grayscale(.4)}

    /* Lateral direita explicativa + QR Codes */
    .mpl-side > div{flex-shrink:0}
    .mpl-exp-cat{font-size:11px;font-weight:800;letter-spacing:1px;color:#fde047;text-transform:uppercase}
    .mpl-exp-title{margin:2px 0 4px;font-size:18px;font-weight:900;color:#ffffff}
    .mpl-exp-desc{margin:0;font-size:12.5px;line-height:1.5;color:#cde8fb}
    .mpl-exp-list{margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.45;color:#a5d3f2}
    .mpl-qr-zone{display:none;flex-direction:column;gap:11px;padding-top:10px;border-top:1px solid rgba(125,211,252,.25);flex-shrink:0}
    .mpl-qr-zone.show{display:flex}
    .mpl-qr-item{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;background:rgba(5,16,34,.84);border:1px solid rgba(125,211,252,.30);border-radius:12px;padding:12px;flex-shrink:0}
    .mpl-qr-item h4{margin:0;font-size:11.5px;letter-spacing:.7px;color:#58f09c;text-transform:uppercase}
    .mpl-qr-item.phone h4{color:#fde047}
    .mpl-qr-cv{position:static !important;display:block;width:148px;height:148px;flex-shrink:0;border-radius:8px;border:3px solid #38bdf8;background:#fff;image-rendering:pixelated;margin-top:4px}
    .mpl-qr-item.phone .mpl-qr-cv{border-color:#fde047}
    .mpl-qr-sep{width:100%;border:0;height:2px;margin:2px 0;background:linear-gradient(90deg,transparent,#38bdf8,#fde047,#38bdf8,transparent);flex-shrink:0}
    .mpl-url{font-family:Consolas,monospace;font-size:10.5px;color:#7fe4ff;word-break:break-all;background:rgba(3,10,22,.9);padding:5px 8px;border-radius:6px;width:100%;user-select:text;box-sizing:border-box;flex-shrink:0}
  `;
  document.head.appendChild(st);
}

function buildDOM() {
  if (_el) return _el;
  injectStyles();
  const root = document.createElement('div');
  root.id = 'mp-lobby';
  root.innerHTML = `
    <div class="mpl-shell">
      <div class="mpl-card">
        <div class="mpl-head">
          <div class="mpl-head-left">
            <h2 id="mpl-title">RAID ONLINE 2 JOGADORES</h2>
            <span class="mpl-badge ok" id="mpl-cloud-pill">SUPABASE + WEBRTC</span>
          </div>
          <div class="mpl-head-right">
            <button class="mpl-offline-tab" id="mpl-offline-tab" title="Multiplayer Offline (Mesmo PC / Rede LAN)">Offline / LAN</button>
            <button class="mpl-close" id="mpl-close">VOLTAR</button>
          </div>
        </div>

        <!-- ==================== PAINEL PRINCIPAL: ONLINE RAID 2P ==================== -->
        <div id="mpl-online-pane" style="display:flex;flex-direction:column;gap:10px">
          <div class="mpl-field" id="mpl-f-profile">
            <label>
              <span>Seu Perfil na Raid Online</span>
              <button class="mpl-offline-tab" id="mpl-toggle-phone-online" type="button" title="Usar seu celular como controle sem fio">📱 Celular como Controle</button>
            </label>
            <div class="mpl-grid3">
              <input class="mpl-input" id="mpl-on-name" maxlength="10" placeholder="SEU NOME" autocomplete="off">
              <select class="mpl-select" id="mpl-on-char">
                <option value="aix">AIX (Rosa)</option>
                <option value="aiz">AIZ (Azul)</option>
              </select>
              <select class="mpl-select" id="mpl-on-diff">
                <option value="any">Liga: Qualquer</option>
                <option value="e">Liga: Fácil</option>
                <option value="n">Liga: Normal</option>
                <option value="h">Liga: Difícil</option>
                <option value="x">Liga: Caçador</option>
              </select>
            </div>
          </div>

          <div class="mpl-online-actions">
            <div class="mpl-action-box highlight" id="mpl-box-match">
              <div class="mpl-action-title">🔎 Buscar Companheiro</div>
              <div class="mpl-action-sub">Encontra outro jogador online automaticamente para a Raid 2P.</div>
              <div class="mpl-row" style="margin-top:auto">
                <button class="mpl-btn magenta" style="flex:1" id="mpl-btn-match">BUSCAR PARCEIRO</button>
                <button class="mpl-btn danger" id="mpl-btn-match-cancel" style="display:none">CANCELAR</button>
              </div>
            </div>

            <div class="mpl-action-box" id="mpl-box-create">
              <div class="mpl-action-title">🏠 Criar Sala e Convidar</div>
              <div class="mpl-action-sub">Abre sala privada com código curto, link e QR Code para seu colega.</div>
              <div class="mpl-code-banner" id="mpl-code-banner" style="display:none">
                <span class="mpl-code-val" id="mpl-code-val">RX-0000</span>
                <button class="mpl-btn" id="mpl-btn-copy-invite">Copiar Link</button>
              </div>
              <button class="mpl-btn primary" style="margin-top:auto" id="mpl-btn-create">CRIAR SALA ONLINE</button>
            </div>
          </div>

          <div class="mpl-field" id="mpl-box-join">
            <label for="mpl-join-input"><span>🔑 Entrar na Sala de um Colega</span><span>CÓDIGO RX-XXXX</span></label>
            <div class="mpl-row">
              <input class="mpl-input" id="mpl-join-input" style="flex:1;text-transform:uppercase" maxlength="9" placeholder="Digite o código da sala (ex.: RX-4829 ou 4829)">
              <button class="mpl-btn primary" id="mpl-btn-join">ENTRAR NA SALA</button>
            </div>
          </div>

          <div class="mpl-squad">
            <div class="mpl-slot ready" id="mpl-slot-1">
              <div class="mpl-slot-top"><span>JOGADOR 1 (HOST)</span><span id="mpl-s1-tag">VOCÊ</span></div>
              <div class="mpl-slot-name" id="mpl-s1-name">PLAYER1</div>
              <div class="mpl-slot-meta">
                <span class="mpl-char-pill aix" id="mpl-s1-char">AIX</span>
                <span id="mpl-s1-st">Pronto</span>
              </div>
            </div>
            <div class="mpl-slot" id="mpl-slot-2">
              <div class="mpl-slot-top"><span>JOGADOR 2 (PARCEIRO)</span><span id="mpl-s2-tag">AGUARDANDO</span></div>
              <div class="mpl-slot-name" id="mpl-s2-name">Aguardando parceiro...</div>
              <div class="mpl-slot-meta">
                <span class="mpl-char-pill aiz" id="mpl-s2-char">AIZ</span>
                <span id="mpl-s2-st">Use Buscar ou Convite</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ==================== PAINEL SECUNDÁRIO: OFFLINE / LAN + SINGLE ==================== -->
        <div id="mpl-offline-pane" style="display:none;flex-direction:column;gap:10px">
          <div class="mpl-note" id="mpl-offline-note">
            <strong>Modo Offline / Rede Local (LAN):</strong> para jogar em 2 aparelhos sem internet, baixe a pasta do jogo e execute <code>INICIAR_SERVIDOR_LAN.bat</code>. Para jogar no mesmo computador agora mesmo, mantenha "Mesmo PC (Local)".
          </div>

          <div class="mpl-field" id="mpl-f-mode">
            <label for="mpl-mode-sel"><span>1. Modo Offline</span><span>▼</span></label>
            <select class="mpl-select" id="mpl-mode-sel">
              <option value="local">Mesmo PC (Local — 2 Controles / 2 Teclados)</option>
              <option value="lan">Rede Offline — LAN (Cabo / Wi-Fi / Hotspot)</option>
            </select>
          </div>

          <div class="mpl-field" id="mpl-f-view">
            <label for="mpl-view-sel"><span>2. Divisão de Tela (Mesmo PC)</span><span>▼</span></label>
            <select class="mpl-select" id="mpl-view-sel">
              <option value="split_h">Tela Dividida Horizontal (Cima / Baixo)</option>
              <option value="split_v">Tela Dividida Vertical (Esquerda / Direita)</option>
              <option value="shared">Mesma Tela (Co-op Arcade)</option>
            </select>
          </div>

          <div class="mpl-field" id="mpl-f-p1">
            <label for="mpl-p1-sel"><span id="mpl-p1-lbl">3. Controle do Jogador 1 (P1)</span><span>▼</span></label>
            <select class="mpl-select" id="mpl-p1-sel">
              <option value="default">Teclado / Gamepad / Touch (Padrão)</option>
              <option value="webhid">Teclado USB #1 (WebHID)</option>
              <option value="phone_qr">Usar Telefone como Controle (QR Code)</option>
            </select>
            <div class="mpl-row" id="mpl-hid-p1-row" style="display:none">
              <button class="mpl-btn" id="mpl-hid-p1">Parear Teclado USB P1</button>
            </div>
          </div>

          <div class="mpl-field" id="mpl-f-p2">
            <label for="mpl-p2-sel"><span>4. Controle do Jogador 2 (P2)</span><span>▼</span></label>
            <select class="mpl-select" id="mpl-p2-sel">
              <option value="kb_split">2 Teclados USB/PS2 (Zonas Isoladas)</option>
              <option value="webhid">Teclado USB #2 (WebHID)</option>
              <option value="gamepad">2º Controle (Gamepad USB / Bluetooth)</option>
              <option value="phone_qr">Usar Telefone como Controle (QR Code)</option>
            </select>
            <div class="mpl-row" id="mpl-hid-p2-row" style="display:none">
              <button class="mpl-btn" id="mpl-hid-p2">Parear Teclado USB P2</button>
            </div>
          </div>

          <div class="mpl-field" id="mpl-f-char">
            <label for="mpl-char-sel"><span>5. Personagem do Jogador 2 (P2)</span><span>▼</span></label>
            <select class="mpl-select" id="mpl-char-sel">
              <option value="aiz">AIZ (Operadora Azul)</option>
              <option value="aix">AIX (Operadora Rosa)</option>
            </select>
          </div>
        </div>

        <div class="mpl-status">
          <span id="mpl-status-txt">Pronto</span>
          <div class="mpl-row" style="gap:6px">
            <span class="mpl-badge" id="mpl-room-badge">SALA: --</span>
            <span class="mpl-badge" id="mpl-peer-badge">PRONTO</span>
          </div>
        </div>

        <div class="mpl-foot">
          <div class="mpl-row" style="gap:6px">
            <button class="mpl-btn gold" id="mpl-open-rank-solo">🏆 RANK SOLO</button>
            <button class="mpl-btn magenta" id="mpl-open-rank-duo">🤝 RANK DUO (2P)</button>
          </div>
          <button class="mpl-start" id="mpl-start">▶ INICIAR RAID 2P</button>
        </div>
      </div>

      <!-- Janela explicativa dinâmica na lateral direita + QR Codes condicionais -->
      <aside class="mpl-side" aria-live="polite">
        <div>
          <div class="mpl-exp-cat" id="mpl-exp-cat">RAID ONLINE 2P</div>
          <h3 class="mpl-exp-title" id="mpl-exp-title">Jogue em Dupla pela Internet</h3>
          <p class="mpl-exp-desc" id="mpl-exp-desc"></p>
          <ul class="mpl-exp-list" id="mpl-exp-list"></ul>
        </div>

        <div class="mpl-qr-zone" id="mpl-qr-zone">
          <!-- QR Code 1: Convite Online (?raid=RX-XXXX) ou Servidor LAN -->
          <div class="mpl-qr-item server" id="mpl-qr-server-box" style="display:none">
            <h4 id="mpl-qr-server-title">QR CODE — CONVITE DA RAID ONLINE</h4>
            <div class="mpl-url" id="mpl-qr-server-url"></div>
            <div class="mpl-row" style="width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-copy-server">Copiar Link de Convite</button>
              <button class="mpl-btn" style="flex:1;display:none" id="mpl-ws-connect">Conectar LAN</button>
            </div>
            <canvas class="mpl-qr-cv" id="mpl-qr-server-cv" width="180" height="180"></canvas>
          </div>

          <hr class="mpl-qr-sep" id="mpl-qr-sep" style="display:none">

          <!-- QR Code 2: Controle pelo Telefone -->
          <div class="mpl-qr-item phone" id="mpl-qr-phone-box" style="display:none">
            <h4 id="mpl-qr-phone-title">QR CODE — CONTROLE PELO TELEFONE</h4>
            <div class="mpl-row" id="mpl-phone-slot-row" style="display:none;width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-slot-p1">QR Telefone P1</button>
              <button class="mpl-btn" style="flex:1" id="mpl-slot-p2">QR Telefone P2</button>
            </div>
            <div class="mpl-url" id="mpl-qr-phone-url"></div>
            <div class="mpl-row" style="width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-copy-phone">Copiar Link Controle</button>
              <button class="mpl-btn" style="flex:1" id="mpl-ws-connect2">Reconectar</button>
            </div>
            <canvas class="mpl-qr-cv" id="mpl-qr-phone-cv" width="180" height="180"></canvas>
          </div>
        </div>
      </aside>
    </div>
  `;
  document.body.appendChild(root);
  _el = root;

  let phoneQrSlot = 2;

  const setExplain = (key, fieldEl = null) => {
    _activeExplainKey = key;
    const data = EXPLANATIONS[key] || EXPLANATIONS['online:hub'];
    root.querySelector('#mpl-exp-cat').textContent = data.cat;
    root.querySelector('#mpl-exp-title').textContent = data.title;
    root.querySelector('#mpl-exp-desc').textContent = data.desc;
    const ul = root.querySelector('#mpl-exp-list');
    ul.innerHTML = '';
    for (const b of (data.bullets || [])) {
      const li = document.createElement('li');
      li.textContent = b;
      ul.appendChild(li);
    }
    root.querySelectorAll('.mpl-field, .mpl-action-box').forEach((f) => f.classList.remove('active'));
    if (fieldEl) fieldEl.classList.add('active');
  };

  const getCurrentProfilePayload = () => {
    const rawName = root.querySelector('#mpl-on-name').value || getPlayerProfile().name;
    const saved = setPlayerName(rawName);
    root.querySelector('#mpl-on-name').value = saved.name;
    const char = root.querySelector('#mpl-on-char').value === 'aiz' ? 'aiz' : 'aix';
    const diff = root.querySelector('#mpl-on-diff').value || 'any';
    _myChar = char;
    if (diff !== 'any') CFG.df = diff;
    return { name: saved.name, char, diff };
  };

  const refresh = () => {
    syncGameStateMP();
    const isSingle = _lobbyKind === 'single';
    const isOnlineTab = !isSingle && _multiTab === 'online';
    const en = CFG.lang === 'en';

    const offTabBtn = root.querySelector('#mpl-offline-tab');
    const cloudPill = root.querySelector('#mpl-cloud-pill');
    const onlinePane = root.querySelector('#mpl-online-pane');
    const offlinePane = root.querySelector('#mpl-offline-pane');
    const startBtn = root.querySelector('#mpl-start');

    offTabBtn.style.display = isSingle ? 'none' : 'inline-flex';
    offTabBtn.classList.toggle('act', !isOnlineTab);
    offTabBtn.textContent = isOnlineTab ? 'Offline / LAN' : '← Voltar ao Online';

    cloudPill.style.display = isOnlineTab ? 'inline-flex' : 'none';
    onlinePane.style.display = isOnlineTab ? 'flex' : 'none';
    offlinePane.style.display = isOnlineTab ? 'none' : 'flex';
    root.querySelector('#mpl-offline-note').style.display = isSingle ? 'none' : 'block';

    if (isSingle) {
      root.querySelector('#mpl-title').textContent = en ? '1 PLAYER — SETUP' : '1 JOGADOR (SINGLE PLAYER)';
      startBtn.textContent = en ? '▶ START 1 PLAYER' : '▶ INICIAR 1 JOGADOR';
      startBtn.disabled = false;
      root.querySelector('#mpl-open-rank-solo').style.display = 'inline-flex';
      root.querySelector('#mpl-open-rank-duo').style.display = 'none';
    } else if (isOnlineTab) {
      root.querySelector('#mpl-title').textContent = en ? 'ONLINE RAID — 2 PLAYERS' : 'RAID ONLINE — 2 JOGADORES';
      root.querySelector('#mpl-open-rank-solo').style.display = 'none';
      root.querySelector('#mpl-open-rank-duo').style.display = 'inline-flex';
      if (MP.onlineRoomOpen && MP.role === 'guest') {
        startBtn.textContent = MP.peerConnected ? '⏳ AGUARDANDO HOST INICIAR...' : '⏳ AGUARDANDO HOST...';
        startBtn.disabled = true;
      } else {
        startBtn.textContent = MP.peerConnected ? '▶ INICIAR RAID 2P AGORA!' : '▶ INICIAR RAID (SOLO / 2P)';
        startBtn.disabled = false;
      }
    } else {
      root.querySelector('#mpl-title').textContent = en ? 'OFFLINE / LAN — 2 PLAYERS' : 'MULTIPLAYER OFFLINE / LAN';
      startBtn.textContent = en ? '▶ START OFFLINE 2P' : '▶ INICIAR OFFLINE 2P';
      startBtn.disabled = false;
      root.querySelector('#mpl-open-rank-solo').style.display = 'none';
      root.querySelector('#mpl-open-rank-duo').style.display = 'inline-flex';
    }

    // Atualiza controles Online
    if (isOnlineTab) {
      const searching = MP.matchmakingState === 'searching';
      const matchBtn = root.querySelector('#mpl-btn-match');
      const cancelBtn = root.querySelector('#mpl-btn-match-cancel');
      matchBtn.textContent = searching ? '🔎 BUSCANDO NA FILA...' : 'BUSCAR PARCEIRO';
      matchBtn.disabled = searching;
      cancelBtn.style.display = searching ? 'inline-flex' : 'none';

      const codeBanner = root.querySelector('#mpl-code-banner');
      const showRoomCode = MP.onlineRoomOpen && MP.roomCode;
      codeBanner.style.display = showRoomCode ? 'flex' : 'none';
      if (showRoomCode) {
        root.querySelector('#mpl-code-val').textContent = MP.roomCode;
      }

      // Slots do Esquadrão (P1 Host vs P2 Parceiro)
      const myName = sanitizePlayerName(root.querySelector('#mpl-on-name').value) || getPlayerProfile().name;
      const p1Name = MP.onlineRoomOpen ? MP.p1Name : myName;
      const p1Char = MP.onlineRoomOpen ? MP.p1Char : _myChar;
      const p2Name = MP.peerConnected ? MP.p2Name : (MP.onlineRoomOpen && MP.role === 'guest' ? myName : 'Aguardando parceiro...');
      const p2Char = MP.peerConnected ? MP.p2Char : (MP.onlineRoomOpen && MP.role === 'guest' ? _myChar : (p1Char === 'aix' ? 'aiz' : 'aix'));

      const s1 = root.querySelector('#mpl-slot-1');
      const s2 = root.querySelector('#mpl-slot-2');
      s1.classList.toggle('ready', MP.role === 'host' || MP.peerConnected);
      s2.classList.toggle('ready', MP.peerConnected || (MP.onlineRoomOpen && MP.role === 'guest'));

      root.querySelector('#mpl-s1-tag').textContent = MP.role === 'host' ? 'VOCÊ' : (MP.peerConnected ? 'CONECTADO' : 'AGUARDANDO');
      root.querySelector('#mpl-s1-name').textContent = p1Name;
      const s1CharEl = root.querySelector('#mpl-s1-char');
      s1CharEl.textContent = p1Char.toUpperCase();
      s1CharEl.className = 'mpl-char-pill ' + p1Char;
      root.querySelector('#mpl-s1-st').textContent = MP.onlineRoomOpen ? 'Na sala ' + MP.roomCode : 'Pronto para criar ou buscar';

      root.querySelector('#mpl-s2-tag').textContent = MP.role === 'guest' ? 'VOCÊ' : (MP.peerConnected ? 'CONECTADO' : 'VAGA ABERTA');
      root.querySelector('#mpl-s2-name').textContent = p2Name;
      const s2CharEl = root.querySelector('#mpl-s2-char');
      s2CharEl.textContent = p2Char.toUpperCase();
      s2CharEl.className = 'mpl-char-pill ' + p2Char;
      root.querySelector('#mpl-s2-st').textContent = MP.peerConnected
        ? (MP.onlineTransport === 'webrtc' ? '⚡ WebRTC P2P Ativo' : '☁ Supabase Realtime')
        : (searching ? 'Procurando na fila global...' : 'Convide ou busque um parceiro');
    } else {
      // Atualiza controles Offline / Single
      root.querySelector('#mpl-p1-lbl').textContent = isSingle
        ? (en ? 'Player 1 Control' : 'Controle do Jogador 1 (Single Player)')
        : (en ? '3. Player 1 Control (P1)' : '3. Controle do Jogador 1 (P1)');

      root.querySelector('#mpl-f-mode').style.display = isSingle ? 'none' : 'flex';
      root.querySelector('#mpl-f-view').style.display = (!isSingle && MP.mode === 'local') ? 'flex' : 'none';
      root.querySelector('#mpl-f-p2').style.display = isSingle ? 'none' : 'flex';
      root.querySelector('#mpl-f-char').style.display = isSingle ? 'none' : 'flex';

      const p1Sel = root.querySelector('#mpl-p1-sel');
      const hidOpt = p1Sel.querySelector('option[value="webhid"]');
      if (hidOpt) hidOpt.style.display = isSingle ? 'none' : '';
      if (isSingle && MP.p1Input === 'webhid') MP.p1Input = 'default';

      root.querySelector('#mpl-mode-sel').value = MP.mode === 'lan' ? 'lan' : 'local';
      root.querySelector('#mpl-view-sel').value = MP.viewMode;
      p1Sel.value = MP.p1Input;
      root.querySelector('#mpl-p2-sel').value = MP.p2Input;
      root.querySelector('#mpl-char-sel').value = MP.p2Char;

      root.querySelector('#mpl-hid-p1-row').style.display = (!isSingle && MP.p1Input === 'webhid') ? 'flex' : 'none';
      root.querySelector('#mpl-hid-p2-row').style.display = (!isSingle && MP.p2Input === 'webhid') ? 'flex' : 'none';
    }

    // QR Codes condicionais na lateral direita
    const showOnlineInviteQR = isOnlineTab && MP.onlineRoomOpen;
    const showLanServerQR = !isSingle && !isOnlineTab && MP.mode === 'lan';
    const showServerQR = showOnlineInviteQR || showLanServerQR;

    const onlinePhoneOn = isOnlineTab && MP.p1Input === 'phone_qr';
    const p1Phone = MP.p1Input === 'phone_qr';
    const p2Phone = !isSingle && !isOnlineTab && MP.p2Input === 'phone_qr';
    const showPhoneQR = p1Phone || p2Phone;

    const onlinePhoneBtn = root.querySelector('#mpl-toggle-phone-online');
    if (onlinePhoneBtn) {
      onlinePhoneBtn.classList.toggle('act', onlinePhoneOn);
      onlinePhoneBtn.textContent = onlinePhoneOn
        ? (MP.phoneP1Connected ? '📱 Celular P1 OK' : '📱 Celular: ON')
        : '📱 Celular como Controle';
    }

    if (p1Phone && !p2Phone) phoneQrSlot = 1;
    else if (!p1Phone && p2Phone) phoneQrSlot = 2;

    const qrZone = root.querySelector('#mpl-qr-zone');
    const srvBox = root.querySelector('#mpl-qr-server-box');
    const phnBox = root.querySelector('#mpl-qr-phone-box');
    const sepEl = root.querySelector('#mpl-qr-sep');
    const slotRow = root.querySelector('#mpl-phone-slot-row');
    const wsLanBtn = root.querySelector('#mpl-ws-connect');

    qrZone.classList.toggle('show', showServerQR || showPhoneQR);
    srvBox.style.display = showServerQR ? 'flex' : 'none';
    phnBox.style.display = showPhoneQR ? 'flex' : 'none';
    sepEl.style.display = (showServerQR && showPhoneQR) ? 'block' : 'none';
    slotRow.style.display = (p1Phone && p2Phone) ? 'flex' : 'none';
    wsLanBtn.style.display = showLanServerQR ? 'inline-flex' : 'none';

    if (showServerQR) {
      const srvUrl = showOnlineInviteQR ? getOnlineInviteUrl(MP.roomCode) : getGuestJoinUrl();
      root.querySelector('#mpl-qr-server-title').textContent = showOnlineInviteQR
        ? `QR CODE — CONVITE RAID ONLINE (${MP.roomCode})`
        : 'QR CODE — SERVIDOR LAN OFFLINE';
      root.querySelector('#mpl-copy-server').textContent = showOnlineInviteQR
        ? 'Copiar Link de Convite'
        : 'Copiar Link LAN';
      root.querySelector('#mpl-qr-server-url').textContent = srvUrl;
      const cv1 = root.querySelector('#mpl-qr-server-cv');
      drawQRCode(cv1.getContext('2d'), srvUrl, 0, 0, cv1.width);
    }

    if (showPhoneQR) {
      const phUrl = getControllerQRUrl(phoneQrSlot);
      root.querySelector('#mpl-qr-phone-title').textContent = `QR CODE — CONTROLE PELO TELEFONE (P${phoneQrSlot})`;
      root.querySelector('#mpl-qr-phone-url').textContent = phUrl;
      const cv2 = root.querySelector('#mpl-qr-phone-cv');
      drawQRCode(cv2.getContext('2d'), phUrl, 0, 0, cv2.width);
    }

    // Status e Badges inferiores
    root.querySelector('#mpl-room-badge').textContent = (isOnlineTab && !MP.onlineRoomOpen && !MP.phoneChannelOpen)
      ? 'SALA: --'
      : 'SALA: ' + MP.roomCode;

    const peerEl = root.querySelector('#mpl-peer-badge');
    if (isOnlineTab) {
      if (MP.peerConnected && MP.onlineTransport === 'webrtc') {
        peerEl.textContent = `⚡ WEBRTC P2P (${MP.pingMs || 18}ms)`;
        peerEl.className = 'mpl-badge p2p';
      } else if (MP.peerConnected) {
        peerEl.textContent = `☁ REALTIME OK (${MP.pingMs || 35}ms)`;
        peerEl.className = 'mpl-badge ok';
      } else if (MP.matchmakingState === 'searching') {
        peerEl.textContent = '🔎 BUSCANDO PARCEIRO...';
        peerEl.className = 'mpl-badge warn';
      } else if (MP.onlineRoomOpen) {
        peerEl.textContent = 'SALA ABERTA';
        peerEl.className = 'mpl-badge';
      } else {
        peerEl.textContent = 'ONLINE PRONTO';
        peerEl.className = 'mpl-badge ok';
      }
    } else if (MP.phoneP1Connected && isSingle) {
      peerEl.textContent = `📱 CELULAR P1 OK (${MP.phoneTransport === 'lan' ? 'LAN' : 'ONLINE'})`;
      peerEl.className = 'mpl-badge ok';
    } else if (MP.phoneP1Connected || MP.phoneP2Connected) {
      const who = [MP.phoneP1Connected ? 'P1' : '', MP.phoneP2Connected ? 'P2' : ''].filter(Boolean).join('+');
      peerEl.textContent = `📱 CELULAR ${who} OK`;
      peerEl.className = 'mpl-badge ok';
    } else if (MP.peerConnected) {
      peerEl.textContent = MP.peerType === 'phone'
        ? `TELEFONE OK (${MP.pingMs || 3}ms)`
        : `LAN / P2 OK (${MP.pingMs || 5}ms)`;
      peerEl.className = 'mpl-badge ok';
    } else if (showPhoneQR && MP.phoneChannelOpen) {
      peerEl.textContent = '📱 ESCANEIE O QR CODE';
      peerEl.className = 'mpl-badge warn';
    } else {
      peerEl.textContent = showLanServerQR ? 'AGUARDANDO LAN' : (showPhoneQR ? 'CONECTANDO...' : (isSingle ? 'SOLO PRONTO' : 'LOCAL PRONTO'));
      peerEl.className = (showLanServerQR || showPhoneQR) ? 'mpl-badge' : 'mpl-badge ok';
    }

    root.querySelector('#mpl-status-txt').textContent = MP.statusText || (
      isOnlineTab
        ? 'Escolha Buscar Companheiro, Criar Sala ou digite um código.'
        : (showPhoneQR
          ? 'Escaneie o QR Code com o celular para conectar (Online via Supabase)!'
          : (showLanServerQR
            ? 'Escaneie o QR Code ao lado com INICIAR_SERVIDOR_LAN.bat rodando.'
            : 'Tudo pronto! Clique em Iniciar.'))
    );

    setExplain(_activeExplainKey, root.querySelector('.mpl-field.active, .mpl-action-box.active'));
  };

  // ==================== EVENTOS ONLINE RAID 2P ====================
  const nameInp = root.querySelector('#mpl-on-name');
  const charSel = root.querySelector('#mpl-on-char');
  const diffSel = root.querySelector('#mpl-on-diff');

  nameInp.addEventListener('change', () => {
    const p = getCurrentProfilePayload();
    if (MP.onlineRoomOpen) syncMyOnlineProfile(p);
    refresh();
  });
  charSel.addEventListener('change', () => {
    sfx('mnav');
    const p = getCurrentProfilePayload();
    if (MP.onlineRoomOpen) syncMyOnlineProfile(p);
    refresh();
  });
  diffSel.addEventListener('change', () => {
    sfx('mnav');
    const p = getCurrentProfilePayload();
    MP.onlineDiff = p.diff;
    refresh();
  });

  root.querySelector('#mpl-box-match').addEventListener('pointerenter', () => setExplain('online:match', root.querySelector('#mpl-box-match')));
  root.querySelector('#mpl-box-create').addEventListener('pointerenter', () => setExplain('online:create', root.querySelector('#mpl-box-create')));
  root.querySelector('#mpl-box-join').addEventListener('pointerenter', () => setExplain('online:join', root.querySelector('#mpl-box-join')));

  root.querySelector('#mpl-btn-match').onclick = async () => {
    sfx('mok');
    setExplain('online:match', root.querySelector('#mpl-box-match'));
    const p = getCurrentProfilePayload();
    await startRaidMatchmaking(p);
    refresh();
  };

  root.querySelector('#mpl-btn-match-cancel').onclick = () => {
    sfx('mnav', 0.85);
    cancelRaidMatchmaking();
    refresh();
  };

  root.querySelector('#mpl-btn-create').onclick = async () => {
    sfx('mok');
    setExplain('online:create', root.querySelector('#mpl-box-create'));
    const p = getCurrentProfilePayload();
    await createOnlineRaidRoom(p);
    refresh();
  };

  root.querySelector('#mpl-btn-copy-invite').onclick = () => {
    const url = getOnlineInviteUrl(MP.roomCode);
    if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
    MP.statusText = `Link de convite da sala ${MP.roomCode} copiado!`;
    sfx('mok');
    refresh();
  };

  const doJoinByCode = async () => {
    sfx('mok');
    setExplain('online:join', root.querySelector('#mpl-box-join'));
    const code = root.querySelector('#mpl-join-input').value;
    const p = getCurrentProfilePayload();
    await joinOnlineRaidByCode(code, p);
    refresh();
  };
  root.querySelector('#mpl-btn-join').onclick = doJoinByCode;
  root.querySelector('#mpl-join-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      doJoinByCode();
    }
  });

  root.querySelector('#mpl-toggle-phone-online').onclick = async () => {
    sfx('mnav', 1.15);
    if (MP.p1Input === 'phone_qr') {
      MP.p1Input = 'default';
      disconnectPhoneController();
      MP.statusText = 'Controle pelo celular desativado.';
    } else {
      MP.p1Input = 'phone_qr';
      setExplain('p1:phone_qr', null);
      await connectPhoneController();
    }
    refresh();
  };

  // Alternância discreta entre Online Raid 2P e Offline / LAN
  root.querySelector('#mpl-offline-tab').onclick = async () => {
    sfx('mnav', 1.1);
    if (_multiTab === 'online') {
      disconnectSignaling();
      _multiTab = 'offline';
      MP.mode = 'local';
      MP.active = true;
      MP.statusText = 'Modo Offline / Mesmo PC selecionado.';
      _activeExplainKey = 'mode:local';
      await probeLanServer();
    } else {
      disconnectSignaling();
      _multiTab = 'online';
      MP.mode = 'online';
      MP.viewMode = 'shared';
      MP.active = true;
      MP.statusText = 'Escolha Buscar Companheiro, Criar Sala ou digite um código.';
      _activeExplainKey = 'online:hub';
    }
    refresh();
  };

  // ==================== EVENTOS OFFLINE / LAN / SINGLE ====================
  const bindSelect = (selId, fieldId, getKey, onChange) => {
    const sel = root.querySelector(selId);
    const fld = root.querySelector(fieldId);
    const showExp = () => setExplain(getKey(sel.value), fld);
    sel.addEventListener('change', () => {
      sfx('mnav');
      onChange(sel.value);
      showExp();
      refresh();
    });
    sel.addEventListener('focus', showExp);
    fld.addEventListener('pointerenter', showExp);
  };

  bindSelect('#mpl-mode-sel', '#mpl-f-mode', (v) => 'mode:' + v, (v) => {
    MP.mode = v;
    MP.active = true;
    if (v === 'lan') connectSignaling();
  });
  bindSelect('#mpl-view-sel', '#mpl-f-view', (v) => 'view:' + v, (v) => {
    MP.viewMode = v;
  });
  bindSelect('#mpl-p1-sel', '#mpl-f-p1', (v) => 'p1:' + v, (v) => {
    MP.p1Input = v;
    if (v === 'phone_qr') connectPhoneController();
    else if (MP.p2Input !== 'phone_qr') disconnectPhoneController();
  });
  bindSelect('#mpl-p2-sel', '#mpl-f-p2', (v) => 'p2:' + v, (v) => {
    MP.p2Input = v;
    if (v === 'phone_qr') connectPhoneController();
    else if (MP.p1Input !== 'phone_qr') disconnectPhoneController();
  });
  bindSelect('#mpl-char-sel', '#mpl-f-char', (v) => 'char:' + v, (v) => {
    MP.p2Char = v;
  });

  root.querySelector('#mpl-slot-p1').onclick = () => { sfx('mnav'); phoneQrSlot = 1; refresh(); };
  root.querySelector('#mpl-slot-p2').onclick = () => { sfx('mnav'); phoneQrSlot = 2; refresh(); };

  root.querySelector('#mpl-copy-server').onclick = () => {
    const txt = root.querySelector('#mpl-qr-server-url').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
    MP.statusText = 'Link copiado para a área de transferência!';
    sfx('mok');
    refresh();
  };
  root.querySelector('#mpl-copy-phone').onclick = () => {
    const txt = root.querySelector('#mpl-qr-phone-url').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
    MP.statusText = 'Link do Controle Mobile copiado!';
    sfx('mok');
    refresh();
  };
  const doReconnect = async () => {
    sfx('mnav');
    await probeLanServer();
    connectSignaling();
    refresh();
  };
  root.querySelector('#mpl-ws-connect').onclick = doReconnect;
  root.querySelector('#mpl-ws-connect2').onclick = async () => {
    sfx('mnav');
    await probeLanServer();
    await connectPhoneController();
    refresh();
  };

  root.querySelector('#mpl-hid-p1').onclick = async () => { await pairWebHIDKeyboard(1); refresh(); };
  root.querySelector('#mpl-hid-p2').onclick = async () => { await pairWebHIDKeyboard(2); refresh(); };

  root.querySelector('#mpl-open-rank-solo').onclick = () => {
    sfx('mok');
    openSoloRankModal();
  };
  root.querySelector('#mpl-open-rank-duo').onclick = () => {
    sfx('mok');
    openDuoRankModal();
  };

  root.querySelector('#mpl-close').onclick = () => {
    sfx('mnav', 0.85);
    closeMultiplayerLobby(false);
  };

  root.querySelector('#mpl-start').onclick = () => {
    sfx('mok');
    if (_lobbyKind === 'single') {
      resetMultiplayerSession(true);
      MP.active = false;
      MP.mode = 'single';
      syncGameStateMP();
      closeMultiplayerLobby(true);
      if (_onStartMatch) _onStartMatch();
      return;
    }

    if (_multiTab === 'online') {
      const p = getCurrentProfilePayload();
      MP.active = true;
      MP.mode = 'online';
      MP.viewMode = 'shared';
      if (MP.role === 'host') {
        MP.p1Name = p.name;
        MP.p1Char = p.char;
        if (!MP.peerConnected) {
          MP.p2Name = 'PARCEIRO';
          MP.p2Char = p.char === 'aix' ? 'aiz' : 'aix';
        }
        sendOnlineRaidStart();
      }
      syncGameStateMP();
      closeMultiplayerLobby(true);
      if (_onStartOnlineRaid) {
        _onStartOnlineRaid({
          p1Char: MP.p1Char,
          p2Char: MP.p2Char,
          diff: p.diff === 'any' ? (CFG.df || 'n') : p.diff,
        });
      } else if (_onStartMatch) {
        _onStartMatch();
      }
      return;
    }

    // Modo Offline / LAN
    MP.active = true;
    if (MP.mode === 'single' || MP.mode === 'online') MP.mode = 'local';
    MP.p1Name = getPlayerProfile().name;
    MP.p2Name = 'PARCEIRO';
    syncGameStateMP();
    closeMultiplayerLobby(true);
    if (_onStartMatch) _onStartMatch();
  };

  root._refresh = refresh;
  root._setExplain = setExplain;
  return root;
}

export async function openSinglePlayerLobby() {
  const el = buildDOM();
  _lobbyKind = 'single';
  _multiTab = 'offline';
  _open = true;
  MP.active = false;
  MP.mode = 'single';
  _activeExplainKey = 'p1:' + (MP.p1Input || 'default');
  el.classList.add('open');
  el._setExplain(_activeExplainKey, el.querySelector('#mpl-f-p1'));
  el._refresh();
  const startBtn = el.querySelector('#mpl-start');
  if (startBtn) setTimeout(() => { try { startBtn.focus(); } catch {} }, 20);
  await probeLanServer();
  if (MP.p1Input === 'phone_qr') await connectPhoneController();
  el._refresh();
  if (_statusTimer) clearInterval(_statusTimer);
  _statusTimer = setInterval(() => {
    if (_open && el._refresh) el._refresh();
  }, 900);
}

export async function openMultiplayerLobby() {
  const el = buildDOM();
  _lobbyKind = 'multi';
  _multiTab = 'online';
  _open = true;
  MP.mode = 'online';
  MP.viewMode = 'shared';
  MP.active = true;

  const prof = getPlayerProfile();
  _myChar = CFG.ch === 'aiz' ? 'aiz' : 'aix';
  el.querySelector('#mpl-on-name').value = prof.name;
  el.querySelector('#mpl-on-char').value = _myChar;
  el.querySelector('#mpl-on-diff').value = MP.onlineDiff || 'any';
  if (!MP.onlineRoomOpen) {
    MP.p1Name = prof.name;
    MP.p1Char = _myChar;
    MP.statusText = 'Escolha Buscar Companheiro, Criar Sala ou digite um código.';
  }

  _activeExplainKey = 'online:hub';
  el.classList.add('open');
  el._setExplain(_activeExplainKey, null);
  el._refresh();

  if (_statusTimer) clearInterval(_statusTimer);
  _statusTimer = setInterval(() => {
    if (_open && el._refresh) el._refresh();
  }, 900);
}

export async function openOnlineLobbyWithAutoJoin(roomCode) {
  await openMultiplayerLobby();
  if (!_el || !roomCode) return;
  _el.querySelector('#mpl-join-input').value = roomCode;
  const prof = getPlayerProfile();
  await joinOnlineRaidByCode(roomCode, { name: prof.name, char: _myChar });
  if (_el._refresh) _el._refresh();
}

export function closeMultiplayerLobby(keepState = false) {
  _open = false;
  if (_statusTimer) { clearInterval(_statusTimer); _statusTimer = null; }
  if (_el) _el.classList.remove('open');
  if (!keepState) {
    MP.active = false;
    MP.mode = 'single';
    disconnectSignaling();
    syncGameStateMP();
  }
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch {}
  }
}

export function lobbyKey(e) {
  if (!_open || !_el) return false;
  const active = document.activeElement;
  const tag = active && active.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return true;
  if (e.code === 'Backspace' && tag !== 'SELECT') {
    e.preventDefault();
    sfx('mnav', 0.85);
    closeMultiplayerLobby(false);
    return true;
  }
  if (tag !== 'SELECT' && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    const focusables = Array.from(_el.querySelectorAll('select, button')).filter((n) => {
      const st = getComputedStyle(n);
      return st.display !== 'none' && st.visibility !== 'hidden' && n.offsetParent !== null;
    });
    if (focusables.length) {
      e.preventDefault();
      const idx = focusables.indexOf(active);
      const dir = e.code === 'ArrowDown' ? 1 : -1;
      const next = focusables[(idx + dir + focusables.length) % focusables.length];
      if (next) { next.focus(); sfx('mnav'); }
      return true;
    }
  }
  return false;
}
