/* Minhas Contas - app simples de entradas e saidas. Tudo fica salvo no proprio aparelho. */
(function () {
'use strict';

var CHAVE = 'minhas-contas';
var S = null;      // estado
var V = { aba: 'mes', mes: null, fCat: '', fPg: '', planilha: false, anoResumo: null };

/* Copia automatica para a planilha de backup no Google. O endereco e fixo aqui (nao vem do link),
   para ninguem conseguir desviar os dados com um link falso. O link so traz o codigo da pessoa. */
var BACKUP_URL = 'https://script.google.com/macros/s/AKfycbzJPm0sVDOP97Nyd1v3_KvJr2gW017Zjdb0Ss6MZ8jF9nhGS4VxhpDFXKP6ZEb2FEOo/exec';
var CHAVE_BK = 'minhas-contas-backup';
var BK = null;     // {codigo, nome, ligadoEm, ultimoOk, ultimoErro, hashEnviado}

/* ---------- utilidades ---------- */
function $(sel, base) { return (base || document).querySelector(sel); }
function el(tag, attrs, txt) {
  var e = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    if (k === 'cls') e.className = attrs[k];
    else if (k === 'html') e.innerHTML = attrs[k];
    else e.setAttribute(k, attrs[k]);
  }
  if (txt != null) e.textContent = txt;
  return e;
}
function id() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function hoje() {
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function mesDe(dataISO) { return (dataISO || '').slice(0, 7); }
function mesHoje() { return mesDe(hoje()); }
function somaMes(mes, n) {
  var a = +mes.slice(0, 4), m = +mes.slice(5, 7) - 1 + n;
  a += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  return a + '-' + (m + 1 < 10 ? '0' : '') + (m + 1);
}
var MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
var MESC = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
function nomeMes(mes) { var n = MESES[+mes.slice(5, 7) - 1]; return n.charAt(0).toUpperCase() + n.slice(1) + ' de ' + mes.slice(0, 4); }
function diaMes(dataISO) { return dataISO ? dataISO.slice(8, 10) + '/' + dataISO.slice(5, 7) : ''; }
function din(v) {
  var n = Math.round(Math.abs(v) * 100) / 100;
  var s = n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < -0.004 ? '-' : '') + s;
}
function rs(v) { return 'R$ ' + din(v); }
function num(txt) {
  if (typeof txt === 'number') return txt;
  var s = String(txt || '').replace(/[^0-9,.-]/g, '');
  if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function toast(msg) {
  var t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2600);
}

/* ---------- estado ---------- */
function novoEstado() {
  return {
    versao: 1,
    lanc: [],          // {id,tipo,data,mes,valor,cat,pg,obs,grupo,pn,pde}
    lugares: [{ id: 'L1', nome: 'Reserva' }, { id: 'L2', nome: 'Poupança' }],
    movs: [],          // {id,data,lugar,valor,tipo:'guardar'|'tirar',obs}
    config: {
      catEntrada: ['Aposentadoria', 'Salário de cuidadora', 'Renda extra', 'Aluguel recebido', 'Outros'],
      catSaida: ['Mercado', 'Casa', 'Contas da casa', 'Roupas', 'Carro', 'Saúde', 'Farmácia',
                 'Lazer', 'Presentes', 'Aluguel pago', 'Evolução de obra', 'Entrada construtora', 'Outros'],
      pagamentos: [{ nome: 'Pix', cartao: false }, { nome: 'Dinheiro', cartao: false },
                   { nome: 'Débito', cartao: false }, { nome: 'Boleto', cartao: false }],
      letraGrande: false
    },
    ultimoBackup: null
  };
}
function carregar() {
  try {
    var txt = localStorage.getItem(CHAVE);
    S = txt ? JSON.parse(txt) : novoEstado();
  } catch (e) { S = novoEstado(); }
  normalizar();
}
function normalizar() {
  if (!S || typeof S !== 'object') S = novoEstado();
  var base = novoEstado();
  ['lanc', 'lugares', 'movs'].forEach(function (k) { if (!Array.isArray(S[k])) S[k] = base[k]; });
  if (!S.config || typeof S.config !== 'object') S.config = base.config;
  var c = S.config, bc = base.config;
  if (!Array.isArray(c.catEntrada) || !c.catEntrada.length) c.catEntrada = bc.catEntrada.slice();
  if (!Array.isArray(c.catSaida) || !c.catSaida.length) c.catSaida = bc.catSaida.slice();
  if (!Array.isArray(c.pagamentos) || !c.pagamentos.length) c.pagamentos = bc.pagamentos.slice();
  S.versao = 1;
  S.lanc.forEach(function (l) {
    l.valor = num(l.valor);
    if (!l.mes) l.mes = mesDe(l.data) || mesHoje();
  });
  S.movs.forEach(function (m) { m.valor = num(m.valor); });
}
function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(S));
  } catch (e) {
    alert('Não consegui salvar no aparelho. Use "Exportar base" em Mais para não perder os dados.');
  }
  bkAgendar();
}

/* ---------- calculos ---------- */
function doMes(mes) { return S.lanc.filter(function (l) { return l.mes === mes; }); }
function totalMes(mes) {
  var r = { entrou: 0, saiu: 0 };
  doMes(mes).forEach(function (l) { if (l.tipo === 'entrada') r.entrou += l.valor; else r.saiu += l.valor; });
  r.sobrou = r.entrou - r.saiu;
  return r;
}
function guardadoMes(mes) {
  var g = 0;
  S.movs.forEach(function (m) {
    if (mesDe(m.data) === mes) g += (m.tipo === 'tirar' ? -m.valor : m.valor);
  });
  return g;
}
function guardadoAte(mes) {
  var g = 0;
  S.movs.forEach(function (m) {
    if (mesDe(m.data) <= mes) g += (m.tipo === 'tirar' ? -m.valor : m.valor);
  });
  return g;
}
function guardadoPorLugar() {
  var mapa = {};
  S.lugares.forEach(function (l) { mapa[l.id] = 0; });
  S.movs.forEach(function (m) {
    if (!(m.lugar in mapa)) mapa[m.lugar] = 0;
    mapa[m.lugar] += (m.tipo === 'tirar' ? -m.valor : m.valor);
  });
  return mapa;
}
function mesesComDados() {
  var set = {};
  S.lanc.forEach(function (l) { set[l.mes] = 1; });
  S.movs.forEach(function (m) { set[mesDe(m.data)] = 1; });
  set[mesHoje()] = 1; set[V.mes] = 1;
  return Object.keys(set).filter(Boolean).sort();
}
function ordenar(lista) {
  return lista.slice().sort(function (a, b) {
    var da = a.data || '9999-99-99', db = b.data || '9999-99-99';
    if (da !== db) return da < db ? -1 : 1;
    return (a.id || '') < (b.id || '') ? -1 : 1;
  });
}
function pagamentos() {
  return S.config.pagamentos.map(function (p) { return p.nome; });
}
function ehCartao(nome) {
  var p = S.config.pagamentos.filter(function (x) { return x.nome === nome; })[0];
  return !!(p && p.cartao);
}
function cats(tipo) { return tipo === 'entrada' ? S.config.catEntrada : S.config.catSaida; }

/* ---------- navegacao ---------- */
function irAba(aba) {
  V.aba = aba;
  Array.prototype.forEach.call(document.querySelectorAll('.nav button'), function (b) {
    b.classList.toggle('on', b.dataset.aba === aba);
  });
  render();
}
function render() {
  var t = $('#tela');
  t.innerHTML = '';
  if (V.aba === 'mes') telaMes(t);
  else if (V.aba === 'guardado') telaGuardado(t);
  else if (V.aba === 'meses') telaResumo(t);
  else telaMais(t);
  window.scrollTo(0, 0);
  avisoBackup();
}
function avisoBackup() {
  var a = $('#aviso');
  var qtd = S.lanc.length + S.movs.length;
  var ultima = S.ultimoBackup || '';
  if (bkAtivo() && BK.ultimoOk && dataLocal(BK.ultimoOk) > ultima) ultima = dataLocal(BK.ultimoOk);
  var precisa = qtd >= 5 && (!ultima || somaMes(mesDe(ultima), 1) <= mesHoje());
  if (!precisa) { a.hidden = true; return; }
  a.hidden = false; a.innerHTML = '';
  a.appendChild(el('span', null, 'Faz tempo que você não salva uma cópia dos seus dados. '));
  var b = el('button', null, 'Salvar cópia agora');
  b.onclick = exportarBase;
  a.appendChild(b);
}

