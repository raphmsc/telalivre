/*
 * Componentes de interface para controle remoto:
 *   TL.ui (pilha de telas e despacho de teclas), VList, VGrid, FormList,
 *   menu lateral, confirmação, caixa de texto, toast.
 * Listas são virtuais: só os itens visíveis existem no DOM (listas IPTV têm milhares de itens).
 */
TL.ui = (function () {
  var stack = [];
  var modal = null;     // menu/diálogo aberto (recebe as teclas primeiro)
  var root = null;

  function init(rootEl) { root = rootEl; }

  function top() { return stack[stack.length - 1] || null; }

  function push(screen) {
    var cur = top();
    if (cur) { cur.el.classList.add('hidden'); if (cur.onHide) cur.onHide(); }
    stack.push(screen);
    root.appendChild(screen.el);
    if (screen.onShow) screen.onShow();
  }

  function pop() {
    var s = stack.pop();
    if (s) { if (s.onHide) s.onHide(); if (s.destroy) s.destroy(); if (s.el.parentNode) s.el.parentNode.removeChild(s.el); }
    var cur = top();
    if (cur) { cur.el.classList.remove('hidden'); if (cur.onShow) cur.onShow(); }
  }

  function reset(screen) {
    while (stack.length) { var s = stack.pop(); if (s.destroy) s.destroy(); if (s.el.parentNode) s.el.parentNode.removeChild(s.el); }
    push(screen);
  }

  function dispatch(action) {
    if (modal) { modal.onKey(action); return; }
    var s = top();
    if (s && s.onKey && s.onKey(action)) return;
    if (action === 'back') {
      if (stack.length > 1) pop();
      else confirm('Sair do TelaLivre?', function () { TL.platform.exit(); });
    }
  }

  function setModal(m) { modal = m; }

  /* ---------- Toast ---------- */
  var toastTimer = null;
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 3000);
  }

  /* ---------- Menu lateral ---------- */
  // items: [{label, sub?, action: fn, keep?: bool}] ; opts: {subtitle, onClose, index}
  function menu(title, items, opts) {
    opts = opts || {};
    var box = TL.util.el('div', 'menu active');
    box.appendChild(TL.util.el('div', 'mt', title));
    var st = TL.util.el('div', 'ms', opts.subtitle || '');
    box.appendChild(st);
    var listEl = TL.util.el('div', 'vlist');
    box.appendChild(listEl);
    root.appendChild(box);
    var list = new VList(listEl, {
      rowH: 84,
      render: function (it, row) {
        row.innerHTML = '<span class="txt">' + TL.util.esc(it.label) + (it.sub ? '<span class="sub">' + TL.util.esc(it.sub) + '</span>' : '') + '</span>';
      }
    });
    list.setItems(items);
    if (opts.index) list.setIndex(opts.index);
    var m = {
      setSubtitle: function (s) { st.textContent = s; },
      setItems: function (its) { items = its; list.setItems(its); },
      setIndex: function (i) { list.setIndex(i); },
      close: function () {
        if (box.parentNode) box.parentNode.removeChild(box);
        if (modal === m) modal = null;
        if (opts.onClose) opts.onClose();
      },
      onKey: function (a) {
        if (a === 'left' && opts.onLeft) { m.close(); opts.onLeft(); return; }   // volta a um menu anterior
        if (a === 'back' || (a === 'left' && !opts.leftKeeps)) { m.close(); return; }
        if (a === 'enter') {
          var it = items[list.index];
          if (!it) return;
          if (!it.keep) m.close();
          if (it.action) it.action(m);
          return;
        }
        list.onKey(a);
      }
    };
    modal = m;
    return m;
  }

  function confirm(question, onYes) {
    menu(question, [
      { label: 'Sim', action: onYes },
      { label: 'Não' }
    ]);
  }

  /* ---------- Entrada de texto (abre o teclado da TV) ---------- */
  function prompt(label, value, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var d = TL.util.el('div', 'dialog');
      d.innerHTML = '<div class="box"><div class="q"></div><input type="' + (opts.password ? 'password' : 'text') + '"><div class="hint">OK/Enter confirma · Voltar cancela</div></div>';
      d.querySelector('.q').textContent = label;
      var inp = d.querySelector('input');
      inp.value = value || '';
      if (opts.placeholder) inp.placeholder = opts.placeholder;
      root.appendChild(d);
      var done = false;
      function finish(v) {
        if (done) return; done = true;
        inp.blur();
        if (d.parentNode) d.parentNode.removeChild(d);
        modal = null;
        resolve(v);
      }
      inp.addEventListener('keydown', function (e) {
        var k = e.keyCode;
        if (k === 13 || k === 65376) { e.preventDefault(); e.stopPropagation(); finish(inp.value.trim()); }            // Enter / Concluir (Tizen IME)
        else if (k === 27 || k === 10009 || k === 461 || k === 65385) { e.preventDefault(); e.stopPropagation(); finish(null); } // Voltar / Cancelar
        else if (k === 38 || k === 40) { e.preventDefault(); e.stopPropagation(); }
        else e.stopPropagation();
      });
      // Enquanto o diálogo está aberto, teclas fora do input não fazem nada
      modal = { onKey: function (a) { if (a === 'back') finish(null); else if (a === 'enter') inp.focus(); } };
      setTimeout(function () { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { } }, 50);
    });
  }

  /* ---------- Lista vertical virtual ---------- */
  // opts: {rowH, render(item, rowEl, index), onFocus(item, i), onSelect(item, i)}
  function VList(container, opts) {
    this.c = container;
    this.o = opts;
    this.items = [];
    this.index = 0;
    this.first = 0;
    this.rows = [];
    this.selIndex = -1;
    this.c.classList.add('vlist');
  }
  VList.prototype = {
    visible: function () { return Math.max(1, Math.floor((this.c.clientHeight || 800) / this.o.rowH)); },
    setItems: function (items, keepIndex) {
      this.items = items || [];
      if (!keepIndex) { this.index = 0; this.first = 0; }
      this.index = TL.util.clamp(this.index, 0, Math.max(0, this.items.length - 1));
      this.draw();
      this._focusCb();
    },
    setIndex: function (i) { this.index = TL.util.clamp(i, 0, Math.max(0, this.items.length - 1)); this.draw(); this._focusCb(); },
    setSelected: function (i) { this.selIndex = i; this.draw(); },
    current: function () { return this.items[this.index]; },
    refresh: function () { this.draw(); },
    _focusCb: function () { if (this.o.onFocus && this.items.length) this.o.onFocus(this.items[this.index], this.index); },
    draw: function () {
      var vis = this.visible();
      // mantém o foco a uma linha da borda
      if (this.index < this.first + 1) this.first = Math.max(0, this.index - 1);
      if (this.index > this.first + vis - 2) this.first = Math.max(0, this.index - vis + 2);
      this.first = Math.min(this.first, Math.max(0, this.items.length - vis));
      while (this.rows.length < vis) {
        var r = TL.util.el('div', 'vrow');
        r.style.height = (this.o.rowH - 8) + 'px';
        this.c.appendChild(r);
        this.rows.push(r);
      }
      for (var k = 0; k < this.rows.length; k++) {
        var row = this.rows[k], i = this.first + k, it = this.items[i];
        if (!it || k >= vis) { row.style.display = 'none'; continue; }
        row.style.display = '';
        row.style.top = (k * this.o.rowH) + 'px';
        if (row._item !== it) { this.o.render(it, row, i); row._item = it; }
        row.classList.toggle('focus', i === this.index);
        row.classList.toggle('sel', i === this.selIndex);
      }
      if (!this.items.length && this.o.empty) {
        this.c.setAttribute('data-empty', '1');
      }
    },
    redrawItems: function () { this.rows.forEach(function (r) { r._item = null; }); this.draw(); },
    onKey: function (a) {
      var n = this.items.length, vis = this.visible(), old = this.index;
      if (!n) return false;
      if (a === 'up') { if (this.index === 0) return false; this.index--; }
      else if (a === 'down') { if (this.index >= n - 1) return false; this.index++; }
      else if (a === 'chup' || a === 'rw') this.index = Math.max(0, this.index - vis);
      else if (a === 'chdown' || a === 'ff') this.index = Math.min(n - 1, this.index + vis);
      else if (a === 'enter') { if (this.o.onSelect) this.o.onSelect(this.items[this.index], this.index); return true; }
      else return false;
      if (old !== this.index) { this.draw(); this._focusCb(); }
      return true;
    }
  };

  /* ---------- Grade virtual (pôsteres) ---------- */
  // opts: {cols, cardW, cardH, gapX, gapY, render(item, cardEl), onFocus, onSelect}
  function VGrid(container, opts) {
    this.c = container;
    this.o = opts;
    this.items = [];
    this.index = 0;
    this.firstRow = 0;
    this.cards = [];
    this.c.classList.add('vgrid');
    this.c.style.position = 'relative';
    this.c.style.overflow = 'hidden';
  }
  VGrid.prototype = {
    rowsVisible: function () { return Math.max(1, Math.ceil((this.c.clientHeight || 900) / (this.o.cardH + this.o.gapY)) + 0); },
    setItems: function (items) { this.items = items || []; this.index = 0; this.firstRow = 0; this.cards.forEach(function (c) { c._item = null; }); this.draw(); this._focusCb(); },
    current: function () { return this.items[this.index]; },
    _focusCb: function () { if (this.o.onFocus && this.items.length) this.o.onFocus(this.items[this.index], this.index); },
    draw: function () {
      var o = this.o, cols = o.cols, rv = this.rowsVisible();
      var row = Math.floor(this.index / cols);
      var fullRows = Math.max(1, Math.floor((this.c.clientHeight || 900) / (o.cardH + o.gapY)));
      if (row < this.firstRow) this.firstRow = row;
      if (row > this.firstRow + fullRows - 1) this.firstRow = row - fullRows + 1;
      var need = rv * cols;
      while (this.cards.length < need) {
        var c = TL.util.el('div', 'card');
        c.style.width = o.cardW + 'px'; c.style.height = o.cardH + 'px';
        this.c.appendChild(c);
        this.cards.push(c);
      }
      var start = this.firstRow * cols;
      for (var k = 0; k < this.cards.length; k++) {
        var card = this.cards[k], i = start + k, it = this.items[i];
        if (!it || k >= need) { card.style.display = 'none'; continue; }
        card.style.display = '';
        card.style.left = ((k % cols) * (o.cardW + o.gapX) + 8) + 'px';
        card.style.top = (Math.floor(k / cols) * (o.cardH + o.gapY) + 8) + 'px';
        if (card._item !== it) { o.render(it, card, i); card._item = it; }
        card.classList.toggle('focus', i === this.index);
      }
    },
    redrawItems: function () { this.cards.forEach(function (c) { c._item = null; }); this.draw(); },
    onKey: function (a) {
      var n = this.items.length, cols = this.o.cols, old = this.index;
      if (!n) return false;
      if (a === 'left') { if (this.index % cols === 0) return false; this.index--; }
      else if (a === 'right') { if (this.index % cols === cols - 1 || this.index >= n - 1) return false; this.index++; }
      else if (a === 'up') { if (this.index < cols) return false; this.index -= cols; }
      else if (a === 'down') {
        if (Math.floor(this.index / cols) === Math.floor((n - 1) / cols)) return false;
        this.index = Math.min(n - 1, this.index + cols);
      }
      else if (a === 'chdown' || a === 'ff') this.index = Math.min(n - 1, this.index + cols * 3);
      else if (a === 'chup' || a === 'rw') this.index = Math.max(0, this.index - cols * 3);
      else if (a === 'enter') { if (this.o.onSelect) this.o.onSelect(this.items[this.index], this.index); return true; }
      else return false;
      if (old !== this.index) { this.draw(); this._focusCb(); }
      return true;
    }
  };

  /* ---------- Formulário em linhas (login / configurações) ---------- */
  // rows: [{type:'text'|'password'|'choice'|'button'|'info'|'section', label, key, value, options:[{v,l}], action}]
  function FormList(container, rows, onChange) {
    this.c = container;
    this.rows = rows;
    this.onChange = onChange;
    this.index = 0;
    this.els = [];
    this.c.classList.add('form');
    this.render();
    this.index = this._next(-1, 1);
    this.draw();
  }
  FormList.prototype = {
    _focusable: function (r) { return r.type !== 'section' && r.type !== 'info' && !r.hidden; },
    _next: function (from, dir) {
      for (var i = from + dir; i >= 0 && i < this.rows.length; i += dir) if (this._focusable(this.rows[i])) return i;
      return from;
    },
    _val: function (r) {
      if (r.type === 'password') return r.value ? '••••••••' : '(vazio)';
      if (r.type === 'choice') {
        for (var i = 0; i < r.options.length; i++) if (r.options[i].v === r.value) return '‹  ' + r.options[i].l + '  ›';
        return String(r.value);
      }
      if (r.type === 'text') return r.value ? r.value : '(vazio)';
      return r.value == null ? '' : String(r.value);
    },
    render: function () {
      this.c.innerHTML = '';
      this.els = [];
      var self = this;
      this.rows.forEach(function (r) {
        var e = TL.util.el('div', 'frow ' + (r.type === 'button' ? 'button' : r.type === 'section' ? 'section' : ''));
        if (r.hidden) e.classList.add('hidden');
        if (r.type === 'button' || r.type === 'section') e.textContent = r.label;
        else e.innerHTML = '<span class="lbl"></span><span class="val"></span>';
        self.c.appendChild(e);
        self.els.push(e);
      });
      this.draw();
    },
    draw: function () {
      var self = this;
      this.rows.forEach(function (r, i) {
        var e = self.els[i];
        e.classList.toggle('hidden', !!r.hidden);
        if (r.type !== 'button' && r.type !== 'section') {
          e.querySelector('.lbl').textContent = r.label;
          e.querySelector('.val').textContent = self._val(r);
        }
        e.classList.toggle('focus', i === self.index);
      });
      // rolagem simples: mantém o item focado visível
      var fe = this.els[this.index];
      if (fe) {
        var top = fe.offsetTop, h = this.c.parentNode.clientHeight || 1080;
        this.c.style.transform = top > h - 300 ? 'translateY(' + (-(top - h + 300)) + 'px)' : '';
      }
    },
    get: function (key) { for (var i = 0; i < this.rows.length; i++) if (this.rows[i].key === key) return this.rows[i]; return null; },
    onKey: function (a) {
      var r = this.rows[this.index];
      if (a === 'up') { var p = this._next(this.index, -1); if (p === this.index) return false; this.index = p; this.draw(); return true; }
      if (a === 'down') { var n = this._next(this.index, 1); if (n === this.index) return false; this.index = n; this.draw(); return true; }
      if (!r) return false;
      if (r.type === 'choice' && (a === 'left' || a === 'right' || a === 'enter')) {
        var idx = 0;
        for (var i = 0; i < r.options.length; i++) if (r.options[i].v === r.value) idx = i;
        idx = (idx + (a === 'left' ? -1 : 1) + r.options.length) % r.options.length;
        r.value = r.options[idx].v;
        this.draw();
        if (this.onChange) this.onChange(r);
        return true;
      }
      if (a !== 'enter') return false;
      var self = this;
      if (r.type === 'text' || r.type === 'password') {
        prompt(r.label, r.value, { password: r.type === 'password', placeholder: r.placeholder }).then(function (v) {
          if (v === null) return;
          r.value = v;
          self.draw();
          if (self.onChange) self.onChange(r);
        });
        return true;
      }
      if (r.type === 'button' && r.action) { r.action(); return true; }
      return false;
    }
  };

  return {
    init: init, push: push, pop: pop, reset: reset, top: top, dispatch: dispatch, setModal: setModal,
    modalOpen: function () { return !!modal; },
    toast: toast, menu: menu, confirm: confirm, prompt: prompt,
    VList: VList, VGrid: VGrid, FormList: FormList
  };
})();
TL.toast = TL.ui.toast;
