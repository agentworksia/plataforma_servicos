/*!
 * <logo-prime> · logo viva da Prime Diárias
 * Um arquivo, sem dependências. Começa suja e fora do lugar, passa por uma
 * limpeza e termina no vetor oficial da marca.
 *
 * Atributos (todos opcionais):
 *   formato    "completo" (padrão, símbolo + nome) | "simbolo"
 *   fundo      "claro" (padrão, para fundo branco) | "azul" (para fundo escuro)
 *   estilo     "volume" (padrão) | "chapado"
 *   espera     segundos até se limpar sozinha (padrão 6). "nunca" = só com interação
 *   interacao  "sim" (padrão) | "nao"
 *   repetir    segundos limpa antes de sujar de novo (padrão 5; 0 = fica limpa)
 *   escala     tamanho da logo dentro da caixa (padrão 1)
 *
 * Métodos: el.limpar(), el.sujar()     Eventos: "logo-suja", "logo-limpando", "logo-limpa"
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.customElements || customElements.get('logo-prime')) return;

  // ---------------------------------------------------------------- a marca
  // Coordenadas medidas no arquivo oficial (M-volume / M-chapado, 2400 px).
  var LETRAS = ["M748.1 361.5Q764.1 361.5 777 369.6Q790 377.7 797.5 392.8Q805 407.8 805 427.7Q805 447.6 797.5 462.8Q790 477.9 777 486.1Q764.1 494.4 748.1 494.4Q734.7 494.4 724.4 488.8Q714.1 483.2 708.3 474.5V554.1H668.7V363.4H708.3V381.7Q714.1 372.6 724.3 367.1Q734.5 361.5 748.1 361.5ZM736.3 396Q724.5 396 716.3 404.6Q708.1 413.1 708.1 427.9Q708.1 442.7 716.3 451.3Q724.5 459.9 736.3 459.9Q748.1 459.9 756.4 451.2Q764.8 442.5 764.8 427.7Q764.8 412.9 756.6 404.5Q748.3 396 736.3 396Z", "M905.9 362V403.9H895.1Q880.2 403.9 872.8 410.2Q865.4 416.6 865.4 432.6V492.5H825.9V363.4H865.4V384.9Q872.4 374.3 882.8 368.1Q893.2 362 905.9 362Z", "M921.2 328.7Q921.2 319.4 927.8 313.3Q934.4 307.1 944.8 307.1Q955 307.1 961.6 313.3Q968.2 319.4 968.2 328.7Q968.2 337.7 961.6 343.8Q955 350 944.8 350Q934.4 350 927.8 343.8Q921.2 337.7 921.2 328.7ZM964.5 363.4V492.5H924.9V363.4Z", "M1210.5 417.1V492.5H1171.1V422.4Q1171.1 409.9 1164.5 403.1Q1157.9 396.2 1146.4 396.2Q1134.8 396.2 1128.2 403.1Q1121.6 409.9 1121.6 422.4V492.5H1082.3V422.4Q1082.3 409.9 1075.7 403.1Q1069.1 396.2 1057.5 396.2Q1045.9 396.2 1039.3 403.1Q1032.7 409.9 1032.7 422.4V492.5H993.2V363.4H1032.7V379.6Q1038.8 371.5 1048.5 366.7Q1058.2 362 1070.5 362Q1085 362 1096.5 368.2Q1107.9 374.5 1114.4 386.1Q1121.1 375.4 1132.7 368.7Q1144.3 362 1157.9 362Q1182 362 1196.2 376.6Q1210.5 391.1 1210.5 417.1Z", "M1359.2 437.4H1269.7Q1270.6 449.5 1277.4 455.8Q1284.3 462.2 1294.2 462.2Q1309 462.2 1314.8 449.7H1356.9Q1353.7 462.4 1345.2 472.6Q1336.8 482.8 1324.1 488.6Q1311.3 494.4 1295.6 494.4Q1276.6 494.4 1261.8 486.3Q1247 478.2 1238.7 463.1Q1230.4 448.1 1230.4 427.9Q1230.4 407.8 1238.6 392.8Q1246.8 377.7 1261.6 369.6Q1276.4 361.5 1295.6 361.5Q1314.4 361.5 1328.9 369.4Q1343.5 377.3 1351.7 391.8Q1359.9 406.4 1359.9 425.9Q1359.9 431.4 1359.2 437.4ZM1319.4 415.4Q1319.4 405.3 1312.5 399.2Q1305.6 393.2 1295.1 393.2Q1285.2 393.2 1278.4 399Q1271.5 404.8 1269.9 415.4Z", "M1486.9 363.6Q1501.8 363.6 1514.5 370.4Q1527.2 377.3 1533.9 388.4V321.3H1555.2V492.5H1533.9V468.7Q1527.7 480 1515.4 487.3Q1503.1 494.6 1486.7 494.6Q1469.8 494.6 1456.1 486.3Q1442.3 477.9 1434.4 462.9Q1426.6 447.8 1426.6 428.6Q1426.6 409.2 1434.4 394.5Q1442.3 379.8 1456.1 371.7Q1469.8 363.6 1486.9 363.6ZM1490.9 381.9Q1479.1 381.9 1469.4 387.4Q1459.6 393 1453.9 403.6Q1448.1 414.3 1448.1 428.6Q1448.1 443.2 1453.9 454Q1459.6 464.7 1469.4 470.4Q1479.1 476.1 1490.9 476.1Q1502.7 476.1 1512.5 470.4Q1522.3 464.7 1528.1 454Q1533.9 443.2 1533.9 428.9Q1533.9 414.5 1528.1 403.9Q1522.3 393.2 1512.5 387.6Q1502.7 381.9 1490.9 381.9Z", "M1587.4 330.8Q1587.4 324.7 1591.5 320.6Q1595.7 316.4 1601.7 316.4Q1607.5 316.4 1611.6 320.6Q1615.6 324.7 1615.6 330.8Q1615.6 336.8 1611.6 340.9Q1607.5 345.1 1601.7 345.1Q1595.7 345.1 1591.5 340.9Q1587.4 336.8 1587.4 330.8ZM1611.9 365.7V492.5H1590.8V365.7Z", "M1700.1 363.6Q1716.7 363.6 1729 370.8Q1741.3 378 1747.3 388.8V365.7H1768.6V492.5H1747.3V468.9Q1741 480 1728.6 487.3Q1716.3 494.6 1699.8 494.6Q1682.9 494.6 1669.3 486.3Q1655.6 477.9 1647.8 462.9Q1639.9 447.8 1639.9 428.6Q1639.9 409.2 1647.8 394.5Q1655.6 379.8 1669.4 371.7Q1683.2 363.6 1700.1 363.6ZM1704.2 381.9Q1692.4 381.9 1682.7 387.4Q1673 393 1667.2 403.6Q1661.4 414.3 1661.4 428.6Q1661.4 443.2 1667.2 454Q1673 464.7 1682.7 470.4Q1692.4 476.1 1704.2 476.1Q1716 476.1 1725.9 470.4Q1735.7 464.7 1741.5 454Q1747.3 443.2 1747.3 428.9Q1747.3 414.5 1741.5 403.9Q1735.7 393.2 1725.9 387.6Q1716 381.9 1704.2 381.9ZM1730.8 329.8 1681.6 356.2V340.5L1730.8 311.5Z", "M1866.2 363.4V385.1H1860.7Q1825.3 385.1 1825.3 423.5V492.5H1804.2V365.7H1825.3V386.3Q1830.8 375.4 1841.1 369.4Q1851.4 363.4 1866.2 363.4Z", "M1887 330.8Q1887 324.7 1891.2 320.6Q1895.4 316.4 1901.4 316.4Q1907.2 316.4 1911.2 320.6Q1915.3 324.7 1915.3 330.8Q1915.3 336.8 1911.2 340.9Q1907.2 345.1 1901.4 345.1Q1895.4 345.1 1891.2 340.9Q1887 336.8 1887 330.8ZM1911.6 365.7V492.5H1890.5V365.7Z", "M1999.7 363.6Q2016.4 363.6 2028.7 370.8Q2040.9 378 2046.9 388.8V365.7H2068.2V492.5H2046.9V468.9Q2040.7 480 2028.3 487.3Q2015.9 494.6 1999.5 494.6Q1982.6 494.6 1969 486.3Q1955.3 477.9 1947.4 462.9Q1939.6 447.8 1939.6 428.6Q1939.6 409.2 1947.4 394.5Q1955.3 379.8 1969.1 371.7Q1982.8 363.6 1999.7 363.6ZM2003.9 381.9Q1992.1 381.9 1982.4 387.4Q1972.7 393 1966.9 403.6Q1961.1 414.3 1961.1 428.6Q1961.1 443.2 1966.9 454Q1972.7 464.7 1982.4 470.4Q1992.1 476.1 2003.9 476.1Q2015.7 476.1 2025.5 470.4Q2035.4 464.7 2041.1 454Q2046.9 443.2 2046.9 428.9Q2046.9 414.5 2041.1 403.9Q2035.4 393.2 2025.5 387.6Q2015.7 381.9 2003.9 381.9Z", "M2096.9 455.2H2118.7Q2119.6 464.7 2127.6 470.7Q2135.6 476.8 2148.5 476.8Q2160.6 476.8 2167.5 471.4Q2174.4 466.1 2174.4 458Q2174.4 449.7 2167 445.6Q2159.6 441.6 2144.1 437.7Q2130 434 2121.1 430.1Q2112.2 426.3 2105.8 418.8Q2099.5 411.3 2099.5 399Q2099.5 389.3 2105.2 381.2Q2111 373.1 2121.7 368.4Q2132.3 363.6 2146 363.6Q2167 363.6 2180 374.3Q2192.9 384.9 2193.9 403.4H2172.8Q2172.1 393.5 2164.8 387.4Q2157.5 381.4 2145.3 381.4Q2133.9 381.4 2127.2 386.3Q2120.5 391.1 2120.5 399Q2120.5 405.3 2124.6 409.3Q2128.6 413.4 2134.7 415.8Q2140.9 418.2 2151.8 421.2Q2165.4 424.9 2174 428.5Q2182.5 432.1 2188.7 439.3Q2194.8 446.5 2195 458Q2195 468.4 2189.2 476.8Q2183.5 485.1 2172.9 489.8Q2162.4 494.6 2148.7 494.6Q2134.2 494.6 2122.6 489.6Q2111 484.6 2104.3 475.7Q2097.6 466.8 2096.9 455.2Z"];
  var HASTE = { x: 190.5, y: 190.5, w: 136, h: 446, r: 30 };
  var CIRC = { x: 386.5, y: 327.4, r: 118.4 };
  var CAIXA = { simbolo: [190.5, 190.5, 314.4, 446], completo: [190.5, 190.5, 2007, 446] };
  var FOLGA = 60; // espaço em volta para a sombra

  function svgMarca(formato, fundo, estilo, limpo) {
    var claro = fundo === 'claro', vol = estilo !== 'chapado', b = CAIXA[formato];
    var tinta = claro ? '#0f2b4c' : '#f4f0e8';
    var hs = claro ? ['#2a5b8f', '#1d446f', '#0f2b4c'] : ['#ffffff', '#f1eee7', '#e5decf'];
    var rad = function (id, a, z) { return '<radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="350" cy="278" r="172"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + z + '"/></radialGradient>'; };
    var haste = '<rect x="' + HASTE.x + '" y="' + HASTE.y + '" width="' + HASTE.w + '" height="' + HASTE.h + '" rx="' + HASTE.r + '"';
    var circ = '<circle cx="' + CIRC.x + '" cy="' + CIRC.y + '" r="' + CIRC.r + '"';
    var nome = formato === 'completo' ? LETRAS.join('') : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="' + (b[0] - FOLGA) + ' ' + (b[1] - FOLGA) + ' ' + (b[2] + 2 * FOLGA) + ' ' + (b[3] + 2 * FOLGA) + '"><defs>' +
      '<linearGradient id="h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + hs[0] + '"/><stop offset=".5" stop-color="' + hs[1] + '"/><stop offset="1" stop-color="' + hs[2] + '"/></linearGradient>' +
      rad('c', '#6ea2dc', '#3b6ea5') + rad('l', '#ff8c48', '#e8590c') +
      '<clipPath id="k">' + haste + '/></clipPath>' +
      (limpo ? '<filter id="s" x="-30%" y="-30%" width="170%" height="170%"><feDropShadow dx="9" dy="15" stdDeviation="11" flood-color="#000" flood-opacity="' + (claro ? .2 : .34) + '"/></filter>' +
        '<linearGradient id="b"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
        '<clipPath id="t">' + haste + '/>' + circ + '/>' + (nome ? '<path d="' + nome + '"/>' : '') + '</clipPath>' : '') +
      '</defs><g' + (limpo && vol ? ' filter="url(#s)"' : '') + '>' +
      haste + ' fill="' + (vol ? 'url(#h)' : tinta) + '"/>' + circ + ' fill="' + (vol ? 'url(#c)' : '#3b6ea5') + '"/></g>' +
      '<g clip-path="url(#k)">' + circ + ' fill="' + (vol ? 'url(#l)' : '#e8590c') + '"/></g>' +
      (nome ? '<path d="' + nome + '" fill="' + tinta + '"/>' : '') +
      (limpo ? '<g clip-path="url(#t)"><rect class="brilho" x="' + (b[0] - 420) + '" y="60" width="240" height="720" fill="url(#b)"/></g>' : '') +
      '</svg>';
  }

  // ---------------------------------------------------------------- utilidades
  var TAU = Math.PI * 2;
  function semente(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function suave(a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  var rede = new Float32Array(4096); (function () { var r = semente(77); for (var i = 0; i < 4096; i++) rede[i] = r(); })();
  function ruido(x, y) {
    var i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    var a = rede[(i & 63) + (j & 63) * 64], b = rede[(i + 1 & 63) + (j & 63) * 64], c = rede[(i & 63) + (j + 1 & 63) * 64], d = rede[(i + 1 & 63) + (j + 1 & 63) * 64];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  var VS = 'attribute vec4 a;attribute vec4 c;uniform vec2 r;uniform float d;varying vec4 v;' +
    'void main(){vec2 p=a.xy/r*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);gl_PointSize=max(1.,a.z*d);' +
    // os grãos somem com suavidade perto da borda da caixa, em vez de serem cortados
    'vec2 e=min(a.xy,r-a.xy);float f=smoothstep(0.,26.,min(e.x,e.y));v=vec4(c.rgb,c.a*f);}';
  var FS = 'precision mediump float;varying vec4 v;uniform float o;void main(){float q=length(gl_PointCoord-.5)*2.;' +
    'float m=v.a*o*(1.-smoothstep(.72,1.,q));gl_FragColor=vec4(v.rgb*m,m);}';

  var CSS = ':host{display:block;position:relative;width:100%;aspect-ratio:5/2;-webkit-tap-highlight-color:transparent}' +
    ':host([formato=simbolo]){aspect-ratio:1/1}:host([hidden]){display:none}' +
    '.v,canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
    '.v{opacity:0;transition:opacity .45s ease}.v svg{position:absolute;display:block;overflow:visible}' +
    ':host([data-estado=limpa]) .v{opacity:1}' +
    '.brilho{opacity:0;transform:skewX(-18deg)}' +
    ':host([data-estado=limpa]) .brilho{animation:b 1.25s .3s cubic-bezier(.45,0,.3,1) both}' +
    '@keyframes b{0%{opacity:1;transform:translateX(0) skewX(-18deg)}100%{opacity:1;transform:translateX(var(--fim)) skewX(-18deg)}}' +
    'button{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;background:none;cursor:pointer;touch-action:manipulation;border-radius:inherit}' +
    'button:focus{outline:none}button:focus-visible{outline:3px solid #e8590c;outline-offset:-6px}' +
    '@media(prefers-reduced-motion:reduce){.v{transition:none}.brilho{animation:none!important}}';

  // ---------------------------------------------------------------- o elemento
  var FIM = 4.5;   // duração da limpeza, em segundos
  class LogoPrime extends HTMLElement {
    static get observedAttributes() { return ['formato', 'fundo', 'estilo', 'interacao', 'escala', 'espera', 'repetir']; }

    connectedCallback() {
      var eu = this;
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.innerHTML = '<style>' + CSS + '</style><div class="v"></div><canvas aria-hidden="true"></canvas><button type="button"></button>';
        this._v = this.shadowRoot.querySelector('.v');
        this._cv = this.shadowRoot.querySelector('canvas');
        this._bt = this.shadowRoot.querySelector('button');
        this._bt.addEventListener('click', function (e) {
          var r = eu.getBoundingClientRect(), teclado = e.detail === 0;
          if (eu._modo === 'suja') eu.limpar(teclado ? null : [e.clientX - r.left, e.clientY - r.top]);
          else if (eu._modo === 'limpa') eu.sujar();
        });
        this._bt.addEventListener('pointermove', function (e) {
          if (e.pointerType === 'touch') return;
          var r = eu.getBoundingClientRect(); eu._pano(e.clientX - r.left, e.clientY - r.top);
        });
        this._bt.addEventListener('pointerleave', function () { eu._px = null; });
      }
      this._calmo = matchMedia('(prefers-reduced-motion: reduce)');
      this._ro = new ResizeObserver(function () { eu._agendar(); }); this._ro.observe(this);
      this._visivel = false;
      this._io = new IntersectionObserver(function (l) { eu._visivel = l[l.length - 1].isIntersecting; eu._acordar(); }, { threshold: .15 });
      this._io.observe(this);
      this._montar();
    }
    disconnectedCallback() {
      this._ro.disconnect(); this._io.disconnect(); cancelAnimationFrame(this._raf); clearTimeout(this._tm); this._raf = 0; this._vez = (this._vez || 0) + 1;
    }
    attributeChangedCallback(n, a, b) { if (this.shadowRoot && this.isConnected && a !== b) { if (n === 'espera' || n === 'repetir') { this._t = 0; this._acordar(); } else this._montar(); } }

    _op(n, p) { return this.getAttribute(n) || p; }
    _agendar() { var eu = this; clearTimeout(this._tm); this._tm = setTimeout(function () { if (eu.clientWidth !== eu._W || eu.clientHeight !== eu._H) eu._montar(true); }, 120); }

    _estado(m) {
      this._modo = m; this._t = 0; this.setAttribute('data-estado', m);
      this._bt.setAttribute('aria-label', m === 'limpa' ? 'Prime Diárias. Bagunçar a logo de novo' : 'Prime Diárias. Limpar a logo');
      this.dispatchEvent(new CustomEvent('logo-' + m, { bubbles: true, composed: true }));
    }

    // redim: só mudou o tamanho da caixa; quem já estava limpa continua limpa
    _montar(redim) {
      var eu = this, ficaLimpa = redim && (this._modo === 'limpa' || this._modo === 'limpando'), W = this.clientWidth, H = this.clientHeight, vez = this._vez = (this._vez || 0) + 1;
      if (!W || !H) return;
      var formato = this._op('formato', 'completo') === 'completo' ? 'completo' : 'simbolo';
      var fundo = this._op('fundo', 'claro') === 'claro' ? 'claro' : 'azul', estilo = this._op('estilo', 'volume');
      var mexe = this._op('interacao', 'sim') !== 'nao', b = CAIXA[formato];
      this._W = W; this._H = H; this._formato = formato; this._fundo = fundo;
      this._bt.hidden = !mexe; this._bt.style.display = mexe ? '' : 'none';
      if (mexe) { this.removeAttribute('role'); this.removeAttribute('aria-label'); } else { this.setAttribute('role', 'img'); this.setAttribute('aria-label', 'Prime Diárias'); }

      var esc = Math.min(W * (formato === 'completo' ? .84 : .62) / b[2], H * (formato === 'completo' ? .46 : .6) / b[3]) * (parseFloat(this._op('escala', '1')) || 1);
      var x0 = (W - b[2] * esc) / 2, y0 = (H - b[3] * esc) / 2;
      this._geo = { esc: esc, x: x0, y: y0, w: b[2] * esc, h: b[3] * esc, bx: b[0], by: b[1] };
      this._v.innerHTML = svgMarca(formato, fundo, estilo, true);
      var s = this._v.firstChild;
      s.style.cssText = 'left:' + (x0 - FOLGA * esc) + 'px;top:' + (y0 - FOLGA * esc) + 'px;width:' + (b[2] + 2 * FOLGA) * esc + 'px;height:' + (b[3] + 2 * FOLGA) * esc + 'px';
      s.style.setProperty('--fim', (b[2] + 760) + 'px');

      if (this._calmo.matches || !this._gl()) { this._cv.style.display = 'none'; this._bt.style.display = 'none'; this._estado('limpa'); return; }
      this._cv.style.display = '';
      // a logo oficial é desenhada fora da tela e cada grão pega dela a sua posição e a sua cor
      var im = new Image();
      im.onload = function () { if (vez !== eu._vez) return;
        eu._semear(im);
        if (!ficaLimpa) eu._estado('suja'); else if (eu._modo !== 'limpa') eu._estado('limpa');
        if (ficaLimpa) eu._t = Math.max(eu._t, .7);
        eu._acordar(); };
      im.onerror = function () { if (vez === eu._vez) { eu._cv.style.display = 'none'; eu._estado('limpa'); } };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarca(formato, fundo, estilo, false).replace('<svg ', '<svg width="' + (b[2] + 2 * FOLGA) * esc + '" height="' + (b[3] + 2 * FOLGA) * esc + '" '));
    }

    _gl() {
      if (this._g && !this._g.isContextLost()) return this._g;
      if (this._semGL) return null;
      var g = this._cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
      if (!g) { this._semGL = true; return null; }
      var eu = this;
      if (!this._perda) {
        this._perda = true;
        this._cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cancelAnimationFrame(eu._raf); eu._raf = 0; eu._estado('limpa'); });
        this._cv.addEventListener('webglcontextrestored', function () { eu._g = null; eu._montar(); });
      }
      var p = g.createProgram();
      [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]].forEach(function (x) { var s = g.createShader(x[0]); g.shaderSource(s, x[1]); g.compileShader(s); g.attachShader(p, s); });
      g.bindAttribLocation(p, 0, 'a'); g.bindAttribLocation(p, 1, 'c'); g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) { this._semGL = true; return null; }
      g.useProgram(p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.clearColor(0, 0, 0, 0);
      this._u = { r: g.getUniformLocation(p, 'r'), d: g.getUniformLocation(p, 'd'), o: g.getUniformLocation(p, 'o') };
      this._bp = g.createBuffer(); this._bc = g.createBuffer();
      return this._g = g;
    }

    // -------------------------------------------------------------- grãos
    _semear(im) {
      var W = this._W, H = this._H, G = this._geo, R = semente(20261), claro = this._fundo === 'claro';
      var lw = Math.ceil((G.w + 2 * FOLGA * G.esc)), lh = Math.ceil((G.h + 2 * FOLGA * G.esc)), Q = 2;
      var of = document.createElement('canvas'); of.width = lw * Q; of.height = lh * Q;
      var c = of.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, lw * Q, lh * Q);
      var px = c.getImageData(0, 0, of.width, of.height).data, area = 0, i, k;
      for (i = 3; i < px.length; i += 4) area += px[i];
      area /= 255 * Q * Q;
      var cel = this._cel = Math.max(this._formato === 'completo' ? (window.devicePixelRatio > 1.4 ? 1.1 : 1.45) : 1.9, Math.sqrt(area / 13000));
      var ox = G.x - FOLGA * G.esc, oy = G.y - FOLGA * G.esc, L = [], x, y, lin = 0;
      for (y = cel / 2; y < lh; y += cel * .87, lin++) for (x = cel * (lin & 1 ? .25 : .75); x < lw; x += cel) {
        var ix = Math.min(of.width - 1, Math.round(x * Q)), iy = Math.min(of.height - 1, Math.round(y * Q)); k = (iy * of.width + ix) * 4;
        if (px[k + 3] > 120) L.push(ox + x, oy + y, px[k] / 255, px[k + 1] / 255, px[k + 2] / 255);
      }
      var fr = [], tr = [];                                              // a lente laranja por último: fica na frente da haste
      for (i = 0; i < L.length; i += 5) { var des = L[i + 2] > L[i + 4] + .25 ? fr : tr; des.push(L[i], L[i + 1], L[i + 2], L[i + 3], L[i + 4]); }
      L = tr.concat(fr);
      var n = this._n = L.length / 5, po = this._po = Math.round(n * .17), N = this._N = n + po;
      var A = function () { return new Float32Array(N); };
      var hx = this._hx = A(), hy = this._hy = A(), sx = this._sx = A(), sy = this._sy = A();   // casa limpa, lugar sujo
      this._x = A(); this._y = A(); this._z = A(); this._vx = A(); this._vy = A();
      var cor = this._cor = new Float32Array(N * 3), suj = this._suj = new Float32Array(N * 3), al = this._al = A(), tam = this._tam = A();
      var lp = this._lp = A(); this._li = new Uint8Array(N);          // limpeza de cada grão; já passou o pano?
      var or = this._or = A(), a1 = this._a1 = A(), a2 = this._a2 = A(); // ordem de pouso, dois acasos
      this._es = A(); this._eg = new Int8Array(N).fill(-1);           // revoada: início e grupo
      this._fx = A(); this._fy = A(); this._fz = A();                 // lugar dentro do bando
      this._bp4 = new Float32Array(N * 4); this._bc4 = new Float32Array(N * 4);

      // as peças fora do lugar: haste torta, círculo escorregado, lente solta, letras tortas
      var ex = G.esc, U = function (vx, vy) { return [G.x + (vx - G.bx) * ex, G.y + (vy - G.by) * ex]; };
      var cH = U(258, 560), cC = U(CIRC.x, CIRC.y), cL = U(300, 327), lin1 = U(0, 492)[1];
      var letras = [736, 866, 945, 1102, 1296, 1491, 1602, 1705, 1837, 1903, 2006, 2148];
      var pose = function (px_, py_, cx, cy, ang, dx, dy, e) { var u = px_ - cx, v = py_ - cy, co = Math.cos(ang), si = Math.sin(ang); return [cx + dx + (u * co - v * si) * e, cy + dy + (u * si + v * co) * e]; };
      var giro = letras.map(function (_, j) { return [(R() - .5) * .5, (R() - .5) * 26 * ex, ((j % 2 ? 1 : -1) * (12 + R() * 34)) * ex]; });
      var gr = claro ? [[.58, .53, .45], [.45, .42, .38], [.68, .62, .52]] : [[.60, .54, .44], [.43, .40, .36], [.71, .64, .52]];
      for (i = 0; i < n; i++) {
        var X = hx[i] = L[i * 5], Y = hy[i] = L[i * 5 + 1], r = cor[i * 3] = L[i * 5 + 2], g = cor[i * 3 + 1] = L[i * 5 + 3], b = cor[i * 3 + 2] = L[i * 5 + 4];
        var vx = (X - G.x) / ex + G.bx, vy = (Y - G.y) / ex + G.by, q;
        if (vx > 600) {
          var m = 0, d = 1e9; for (k = 0; k < 12; k++) { var dd = Math.abs(vx - letras[k]) - [68, 40, 23, 108, 65, 64, 13, 64, 31, 14, 64, 49][k]; if (dd < d) { d = dd; m = k; } }
          q = pose(X, Y, U(letras[m], 0)[0], lin1 - 60 * ex, giro[m][0], giro[m][1], giro[m][2], 1);
          or[i] = .18 + .72 * (vx - 640) / 1560;
        } else if (r > b + .25) { q = pose(X, Y, cL[0], cL[1], .62, -34 * ex, 150 * ex, 1); or[i] = 1; }
        else if (vx > HASTE.x + HASTE.w && Math.hypot(vx - CIRC.x, vy - CIRC.y) < CIRC.r + 3) { q = pose(X, Y, cC[0], cC[1], .5, 30 * ex, 44 * ex, .98); or[i] = .42 + .3 * (Math.atan2(vy - CIRC.y, vx - CIRC.x) / TAU + .5); }
        else { q = pose(X, Y, cH[0], cH[1], -.105, -8 * ex, 10 * ex, 1); or[i] = .42 * (1 - (vy - HASTE.y) / HASTE.h); }
        // bordas roídas e grãos fora do prumo, em manchas
        var ma = ruido(X / G.h * 9 + 3, Y / G.h * 9 + 8), mb = ruido(X / G.h * 26 + 30, Y / G.h * 26 + 11), so = Math.pow(R(), 5), an = R() * TAU;
        var es = (cel * .55 + G.h * .06 * so) * (.3 + 1.3 * ma);
        sx[i] = q[0] + Math.cos(an) * es; sy[i] = q[1] + Math.sin(an) * es;
        var su = suave(.45, .72, ma * .62 + mb * .38) * .85 + .08, cg = gr[mb > .56 ? 1 : R() < .2 ? 2 : 0], v = .86 + R() * .28;
        suj[i * 3] = r + (cg[0] * v - r) * su; suj[i * 3 + 1] = g + (cg[1] * v - g) * su; suj[i * 3 + 2] = b + (cg[2] * v - b) * su;
        al[i] = 1; tam[i] = (.95 + R() * .4) * (mb < .25 ? .5 : 1);
      }
      // poeira: grudada nas peças, no ar em volta e juntada embaixo
      for (; i < N; i++) {
        var t = R(), j = Math.floor(R() * n), cg2 = gr[Math.floor(R() * 3)];
        if (t < .5) { var ang = R() * TAU, di = G.h * .09 * Math.pow(R(), 2); sx[i] = sx[j] + Math.cos(ang) * di; sy[i] = sy[j] + Math.sin(ang) * di; }
        else if (t < .72) { var ha = R() * TAU, hr = Math.sqrt(-Math.log(1 - R() * .97)) * .42; sx[i] = G.x + G.w * .5 + Math.cos(ha) * hr * (G.w + G.h * .35); sy[i] = G.y + G.h * .5 + Math.sin(ha) * hr * G.h * 1.15; }
        else { var u2 = (R() + R() + R()) / 1.5 - 1; sx[i] = G.x + G.w * .5 + u2 * (G.w * .62 + G.h * .12); sy[i] = G.y + G.h * (1.085 + .02 * (R() - .5) - .07 * Math.pow(R(), 1.6) * (1 - u2 * u2)); }
        hx[i] = sx[i]; hy[i] = sy[i];
        cor.set(cg2, i * 3); suj.set(cg2, i * 3); al[i] = .4 + R() * .5; tam[i] = .55 + Math.pow(R(), 4) * 1.5; or[i] = R();
      }
      for (i = 0; i < N; i++) {
        this._x[i] = sx[i]; this._y[i] = sy[i]; a1[i] = R(); a2[i] = R();
        var rr = Math.pow(R(), .55), w = R() * TAU, zz = R() * 2 - 1, f = Math.sqrt(1 - zz * zz) * rr, lx = i < n ? (hx[i] - W / 2) / (G.w / 2) : zz;
        this._fx[i] = .55 * f * Math.cos(w) + .5 * lx; this._fy[i] = f * Math.sin(w); this._fz[i] = zz * rr;
      }
      this._gps = []; for (k = 0; k < 4; k++) this._gps.push({ t: -1, em: .25 + k * 1.05 });
      this._R = R; this._nl = 0; this._rel = 0; this._px = null; this._op1 = 1;
      var dpr = this._dpr = Math.min(2, window.devicePixelRatio || 1);
      this._cv.width = Math.round(W * dpr); this._cv.height = Math.round(H * dpr);
    }

    // uma revoada: um pedaço da logo se solta, dá uma volta e pousa de novo
    _soltar(k, agora) {
      var G = this._geo, R = this._R, n = this._n, j = 0, tent = 0;
      do j = Math.floor(R() * n); while ((this._li[j] || this._eg[j] >= 0) && ++tent < 12);
      var cx = this._sx[j], cy = this._sy[j], rai = G.h * (.2 + .12 * R()) * (this._formato === 'completo' ? 1.15 : 1);
      var dx = cx - this._W / 2, dy = cy - this._H / 2, a = Math.atan2(dy, dx * (this._formato === 'completo' ? .25 : 1)) + (R() - .5) * 1.1;
      if (Math.sin(a) > .55) a = -a;                                   // de preferência para cima ou para os lados
      var g = this._gps[k], dur = 3 + R() * 1.2;
      g.t = agora; g.dur = dur; g.cx = cx; g.cy = cy; g.dx = Math.cos(a); g.dy = Math.sin(a); g.l = R() < .5 ? -1 : 1;
      
      // a volta cabe na caixa: o alcance vai até perto da borda, nunca além
      var cabe = Math.min(g.dx > 0 ? (this._W - cx) / g.dx : -cx / g.dx, g.dy > 0 ? (this._H - cy) / g.dy : -cy / g.dy) - rai * .62 - 14;
      g.A = Math.max(this._H * .09, Math.min(Math.min(this._W, this._H) * (.24 + .12 * R()), cabe)); g.B = g.A * (.38 + .22 * R()); g.em = agora + dur + 1 + R() * .7;
      for (var i = 0; i < this._N; i++) {
        if (this._eg[i] >= 0 || this._li[i]) continue;
        var u = this._sx[i] - cx, v = this._sy[i] - cy, d = Math.hypot(u, v) / rai, bo = .72 + .55 * ruido(this._sx[i] / G.h * 11, this._sy[i] / G.h * 11 + k);
        if (d < bo && this._a1[i] < 1.02 - d * .45) { this._eg[i] = k; this._es[i] = agora + .42 * (1 - (u * g.dx + v * g.dy) / rai) + this._a2[i] * .3; }
      }
    }

    // o pano: passar o cursor limpa o que ele toca
    _pano(x, y) {
      var ax = this._px, ay = this._py; this._px = x; this._py = y;
      if (this._modo !== 'suja' || ax == null) return;
      var raio = Math.max(16, this._geo.h * .1), ux = x - ax, uy = y - ay, c2 = ux * ux + uy * uy || 1, li = this._li, n = this._n, vel = Math.min(26, Math.sqrt(c2)) / Math.sqrt(c2) * 11;
      for (var i = 0; i < this._N; i++) {
        if (li[i]) continue;
        var px = this._x[i] - ax, py = this._y[i] - ay, t = (px * ux + py * uy) / c2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        px -= ux * t; py -= uy * t;
        if (px * px + py * py < raio * raio * (.55 + .6 * this._a1[i])) {
          li[i] = 1; this._eg[i] = -1; this._vx[i] += ux * vel * (.5 + this._a2[i]); this._vy[i] += uy * vel * (.5 + this._a2[i]);
          if (i < n) this._nl++;
        }
      }
      if (this._nl > n * .5) this.limpar([x, y]);
    }

    limpar(de) {
      if (this._modo !== 'suja') return;
      var G = this._geo, i, m = 0; this._de = de = Array.isArray(de) ? de : [G.x + G.w * .5, G.y + G.h * .5];
      this._sai = this._sai && this._sai.length === this._N ? this._sai : new Float32Array(this._N);
      for (i = 0; i < this._N; i++) { this._sai[i] = Math.hypot(this._x[i] - de[0], this._y[i] - de[1]); if (this._sai[i] > m) m = this._sai[i]; }
      for (i = 0; i < this._N; i++) { this._sai[i] = this._sai[i] / m * .6 + this._a1[i] * .16; this._eg[i] = -1; }
      this._estado('limpando'); this._acordar();
    }
    sujar() {
      if (this._modo !== 'limpa' || this._cv.style.display === 'none' || !this._n) return;
      this._li.fill(0); this._nl = 0; this._eg.fill(-1);
      for (var i = 0; i < this._N; i++) {
        if (i < this._n) { this._x[i] = this._hx[i]; this._y[i] = this._hy[i]; this._lp[i] = 1; }
        else { this._x[i] = this._sx[i] + (this._a1[i] - .5) * this._geo.h * .5; this._y[i] = this._sy[i] - this._geo.h * .4 * this._a2[i]; this._lp[i] = 1; }
        this._vx[i] = (this._a1[i] - .5) * 60; this._vy[i] = (this._a2[i] - .6) * 60; this._z[i] = 0;
      }
      this._gps.forEach(function (g, k) { g.em = 1.2 + k * .95; }); this._rel = 0; this._cai = 1;
      this._estado('suja'); this._acordar();
    }

    // -------------------------------------------------------------- tempo
    _acordar() {
      if (this._raf || !this._visivel || !this._modo || !this._n) return;
      if (this._modo === 'limpa' && this._parado && !(parseFloat(this._op('repetir', '5')) > 0)) return;
      var eu = this; this._ant = 0;
      this._raf = requestAnimationFrame(function f(t) {
        eu._raf = 0;
        if (!eu._visivel || !eu.isConnected) return;
        var dt = eu._ant ? Math.min(.034, (t - eu._ant) / 1000) : .016; eu._ant = t;
        if (eu._passo(dt)) eu._raf = requestAnimationFrame(f);
      });
    }

    _passo(dt) {
      var modo = this._modo; this._t += dt; this._rel += dt; this._parado = false;
      if (modo === 'limpa') {
        if (this._t < .7) { this._mover(dt); this._pintar(1 - suave(.25, .65, this._t)); return true; }
        if (this._t - dt < .7) { this._g.clear(this._g.COLOR_BUFFER_BIT); }
        var rep = parseFloat(this._op('repetir', '5'));
        if (rep > 0) { if (this._t > rep) this.sujar(); return true; }
        this._parado = true; return false;
      }
      if (modo === 'suja') {
        var esp = this._op('espera', '6'), s = parseFloat(esp);
        // enquanto alguém passa o pano, a limpeza automática espera
        if (s >= 0 && this._t > s + (this._nl > 0 ? 3 : 0)) this.limpar();
        for (var k = 0; k < 4; k++) if (this._rel > this._gps[k].em) this._soltar(k, this._rel);
      } else if (this._t >= FIM) this._estado('limpa');
      this._mover(dt); this._pintar(1); return true;
    }

    _mover(dt) {
      var N = this._N, n = this._n, W = this._W, H = this._H, G = this._geo, T = this._rel, t = this._t, modo = this._modo, cel = this._cel;
      var x = this._x, y = this._y, z = this._z, vx = this._vx, vy = this._vy, lp = this._lp, li = this._li, eg = this._eg, es = this._es, a1 = this._a1, a2 = this._a2;
      var P = this._bp4, C = this._bc4, cor = this._cor, suj = this._suj, largo = this._formato === 'completo';
      var bR = Math.min(W * (largo ? .3 : .34), H * (largo ? .9 : .36)), bH = Math.min(H * .3, bR * .62);
      var bx = W / 2 + Math.sin(t * 2.1) * W * .1, by = H / 2 - Math.sin(t * 3.1) * H * .055, gir = t * 2.3;
      if (this._cai) { this._cai -= dt * .7; if (this._cai < 0) this._cai = 0; }
      var mole = modo === 'suja' && this._cai ? 1 - this._cai : 1;
      for (var i = 0; i < N; i++) {
        var tx, ty, tz = 0, k = 60, am = 13, limpa = 0, a = this._al[i], tm = this._tam[i], grao = i < n;
        if (modo === 'suja') {
          if (li[i]) {
            if (grao) { tx = this._hx[i]; ty = this._hy[i]; k = 95; am = 15; limpa = 1; }
            else { tx = x[i]; ty = y[i] + 8; k = 1; am = 2.2; limpa = 1; }
          } else {
            tx = this._sx[i] + Math.sin(T * (.7 + a1[i]) + a2[i] * 40) * cel * .55; ty = this._sy[i] + Math.cos(T * (.6 + a2[i]) + a1[i] * 40) * cel * .55;
            k = 20 + 40 * mole; am = 9 + 4 * mole;
            var g = eg[i];
            if (g >= 0) {
              var q = this._gps[g], u = (T - es[i]) / q.dur;
              if (u >= 1) eg[i] = -1;
              else if (u > 0) {
                u = u * u * (3 - 2 * u) * .6 + u * .4;
                var bo = Math.sin(u * Math.PI), av = q.A * bo * (.82 + .36 * a1[i]), la = q.B * Math.sin(u * TAU) * q.l, ro = q.l * u * TAU, co = Math.cos(ro), si = Math.sin(ro), e = 1 - .42 * bo;
                var ox = (this._sx[i] - q.cx) * e, oy = (this._sy[i] - q.cy) * e, on = Math.sin(ox * .05 + T * 4) * 7 * bo;
                tx = q.cx + q.dx * av - q.dy * la + ox * co - oy * si + Math.sin(T * 5 + a1[i] * 30) * 4 * bo;
                ty = q.cy + q.dy * av + q.dx * la + ox * si + oy * co + on + Math.cos(T * 4.4 + a2[i] * 30) * 4 * bo;
                tz = bo * (.35 + .5 * a2[i]); k = 85; am = 15;
              }
            }
          }
        } else {
          var pouso = 1.75 + this._or[i] * 1.55 + a2[i] * .22;
          limpa = suave(.35, 1.5, t - this._sai[i]);
          if (!grao) {                                                  // a poeira é varrida para fora
            var d = t - this._sai[i];
            if (d > 0 && d < .5) { vx[i] += ((x[i] - W / 2) * 3.2 + (a1[i] - .5) * 260) * dt; vy[i] += ((y[i] - H / 2) * 2.4 - 150 * a2[i]) * dt; }
            tx = x[i]; ty = y[i]; k = 0; am = 1.1; limpa = suave(.1, 1.15, d);
          } else if (t < this._sai[i]) { tx = x[i]; ty = y[i]; k = 0; am = 8; }
          else if (t < pouso) {                                         // todos num bando só, que se dobra e gira
            var fx = this._fx[i], fy = this._fy[i], fz = this._fz[i], an = gir + (fx * fx + fz * fz) * 1.5, ca = Math.cos(an), sa = Math.sin(an);
            var px = fx * ca - fz * sa, pz = fx * sa + fz * ca, py = fy * .62 + .42 * Math.sin(px * 2.6 + t * 2.7) + .12 * Math.sin(pz * 5 - t * 4);
            tx = bx + px * bR; ty = by + py * bH; tz = .25 + pz * .6; k = 24 + 14 * a1[i]; am = 6.5;
          } else {                                                      // e cada um pousa em casa
            var s = t - pouso, f = s > 1 ? 1 : s; tx = this._hx[i]; ty = this._hy[i]; k = 45 + 190 * f; am = 2 * Math.sqrt(k) * (.82 + .18 * f);
          }
        }
        if (modo === 'limpa') { x[i] += (this._hx[i] - x[i]) * .3; y[i] += (this._hy[i] - y[i]) * .3; z[i] *= .8; limpa = 1; if (grao) { tx = 0; } }
        else {
          var fr = 1 / (1 + am * dt);
          vx[i] = (vx[i] + (tx - x[i]) * k * dt) * fr; vy[i] = (vy[i] + (ty - y[i]) * k * dt) * fr;
          x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += (tz - z[i]) * Math.min(1, dt * 7);
        }
        var l = lp[i] += (limpa - lp[i]) * Math.min(1, dt * (limpa > lp[i] ? 7 : 2.2)), i3 = i * 3, i4 = i * 4;
        if (!grao) { a *= 1 - l; }
        P[i4] = x[i]; P[i4 + 1] = y[i];
        P[i4 + 2] = cel * (grao ? (tm * 1.25 + (1.72 - tm * 1.25) * l) : tm * 1.35) * (1 + z[i] * .45);
        var lu = 1 - Math.max(0, -z[i]) * .45;
        C[i4] = (suj[i3] + (cor[i3] - suj[i3]) * l) * lu; C[i4 + 1] = (suj[i3 + 1] + (cor[i3 + 1] - suj[i3 + 1]) * l) * lu; C[i4 + 2] = (suj[i3 + 2] + (cor[i3 + 2] - suj[i3 + 2]) * l) * lu; C[i4 + 3] = a;
      }
    }

    _pintar(op) {
      var g = this._g; if (!g || g.isContextLost()) return;
      g.viewport(0, 0, this._cv.width, this._cv.height); g.clear(g.COLOR_BUFFER_BIT);
      g.uniform2f(this._u.r, this._W, this._H); g.uniform1f(this._u.d, this._dpr); g.uniform1f(this._u.o, op);
      g.bindBuffer(g.ARRAY_BUFFER, this._bp); g.bufferData(g.ARRAY_BUFFER, this._bp4, g.DYNAMIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 4, g.FLOAT, false, 0, 0);
      g.bindBuffer(g.ARRAY_BUFFER, this._bc); g.bufferData(g.ARRAY_BUFFER, this._bc4, g.DYNAMIC_DRAW); g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 4, g.FLOAT, false, 0, 0);
      g.drawArrays(g.POINTS, 0, this._N);
    }
  }
  customElements.define('logo-prime', LogoPrime);
})();