/* ---------- tela: MES ---------- */
function telaMes(t) {
  var topo = el('div', { cls: 'topo' });
  var ant = el('button', { cls: 'arr', 'aria-label': 'Mês anterior' }, '◀');
  ant.onclick = function () { V.mes = somaMes(V.mes, -1); render(); };
  var pro = el('button', { cls: 'arr', 'aria-label': 'Mês seguinte' }, '▶');
  pro.onclick = function () { V.mes = somaMes(V.mes, 1); render(); };
  topo.appendChild(ant);
  var tit = el('b', null, nomeMes(V.mes));
  tit.onclick = function () { V.mes = mesHoje(); render(); };
  topo.appendChild(tit);
  topo.appendChild(pro);
  t.appendChild(topo);

  var tot = totalMes(V.mes);
  var kp = el('div', { cls: 'kpis' });
  kp.appendChild(el('div', { cls: 'k in', html: '<small>Entrou</small><b>' + rs(tot.entrou) + '</b>' }));
  kp.appendChild(el('div', { cls: 'k out', html: '<small>Saiu</small><b>' + rs(tot.saiu) + '</b>' }));
  kp.appendChild(el('div', { cls: 'k ' + (tot.sobrou < -0.004 ? 'neg' : 'sal'),
    html: '<small>' + (tot.sobrou < -0.004 ? 'Faltou' : 'Sobrou') + '</small><b>' + rs(Math.abs(tot.sobrou)) + '</b>' }));
  t.appendChild(kp);

  var bt = el('div', { cls: 'btns' });
  var b1 = el('button', { cls: 'bt g' }, '+ Entrada');
  b1.onclick = function () { formLanc('entrada'); };
  var b2 = el('button', { cls: 'bt r' }, '+ Saída');
  b2.onclick = function () { formLanc('saida'); };
  bt.appendChild(b1); bt.appendChild(b2);
  t.appendChild(bt);

  if (tot.sobrou > 0.004) {
    var g = el('button', { cls: 'destaque' }, 'Sobrou ' + rs(tot.sobrou) + ' · Guardar essa sobra');
    g.onclick = function () { formMov('guardar', tot.sobrou); };
    t.appendChild(g);
  }

  var card = el('div', { cls: 'card' });
  card.appendChild(filtros());
  var lista = doMes(V.mes).filter(function (l) {
    return (!V.fCat || l.cat === V.fCat) && (!V.fPg || l.pg === V.fPg);
  });
  if (V.fCat || V.fPg) {
    var se = 0, ss = 0;
    lista.forEach(function (l) { if (l.tipo === 'entrada') se += l.valor; else ss += l.valor; });
    var cx = el('div', { cls: 'total', style: 'margin:4px 0 8px;padding:10px' });
    cx.appendChild(el('small', null, (V.fCat || 'Tudo') + (V.fPg ? ' · ' + V.fPg : '') +
      ' · ' + lista.length + (lista.length === 1 ? ' lançamento' : ' lançamentos')));
    cx.appendChild(el('b', null, rs(ss > se ? ss : se)));
    var lim = el('button', { style: 'color:var(--azul);font-weight:700;font-size:.85em' }, '✕ limpar filtro');
    lim.onclick = function () { V.fCat = ''; V.fPg = ''; render(); };
    cx.appendChild(lim);
    card.appendChild(cx);
  }
  if (!lista.length) {
    card.appendChild(el('div', { cls: 'vazio' }, doMes(V.mes).length
      ? 'Nenhum lançamento com esse filtro.'
      : 'Nada lançado neste mês ainda.\nUse os botões verde e vermelho acima.'));
  } else {
    ordenar(lista).forEach(function (l) { card.appendChild(itemLanc(l)); });
  }
  t.appendChild(card);
}
function filtros() {
  var cx = el('div', { cls: 'sels' });
  var usadas = {}, usadosPg = {};
  doMes(V.mes).forEach(function (l) { usadas[l.cat] = 1; if (l.pg) usadosPg[l.pg] = 1; });
  cx.appendChild(umSelect('O que é', Object.keys(usadas).sort(), V.fCat, function (v) { V.fCat = v; render(); }));
  cx.appendChild(umSelect('Como pagou', Object.keys(usadosPg).sort(), V.fPg, function (v) { V.fPg = v; render(); }));
  return cx;
}
function umSelect(rotulo, opcoes, atual, cb) {
  var d = el('div', { cls: 'sel' + (atual ? ' on' : '') });
  d.appendChild(el('small', null, rotulo));
  var s = el('select');
  s.appendChild(el('option', { value: '' }, 'Todos'));
  opcoes.forEach(function (o) {
    var op = el('option', { value: o }, o);
    if (o === atual) op.selected = true;
    s.appendChild(op);
  });
  s.onchange = function () { cb(s.value); };
  d.appendChild(s);
  return d;
}
function itemLanc(l) {
  var b = el('button', { cls: 'it' });
  b.appendChild(el('span', { cls: 'd' }, diaMes(l.data)));
  var n = el('span', { cls: 'n' });
  var topo = el('span', null, l.cat);
  if (l.pde > 1) topo.appendChild(el('span', { cls: 'tag' }, l.pn + ' de ' + l.pde));
  n.appendChild(topo);
  var detalhe = [l.pg, l.obs].filter(Boolean).join(' · ');
  if (detalhe) n.appendChild(el('em', null, detalhe));
  b.appendChild(n);
  b.appendChild(el('span', { cls: 'v ' + (l.tipo === 'entrada' ? 'menos' : 'mais') },
    (l.tipo === 'entrada' ? '+' : '−') + din(l.valor)));
  b.onclick = function () { formLanc(l.tipo, l); };
  return b;
}

/* ---------- modal ---------- */
function abrirModal(titulo, montar) {
  var m = $('#modal'), cx = $('#modal-cx');
  cx.innerHTML = '';
  var topo = el('div', { cls: 'modal-topo' });
  topo.appendChild(el('b', null, titulo));
  var x = el('button', { cls: 'fechar', 'aria-label': 'Fechar' }, '✕');
  x.onclick = fecharModal;
  topo.appendChild(x);
  cx.appendChild(topo);
  montar(cx);
  m.hidden = false;
  cx.scrollTop = 0;
}
function fecharModal() { $('#modal').hidden = true; $('#modal-cx').innerHTML = ''; }
$('#modal').onclick = function (e) { if (e.target.id === 'modal') fecharModal(); };

function grupoChips(opcoes, atual, cls, cb, extra) {
  var cx = el('div', { cls: 'chips' });
  opcoes.forEach(function (o) {
    var c = el('button', { cls: 'chip' + (o === atual ? ' ' + cls : '') }, o);
    c.onclick = function () { cb(o); };
    cx.appendChild(c);
  });
  if (extra) {
    var n = el('button', { cls: 'chip novo' }, '+ nova');
    n.onclick = extra;
    cx.appendChild(n);
  }
  return cx;
}

