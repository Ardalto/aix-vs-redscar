/**
 * MultiplayerLobbyUI — Configuração unificada Single Player (com opção Telefone como Controle)
 * e Multiplayer 2P (menus suspensos para cada opção, QR Codes condicionais separados por linha
 * horizontal e janela explicativa dinâmica na lateral direita da tela).
 */

import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { drawQRCode } from '../net/QRCodeGen.js';
import {
  MP, syncGameStateMP, probeLanServer, getControllerQRUrl, getGuestJoinUrl,
  connectSignaling, disconnectSignaling, pairWebHIDKeyboard,
  createWebRTCOffer, acceptWebRTCAnswer, joinWebRTCOffer, resetMultiplayerSession,
} from '../net/MultiplayerManager.js';

let _el = null;
let _open = false;
let _lobbyKind = 'multi'; // 'single' | 'multi'
let _onStartMatch = null;
let _statusTimer = null;
let _activeExplainKey = 'mode:local';

export function setMultiplayerLobbyHooks({ onStartMatch } = {}) {
  if (typeof onStartMatch === 'function') _onStartMatch = onStartMatch;
}

export function isMultiplayerLobbyOpen() {
  return _open;
}

const EXPLANATIONS = {
  'mode:local': {
    cat: 'MODO DE CONEXÃO',
    title: 'Mesmo PC (Local)',
    desc: 'Duas pessoas jogam juntas diretamente no mesmo computador, sem precisar de internet nem de outro aparelho.',
    bullets: [
      'Permite escolher Tela Dividida (Horizontal/Vertical) ou Mesma Tela Co-op.',
      'Funciona com 2 teclados USB/PS2, WebHID, 2 Gamepads ou Celular como controle.',
      'Não exibe QR Code de servidor (pois não precisa conectar um segundo PC).',
    ],
  },
  'mode:lan': {
    cat: 'MODO DE CONEXÃO',
    title: 'Rede Offline — LAN (Cabo / Wi-Fi / Hotspot)',
    desc: 'Conecta dois computadores ou celular + PC na mesma rede local (cabo de rede, roteador Wi-Fi ou Hotspot do celular) sem gastar internet.',
    bullets: [
      'Exibe o QR Code de Conexão ao Servidor LAN para o 2º jogador entrar direto.',
      'Execute INICIAR_SERVIDOR_LAN.bat na pasta do jogo para liberar o IP local automático.',
      'Latência ultrabaixa (~2–5 ms) ideal para lutas rápidas contra o RedScar.',
    ],
  },
  'mode:online': {
    cat: 'MODO DE CONEXÃO',
    title: 'Online (Servidor / WebRTC P2P)',
    desc: 'Permite jogar cooperativamente à distância pela internet usando WebRTC P2P ou servidor WebSocket.',
    bullets: [
      'Exibe o QR Code / Link de Conexão ao Servidor Online para convidar o 2º jogador.',
      'Inclui também pareamento direto P2P (Criar Código Host / Aceitar Resposta) sem servidor pago.',
      'Sincroniza comandos e estado da batalha em tempo real.',
    ],
  },
  'view:split_h': {
    cat: 'DIVISÃO DE TELA',
    title: 'Tela Dividida Horizontal (Cima / Baixo)',
    desc: 'Divide a tela ao meio na horizontal: a metade superior acompanha o Jogador 1 (AIX) e a metade inferior acompanha o Jogador 2 (AIZ).',
    bullets: [
      'Cada jogador possui sua própria câmera 3D independente.',
      'Ideal para monitores widescreen (16:9) dando visão ampla das duas ruas 3D.',
    ],
  },
  'view:split_v': {
    cat: 'DIVISÃO DE TELA',
    title: 'Tela Dividida Vertical (Esquerda / Direita)',
    desc: 'Divide a tela lado a lado: esquerda dedicada ao Jogador 1 e direita dedicada ao Jogador 2.',
    bullets: [
      'Duas câmeras 3D independentes com divisória neon vertical no centro.',
      'Ótimo para telas grandes ou ultrawide.',
    ],
  },
  'view:shared': {
    cat: 'DIVISÃO DE TELA',
    title: 'Mesma Tela (Co-op Arcade)',
    desc: 'Ambos os jogadores compartilham a mesma câmera 3D em tela cheia, no estilo arcade cooperativo clássico.',
    bullets: [
      'A câmera enquadra automaticamente o ponto médio entre P1, P2 e o chefe.',
      'Máximo aproveitamento da tela sem divisões.',
    ],
  },
  'p1:default': {
    cat: 'CONTROLE DO JOGADOR 1',
    title: 'Teclado / Gamepad / Touch (Padrão)',
    desc: 'Usa suas configurações normais de teclado, controle USB/Bluetooth ou toque na tela definidas em Opções.',
    bullets: [
      'No Single Player, basta clicar em Iniciar (ou apertar Enter) e jogar na hora.',
      'No Multiplayer em Mesmo PC, usa a zona esquerda (WASD + F/G/H/R) ou Gamepad #1.',
    ],
  },
  'p1:webhid': {
    cat: 'CONTROLE DO JOGADOR 1',
    title: 'Teclado USB #1 (WebHID)',
    desc: 'Vincula um teclado físico USB específico exclusivamente ao Jogador 1 usando a API WebHID (Chrome/Edge).',
    bullets: [
      'Permite plugar 2 teclados USB iguais no mesmo PC e usá-los de forma independente.',
      'Clique em "Parear Teclado USB P1" para selecionar o primeiro teclado.',
    ],
  },
  'p1:phone_qr': {
    cat: 'CONTROLE PELO TELEFONE (P1)',
    title: 'Usar Telefone como Controle Sem Fio (P1)',
    desc: 'Transforma seu celular em um controle gamer sem fio dedicado ao Jogador 1 direto no navegador, sem instalar nenhum aplicativo!',
    bullets: [
      'Exibe o QR Code exclusivo do Controle Mobile (controller.html) para o Slot P1.',
      'Possui analógico multi-touch, botões Pular/Atirar/Dash/Rua/Pausa, barra de HP e vibração.',
      'Basta estar no mesmo Wi-Fi ou Hotspot com INICIAR_SERVIDOR_LAN.bat aberto.',
    ],
  },
  'p2:kb_split': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: '2 Teclados USB/PS2 (Zonas Isoladas)',
    desc: 'Separa as teclas em duas zonas sem conflito, permitindo jogar com 2 teclados USB/PS2 plugados ao mesmo tempo (ou dividindo o mesmo teclado) em qualquer navegador.',
    bullets: [
      'P1: W A S D (Mover) • F / Espaço (Pulo) • G (Tiro) • H (Dash) • R (Rua).',
      'P2: Setas (Mover) • Num 0/1 ou K (Pulo) • Num 2 ou L (Tiro) • Num 3 ou ; (Dash) • Num Enter ou I (Rua).',
    ],
  },
  'p2:webhid': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: 'Teclado USB #2 (WebHID)',
    desc: 'Reconhece um segundo teclado físico USB separadamente do primeiro via WebHID (Chrome/Edge), mesmo que ambos usem as mesmas teclas!',
    bullets: [
      'Clique em "Parear Teclado USB P2" e escolha o segundo teclado na lista do navegador.',
      'Se o navegador não suportar WebHID, mantém Zonas Isoladas como reserva automática.',
    ],
  },
  'p2:gamepad': {
    cat: 'CONTROLE DO JOGADOR 2',
    title: '2º Controle (Gamepad USB / Bluetooth)',
    desc: 'Conecta um controle Xbox, PlayStation, Nintendo ou genérico 2.4GHz diretamente para o Jogador 2.',
    bullets: [
      'Com 2 controles plugados: Controle #1 = P1 e Controle #2 = P2.',
      'Com 1 controle plugado: P1 joga no teclado e o Controle #1 assume automaticamente o P2.',
    ],
  },
  'p2:phone_qr': {
    cat: 'CONTROLE PELO TELEFONE (P2)',
    title: 'Telefone como Controle Sem Fio (P2)',
    desc: 'Permite que o Jogador 2 use o próprio celular como controle sem fio via navegador (Android ou iPhone) apenas escaneando o QR Code!',
    bullets: [
      'Exibe o QR Code exclusivo do Controle Mobile (controller.html) para o Slot P2.',
      'Recebe telemetria ao vivo (HP, Rua 3D, personagem) e vibração ao levar dano.',
      'Quando usado junto com LAN/Online, mostra os dois QR Codes separados por linha horizontal.',
    ],
  },
  'char:aiz': {
    cat: 'PERSONAGEM DO JOGADOR 2',
    title: 'AIZ — Operadora Azul',
    desc: 'O Jogador 2 entra na batalha controlando AIZ, com sprites, retratos, barra de vida azul e animações oficiais próprias.',
    bullets: [
      'Excelente contraste visual quando o Jogador 1 escolhe AIX (Rosa).',
      'Conta com reviver cooperativo em 5 segundos se o parceiro continuar vivo.',
    ],
  },
  'char:aix': {
    cat: 'PERSONAGEM DO JOGADOR 2',
    title: 'AIX — Operadora Rosa',
    desc: 'O Jogador 2 entra na batalha controlando AIX, mantendo sua identidade visual rosa e buster clássico.',
    bullets: [
      'Combina perfeitamente quando o Jogador 1 escolhe AIZ.',
      'Mantém marcador flutuante P2 em ciano acima da cabeça para fácil identificação.',
    ],
  },
};

