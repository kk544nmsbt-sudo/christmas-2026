(function () {
  var DATA_URL = 'tickets/data.json';
  var STORE = 'xmas-2026-tix';
  var data = null;
  var objectUrls = [];

  function b64(s) {
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function deriveKey(pin, salt, iterations) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']).then(function (material) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
    });
  }

  function decryptBytes(key, ivB64, dataB64) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(ivB64) }, key, b64(dataB64)).then(function (buf) {
      return new Uint8Array(buf);
    });
  }

  function clearUrls() {
    for (var i = 0; i < objectUrls.length; i++) URL.revokeObjectURL(objectUrls[i]);
    objectUrls = [];
  }

  function showError(on) {
    document.querySelectorAll('.pin-error').forEach(function (el) {
      el.hidden = !on;
    });
  }

  function setBusy(on) {
    document.querySelectorAll('.pin-form button').forEach(function (btn) {
      btn.disabled = on;
    });
  }

  function render(shows) {
    document.querySelectorAll('.tickets').forEach(function (box) {
      var name = box.getAttribute('data-show');
      var show = shows[name];
      var grid = box.querySelector('.tickets-grid');
      var lock = box.querySelector('.tickets-lock');
      if (!show || !grid) return;
      grid.innerHTML = '';
      show.forEach(function (t) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ticket-card';
        var img = document.createElement('img');
        img.src = t.url;
        img.alt = t.alt;
        img.width = 800;
        img.height = 800;
        var label = document.createElement('span');
        label.textContent = t.note ? (t.seat + ' · ' + t.note) : t.seat;
        btn.appendChild(img);
        btn.appendChild(label);
        btn.addEventListener('click', function () { openZoom(t.url, label.textContent, t.alt); });
        grid.appendChild(btn);
      });
      if (lock) lock.hidden = true;
      grid.hidden = false;
    });
  }

  function unlock(pin) {
    if (!data || !pin) return Promise.resolve(false);
    setBusy(true);
    return deriveKey(pin, b64(data.salt), data.iterations).then(function (key) {
      return decryptBytes(key, data.check.iv, data.check.data).then(function (bytes) {
        if (new TextDecoder().decode(bytes) !== data.check.expect) return false;
        clearUrls();
        var jobs = [];
        var shows = {};
        Object.keys(data.shows).forEach(function (name) {
          shows[name] = [];
          data.shows[name].items.forEach(function (t, idx) {
            jobs.push(decryptBytes(key, t.iv, t.data).then(function (png) {
              var url = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
              objectUrls.push(url);
              shows[name][idx] = { seat: t.seat, note: t.note || '', alt: t.alt, url: url };
            }));
          });
        });
        return Promise.all(jobs).then(function () {
          render(shows);
          try { sessionStorage.setItem(STORE, pin); } catch (e) {}
          showError(false);
          return true;
        });
      });
    }).catch(function () {
      return false;
    }).then(function (ok) {
      setBusy(false);
      if (!ok) showError(true);
      return ok;
    });
  }

  function openZoom(url, label, alt) {
    var zoom = document.querySelector('.ticket-zoom');
    if (!zoom) return;
    var img = zoom.querySelector('img');
    var cap = zoom.querySelector('.ticket-zoom-label');
    img.src = url;
    img.alt = alt || '';
    cap.textContent = label || '';
    zoom.hidden = false;
    document.body.classList.add('ticket-zoom-open');
  }

  function closeZoom() {
    var zoom = document.querySelector('.ticket-zoom');
    if (!zoom || zoom.hidden) return;
    zoom.hidden = true;
    zoom.querySelector('img').src = '';
    document.body.classList.remove('ticket-zoom-open');
  }

  function onSubmit(e) {
    e.preventDefault();
    var input = e.currentTarget.querySelector('.pin-input');
    var pin = input ? String(input.value || '').trim() : '';
    unlock(pin);
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    document.querySelectorAll('.pin-form').forEach(function (form) {
      form.addEventListener('submit', onSubmit);
    });
    var zoom = document.querySelector('.ticket-zoom');
    if (zoom) {
      zoom.addEventListener('click', function (e) {
        if (e.target === zoom || e.target.closest('.ticket-zoom-close')) closeZoom();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeZoom();
    });

    fetch(DATA_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('tickets');
      return r.json();
    }).then(function (json) {
      data = json;
      var saved = '';
      try { saved = sessionStorage.getItem(STORE) || ''; } catch (e) {}
      if (saved) return unlock(saved);
    }).catch(function () {});
  });
})();