/* ---------- formulario de lancamento ---------- */
function formLanc(tipo, edit) {
  var entrada = tipo === 'entrada';
  var d = edit ? {
    valor: edit.valor, cat: edit.cat, pg: edit.pg || '', data: edit.data || hoje(),
    obs: edit.obs || '', mes: edit.mes, parc: 1, naFatura: edit.mes !== mesDe(edit.data)
  } : {
    valor: 0, cat: '', pg: entrada ? '' : '', data: hoje(), obs: '',
    mes: V.mes === mesHoje() ? mesHoje() : V.mes, parc: 1, naFatura: true
  };
  var titulo = (edit ? 'Editar ' : 'Nova ') + (entrada ? 'entrada' : 'saída');

  abrirModal(titulo, function (cx) {
    cx.appendChild(el('label', null, edit || d.parc < 2 ? 'Valor' : 'Valor total'));
    var vi = el('input', { cls: 'inp valor ' + (entrada ? 'g' : 'r'), type: 'text',
      inputmode: 'decimal', placeholder: 'R$ 0,00' });
    if (d.valor) vi.value = din(d.valor);
    cx.appendChild(vi);

    cx.appendChild(el('label', null, entrada ? 'De onde veio?' : 'O que é?'));
    var catCx = el('div');
    cx.appendChild(catCx);
    function pintaCat() {
      catCx.innerHTML = '';
      catCx.appendChild(grupoChips(cats(tipo), d.cat, entrada ? 'on' : 'on-r',
        function (v) { d.cat = v; pintaCat(); },
        function () {
          var n = prompt(entrada ? 'Nome da nova entrada:' : 'Nome do novo tipo de gasto:');
          if (n && n.trim()) {
            n = n.trim();
            cats(tipo).push(n); salvar(); d.cat = n; pintaCat();
          }
        }));
    }
    pintaCat();

    var faturaCx = el('div'), parcCx = el('div');
    if (!entrada) {
      cx.appendChild(el('label', null, 'Como pagou?'));
      var pgCx = el('div');
      cx.appendChild(pgCx);
      function pintaPg() {
        pgCx.innerHTML = '';
        pgCx.appendChild(grupoChips(pagamentos(), d.pg, 'on', function (v) {
          d.pg = v; pintaPg(); pintaFatura();
        }, function () {
          var n = prompt('Nome da forma de pagamento (ex.: Cartão Caixa):');
          if (n && n.trim()) {
            n = n.trim();
            var cartao = confirm('"' + n + '" é cartão de crédito?\n\nOK = sim (a compra cai na fatura).\nCancelar = não (sai na hora).');
            S.config.pagamentos.push({ nome: n, cartao: cartao });
            salvar(); d.pg = n; pintaPg(); pintaFatura();
          }
        }));
      }
      pintaPg();
      cx.appendChild(faturaCx);
      function pintaFatura() {
        faturaCx.innerHTML = '';
        if (!ehCartao(d.pg)) return;
        var mesCompra = mesDe(d.data), mesProx = somaMes(mesCompra, 1);
        var cxa = el('div', { cls: 'caixa-aviso' });
        cxa.appendChild(el('div', { style: 'margin-bottom:7px;font-weight:600' }, 'Cartão: entra em qual mês?'));
        var ch = el('div', { cls: 'chips' });
        [[false, 'Este mês (' + MESC[+mesCompra.slice(5, 7) - 1] + ')'],
         [true, 'Mês que vem (' + MESC[+mesProx.slice(5, 7) - 1] + ')']].forEach(function (o) {
          var c = el('button', { cls: 'chip' + (d.naFatura === o[0] ? ' on' : '') }, o[1]);
          c.onclick = function () { d.naFatura = o[0]; pintaFatura(); };
          ch.appendChild(c);
        });
        cxa.appendChild(ch);
        faturaCx.appendChild(cxa);
      }
      pintaFatura();
    }

    if (!edit && !entrada) {
      cx.appendChild(el('label', null, 'Parcelas'));
      cx.appendChild(parcCx);
      var pinta = function () {
        parcCx.innerHTML = '';
        var linha = el('div', { cls: 'num' });
        var av = el('button', { cls: 'chip' + (d.parc < 2 ? ' on' : '') }, 'À vista');
        av.onclick = function () { d.parc = 1; pinta(); };
        linha.appendChild(av);
        var pi = el('input', { cls: 'inp', type: 'number', min: '1', max: '120',
          inputmode: 'numeric', value: d.parc > 1 ? d.parc : '' , placeholder: 'ex: 3' });
        pi.oninput = function () {
          var n = parseInt(pi.value, 10);
          d.parc = (n > 0 && n <= 120) ? n : 1;
          av.classList.toggle('on', d.parc < 2);
          resumoParc();
        };
        linha.appendChild(pi);
        linha.appendChild(el('span', { style: 'font-size:.9em;color:var(--fraco)' }, 'vezes'));
        parcCx.appendChild(linha);
        var res = el('div', { cls: 'ajuda' });
        parcCx.appendChild(res);
        function resumoParc() {
          var v = num(vi.value);
          res.textContent = (d.parc > 1 && v > 0)
            ? d.parc + 'x de ' + rs(Math.floor(v / d.parc * 100) / 100) + ' (a última ajusta os centavos)'
            : (d.parc > 1 ? 'Digite o valor total acima.' : '');
        }
        resumoParc();
        vi.oninput = resumoParc;
      };
      pinta();
    }

    cx.appendChild(el('label', null, entrada ? 'Dia que recebeu' : 'Dia da compra'));
    var di = el('input', { cls: 'inp', type: 'date', value: d.data });
    di.onchange = function () {
      d.data = di.value || hoje();
      if (!entrada && typeof pintaFatura === 'function') pintaFatura();
    };
    cx.appendChild(di);

    cx.appendChild(el('label', null, 'Observação (opcional)'));
    var oi = el('input', { cls: 'inp', type: 'text', value: d.obs, placeholder: 'ex: compra do mês' });
    cx.appendChild(oi);

    var erro = el('div', { cls: 'erro' });
    erro.hidden = true;
    cx.appendChild(erro);

    var salvarBt = el('button', { cls: 'bt ' + (entrada ? 'g' : 'r') + ' bt-largo' }, 'Salvar');
    salvarBt.onclick = function () {
      var v = num(vi.value);
      d.obs = oi.value.trim();
      d.data = di.value || hoje();
      if (v <= 0) { erro.textContent = 'Digite o valor.'; erro.hidden = false; return; }
      if (!d.cat) { erro.textContent = entrada ? 'Escolha de onde veio.' : 'Escolha o que é.'; erro.hidden = false; return; }
      if (!entrada && !d.pg) { erro.textContent = 'Escolha como pagou.'; erro.hidden = false; return; }
      var mesBase = mesDe(d.data);
      if (!entrada && ehCartao(d.pg) && d.naFatura) mesBase = somaMes(mesBase, 1);
      if (edit) {
        edit.valor = v; edit.cat = d.cat; edit.pg = d.pg; edit.data = d.data;
        edit.obs = d.obs; edit.mes = mesBase;
        salvar(); fecharModal(); V.mes = mesBase; render(); toast('Alterado.');
        return;
      }
      var n = d.parc > 1 ? d.parc : 1;
      var grupo = n > 1 ? id() : null;
      var cada = Math.floor(v / n * 100) / 100;
      var ultima = Math.round((v - cada * (n - 1)) * 100) / 100;
      for (var i = 0; i < n; i++) {
        S.lanc.push({
          id: id(), tipo: tipo, valor: (i === n - 1 ? ultima : cada), cat: d.cat, pg: d.pg,
          data: i === 0 ? d.data : '', mes: somaMes(mesBase, i), obs: d.obs,
          grupo: grupo, pn: n > 1 ? i + 1 : 1, pde: n
        });
      }
      salvar(); fecharModal(); V.mes = mesBase; render();
      toast(n > 1 ? 'Lançado em ' + n + ' parcelas.' : 'Lançado.');
    };
    cx.appendChild(salvarBt);

    if (edit) {
      var ex = el('button', { cls: 'bt cinza bt-largo', style: 'margin-top:9px;color:var(--vermelho)' }, 'Apagar');
      ex.onclick = function () {
        var irmaos = edit.grupo ? S.lanc.filter(function (l) { return l.grupo === edit.grupo; }) : [];
        if (irmaos.length > 1) {
          if (!confirm('Esse lançamento tem ' + irmaos.length + ' parcelas.\n\nOK = apagar TODAS as parcelas.\nCancelar = não apagar nada.')) return;
          S.lanc = S.lanc.filter(function (l) { return l.grupo !== edit.grupo; });
        } else {
          if (!confirm('Apagar "' + edit.cat + '" de ' + rs(edit.valor) + '?')) return;
          S.lanc = S.lanc.filter(function (l) { return l.id !== edit.id; });
        }
        salvar(); fecharModal(); render(); toast('Apagado.');
      };
      cx.appendChild(ex);
    }
    setTimeout(function () { vi.focus(); }, 120);
  });
}