function injectStyles() {
  if (document.getElementById('mp-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'mp-lobby-style';
  st.textContent = `
    #mp-lobby{position:fixed;inset:0;z-index:120;background:rgba(3,9,22,.90);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:"Segoe UI",system-ui,sans-serif;color:#e8f6ff}
    #mp-lobby.open{display:flex}
    .mpl-shell{width:min(1080px,97vw);max-height:92vh;display:grid;grid-template-columns:1.15fr 0.95fr;gap:14px;align-items:stretch}
    @media(max-width:860px){.mpl-shell{grid-template-columns:1fr;overflow-y:auto}}
    .mpl-card,.mpl-side{background:linear-gradient(160deg,rgba(7,24,48,.98),rgba(4,12,28,.99));border:2px solid #38bdf8;border-radius:16px;box-shadow:0 0 32px rgba(56,189,248,.32);padding:18px 20px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;max-height:90vh}
    .mpl-side{border-color:#7fe4ff;background:linear-gradient(165deg,rgba(8,28,56,.97),rgba(4,13,30,.99))}
    .mpl-head{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(125,211,252,.25);padding-bottom:10px;gap:10px}
    .mpl-head h2{margin:0;font-size:20px;letter-spacing:.7px;color:#9fe6ff;text-transform:uppercase}
    .mpl-close{padding:7px 14px;border-radius:9px;border:1.5px solid #fb7185;background:rgba(68,14,28,.85);color:#ffe4e6;font-weight:700;font-size:13px;cursor:pointer}
    .mpl-close:hover,.mpl-close:focus{outline:2px solid #fde047;background:#881337}
    .mpl-field{background:rgba(8,22,44,.78);border:1.5px solid rgba(125,211,252,.24);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;transition:border-color .15s,box-shadow .15s}
    .mpl-field:hover,.mpl-field.active{border-color:#fde047;box-shadow:0 0 14px rgba(253,224,71,.22)}
    .mpl-field label{font-size:12px;font-weight:800;letter-spacing:.7px;color:#7fe4ff;text-transform:uppercase;display:flex;justify-content:space-between;align-items:center}
    .mpl-select{width:100%;padding:10px 12px;border-radius:9px;border:1.5px solid #2b6a96;background:#051326;color:#ffffff;font-size:14px;font-weight:700;cursor:pointer;outline:none}
    .mpl-select:focus{border-color:#fde047;box-shadow:0 0 12px rgba(253,224,71,.4);background:#092140}
    .mpl-select option{background:#06162c;color:#e8f6ff}
    .mpl-row{display:flex;flex-wrap:wrap;gap:8px}
    .mpl-btn{padding:8px 12px;border-radius:8px;border:1.5px solid #38bdf8;background:rgba(14,48,88,.9);color:#fff;font-weight:700;font-size:12px;cursor:pointer}
    .mpl-btn:hover,.mpl-btn:focus{background:#0ea5e9;color:#041020;outline:2px solid #fde047}
    .mpl-input{width:100%;padding:8px 10px;border-radius:8px;border:1.5px solid #2b5b88;background:#040d1d;color:#fff;font-size:12px;font-family:Consolas,monospace;user-select:text}
    .mpl-status{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 11px;border-radius:10px;background:rgba(6,20,40,.92);border:1px solid rgba(125,211,252,.3);font-size:12px;font-weight:700}
    .mpl-badge{padding:3px 9px;border-radius:99px;font-size:11px;background:#1e3a5f;color:#9fe6ff}
    .mpl-badge.ok{background:#14532d;color:#86efac}
    .mpl-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding-top:6px;border-top:1px solid rgba(125,211,252,.22);margin-top:auto}
    .mpl-start{padding:12px 24px;border-radius:11px;border:2px solid #86efac;background:linear-gradient(90deg,#16a34a,#22c55e);color:#04130a;font-weight:900;font-size:15px;letter-spacing:.7px;cursor:pointer;box-shadow:0 0 18px rgba(74,222,128,.45)}
    .mpl-start:hover,.mpl-start:focus{filter:brightness(1.1);outline:2px solid #fde047}

    /* Painel explicativo lateral direito */
    .mpl-exp-cat{font-size:11px;font-weight:800;letter-spacing:1px;color:#fde047;text-transform:uppercase}
    .mpl-exp-title{margin:2px 0 4px;font-size:19px;font-weight:900;color:#ffffff}
    .mpl-exp-desc{margin:0;font-size:13px;line-height:1.5;color:#cde8fb}
    .mpl-exp-list{margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.45;color:#a5d3f2}
    .mpl-qr-zone{display:none;flex-direction:column;gap:12px;padding-top:10px;border-top:1px solid rgba(125,211,252,.25)}
    .mpl-qr-zone.show{display:flex}
    .mpl-qr-item{display:flex;flex-direction:column;align-items:center;gap:7px;text-align:center;background:rgba(5,16,34,.82);border:1px solid rgba(125,211,252,.28);border-radius:12px;padding:11px}
    .mpl-qr-item h4{margin:0;font-size:12px;letter-spacing:.7px;color:#58f09c;text-transform:uppercase}
    .mpl-qr-item.phone h4{color:#fde047}
    .mpl-qr-cv{width:162px;height:162px;border-radius:8px;border:3px solid #38bdf8;background:#fff;image-rendering:pixelated}
    .mpl-qr-item.phone .mpl-qr-cv{border-color:#fde047}
    .mpl-qr-sep{width:100%;border:0;height:2px;margin:2px 0;background:linear-gradient(90deg,transparent,#38bdf8,#fde047,#38bdf8,transparent)}
    .mpl-url{font-family:Consolas,monospace;font-size:10.5px;color:#7fe4ff;word-break:break-all;background:rgba(3,10,22,.9);padding:5px 8px;border-radius:6px;width:100%;user-select:text}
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
          <h2 id="mpl-title">MULTIPLAYER 2 JOGADORES</h2>
          <button class="mpl-close" id="mpl-close">VOLTAR</button>
        </div>

        <div class="mpl-field" id="mpl-f-mode">
          <label for="mpl-mode-sel"><span>1. Modo de Conexão</span><span>▼</span></label>
          <select class="mpl-select" id="mpl-mode-sel">
            <option value="local">Mesmo PC (Local)</option>
            <option value="lan">Rede Offline — LAN (Cabo / Wi-Fi / Hotspot)</option>
            <option value="online">Online (Servidor / WebRTC P2P)</option>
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

        <div class="mpl-field" id="mpl-f-p2p" style="display:none">
          <label><span>Pareamento Direto Online (WebRTC P2P — Opcional)</span></label>
          <div class="mpl-row">
            <button class="mpl-btn" id="mpl-rtc-host">Criar Código Host</button>
            <button class="mpl-btn" id="mpl-rtc-join">Entrar com Código</button>
            <button class="mpl-btn" id="mpl-rtc-accept">Aceitar Resposta</button>
          </div>
          <textarea class="mpl-input" id="mpl-rtc-txt" rows="2" placeholder="Cole aqui o código P2P recebido ou clique em Criar Código Host..."></textarea>
        </div>

        <div class="mpl-status">
          <span id="mpl-status-txt">Pronto</span>
          <div class="mpl-row" style="gap:6px">
            <span class="mpl-badge" id="mpl-room-badge">SALA: RX-0000</span>
            <span class="mpl-badge" id="mpl-peer-badge">LOCAL</span>
          </div>
        </div>

        <div class="mpl-foot">
          <button class="mpl-start" id="mpl-start">▶ INICIAR PARTIDA</button>
        </div>
      </div>

      <!-- Janela explicativa dinâmica na lateral direita + QR Codes condicionais -->
      <aside class="mpl-side" aria-live="polite">
        <div>
          <div class="mpl-exp-cat" id="mpl-exp-cat">EXPLICAÇÃO DA OPÇÃO</div>
          <h3 class="mpl-exp-title" id="mpl-exp-title">Selecione uma opção</h3>
          <p class="mpl-exp-desc" id="mpl-exp-desc"></p>
          <ul class="mpl-exp-list" id="mpl-exp-list"></ul>
        </div>

        <div class="mpl-qr-zone" id="mpl-qr-zone">
          <!-- QR Code 1: Somente ONLINE / LAN (Conexão ao Servidor) — QR Code abaixo dos textos -->
          <div class="mpl-qr-item server" id="mpl-qr-server-box" style="display:none">
            <h4 id="mpl-qr-server-title">QR CODE — CONEXÃO AO SERVIDOR (ONLINE / LAN)</h4>
            <div class="mpl-url" id="mpl-qr-server-url"></div>
            <div class="mpl-row" style="width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-copy-server">Copiar Link Servidor</button>
              <button class="mpl-btn" style="flex:1" id="mpl-ws-connect">Conectar LAN</button>
            </div>
            <canvas class="mpl-qr-cv" id="mpl-qr-server-cv" width="180" height="180"></canvas>
          </div>

          <!-- Linha horizontal exibida SOMENTE quando os 2 QR Codes estão visíveis ao mesmo tempo -->
          <hr class="mpl-qr-sep" id="mpl-qr-sep" style="display:none">

          <!-- QR Code 2: Somente quando Controle pelo Telefone estiver selecionado — QR Code abaixo dos textos -->
          <div class="mpl-qr-item phone" id="mpl-qr-phone-box" style="display:none">
            <h4 id="mpl-qr-phone-title">QR CODE — CONTROLE PELO TELEFONE</h4>
            <div class="mpl-row" id="mpl-phone-slot-row" style="display:none;width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-slot-p1">QR Telefone P1</button>
              <button class="mpl-btn" style="flex:1" id="mpl-slot-p2">QR Telefone P2</button>
            </div>
            <div class="mpl-url" id="mpl-qr-phone-url"></div>
            <div class="mpl-row" style="width:100%">
              <button class="mpl-btn" style="flex:1" id="mpl-copy-phone">Copiar Link Controle</button>
              <button class="mpl-btn" style="flex:1" id="mpl-ws-connect2">Conectar LAN</button>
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
    const data = EXPLANATIONS[key] || EXPLANATIONS['mode:local'];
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
    root.querySelectorAll('.mpl-field').forEach((f) => f.classList.remove('active'));
    if (fieldEl) fieldEl.classList.add('active');
  };

  const refresh = () => {
    syncGameStateMP();
    const isSingle = _lobbyKind === 'single';
    const en = CFG.lang === 'en';

    root.querySelector('#mpl-title').textContent = isSingle
      ? (en ? '1 PLAYER — CONTROL SETUP' : '1 JOGADOR (SINGLE PLAYER)')
      : (en ? '2 PLAYERS — MULTIPLAYER LOBBY' : '2 JOGADORES (MULTIPLAYER)');
    root.querySelector('#mpl-start').textContent = isSingle
      ? (en ? '▶ START 1 PLAYER' : '▶ INICIAR 1 JOGADOR')
      : (en ? '▶ START 2 PLAYERS' : '▶ INICIAR MULTIPLAYER 2P');
    root.querySelector('#mpl-p1-lbl').textContent = isSingle
      ? (en ? 'Player 1 Control' : 'Controle do Jogador 1 (Single Player)')
      : (en ? '3. Player 1 Control (P1)' : '3. Controle do Jogador 1 (P1)');

    // Mostra/oculta blocos conforme Single vs Multi
    root.querySelector('#mpl-f-mode').style.display = isSingle ? 'none' : 'flex';
    root.querySelector('#mpl-f-view').style.display = (!isSingle && MP.mode === 'local') ? 'flex' : 'none';
    root.querySelector('#mpl-f-p2').style.display = isSingle ? 'none' : 'flex';
    root.querySelector('#mpl-f-char').style.display = isSingle ? 'none' : 'flex';
    root.querySelector('#mpl-f-p2p').style.display = (!isSingle && MP.mode === 'online') ? 'flex' : 'none';

    // No Single Player, oculta opção WebHID do P1 para manter simples (Padrão vs Telefone)
    const p1Sel = root.querySelector('#mpl-p1-sel');
    const hidOpt = p1Sel.querySelector('option[value="webhid"]');
    if (hidOpt) hidOpt.style.display = isSingle ? 'none' : '';
    if (isSingle && MP.p1Input === 'webhid') MP.p1Input = 'default';

    root.querySelector('#mpl-mode-sel').value = MP.mode === 'single' ? 'local' : MP.mode;
    root.querySelector('#mpl-view-sel').value = MP.viewMode;
    p1Sel.value = MP.p1Input;
    root.querySelector('#mpl-p2-sel').value = MP.p2Input;
    root.querySelector('#mpl-char-sel').value = MP.p2Char;

    root.querySelector('#mpl-hid-p1-row').style.display = (!isSingle && MP.p1Input === 'webhid') ? 'flex' : 'none';
    root.querySelector('#mpl-hid-p2-row').style.display = (!isSingle && MP.p2Input === 'webhid') ? 'flex' : 'none';

    // Regras EXATAS de exibição dos QR Codes:
    // 1) QR Servidor: SOMENTE em ONLINE ou LAN (no Multiplayer)
    const showServerQR = !isSingle && (MP.mode === 'lan' || MP.mode === 'online');
    // 2) QR Telefone: SOMENTE quando Telefone como Controle for selecionado (P1 ou P2)
    const p1Phone = MP.p1Input === 'phone_qr';
    const p2Phone = !isSingle && MP.p2Input === 'phone_qr';
    const showPhoneQR = p1Phone || p2Phone;

    if (p1Phone && !p2Phone) phoneQrSlot = 1;
    else if (!p1Phone && p2Phone) phoneQrSlot = 2;

    const qrZone = root.querySelector('#mpl-qr-zone');
    const srvBox = root.querySelector('#mpl-qr-server-box');
    const phnBox = root.querySelector('#mpl-qr-phone-box');
    const sepEl = root.querySelector('#mpl-qr-sep');
    const slotRow = root.querySelector('#mpl-phone-slot-row');

    qrZone.classList.toggle('show', showServerQR || showPhoneQR);
    srvBox.style.display = showServerQR ? 'flex' : 'none';
    phnBox.style.display = showPhoneQR ? 'flex' : 'none';
    // Linha horizontal separando os dois QR Codes quando AMBAS as opções estão selecionadas!
    sepEl.style.display = (showServerQR && showPhoneQR) ? 'block' : 'none';
    slotRow.style.display = (p1Phone && p2Phone) ? 'flex' : 'none';

    if (showServerQR) {
      const srvUrl = getGuestJoinUrl();
      root.querySelector('#mpl-qr-server-title').textContent = MP.mode === 'online'
        ? 'QR CODE — CONEXÃO AO SERVIDOR (ONLINE)'
        : 'QR CODE — CONEXÃO AO SERVIDOR (LAN OFFLINE)';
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

    root.querySelector('#mpl-room-badge').textContent = 'SALA: ' + MP.roomCode;
    const peerEl = root.querySelector('#mpl-peer-badge');
    if (MP.phoneP1Connected && isSingle) {
      peerEl.textContent = `TELEFONE P1 OK (${MP.pingMs || 3}ms)`;
      peerEl.className = 'mpl-badge ok';
    } else if (MP.peerConnected) {
      peerEl.textContent = MP.peerType === 'phone'
        ? `TELEFONE OK (${MP.pingMs || 3}ms)`
        : `SERVIDOR / P2 OK (${MP.pingMs || 5}ms)`;
      peerEl.className = 'mpl-badge ok';
    } else {
      peerEl.textContent = (showServerQR || showPhoneQR) ? 'AGUARDANDO CONEXÃO' : (isSingle ? 'SOLO PRONTO' : 'LOCAL PRONTO');
      peerEl.className = (showServerQR || showPhoneQR) ? 'mpl-badge' : 'mpl-badge ok';
    }
    root.querySelector('#mpl-status-txt').textContent = MP.statusText || (
      showServerQR || showPhoneQR
        ? 'Escaneie o QR Code ao lado (ou inicie INICIAR_SERVIDOR_LAN.bat para LAN)'
        : 'Tudo pronto! Clique em Iniciar.'
    );
    setExplain(_activeExplainKey, root.querySelector('.mpl-field.active'));
  };

  // Eventos de mudança + foco/hover para abrir a explicação na lateral direita automaticamente!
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
    if (v === 'lan' || v === 'online') connectSignaling();
  });
  bindSelect('#mpl-view-sel', '#mpl-f-view', (v) => 'view:' + v, (v) => {
    MP.viewMode = v;
  });
  bindSelect('#mpl-p1-sel', '#mpl-f-p1', (v) => 'p1:' + v, (v) => {
    MP.p1Input = v;
    if (v === 'phone_qr') connectSignaling();
  });
  bindSelect('#mpl-p2-sel', '#mpl-f-p2', (v) => 'p2:' + v, (v) => {
    MP.p2Input = v;
    if (v === 'phone_qr') connectSignaling();
  });
  bindSelect('#mpl-char-sel', '#mpl-f-char', (v) => 'char:' + v, (v) => {
    MP.p2Char = v;
  });

  root.querySelector('#mpl-slot-p1').onclick = () => { sfx('mnav'); phoneQrSlot = 1; refresh(); };
  root.querySelector('#mpl-slot-p2').onclick = () => { sfx('mnav'); phoneQrSlot = 2; refresh(); };

  root.querySelector('#mpl-copy-server').onclick = () => {
    const txt = root.querySelector('#mpl-qr-server-url').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
    MP.statusText = 'Link do Servidor copiado!';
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
  root.querySelector('#mpl-ws-connect2').onclick = doReconnect;

  root.querySelector('#mpl-hid-p1').onclick = async () => { await pairWebHIDKeyboard(1); refresh(); };
  root.querySelector('#mpl-hid-p2').onclick = async () => { await pairWebHIDKeyboard(2); refresh(); };

  root.querySelector('#mpl-rtc-host').onclick = async () => {
    const code = await createWebRTCOffer();
    if (code) root.querySelector('#mpl-rtc-txt').value = code;
    refresh();
  };
  root.querySelector('#mpl-rtc-join').onclick = async () => {
    const inp = root.querySelector('#mpl-rtc-txt').value;
    MP.role = 'guest';
    const ans = await joinWebRTCOffer(inp);
    if (ans) root.querySelector('#mpl-rtc-txt').value = ans;
    refresh();
  };
  root.querySelector('#mpl-rtc-accept').onclick = async () => {
    await acceptWebRTCAnswer(root.querySelector('#mpl-rtc-txt').value);
    refresh();
  };

  root.querySelector('#mpl-close').onclick = () => {
    sfx('mnav', 0.85);
    closeMultiplayerLobby(false);
  };
  root.querySelector('#mpl-start').onclick = () => {
    sfx('mok');
    if (_lobbyKind === 'single') {
      resetMultiplayerSession(true); // mantém P1 telefone se escolhido!
      MP.active = false;
      MP.mode = 'single';
    } else {
      MP.active = true;
      if (MP.mode === 'single') MP.mode = 'local';
    }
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
  if (MP.lanDetected && MP.p1Input === 'phone_qr') connectSignaling();
  el._refresh();
  if (_statusTimer) clearInterval(_statusTimer);
  _statusTimer = setInterval(() => {
    if (_open && el._refresh) el._refresh();
  }, 900);
}

export async function openMultiplayerLobby() {
  const el = buildDOM();
  _lobbyKind = 'multi';
  _open = true;
  if (MP.mode === 'single') MP.mode = 'local';
  MP.active = true;
  _activeExplainKey = 'mode:' + MP.mode;
  el.classList.add('open');
  el._setExplain(_activeExplainKey, el.querySelector('#mpl-f-mode'));
  el._refresh();
  const modeSel = el.querySelector('#mpl-mode-sel');
  if (modeSel) setTimeout(() => { try { modeSel.focus(); } catch {} }, 20);
  await probeLanServer();
  if (MP.lanDetected && (MP.mode === 'lan' || MP.p1Input === 'phone_qr' || MP.p2Input === 'phone_qr')) {
    connectSignaling();
  }
  el._refresh();
  if (_statusTimer) clearInterval(_statusTimer);
  _statusTimer = setInterval(() => {
    if (_open && el._refresh) el._refresh();
  }, 900);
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