/* ---------- tela: GUARDADO ---------- */
function telaGuardado(t) {
  t.appendChild(el('h2', null, 'Dinheiro guardado'));
  var total = guardadoAte('9999-99');
  var cx = el('div', { cls: 'total' });
  cx.appendChild(el('small', null, 'Total guardado'));
  cx.appendChild(el('b', null, rs(total)));
  var gm = guardadoMes(mesHoje());
  cx.appendChild(el('small', null, gm > 0.004 ? 'Guardou ' + rs(gm) + ' este mês'
    : (gm < -0.004 ? 'Tirou ' + rs(-gm) + ' este mês' : 'Nada guardado este mês')));
  t.appendChild(cx);

  var bt = el('div', { cls: 'btns' });
  var b1 = el('button', { cls: 'bt b' }, 'Guardar');
  b1.onclick = function () { formMov('guardar'); };
  var b2 = el('button', { cls: 'bt cinza' }, 'Tirei de lá');
  b2.onclick = function () { formMov('tirar'); };
  bt.appendChild(b1); bt.appendChild(b2);
  t.appendChild(bt);

  var mapa = guardadoPorLugar();
  var card = el('div', { cls: 'card' });
  card.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Onde está'));
  S.lugares.forEach(function (lg) {
    var b = el('button', { cls: 'linha' });
    b.appendChild(el('span', null, lg.nome));
    b.appendChild(el('b', null, rs(mapa[lg.id] || 0)));
    b.onclick = function () { verLugar(lg); };
    card.appendChild(b);
  });
  var novo = el('button', { cls: 'linha', style: 'color:var(--azul);font-weight:700' });
  novo.appendChild(el('span', null, '+ Novo lugar'));
  novo.onclick = function () {
    var n = prompt('Nome do lugar (ex.: Caixinha do banco):');
    if (n && n.trim()) { S.lugares.push({ id: id(), nome: n.trim() }); salvar(); render(); }
  };
  card.appendChild(novo);
  t.appendChild(card);

  var ult = S.movs.slice().sort(function (a, b) { return a.data < b.data ? 1 : -1; }).slice(0, 8);
  if (ult.length) {
    var c2 = el('div', { cls: 'card' });
    c2.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Últimas movimentações'));
    ult.forEach(function (m) { c2.appendChild(itemMov(m)); });
    t.appendChild(c2);
  }
  t.appendChild(el('div', { cls: 'dica' },
    'Dica: deixe primeiro uma reserva num lugar de onde você consiga sacar no mesmo dia, para imprevistos. Depois guarde para os objetivos (obra, mudança, móveis).'));
}
function itemMov(m) {
  var lg = S.lugares.filter(function (x) { return x.id === m.lugar; })[0];
  var b = el('button', { cls: 'it' });
  b.appendChild(el('span', { cls: 'd' }, diaMes(m.data)));
  var n = el('span', { cls: 'n' });
  n.appendChild(el('span', null, m.tipo === 'tirar' ? 'Tirou' : 'Guardou'));
  n.appendChild(el('em', null, [lg ? lg.nome : 'lugar apagado', m.obs].filter(Boolean).join(' · ')));
  b.appendChild(n);
  b.appendChild(el('span', { cls: 'v ' + (m.tipo === 'tirar' ? 'mais' : 'menos') },
    (m.tipo === 'tirar' ? '−' : '+') + din(m.valor)));
  b.onclick = function () {
    if (confirm((m.tipo === 'tirar' ? 'Tirou ' : 'Guardou ') + rs(m.valor) + ' em ' + diaMes(m.data) + '.\n\nApagar essa movimentação?')) {
      S.movs = S.movs.filter(function (x) { return x.id !== m.id; });
      salvar(); render(); toast('Apagado.');
    }
  };
  return b;
}
function verLugar(lg) {
  abrirModal(lg.nome, function (cx) {
    var mapa = guardadoPorLugar();
    cx.appendChild(el('div', { cls: 'total' , html: '<small>Tem guardado aqui</small><b>' + rs(mapa[lg.id] || 0) + '</b>' }));
    var movs = S.movs.filter(function (m) { return m.lugar === lg.id; })
      .sort(function (a, b) { return a.data < b.data ? 1 : -1; });
    if (!movs.length) cx.appendChild(el('div', { cls: 'vazio' }, 'Nada movimentado neste lugar.'));
    else movs.forEach(function (m) { cx.appendChild(itemMov(m)); });
    var ren = el('button', { cls: 'bt cinza bt-largo', style: 'margin-top:12px' }, 'Trocar o nome');
    ren.onclick = function () {
      var n = prompt('Novo nome:', lg.nome);
      if (n && n.trim()) { lg.nome = n.trim(); salvar(); fecharModal(); render(); }
    };
    cx.appendChild(ren);
    var ap = el('button', { cls: 'bt cinza bt-largo', style: 'margin-top:9px;color:var(--vermelho)' }, 'Apagar lugar');
    ap.onclick = function () {
      if (movs.length) { alert('Apague antes as movimentações deste lugar.'); return; }
      if (!confirm('Apagar o lugar "' + lg.nome + '"?')) return;
      S.lugares = S.lugares.filter(function (x) { return x.id !== lg.id; });
      salvar(); fecharModal(); render();
    };
    cx.appendChild(ap);
  });
}
function formMov(tipo, sugestao) {
  var guardar = tipo === 'guardar';
  var d = { valor: sugestao || 0, lugar: (S.lugares[0] || {}).id || '', data: hoje(), obs: '' };
  if (!S.lugares.length) {
    var n = prompt('Primeiro crie um lugar para guardar (ex.: Reserva):');
    if (!n || !n.trim()) return;
    S.lugares.push({ id: id(), nome: n.trim() }); salvar(); d.lugar = S.lugares[0].id;
  }
  abrirModal(guardar ? 'Guardar dinheiro' : 'Tirar do guardado', function (cx) {
    cx.appendChild(el('label', null, 'Valor'));
    var vi = el('input', { cls: 'inp valor ' + (guardar ? '' : 'r'), type: 'text', inputmode: 'decimal', placeholder: 'R$ 0,00' });
    if (d.valor) vi.value = din(d.valor);
    cx.appendChild(vi);
    cx.appendChild(el('label', null, guardar ? 'Guardar onde?' : 'Tirar de onde?'));
    var lugCx = el('div');
    cx.appendChild(lugCx);
    function pinta() {
      lugCx.innerHTML = '';
      var nomes = S.lugares.map(function (l) { return l.nome; });
      var atual = (S.lugares.filter(function (l) { return l.id === d.lugar; })[0] || {}).nome;
      lugCx.appendChild(grupoChips(nomes, atual, 'on', function (nome) {
        d.lugar = S.lugares.filter(function (l) { return l.nome === nome; })[0].id;
        pinta();
      }, function () {
        var n = prompt('Nome do novo lugar:');
        if (n && n.trim()) {
          var novo = { id: id(), nome: n.trim() };
          S.lugares.push(novo); salvar(); d.lugar = novo.id; pinta();
        }
      }));
    }
    pinta();
    cx.appendChild(el('label', null, 'Dia'));
    var di = el('input', { cls: 'inp', type: 'date', value: d.data });
    cx.appendChild(di);
    cx.appendChild(el('label', null, 'Observação (opcional)'));
    var oi = el('input', { cls: 'inp', type: 'text', placeholder: guardar ? 'ex: sobra do mês' : 'ex: consertei a geladeira' });
    cx.appendChild(oi);
    var erro = el('div', { cls: 'erro' }); erro.hidden = true; cx.appendChild(erro);
    var bt = el('button', { cls: 'bt ' + (guardar ? 'b' : 'cinza') + ' bt-largo' }, 'Salvar');
    bt.onclick = function () {
      var v = num(vi.value);
      if (v <= 0) { erro.textContent = 'Digite o valor.'; erro.hidden = false; return; }
      if (!d.lugar) { erro.textContent = 'Escolha o lugar.'; erro.hidden = false; return; }
      S.movs.push({ id: id(), tipo: tipo, valor: v, lugar: d.lugar, data: di.value || hoje(), obs: oi.value.trim() });
      salvar(); fecharModal(); irAba('guardado');
      toast(guardar ? 'Guardado.' : 'Retirada registrada.');
    };
    cx.appendChild(bt);
    setTimeout(function () { vi.focus(); }, 120);
  });
}

/* ---------- tela: RESUMO ---------- */
function telaResumo(t) {
  var anos = {};
  mesesComDados().forEach(function (m) { anos[m.slice(0, 4)] = 1; });
  var listaAnos = Object.keys(anos).sort();
  if (!V.anoResumo || listaAnos.indexOf(V.anoResumo) < 0) V.anoResumo = V.mes.slice(0, 4);

  var topo = el('div', { cls: 'topo' });
  var ant = el('button', { cls: 'arr' }, '◀');
  ant.onclick = function () { V.anoResumo = String(+V.anoResumo - 1); render(); };
  var pro = el('button', { cls: 'arr' }, '▶');
  pro.onclick = function () { V.anoResumo = String(+V.anoResumo + 1); render(); };
  topo.appendChild(ant);
  topo.appendChild(el('b', null, 'Ano ' + V.anoResumo));
  topo.appendChild(pro);
  t.appendChild(topo);

  /* mes a mes */
  var card = el('div', { cls: 'card' });
  card.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Mês a mês'));
  var rol = el('div', { cls: 'tab-rol' });
  var tb = el('table');
  tb.innerHTML = '<tr><th class="esq">Mês</th><th>Entrou</th><th>Saiu</th><th>Sobrou</th><th>Guardado</th></tr>';
  var somaE = 0, somaS = 0;
  for (var i = 1; i <= 12; i++) {
    var mes = V.anoResumo + '-' + (i < 10 ? '0' : '') + i;
    var tot = totalMes(mes);
    var temAlgo = tot.entrou || tot.saiu || guardadoMes(mes);
    if (!temAlgo && mes !== mesHoje() && mes !== V.mes) continue;
    somaE += tot.entrou; somaS += tot.saiu;
    var tr = el('tr', { cls: mes === V.mes ? 'atual' : '' });
    var tdm = el('td', { cls: 'esq' });
    var bm = el('button', { style: 'font-weight:inherit;text-decoration:underline;color:var(--azul)' }, MESC[i - 1]);
    bm.onclick = function (m) { return function () { V.mes = m; irAba('mes'); }; }(mes);
    tdm.appendChild(bm);
    tr.appendChild(tdm);
    tr.appendChild(el('td', null, din(tot.entrou)));
    tr.appendChild(el('td', null, din(tot.saiu)));
    tr.appendChild(el('td', { cls: tot.sobrou < -0.004 ? 'neg2' : 'pos' }, din(tot.sobrou)));
    tr.appendChild(el('td', null, din(guardadoAte(mes))));
    tb.appendChild(tr);
  }
  var trT = el('tr', { cls: 'sub' });
  trT.appendChild(el('td', { cls: 'esq' }, 'Ano'));
  trT.appendChild(el('td', null, din(somaE)));
  trT.appendChild(el('td', null, din(somaS)));
  trT.appendChild(el('td', { cls: somaE - somaS < -0.004 ? 'neg2' : 'pos' }, din(somaE - somaS)));
  trT.appendChild(el('td', null, ''));
  tb.appendChild(trT);
  rol.appendChild(tb);
  card.appendChild(rol);
  card.appendChild(el('div', { cls: 'dica' },
    '"Sobrou" é o que entrou menos o que saiu no mês. "Guardado" é o total que você tem guardado até aquele mês.'));
  t.appendChild(card);

  /* detalhe do mes escolhido */
  var c2 = el('div', { cls: 'card' });
  var cab = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px' });
  cab.appendChild(el('b', null, nomeMes(V.mes)));
  var alt = el('button', { cls: 'chip' + (V.planilha ? ' on' : ''), style: 'font-size:.82em' },
    V.planilha ? 'Ver resumo' : 'Ver planilha');
  alt.onclick = function () { V.planilha = !V.planilha; render(); };
  cab.appendChild(alt);
  c2.appendChild(cab);
  if (V.planilha) planilhaMes(c2, V.mes);
  else resumoMes(c2, V.mes);
  t.appendChild(c2);

  var bx = el('button', { cls: 'bt b bt-largo' }, 'Exportar planilha');
  bx.onclick = menuExportar;
  t.appendChild(bx);
}
function porChave(mes, tipo, chave) {
  var mapa = {}, total = 0;
  doMes(mes).forEach(function (l) {
    if (l.tipo !== tipo) return;
    var k = l[chave] || '(sem)';
    mapa[k] = (mapa[k] || 0) + l.valor;
    total += l.valor;
  });
  var lista = Object.keys(mapa).map(function (k) { return { nome: k, valor: mapa[k] }; });
  lista.sort(function (a, b) { return b.valor - a.valor; });
  return { lista: lista, total: total };
}
function blocoLista(pai, titulo, dados) {
  if (!dados.lista.length) return;
  pai.appendChild(el('div', { cls: 'sec' }, titulo));
  dados.lista.forEach(function (x) {
    var pct = dados.total ? Math.round(x.valor / dados.total * 100) : 0;
    var d = el('div', { cls: 'linha' });
    var esq = el('span');
    esq.appendChild(el('span', null, x.nome));
    esq.appendChild(el('em', { cls: 'n', style: 'display:block;font-style:normal;color:var(--fraco);font-size:.78em' }, pct + '% do total'));
    d.appendChild(esq);
    d.appendChild(el('b', null, din(x.valor)));
    pai.appendChild(d);
  });
  var tot = el('div', { cls: 'linha', style: 'font-weight:700;background:#f3f5f8;border-radius:10px;padding:10px' });
  tot.appendChild(el('span', null, 'Total'));
  tot.appendChild(el('b', null, din(dados.total)));
  pai.appendChild(tot);
}
function resumoMes(pai, mes) {
  var tot = totalMes(mes);
  if (!doMes(mes).length) { pai.appendChild(el('div', { cls: 'vazio' }, 'Nada lançado neste mês.')); return; }
  var kp = el('div', { cls: 'kpis', style: 'margin:8px 0 2px' });
  kp.appendChild(el('div', { cls: 'k in', html: '<small>Entrou</small><b>' + din(tot.entrou) + '</b>' }));
  kp.appendChild(el('div', { cls: 'k out', html: '<small>Saiu</small><b>' + din(tot.saiu) + '</b>' }));
  kp.appendChild(el('div', { cls: 'k ' + (tot.sobrou < -0.004 ? 'neg' : 'sal'),
    html: '<small>' + (tot.sobrou < -0.004 ? 'Faltou' : 'Sobrou') + '</small><b>' + din(Math.abs(tot.sobrou)) + '</b>' }));
  pai.appendChild(kp);
  blocoLista(pai, 'Saídas por tipo', porChave(mes, 'saida', 'cat'));
  blocoLista(pai, 'Saídas por forma de pagamento', porChave(mes, 'saida', 'pg'));
  blocoLista(pai, 'Entradas', porChave(mes, 'entrada', 'cat'));
}
function planilhaMes(pai, mes) {
  var lista = ordenar(doMes(mes));
  if (!lista.length) { pai.appendChild(el('div', { cls: 'vazio' }, 'Nada lançado neste mês.')); return; }
  var rol = el('div', { cls: 'tab-rol' });
  var tb = el('table');
  tb.innerHTML = '<tr><th class="esq">Dia</th><th class="esq">O que é</th><th class="esq">Como pagou</th>' +
    '<th>Valor</th><th class="esq">Observação</th></tr>';
  ['entrada', 'saida'].forEach(function (tipo) {
    var lin = lista.filter(function (l) { return l.tipo === tipo; });
    if (!lin.length) return;
    var cab = el('tr', { cls: 'sub' });
    cab.appendChild(el('td', { cls: 'esq', colspan: '5' }, tipo === 'entrada' ? 'ENTRADAS' : 'SAÍDAS'));
    tb.appendChild(cab);
    var soma = 0;
    lin.forEach(function (l) {
      soma += l.valor;
      var tr = el('tr');
      tr.appendChild(el('td', { cls: 'esq' }, diaMes(l.data)));
      tr.appendChild(el('td', { cls: 'esq' }, l.cat + (l.pde > 1 ? ' (' + l.pn + '/' + l.pde + ')' : '')));
      tr.appendChild(el('td', { cls: 'esq' }, l.pg || ''));
      tr.appendChild(el('td', { cls: tipo === 'entrada' ? 'pos' : 'neg2' }, din(l.valor)));
      tr.appendChild(el('td', { cls: 'esq' }, l.obs || ''));
      tb.appendChild(tr);
    });
    var tr2 = el('tr', { cls: 'sub' });
    tr2.appendChild(el('td', { cls: 'esq', colspan: '3' }, 'Total'));
    tr2.appendChild(el('td', null, din(soma)));
    tr2.appendChild(el('td', null, ''));
    tb.appendChild(tr2);
  });
  var t = totalMes(mes);
  var tf = el('tr', { cls: 'sub' });
  tf.appendChild(el('td', { cls: 'esq', colspan: '3' }, t.sobrou < -0.004 ? 'Faltou no mês' : 'Sobrou no mês'));
  tf.appendChild(el('td', { cls: t.sobrou < -0.004 ? 'neg2' : 'pos' }, din(t.sobrou)));
  tf.appendChild(el('td', null, ''));
  tb.appendChild(tf);
  rol.appendChild(tb);
  pai.appendChild(rol);
  pai.appendChild(el('div', { cls: 'dica' }, 'Arraste a tabela para o lado se não couber na tela.'));
}

/* ---------- exportar / importar ---------- */
function baixar(nome, texto, tipo) {
  var blob = new Blob([texto], { type: tipo || 'text/plain;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = el('a', { href: url, download: nome });
  document.body.appendChild(a); a.click();
  setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
}
function csvCampo(v) {
  var s = String(v == null ? '' : v);
  return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function gerarCSV(lancs) {
  var linhas = [['Mes', 'Data', 'Tipo', 'O que e', 'Como pagou', 'Parcela', 'Valor', 'Observacao']];
  ordenar(lancs).sort(function (a, b) { return a.mes < b.mes ? -1 : (a.mes > b.mes ? 1 : 0); })
    .forEach(function (l) {
      linhas.push([l.mes, l.data || '', l.tipo === 'entrada' ? 'Entrada' : 'Saida', l.cat, l.pg || '',
        l.pde > 1 ? l.pn + '/' + l.pde : '', din(l.valor), l.obs || '']);
    });
  var e = 0, s = 0;
  lancs.forEach(function (l) { if (l.tipo === 'entrada') e += l.valor; else s += l.valor; });
  linhas.push([]);
  linhas.push(['', '', '', '', '', 'Total de entradas', din(e), '']);
  linhas.push(['', '', '', '', '', 'Total de saidas', din(s), '']);
  linhas.push(['', '', '', '', '', 'Saldo', din(e - s), '']);
  if (S.movs.length) {
    linhas.push([]);
    linhas.push(['DINHEIRO GUARDADO']);
    linhas.push(['Data', 'Lugar', 'Movimento', 'Valor', 'Observacao']);
    S.movs.slice().sort(function (a, b) { return a.data < b.data ? -1 : 1; }).forEach(function (m) {
      var lg = S.lugares.filter(function (x) { return x.id === m.lugar; })[0];
      linhas.push([m.data, lg ? lg.nome : '', m.tipo === 'tirar' ? 'Tirou' : 'Guardou', din(m.valor), m.obs || '']);
    });
    linhas.push(['', '', 'Total guardado', din(guardadoAte('9999-99')), '']);
  }
  return '\ufeff' + linhas.map(function (l) { return l.map(csvCampo).join(';'); }).join('\r\n');
}
function menuExportar() {
  abrirModal('Exportar planilha', function (cx) {
    cx.appendChild(el('div', { cls: 'dica', style: 'margin:4px 0 10px' },
      'Gera um arquivo que abre no Excel e no Google Planilhas.'));
    function opcao(txt, lancs, nome) {
      var b = el('button', { cls: 'bt cinza bt-largo', style: 'margin-bottom:9px' }, txt);
      b.onclick = function () {
        if (!lancs.length) { toast('Nada para exportar aí.'); return; }
        baixar(nome, gerarCSV(lancs), 'text/csv;charset=utf-8');
        fecharModal(); toast('Planilha salva nos Downloads.');
      };
      cx.appendChild(b);
    }
    opcao('Só ' + nomeMes(V.mes), doMes(V.mes), 'minhas-contas-' + V.mes + '.csv');
    var ano = V.mes.slice(0, 4);
    opcao('Ano de ' + ano, S.lanc.filter(function (l) { return l.mes.slice(0, 4) === ano; }), 'minhas-contas-' + ano + '.csv');
    opcao('Tudo', S.lanc, 'minhas-contas-tudo.csv');
  });
}
function exportarBase() {
  var pacote = { app: 'minhas-contas', versao: 1, salvoEm: new Date().toISOString(), dados: S };
  baixar('minhas-contas-base-' + hoje() + '.json', JSON.stringify(pacote), 'application/json');
  S.ultimoBackup = hoje(); salvar(); avisoBackup();
  toast('Cópia salva nos Downloads. Mande para o seu WhatsApp ou e-mail.');
}
function importarBase() {
  var inp = el('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = function () {
    var f = inp.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var p = JSON.parse(fr.result);
        var dados = p && p.dados ? p.dados : p;
        if (!dados || !Array.isArray(dados.lanc)) throw new Error('formato');
        var qtd = dados.lanc.length;
        if (!confirm('Esse arquivo tem ' + qtd + ' lançamentos.\n\nOK = substituir TODOS os dados deste aparelho pelos do arquivo.\nCancelar = não mexer em nada.')) return;
        S = dados; normalizar(); salvar();
        V.mes = mesHoje(); fecharModal(); aplicarLetra(); irAba('mes');
        toast('Dados importados.');
      } catch (e) {
        alert('Não consegui ler esse arquivo. Use o arquivo "minhas-contas-base-....json" que o app gera em Exportar base.');
      }
    };
    fr.readAsText(f);
  };
  inp.click();
}

/* ---------- copia automatica no Google ---------- */
/* Regras: o app e a copia principal; nunca manda base vazia; em aparelho novo/vazio, primeiro tenta trazer
   a copia do Google (BK.pendenteTrazer) e nao envia nada ate isso se resolver; se o Google tiver bem mais
   dados que o aparelho (erro 'encolheu'), pergunta antes de substituir. */
var bkOcupado = false, bkTrazendo = false;
function bkCarregar() {
  try { BK = JSON.parse(localStorage.getItem(CHAVE_BK) || 'null'); } catch (e) { BK = null; }
  if (!BK || typeof BK !== 'object' || !BK.codigo) BK = null;
}
function bkSalvar() {
  try { if (BK) localStorage.setItem(CHAVE_BK, JSON.stringify(BK)); else localStorage.removeItem(CHAVE_BK); } catch (e) {}
}
function bkAtivo() { return !!(BACKUP_URL && BK && BK.codigo); }
function bkItens(d) { return ((d && d.lanc) || []).length + ((d && d.movs) || []).length; }
function bkHash(txt) {
  var h = 5381;
  for (var i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + txt.length;
}
function dataLocal(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function quandoTxt(iso) {
  var dia = dataLocal(iso);
  if (!dia) return '';
  var d = new Date(iso), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return (dia === hoje() ? 'hoje' : diaMes(dia)) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function bkLimparHash() {
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
}
/* o link que a pessoa recebe: SITE#codigo=XXXX&nome=Fulana */
function bkLerLink() {
  var h = location.hash || '';
  if (h.indexOf('codigo=') < 0) return false;
  bkLimparHash();
  if (!BACKUP_URL) return false;   /* versao sem copia automatica: ignora o link */
  var q = {};
  h.replace(/^#/, '').split('&').forEach(function (par) {
    var i = par.indexOf('=');
    if (i > 0) { try { q[par.slice(0, i)] = decodeURIComponent(par.slice(i + 1).replace(/\+/g, ' ')); } catch (e) {} }
  });
  var cod = String(q.codigo || '');
  if (!/^[A-Za-z0-9]{16,64}$/.test(cod)) { alert('Esse link da cópia automática não está certo. Peça um link novo.'); return false; }
  if (BK && BK.codigo === cod) { toast('A cópia automática já está ligada.'); return false; }
  var nome = String(q.nome || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40);
  var msg = (BK ? 'Trocar a cópia automática deste aparelho para este link novo' : 'Ligar a cópia automática dos seus dados') +
    (nome ? ' (' + nome + ')' : '') + '?\n\n' +
    'OK = ligar. Daqui pra frente, quando tiver internet, seus dados vão sozinhos para uma cópia de segurança no Google.\n' +
    'Cancelar = não ligar.';
  if (!confirm(msg)) return false;
  BK = { codigo: cod, nome: nome, ligadoEm: new Date().toISOString(), ultimoOk: null, ultimoErro: null, hashEnviado: null,
         pendenteTrazer: bkItens(S) === 0 };
  bkSalvar();
  toast('Cópia automática ligada.');
  return true;
}
function bkAgendar(ms) {
  if (!bkAtivo()) return;
  clearTimeout(bkAgendar._t);
  bkAgendar._t = setTimeout(function () { bkEnviar(false); }, ms == null ? 8000 : ms);
}
/* decide o que fazer agora: trazer a copia (aparelho novo) ou mandar */
function bkTentar(ms) {
  if (!bkAtivo()) return;
  if (BK.pendenteTrazer) bkTrazer(true); else bkAgendar(ms);
}
function bkPost(corpo, manter) {
  var txt = JSON.stringify(corpo);
  var op = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: txt, redirect: 'follow' };
  if (manter && new Blob([txt]).size < 60000) op.keepalive = true;
  return fetch(BACKUP_URL, op).then(function (r) {
    if (!r.ok) return { ok: false, erro: 'resposta' };
    return r.json().then(null, function () { return { ok: false, erro: 'resposta' }; });
  });
}
function bkMsgErro(erro) {
  var m = {
    rede: 'Sem internet agora. O app tenta de novo sozinho depois.',
    offline: 'Sem internet agora. O app tenta de novo sozinho depois.',
    codigo: 'Essa cópia automática foi desligada. Peça um link novo.',
    ocupado: 'O Google está ocupado. O app tenta de novo sozinho depois.',
    grande: 'Os dados ficaram grandes demais para a cópia. Avise quem cuida do app.',
    vazia: 'A cópia do Google tem mais dados que este aparelho. Use "Trazer cópia do Google".',
    encolheu: 'A cópia do Google tem mais dados que este aparelho. Use "Trazer cópia do Google".',
    aguardando: 'Primeiro o app precisa trazer a cópia do Google. Ele tenta quando tiver internet.',
    trazendo: 'Buscando a cópia do Google, espere um pouco.',
    'vazia-local': 'Ainda não tem nada para copiar.',
    'sem-copia': 'Ainda não existe cópia no Google.',
    resposta: 'O Google respondeu de um jeito estranho. Avise quem cuida do app.',
    formato: 'O Google recusou os dados. Avise quem cuida do app.',
    pedido: 'O Google recusou o pedido. Avise quem cuida do app.',
    acao: 'O Google recusou o pedido. Avise quem cuida do app.'
  };
  return m[erro] || 'Não consegui falar com o Google agora. O app tenta de novo depois.';
}
function bkStatus() {
  if (!BK || !BK.codigo) return 'desligada';
  if (BK.pendenteTrazer) return 'esperando trazer a cópia';
  if (BK.ultimoErro) { /* um envio certo apaga o erro, entao se existe erro ele e o mais recente */
    if (BK.ultimoErro.erro === 'codigo') return 'desligada pelo Google';
    if (BK.ultimoErro.erro === 'encolheu' || BK.ultimoErro.erro === 'vazia') return 'Google tem mais dados';
    return 'falhou, tento de novo';
  }
  if (!BK.ultimoOk) return 'ainda não enviou';
  return 'última: ' + quandoTxt(BK.ultimoOk);
}
function bkAtualizarTela() {
  var s = $('#bk-st');
  if (s) s.textContent = bkStatus();
  avisoBackup();
}
function bkEsperarLivre(n) {
  if (!bkOcupado || (n || 0) > 200) return Promise.resolve();   /* ate 60 s */
  return new Promise(function (r) { setTimeout(r, 300); }).then(function () { return bkEsperarLivre((n || 0) + 1); });
}
/* forcar = manda mesmo sem mudanca; manter = app sendo fechado (keepalive); aceitarMenor = pessoa confirmou */
function bkEnviar(forcar, manter, aceitarMenor) {
  if (!bkAtivo()) return Promise.resolve({ ok: false, erro: 'desligado' });
  if (bkTrazendo) return Promise.resolve({ ok: false, erro: 'trazendo' });
  if (BK.pendenteTrazer) return Promise.resolve({ ok: false, erro: 'aguardando' });
  if (bkOcupado) { bkAgendar(); return Promise.resolve({ ok: false, erro: 'ocupado' }); }
  if (bkItens(S) === 0) return Promise.resolve({ ok: false, erro: 'vazia-local' }); /* nunca manda base vazia */
  if (navigator.onLine === false) return Promise.resolve({ ok: false, erro: 'offline' });
  var h = bkHash(JSON.stringify(S));
  if (!forcar && !aceitarMenor && h === BK.hashEnviado) return Promise.resolve({ ok: true, igual: true });
  bkOcupado = true;
  var corpo = { acao: 'backup', codigo: BK.codigo, dados: S, enviadoEm: new Date().toISOString() };
  if (aceitarMenor) corpo.aceitarMenor = true;
  return bkPost(corpo, manter)
    .then(function (r) {
      r = r || {};
      if (r.ok) { BK.ultimoOk = new Date().toISOString(); BK.ultimoErro = null; BK.hashEnviado = h; BK.adiadoAte = null; }
      else BK.ultimoErro = { quando: new Date().toISOString(), erro: r.erro || 'resposta' };
      return r;
    }, function () {
      BK.ultimoErro = { quando: new Date().toISOString(), erro: 'rede' };
      return { ok: false, erro: 'rede' };
    })
    .then(function (r) {
      bkOcupado = false; bkSalvar(); bkAtualizarTela();
      /* pergunta na hora se foi a pessoa que pediu; sozinho, no maximo uma vez por dia */
      if ((r.erro === 'encolheu' || r.erro === 'vazia') && !manter && (forcar || BK.adiadoAte !== hoje()))
        setTimeout(function () { bkResolverMaior(r); }, 0);
      return r;
    });
}
/* o Google tem bem mais lancamentos que este aparelho: a pessoa escolhe */
function bkResolverMaior(r) {
  if (!bkAtivo() || document.visibilityState === 'hidden') return Promise.resolve(false);
  var nG = r.lancamentos || 0, nA = S.lanc.length;
  if (confirm('A cópia do Google tem ' + nG + ' lançamentos, mas este aparelho tem só ' + nA + '.\n\n' +
              'OK = trazer a cópia do Google para este aparelho' + (nA ? ' (os ' + nA + ' daqui serão trocados por ela)' : '') + '.\n' +
              'Cancelar = ver outra opção.'))
    return bkTrazer(false, true);
  if (confirm('Quer trocar a cópia do Google pelos ' + nA + ' lançamentos deste aparelho?\n\n' +
              'OK = trocar (a cópia maior fica guardada à parte no Google).\nCancelar = não mexer agora; o app pergunta de novo amanhã.'))
    return bkEnviar(true, false, true);
  BK.adiadoAte = hoje(); bkSalvar();
  return Promise.resolve(false);
}
/* automatico = abriu o app vazio/novo: so pergunta se existir copia com dados, sem mensagem de erro
   semPerguntar = a pessoa ja escolheu trazer (em bkResolverMaior) */
function bkTrazer(automatico, semPerguntar) {
  if (!bkAtivo() || bkTrazendo) return Promise.resolve(false);
  bkTrazendo = true;
  clearTimeout(bkAgendar._t);
  if (!automatico) toast('Buscando a cópia no Google...');
  var fim = function (v) {
    bkTrazendo = false; bkSalvar(); bkAtualizarTela();
    if (bkAtivo() && !BK.pendenteTrazer) bkAgendar(1500);   /* manda o que foi anotado durante a busca */
    return v;
  };
  return bkEsperarLivre().then(function () {
    return bkPost({ acao: 'restaurar', codigo: BK.codigo });
  }).then(function (r) {
    if (!r || !r.ok || !r.dados || !Array.isArray(r.dados.lanc)) {
      if (r && r.erro === 'sem-copia') BK.pendenteTrazer = false;   /* nada para trazer: pode mandar */
      if (!automatico) alert(bkMsgErro(r && r.erro));
      return fim(false);
    }
    if (bkItens(r.dados) === 0) {
      BK.pendenteTrazer = false;
      if (!automatico) alert('A cópia do Google está vazia.');
      return fim(false);
    }
    var nG = r.dados.lanc.length, nA = S.lanc.length;
    var quando = r.salvoEm ? quandoTxt(r.salvoEm) : '';
    var de = quando ? ' (de ' + quando + ')' : '';
    var txt = bkItens(S) === 0
      ? 'Achei uma cópia dos seus dados no Google' + de + ', com ' + nG + ' lançamentos.\n\nOK = trazer para este aparelho.\nCancelar = começar vazio.'
      : 'A cópia do Google' + de + ' tem ' + nG + ' lançamentos. Este aparelho tem ' + nA + '.\n\n' +
        'OK = trocar os dados deste aparelho pela cópia do Google.\nCancelar = manter os deste aparelho.';
    if (!semPerguntar && !confirm(txt)) {
      BK.pendenteTrazer = false;
      if (bkItens(S) === 0) BK.semTrazerAte = hoje();   /* "comecar vazio": nao pergunta de novo hoje */
      else BK.adiadoAte = hoje();                        /* "manter os deste aparelho": nao insiste hoje */
      return fim(false);
    }
    S = r.dados; normalizar();
    BK.hashEnviado = bkHash(JSON.stringify(S)); BK.pendenteTrazer = false; BK.ultimoErro = null; BK.adiadoAte = null;
    salvar();
    V.mes = mesHoje(); fecharModal(); aplicarLetra(); irAba('mes');
    toast('Dados trazidos do Google.');
    return fim(true);
  }, function () {
    if (!automatico) alert(bkMsgErro('rede'));
    return fim(false);   /* sem rede: continua esperando trazer */
  }).then(null, function () {
    if (!automatico) alert('Não consegui usar a cópia do Google. Avise quem cuida do app.');
    BK.pendenteTrazer = false;
    return fim(false);   /* erro inesperado: nao deixa o envio travado */
  });
}
function bkIniciar() {
  bkCarregar();
  if (!BACKUP_URL) { if ((location.hash || '').indexOf('codigo=') > -1) bkLimparHash(); return; }
  var ligou = bkLerLink();
  if (bkAtivo() && bkItens(S) === 0 && !BK.pendenteTrazer && BK.semTrazerAte !== hoje()) { BK.pendenteTrazer = true; bkSalvar(); }
  if (bkAtivo()) { if (BK.pendenteTrazer) bkTrazer(true); else bkAgendar(ligou ? 300 : 4000); }
  avisoBackup();
  if (bkIniciar._ok) return;   /* eventos so uma vez */
  bkIniciar._ok = true;
  window.addEventListener('online', function () { bkTentar(1500); });
  window.addEventListener('hashchange', function () { if (bkLerLink()) { render(); bkTentar(300); } });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') bkEnviar(false, true);
  });
}

/* ---------- tela: MAIS ---------- */
function telaMais(t) {
  t.appendChild(el('h2', null, 'Mais'));

  var c1 = el('div', { cls: 'card' });
  c1.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Planilha e cópia de segurança'));
  item(c1, '📄 Exportar planilha', 'mês · ano · tudo', menuExportar);
  item(c1, '💾 Exportar base completa', S.ultimoBackup ? 'última: ' + diaMes(S.ultimoBackup) : 'nunca', exportarBase);
  item(c1, '↩️ Importar base', 'de outro aparelho', importarBase);
  t.appendChild(c1);

  if (BACKUP_URL) {
    var cb = el('div', { cls: 'card' });
    cb.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Cópia automática no Google'));
    if (bkAtivo()) {
      var bEnv = item(cb, '☁️ Enviar agora', bkStatus(), function () {
        if (BK.pendenteTrazer) { bkTrazer(false); return; }
        toast('Enviando a cópia...');
        bkEnviar(true).then(function (r) { toast(r.ok ? 'Cópia enviada.' : bkMsgErro(r.erro)); });
      });
      bEnv.lastChild.id = 'bk-st';
      item(cb, '📥 Trazer cópia do Google', 'para este aparelho', function () { bkTrazer(false); });
    } else {
      cb.appendChild(el('div', { cls: 'dica', style: 'margin:0' }, 'Desligada. Para ligar, abra o link que te mandaram no WhatsApp.'));
    }
    t.appendChild(cb);
  }

  var c2 = el('div', { cls: 'card' });
  c2.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Meus cadastros'));
  item(c2, '💳 Formas de pagamento', S.config.pagamentos.length + '', telaPagamentos);
  item(c2, '🏷️ Tipos de gasto', S.config.catSaida.length + '', function () { telaCats('saida'); });
  item(c2, '💰 Tipos de entrada', S.config.catEntrada.length + '', function () { telaCats('entrada'); });
  item(c2, '🔁 Parcelas em andamento', contarParcelas() + '', telaParcelas);
  t.appendChild(c2);

  var c3 = el('div', { cls: 'card' });
  c3.appendChild(el('div', { cls: 'sec', style: 'margin-top:0' }, 'Ajustes'));
  item(c3, '🔎 Letra maior', S.config.letraGrande ? 'ligada' : 'desligada', function () {
    S.config.letraGrande = !S.config.letraGrande; salvar(); aplicarLetra(); render();
  });
  item(c3, '❓ Como usar', '', ajuda);
  item(c3, '🗑️ Apagar tudo', 'começar de novo', function () {
    if (!confirm('Isso apaga TODOS os lançamentos deste aparelho.\n\nAntes, exporte a base.\n\nTem certeza?')) return;
    if (!confirm('Última confirmação: apagar tudo mesmo?')) return;
    S = novoEstado(); salvar(); V.mes = mesHoje(); aplicarLetra(); irAba('mes'); toast('Tudo apagado.');
  });
  t.appendChild(c3);
  t.appendChild(el('div', { cls: 'dica' }, bkAtivo()
    ? 'Seus dados ficam neste aparelho e, quando tem internet, uma cópia vai sozinha para o Google. Se trocar de celular, abra o mesmo link e use "Trazer cópia do Google".'
    : 'Seus dados ficam guardados só neste aparelho, sem internet e sem senha. Por isso, exporte a base uma vez por mês e guarde o arquivo no seu WhatsApp ou e-mail.'));
}
function item(pai, txt, dir, cb) {
  var b = el('button', { cls: 'mi' });
  b.appendChild(el('span', null, txt));
  b.appendChild(el('span', null, dir || '›'));
  b.onclick = cb;
  pai.appendChild(b);
  return b;
}
function contarParcelas() {
  var set = {};
  S.lanc.forEach(function (l) { if (l.grupo && l.mes >= mesHoje()) set[l.grupo] = 1; });
  return Object.keys(set).length;
}
function telaPagamentos() {
  abrirModal('Formas de pagamento', function (cx) {
    S.config.pagamentos.forEach(function (p, i) {
      var b = el('button', { cls: 'linha' });
      var esq = el('span');
      esq.appendChild(el('span', null, p.nome));
      esq.appendChild(el('em', { style: 'display:block;font-style:normal;font-size:.78em;color:var(--fraco)' },
        p.cartao ? 'cartão de crédito (entra na fatura)' : 'sai na hora'));
      b.appendChild(esq);
      b.appendChild(el('span', { style: 'color:#8a93a3' }, '✎'));
      b.onclick = function () {
        var n = prompt('Nome:', p.nome);
        if (n === null) return;
        n = n.trim();
        if (!n) {
          var usada = S.lanc.some(function (l) { return l.pg === p.nome; });
          if (usada) { alert('Essa forma está em lançamentos, não pode apagar. Deixe o nome.'); return; }
          if (confirm('Apagar "' + p.nome + '"?')) { S.config.pagamentos.splice(i, 1); salvar(); fecharModal(); telaPagamentos(); }
          return;
        }
        var antigo = p.nome;
        p.nome = n;
        p.cartao = confirm('"' + n + '" é cartão de crédito?\n\nOK = sim. Cancelar = não.');
        S.lanc.forEach(function (l) { if (l.pg === antigo) l.pg = n; });
        salvar(); fecharModal(); telaPagamentos();
      };
      cx.appendChild(b);
    });
    var novo = el('button', { cls: 'bt cinza bt-largo', style: 'margin-top:12px' }, '+ Nova forma de pagamento');
    novo.onclick = function () {
      var n = prompt('Nome (ex.: Cartão Caixa):');
      if (!n || !n.trim()) return;
      var cartao = confirm('"' + n.trim() + '" é cartão de crédito?\n\nOK = sim. Cancelar = não.');
      S.config.pagamentos.push({ nome: n.trim(), cartao: cartao });
      salvar(); fecharModal(); telaPagamentos();
    };
    cx.appendChild(novo);
    cx.appendChild(el('div', { cls: 'dica' }, 'Em cartão de crédito o app pergunta em qual mês a compra entra. Pix, débito e dinheiro saem no dia.'));
  });
}
function telaCats(tipo) {
  var lista = cats(tipo);
  abrirModal(tipo === 'entrada' ? 'Tipos de entrada' : 'Tipos de gasto', function (cx) {
    lista.forEach(function (c, i) {
      var b = el('button', { cls: 'linha' });
      var usos = S.lanc.filter(function (l) { return l.cat === c; }).length;
      b.appendChild(el('span', null, c));
      b.appendChild(el('span', { style: 'color:#8a93a3;font-size:.8em' }, usos ? usos + ' usos ✎' : '✎'));
      b.onclick = function () {
        var n = prompt('Nome (deixe vazio para apagar):', c);
        if (n === null) return;
        n = n.trim();
        if (!n) {
          if (usos) { alert('Esse tipo está em ' + usos + ' lançamentos. Troque o nome em vez de apagar.'); return; }
          if (confirm('Apagar "' + c + '"?')) { lista.splice(i, 1); salvar(); fecharModal(); telaCats(tipo); }
          return;
        }
        S.lanc.forEach(function (l) { if (l.cat === c) l.cat = n; });
        lista[i] = n; salvar(); fecharModal(); telaCats(tipo);
      };
      cx.appendChild(b);
    });
    var novo = el('button', { cls: 'bt cinza bt-largo', style: 'margin-top:12px' }, '+ Novo tipo');
    novo.onclick = function () {
      var n = prompt('Nome:');
      if (n && n.trim()) { lista.push(n.trim()); salvar(); fecharModal(); telaCats(tipo); }
    };
    cx.appendChild(novo);
  });
}
function telaParcelas() {
  abrirModal('Parcelas em andamento', function (cx) {
    var grupos = {};
    S.lanc.forEach(function (l) {
      if (!l.grupo) return;
      if (!grupos[l.grupo]) grupos[l.grupo] = [];
      grupos[l.grupo].push(l);
    });
    var chaves = Object.keys(grupos).filter(function (g) {
      return grupos[g].some(function (l) { return l.mes >= mesHoje(); });
    });
    if (!chaves.length) { cx.appendChild(el('div', { cls: 'vazio' }, 'Nenhuma parcela em andamento.')); return; }
    chaves.sort(function (a, b) { return grupos[a][0].mes < grupos[b][0].mes ? -1 : 1; });
    chaves.forEach(function (g) {
      var ls = grupos[g].sort(function (a, b) { return a.mes < b.mes ? -1 : 1; });
      var falta = ls.filter(function (l) { return l.mes >= mesHoje(); });
      var somaF = falta.reduce(function (s, l) { return s + l.valor; }, 0);
      var b = el('button', { cls: 'linha' });
      var esq = el('span');
      esq.appendChild(el('span', null, ls[0].cat + (ls[0].obs ? ' · ' + ls[0].obs : '')));
      esq.appendChild(el('em', { style: 'display:block;font-style:normal;font-size:.78em;color:var(--fraco)' },
        'faltam ' + falta.length + ' de ' + ls.length + ' · até ' + nomeMes(ls[ls.length - 1].mes)));
      b.appendChild(esq);
      b.appendChild(el('b', null, rs(somaF)));
      b.onclick = function () {
        if (!confirm('Apagar as parcelas que ainda não venceram de "' + ls[0].cat + '"?\n\nOK = apagar ' + falta.length + ' parcelas futuras.')) return;
        S.lanc = S.lanc.filter(function (l) { return !(l.grupo === g && l.mes >= mesHoje()); });
        salvar(); fecharModal(); render(); toast('Parcelas futuras apagadas.');
      };
      cx.appendChild(b);
    });
    cx.appendChild(el('div', { cls: 'dica' }, 'As parcelas já entram sozinhas em cada mês. Aqui você vê quanto ainda falta pagar.'));
  });
}
function ajuda() {
  abrirModal('Como usar', function (cx) {
    var txt = [
      ['Lançar', 'Na tela Mês, toque em + Entrada (dinheiro que entrou) ou + Saída (dinheiro que saiu). Digite o valor, escolha o que é e salve.'],
      ['Parcelas', 'Em uma saída, digite o valor total e em quantas vezes. O app divide e já coloca uma parcela em cada mês.'],
      ['Cartão', 'Ao escolher um cartão, o app pergunta se a compra entra neste mês ou no mês que vem (fatura).'],
      ['Corrigir', 'Toque no lançamento na lista para editar ou apagar.'],
      ['Guardado', 'Quando sobrar dinheiro, use Guardar. A aba Guardado mostra quanto você tem em cada lugar.'],
      ['Resumo', 'Mostra mês a mês, os gastos por tipo e por forma de pagamento, e a visão de planilha.'],
      ['Cópia', 'Uma vez por mês use Mais > Exportar base completa e guarde o arquivo no WhatsApp ou e-mail.']
    ];
    txt.forEach(function (p) {
      cx.appendChild(el('div', { cls: 'sec' }, p[0]));
      cx.appendChild(el('div', { style: 'font-size:.92em' }, p[1]));
    });
  });
}

/* ---------- inicio ---------- */
function aplicarLetra() { document.body.classList.toggle('grande', !!S.config.letraGrande); }
function iniciar() {
  carregar();
  bkCarregar();
  V.mes = mesHoje();
  aplicarLetra();
  Array.prototype.forEach.call(document.querySelectorAll('.nav button'), function (b) {
    b.onclick = function () { irAba(b.dataset.aba); };
  });
  render();
  bkIniciar();
  /* so pede armazenamento permanente quando instalado no celular (no Chrome nao aparece pergunta) */
  var instalado = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  if (instalado && navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
}
window.MC = { estado: function () { return S; }, V: V, render: render, salvar: salvar,
  totalMes: totalMes, guardadoAte: guardadoAte, gerarCSV: gerarCSV, novoEstado: novoEstado,
  num: num, din: din, somaMes: somaMes, carregar: carregar, normalizar: normalizar,
  bk: function () { return BK; }, bkAtivo: bkAtivo, bkEnviar: bkEnviar, bkTrazer: bkTrazer, bkLerLink: bkLerLink,
  bkCarregar: bkCarregar, bkHash: bkHash, bkStatus: bkStatus, bkIniciar: bkIniciar, bkResolverMaior: bkResolverMaior,
  _testeUrl: function (u) { if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) BACKUP_URL = u; } };
iniciar();
})();
