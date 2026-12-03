(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  const ui = {
    activeMemberId: null,
    activeTab: 'home',
    selectedYear: new Date().getFullYear(),
    selectedMonth: new Date().getMonth() + 1,
    walksFilter: 'all',
    expandedMaps: Object.create(null),
    modalState: null
  };

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3200);
  }

  function getActiveMember() {
    const state = AppDixie.Storage.getState();
    return state.members.find(function (m) {
      return m.id === ui.activeMemberId;
    }) || null;
  }

  function getChildren() {
    return AppDixie.Storage.getState().members.filter(function (m) {
      return m.role === 'child';
    });
  }

  function getMemberById(id) {
    return AppDixie.Storage.getState().members.find(function (m) {
      return m.id === id;
    }) || null;
  }

  function formatTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return (
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }

  function formatDisplayDate(dateKey) {
    if (!dateKey) return '';
    const parts = dateKey.split('-');
    if (parts.length !== 3) return dateKey;
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }

  function registerServiceWorkerIfSupported() {
    const isSecureLocal =
      global.location.protocol === 'https:' ||
      global.location.hostname === 'localhost' ||
      global.location.hostname === '127.0.0.1';
    if (isSecureLocal && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  /* ============================
     SHELL & NAVIGATION
     ============================ */

  function renderApp() {
    const member = getActiveMember();
    const topBar = document.getElementById('top-bar');
    const bottomNav = document.getElementById('bottom-nav');
    const main = document.getElementById('app-main');
    const state = AppDixie.Storage.getState();

    if (!member) {
      topBar.classList.add('hidden');
      bottomNav.classList.add('hidden');
      renderLoginScreen(main);
      return;
    }

    topBar.classList.remove('hidden');
    bottomNav.classList.remove('hidden');

    document.getElementById('active-user-emoji').textContent = member.avatarEmoji;
    document.getElementById('active-user-name').textContent = member.name;

    const isCloud = !!(state.settings.supabase && state.settings.supabase.enabled);
    const modeDot = document.getElementById('mode-dot');
    const modeLabel = document.getElementById('mode-label');
    modeDot.className = 'mode-dot' + (isCloud ? ' cloud' : '');
    modeLabel.textContent = isCloud ? 'Nube (Supabase)' : 'Modo Local';

    const syncBtn = document.getElementById('cloud-sync-btn');
    if (syncBtn) {
      syncBtn.classList.toggle('hidden', !isCloud);
    }

    const adminTabBtn = document.getElementById('nav-admin');
    if (member.role === 'parent') {
      adminTabBtn.classList.remove('hidden');
    } else {
      adminTabBtn.classList.add('hidden');
      if (ui.activeTab === 'admin') ui.activeTab = 'home';
    }

    const navBtns = bottomNav.querySelectorAll('.nav-item');
    navBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === ui.activeTab);
    });

    if (ui.activeTab === 'home') {
      renderHomeTab(main);
    } else if (ui.activeTab === 'balance') {
      renderBalanceTab(main);
    } else if (ui.activeTab === 'walks') {
      renderWalksTab(main);
    } else if (ui.activeTab === 'admin') {
      renderAdminTab(main);
    }
  }

  /* ============================
     LOGIN & PIN MODAL
     ============================ */

  function renderLoginScreen(container) {
    const state = AppDixie.Storage.getState();
    const cardsHtml = state.members
      .map(function (m) {
        const isParent = m.role === 'parent';
        const roleLabel = isParent
          ? 'Padre / Madre (Admin)'
          : 'Paga: ' + AppDixie.Allowance.formatCurrency(m.monthlyAllowance) + '/mes';
        return (
          '<button class="profile-card" data-login-id="' +
          escapeHtml(m.id) +
          '" type="button">' +
          '<div class="avatar-circle" style="background:' +
          escapeHtml(m.softBg) +
          ';color:' +
          escapeHtml(m.color) +
          ';">' +
          escapeHtml(m.avatarEmoji) +
          '</div>' +
          '<div class="profile-name">' +
          escapeHtml(m.name) +
          '</div>' +
          '<div class="profile-role">' +
          escapeHtml(roleLabel) +
          '</div>' +
          '</button>'
        );
      })
      .join('');

    container.innerHTML =
      '<div class="login-screen">' +
      '  <div class="login-hero">' +
      '    <img src="./assets/dixie-icon.svg" alt="Dixie" />' +
      '    <h1>App-Dixie 🐾</h1>' +
      '    <p>Elige quién eres para registrar el paseo de Dixie o consultar las pagas.</p>' +
      '  </div>' +
      '  <div class="profile-grid">' +
      cardsHtml +
      '  </div>' +
      '  <div class="pin-hint-box">' +
      '    <strong>PINs iniciales:</strong> Emma <code>1111</code> · Clara <code>2222</code> · Matías <code>3333</code> · Papá/Mamá <code>0000</code><br />' +
      '    <span>Puedes cambiarlos luego desde el panel de Padres.</span>' +
      '  </div>' +
      '</div>';

    container.querySelectorAll('[data-login-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-login-id');
        openPinModal(id);
      });
    });
  }

  function openPinModal(memberId) {
    const target = getMemberById(memberId);
    if (!target) return;
    let entered = '';

    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.remove('hidden');

    function drawPin() {
      const dots = [0, 1, 2, 3]
        .map(function (idx) {
          return '<div class="pin-dot' + (idx < entered.length ? ' filled' : '') + '"></div>';
        })
        .join('');

      modalRoot.innerHTML =
        '<div class="modal-sheet">' +
        '  <div class="modal-header">' +
        '    <h2 class="modal-title">' +
        escapeHtml(target.avatarEmoji + ' Hola, ' + target.name) +
        '    </h2>' +
        '    <button type="button" class="icon-circle-btn" id="close-pin-modal">✕</button>' +
        '  </div>' +
        '  <p style="margin:0;color:var(--text-muted);font-size:14px;text-align:center;">Introduce tu PIN de 4 dígitos</p>' +
        '  <div id="pin-dots" class="pin-dots">' +
        dots +
        '  </div>' +
        '  <div class="keypad-grid">' +
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Borrar', '0', '✕']
          .map(function (k) {
            return (
              '<button type="button" class="key-btn" data-key="' +
              k +
              '">' +
              (k === 'Borrar' ? '⌫' : k) +
              '</button>'
            );
          })
          .join('') +
        '  </div>' +
        '</div>';

      document.getElementById('close-pin-modal').addEventListener('click', closeModal);
      modalRoot.querySelectorAll('.key-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const val = btn.getAttribute('data-key');
          if (val === '✕') {
            closeModal();
            return;
          }
          if (val === 'Borrar') {
            entered = entered.slice(0, -1);
            drawPin();
            return;
          }
          if (entered.length < 4) {
            entered += val;
            drawPin();
            if (entered.length === 4) {
              if (entered === String(target.pin)) {
                ui.activeMemberId = target.id;
                ui.activeTab = 'home';
                try {
                  global.localStorage.setItem(AppDixie.CONFIG.ACTIVE_MEMBER_KEY, target.id);
                } catch (e) {}
                closeModal();
                renderApp();
                showToast('¡Bienvenido/a, ' + target.name + '!', 'success');
                syncNotificationsNow();
              } else {
                const dotsEl = document.getElementById('pin-dots');
                if (dotsEl) dotsEl.classList.add('shake');
                showToast('PIN incorrecto. Inténtalo de nuevo.', 'error');
                setTimeout(function () {
                  entered = '';
                  drawPin();
                }, 360);
              }
            }
          }
        });
      });
    }

    drawPin();
  }

  function closeModal() {
    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
    ui.modalState = null;
  }

  /* ============================
     HOME ("HOY") TAB
     ============================ */

  function renderHomeTab(container) {
    const state = AppDixie.Storage.getState();
    const Allowance = AppDixie.Allowance;
    const member = getActiveMember();
    const children = getChildren();
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const todayKey = Allowance.formatLocalDate(now);

    const summaries = children.map(function (c) {
      return {
        child: c,
        summary: Allowance.calculateMonthlySummary({
          member: c,
          year: curYear,
          month: curMonth,
          walks: state.walks,
          exemptions: state.exemptions,
          referenceDate: now,
          trackingStartDate: state.settings.trackingStartDate
        }),
        streak: Allowance.calculateStreak({
          memberId: c.id,
          member: c,
          walks: state.walks,
          exemptions: state.exemptions,
          referenceDate: now,
          trackingStartDate: state.settings.trackingStartDate
        })
      };
    });

    let heroHtml = '';
    if (member.role === 'child') {
      const mine = summaries.find(function (s) { return s.child.id === member.id; });
      const todayDone = mine.summary.todayStatus === 'done';
      const todayExempt = mine.summary.todayStatus === 'exempt';

      let statusText = 'Hoy todavía falta sacar a Dixie 🐾';
      let ctaLabel = '📸 Registrar Paseo de Hoy';
      if (todayDone) {
        statusText = '✅ ¡Paseo de hoy completado!';
        ctaLabel = '📸 Añadir otra foto de paseo hoy';
      } else if (todayExempt) {
        statusText = '🛡️ Hoy estás exento/a por los padres';
      }

      heroHtml =
        '<div class="card hero-card" style="background:linear-gradient(135deg,' +
        escapeHtml(member.color) +
        ' 0%, #2563EB 100%);">' +
        '  <div class="hero-top">' +
        '    <div>' +
        '      <div class="hero-greeting">Saldo de ' +
        escapeHtml(Allowance.getMonthLabel(curYear, curMonth)) +
        '</div>' +
        '      <div class="hero-balance">' +
        escapeHtml(Allowance.formatCurrency(mine.summary.balance)) +
        '</div>' +
        '      <div class="hero-meta">De ' +
        escapeHtml(Allowance.formatCurrency(mine.summary.monthlyAllowance)) +
        ' · ' +
        statusText +
        '</div>' +
        '    </div>' +
        '    <div class="streak-pill">🔥 ' +
        mine.streak +
        ' días</div>' +
        '  </div>' +
        '  <button id="open-walk-cta" class="btn btn-block btn-cta-white" type="button">' +
        ctaLabel +
        '  </button>' +
        '</div>';
    } else {
      const doneCount = summaries.filter(function (s) {
        return s.summary.todayStatus === 'done' || s.summary.todayStatus === 'exempt';
      }).length;
      const totalPayroll = summaries.reduce(function (acc, s) {
        return acc + s.summary.balance;
      }, 0);

      heroHtml =
        '<div class="card hero-card">' +
        '  <div class="hero-top">' +
        '    <div>' +
        '      <div class="hero-greeting">Resumen familiar de hoy (' +
        escapeHtml(formatDisplayDate(todayKey)) +
        ')</div>' +
        '      <div class="hero-balance">' +
        doneCount +
        ' / ' +
        summaries.length +
        ' paseos</div>' +
        '      <div class="hero-meta">Pagas acumuladas este mes: <strong>' +
        escapeHtml(Allowance.formatCurrency(totalPayroll)) +
        '</strong></div>' +
        '    </div>' +
        '    <div class="streak-pill">🛡️ Padres</div>' +
        '  </div>' +
        '  <button id="open-walk-cta" class="btn btn-block btn-cta-white" type="button">' +
        '    📸 Registrar Paseo (foto + GPS)' +
        '  </button>' +
        '</div>';
    }

    const rowsHtml = summaries
      .map(function (item) {
        const c = item.child;
        const sum = item.summary;
        const todayEntry = sum.days.find(function (d) { return d.dateKey === todayKey; });
        const todayWalk = todayEntry ? todayEntry.walk : null;

        let badge = '<span class="badge badge-pending">⏳ Pendiente</span>';
        if (sum.todayStatus === 'done') {
          const timeStr = todayWalk ? ' · ' + formatTime(todayWalk.createdAt) : '';
          badge = '<span class="badge badge-done">✅ Hecho' + escapeHtml(timeStr) + '</span>';
        } else if (sum.todayStatus === 'exempt') {
          badge = '<span class="badge badge-exempt">🛡️ Exento</span>';
        } else if (sum.todayStatus === 'today_rejected') {
          badge = '<span class="badge badge-rejected">⚠️ Rechazado hoy</span>';
        }

        return (
          '<div class="child-row">' +
          '  <div class="child-info">' +
          '    <div class="avatar-circle avatar-sm" style="background:' +
          escapeHtml(c.softBg) +
          ';color:' +
          escapeHtml(c.color) +
          ';">' +
          escapeHtml(c.avatarEmoji) +
          '    </div>' +
          '    <div>' +
          '      <div class="child-name">' +
          escapeHtml(c.name) +
          '</div>' +
          '      <div class="child-sub">Saldo: <strong>' +
          escapeHtml(Allowance.formatCurrency(sum.balance)) +
          '</strong> · 🔥 ' +
          item.streak +
          'd · (-' +
          c.dailyPenalty +
          ' €/día)</div>' +
          '    </div>' +
          '  </div>' +
          '  <div>' +
          badge +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    const dayOneTip =
      now.getDate() === 1 && state.walks.length === 0
        ? '<div class="info-banner">' +
          '<strong>💡 Primer día del mes:</strong> Los días solo descuentan paga cuando terminan sin paseo. ' +
          (member.role === 'parent'
            ? 'En la pestaña <strong>Padres</strong> puedes pulsar <em>"Cargar datos de ejemplo"</em> para ver cómo queda un mes completo con descuentos.'
            : '¡Saca hoy a Dixie con foto y GPS para estrenar tu racha!') +
          '</div>'
        : '';

    const remCfg = Object.assign(
      {},
      AppDixie.CONFIG.DEFAULT_SETTINGS.reminders,
      state.settings.reminders || {}
    );
    const notifPerm = AppDixie.Notifications.getPermissionStatus();
    const notifPromptHtml =
      remCfg.enabled && notifPerm === 'default'
        ? '<div class="notif-prompt-bar">' +
          '  <div style="font-size:13px;">' +
          '    <strong>🔔 Activa avisos en este móvil</strong><br />' +
          '    <span style="color:var(--text-muted);font-size:12px;">' +
          (member.role === 'parent'
            ? 'Parte diario a las ' + escapeHtml(remCfg.parentReportTime) + 'h si falta alguien'
            : 'Aviso a las ' + escapeHtml(remCfg.childWarningTime) + 'h y ultimátum a las ' + escapeHtml(remCfg.childUltimatumTime) + 'h') +
          '</span>' +
          '  </div>' +
          '  <button type="button" id="home-enable-notif-btn" class="btn btn-primary btn-sm">Activar</button>' +
          '</div>'
        : '';

    const alertEval = AppDixie.Notifications.evaluateDueAlerts({
      activeMember: member,
      members: state.members,
      walks: state.walks,
      exemptions: state.exemptions,
      reminders: remCfg,
      now: now
    });

    let activeAlertHtml = '';
    if (alertEval.activeBanner) {
      const b = alertEval.activeBanner;
      if (member.role === 'child') {
        activeAlertHtml =
          '<div class="alert-banner ' +
          escapeHtml(b.urgency) +
          '" id="home-alert-banner">' +
          '  <div class="alert-banner-title"><span>' +
          escapeHtml(b.title) +
          '</span></div>' +
          '  <div class="alert-banner-body">' +
          escapeHtml(b.body) +
          '</div>' +
          '  <button type="button" id="banner-walk-cta" class="btn btn-primary btn-sm">🐾 ¡Sacar a Dixie ahora!</button>' +
          '</div>';
      } else if (member.role === 'parent' && b.hasPending) {
        const waBtns = alertEval.pendingChildren
          .map(function (c) {
            const funny = AppDixie.Notifications.pickFunnyUltimatum(c, now.getDate() + c.id.charCodeAt(0));
            return (
              '<a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="https://wa.me/?text=' +
              encodeURIComponent(funny.body) +
              '" target="_blank" rel="noopener noreferrer">📲 Ultimátum a ' +
              escapeHtml(c.name) +
              '</a>'
            );
          })
          .join('');
        activeAlertHtml =
          '<div class="alert-banner parent-report" id="home-alert-banner">' +
          '  <div class="alert-banner-title"><span>' +
          escapeHtml(b.title) +
          '</span></div>' +
          '  <div class="alert-banner-body">' +
          escapeHtml(b.body) +
          '</div>' +
          '  <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
          waBtns +
          '</div>' +
          '</div>';
      }
    }

    container.innerHTML =
      heroHtml +
      activeAlertHtml +
      notifPromptHtml +
      dayOneTip +
      '<div class="section-title">Estado de Dixie hoy</div>' +
      '<div class="card">' +
      rowsHtml +
      '</div>' +
      '<div class="card" style="background:var(--surface-soft);">' +
      '  <div style="font-weight:700;font-size:14px;margin-bottom:4px;">📋 Reglas y avisos diarios</div>' +
      '  <div style="font-size:13px;color:var(--text-muted);">' +
      '    • 1 paseo al día por cada hijo (a cualquier hora) con <strong>foto + GPS</strong>.<br />' +
      '    • Ciclo del día 1 al último día del mes · Saldo mínimo 0 €.<br />' +
      '    • 🔔 Avisos: hijos <strong>' +
      escapeHtml(remCfg.childWarningTime) +
      'h</strong> (antes de 20h) · Papá y Mamá <strong>' +
      escapeHtml(remCfg.parentReportTime) +
      'h</strong> · Ultimátum gracioso <strong>' +
      escapeHtml(remCfg.childUltimatumTime) +
      'h</strong> (antes de 22h).' +
      '  </div>' +
      '</div>';

    document.getElementById('open-walk-cta').addEventListener('click', function () {
      const defaultChildId = member.role === 'child' ? member.id : children[0].id;
      openLogWalkModal(defaultChildId);
    });

    const bannerWalkBtn = document.getElementById('banner-walk-cta');
    if (bannerWalkBtn) {
      bannerWalkBtn.addEventListener('click', function () {
        openLogWalkModal(member.id);
      });
    }

    const enableNotifBtn = document.getElementById('home-enable-notif-btn');
    if (enableNotifBtn) {
      enableNotifBtn.addEventListener('click', async function () {
        const res = await AppDixie.Notifications.requestPermission();
        if (res === 'granted') {
          showToast('¡Notificaciones activadas en este móvil!', 'success');
          syncNotificationsNow();
        } else if (res === 'denied') {
          showToast('Permiso bloqueado. Actívalo en los ajustes del navegador.', 'error');
        } else {
          showToast('Este navegador no soporta notificaciones nativas.', 'error');
        }
        renderApp();
      });
    }
  }

  /* ============================
     LOG WALK MODAL (PHOTO + GPS)
     ============================ */

  function openLogWalkModal(initialChildId) {
    const member = getActiveMember();
    const children = getChildren();
    const state = AppDixie.Storage.getState();

    const walkDraft = {
      memberId: initialChildId,
      location: null,
      gpsLoading: false,
      gpsError: null,
      photoDataUrl: null,
      photoSizeKB: 0,
      note: ''
    };

    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.remove('hidden');

    function renderWalkModal() {
      const selectedChild = getMemberById(walkDraft.memberId) || children[0];
      const home = state.settings.homeLocation;
      const distMeters =
        walkDraft.location && home
          ? AppDixie.Allowance.haversineMeters(
              home.lat,
              home.lng,
              walkDraft.location.lat,
              walkDraft.location.lng
            )
          : null;

      const gpsReady = !!walkDraft.location;
      const photoReady = !!walkDraft.photoDataUrl;
      const canSave = gpsReady && photoReady;

      const childSelectHtml =
        member.role === 'parent'
          ? '<div class="form-group">' +
            '  <label class="form-label" for="walk-child-select">¿Quién pasea a Dixie?</label>' +
            '  <select id="walk-child-select" class="form-control">' +
            children
              .map(function (c) {
                return (
                  '<option value="' +
                  escapeHtml(c.id) +
                  '"' +
                  (c.id === walkDraft.memberId ? ' selected' : '') +
                  '>' +
                  escapeHtml(c.avatarEmoji + ' ' + c.name) +
                  '</option>'
                );
              })
              .join('') +
            '  </select>' +
            '</div>'
          : '<div style="margin-bottom:12px;font-size:14px;color:var(--text-muted);">Paseo de: <strong>' +
            escapeHtml(selectedChild.avatarEmoji + ' ' + selectedChild.name) +
            '</strong></div>';

      let gpsStatusHtml = '';
      if (walkDraft.gpsLoading) {
        gpsStatusHtml = '<div style="font-size:13px;color:var(--primary);">📡 Buscando señal GPS...</div>';
      } else if (walkDraft.location) {
        gpsStatusHtml =
          '<div style="font-size:13px;color:#15803d;font-weight:600;">' +
          '✅ Ubicación guardada (' +
          walkDraft.location.lat +
          ', ' +
          walkDraft.location.lng +
          ')' +
          (walkDraft.location.isSimulated ? ' · <em>GPS de prueba</em>' : '') +
          (distMeters !== null
            ? '<br />📍 A <strong>' + AppDixie.Allowance.formatDistance(distMeters) + '</strong> de casa'
            : '') +
          '</div>';
      } else if (walkDraft.gpsError) {
        gpsStatusHtml =
          '<div style="font-size:12.5px;color:var(--danger);margin-bottom:8px;">⚠️ ' +
          escapeHtml(walkDraft.gpsError) +
          '</div>';
      } else {
        gpsStatusHtml =
          '<div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">Pulsa para capturar tu ubicación actual.</div>';
      }

      modalRoot.innerHTML =
        '<div class="modal-sheet">' +
        '  <div class="modal-header">' +
        '    <h2 class="modal-title">Registrar Paseo de Dixie 🐾</h2>' +
        '    <button type="button" class="icon-circle-btn" id="close-walk-modal">✕</button>' +
        '  </div>' +
        childSelectHtml +
        '  <div class="step-box' +
        (gpsReady ? ' ready' : '') +
        '">' +
        '    <div class="step-head">' +
        '      <span>1. Geolocalización (GPS)</span>' +
        '      <span>' +
        (gpsReady ? '✅ Listo' : 'Obligatorio') +
        '</span>' +
        '    </div>' +
        gpsStatusHtml +
        '    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">' +
        '      <button type="button" class="btn btn-secondary btn-sm" id="btn-real-gps">📍 Capturar GPS</button>' +
        '      <button type="button" class="btn btn-secondary btn-sm" id="btn-sim-gps">🧪 GPS de prueba (PC)</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="step-box' +
        (photoReady ? ' ready' : '') +
        '">' +
        '    <div class="step-head">' +
        '      <span>2. Foto de Dixie en el paseo</span>' +
        '      <span>' +
        (photoReady ? '✅ ' + walkDraft.photoSizeKB + ' KB' : 'Obligatorio') +
        '</span>' +
        '    </div>' +
        '    <input id="walk-photo-input" class="file-input-hidden" type="file" accept="image/*" capture="environment" />' +
        '    <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '      <button type="button" class="btn btn-secondary btn-sm" id="btn-camera-photo">📷 Hacer / Elegir Foto</button>' +
        '      <button type="button" class="btn btn-secondary btn-sm" id="btn-demo-photo">🎨 Foto de prueba (PC)</button>' +
        '    </div>' +
        (walkDraft.photoDataUrl
          ? '<img class="photo-preview" src="' + walkDraft.photoDataUrl + '" alt="Previsualización del paseo" />'
          : '') +
        '  </div>' +
        '  <div class="form-group">' +
        '    <label class="form-label" for="walk-note-input">Nota opcional (ej. Parque del Retiro)</label>' +
        '    <input id="walk-note-input" class="form-control" type="text" maxlength="100" placeholder="Opcional..." value="' +
        escapeHtml(walkDraft.note) +
        '" />' +
        '  </div>' +
        '  <button type="button" id="save-walk-btn" class="btn btn-primary btn-block"' +
        (canSave ? '' : ' disabled') +
        '>' +
        (canSave ? '✅ Guardar Paseo Válido' : 'Falta Foto y GPS para guardar') +
        '  </button>' +
        '</div>';

      document.getElementById('close-walk-modal').addEventListener('click', closeModal);

      const childSel = document.getElementById('walk-child-select');
      if (childSel) {
        childSel.addEventListener('change', function () {
          walkDraft.memberId = childSel.value;
        });
      }

      document.getElementById('walk-note-input').addEventListener('input', function (e) {
        walkDraft.note = e.target.value;
      });

      document.getElementById('btn-real-gps').addEventListener('click', triggerRealGps);

      document.getElementById('btn-sim-gps').addEventListener('click', function () {
        walkDraft.gpsLoading = false;
        walkDraft.gpsError = null;
        walkDraft.location = AppDixie.Media.createSimulatedLocation(state.settings.homeLocation);
        renderWalkModal();
      });

      document.getElementById('btn-camera-photo').addEventListener('click', function () {
        document.getElementById('walk-photo-input').click();
      });

      document.getElementById('walk-photo-input').addEventListener('change', async function (ev) {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        try {
          const compressed = await AppDixie.Media.compressImageFile(file);
          walkDraft.photoDataUrl = compressed.dataUrl;
          walkDraft.photoSizeKB = compressed.sizeKB;
          renderWalkModal();
        } catch (err) {
          showToast(err.message || 'Error procesando la foto', 'error');
        }
      });

      document.getElementById('btn-demo-photo').addEventListener('click', function () {
        const now = new Date();
        const distLabel =
          walkDraft.location && home
            ? AppDixie.Allowance.formatDistance(
                AppDixie.Allowance.haversineMeters(
                  home.lat,
                  home.lng,
                  walkDraft.location.lat,
                  walkDraft.location.lng
                )
              ) + ' de casa'
            : 'Paseo en el parque';
        const gen = AppDixie.Media.generateDemoPhotoDataUrl({
          childName: selectedChild.name,
          dateLabel: formatDisplayDate(AppDixie.Allowance.formatLocalDate(now)),
          timeLabel: formatTime(now.toISOString()),
          distanceLabel: distLabel,
          accentColor: selectedChild.color
        });
        walkDraft.photoDataUrl = gen.dataUrl;
        walkDraft.photoSizeKB = gen.sizeKB;
        renderWalkModal();
      });

      document.getElementById('save-walk-btn').addEventListener('click', async function () {
        if (!walkDraft.location || !walkDraft.photoDataUrl) return;
        const btn = document.getElementById('save-walk-btn');
        btn.disabled = true;
        btn.textContent = 'Guardando paseo...';

        const now = new Date();
        const dist = home
          ? AppDixie.Allowance.haversineMeters(
              home.lat,
              home.lng,
              walkDraft.location.lat,
              walkDraft.location.lng
            )
          : null;

        try {
          await AppDixie.Storage.addWalk(
            {
              memberId: walkDraft.memberId,
              dateKey: AppDixie.Allowance.formatLocalDate(now),
              createdAt: now.toISOString(),
              lat: walkDraft.location.lat,
              lng: walkDraft.location.lng,
              accuracy: walkDraft.location.accuracy,
              isSimulatedGps: !!walkDraft.location.isSimulated,
              distanceMeters: dist,
              status: 'valid',
              note: walkDraft.note.trim(),
              photoSizeKB: walkDraft.photoSizeKB,
              manualEntry: false
            },
            walkDraft.photoDataUrl
          );
          closeModal();
          renderApp();
          showToast('¡Paseo de ' + selectedChild.name + ' registrado y validado!', 'success');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = '✅ Guardar Paseo Válido';
          showToast(err.message || 'Error al guardar paseo', 'error');
        }
      });
    }

    function triggerRealGps() {
      walkDraft.gpsLoading = true;
      walkDraft.gpsError = null;
      renderWalkModal();
      AppDixie.Media.captureGeolocation()
        .then(function (loc) {
          walkDraft.gpsLoading = false;
          walkDraft.location = loc;
          renderWalkModal();
        })
        .catch(function (err) {
          walkDraft.gpsLoading = false;
          walkDraft.gpsError = err.message;
          renderWalkModal();
        });
    }

    renderWalkModal();
  }

  /* ============================
     BALANCE & CALENDAR TAB
     ============================ */

  function renderBalanceTab(container) {
    const state = AppDixie.Storage.getState();
    const Allowance = AppDixie.Allowance;
    const active = getActiveMember();
    let children = getChildren();

    // Put active child first if a child is logged in
    if (active && active.role === 'child') {
      children = children.slice().sort(function (a, b) {
        if (a.id === active.id) return -1;
        if (b.id === active.id) return 1;
        return 0;
      });
    }

    const now = new Date();
    const year = ui.selectedYear;
    const month = ui.selectedMonth;
    const firstWeekdayIdx = Allowance.getMondayFirstDayIndex(year, month, 1);

    const cardsHtml = children
      .map(function (c) {
        const sum = Allowance.calculateMonthlySummary({
          member: c,
          year: year,
          month: month,
          walks: state.walks,
          exemptions: state.exemptions,
          referenceDate: now,
          trackingStartDate: state.settings.trackingStartDate
        });
        const streak = Allowance.calculateStreak({
          memberId: c.id,
          member: c,
          walks: state.walks,
          exemptions: state.exemptions,
          referenceDate: now,
          trackingStartDate: state.settings.trackingStartDate
        });

        const emptySlots = new Array(firstWeekdayIdx)
          .fill('<div class="cal-day empty"></div>')
          .join('');

        const dayCells = sum.days
          .map(function (d) {
            let dot = '';
            if (d.status === 'done') dot = '✓';
            else if (d.status === 'missed' || d.status === 'rejected') dot = '✕';
            else if (d.status === 'exempt') dot = '🛡';
            else if (d.status === 'today_pending') dot = '•';

            return (
              '<button type="button" class="cal-day ' +
              escapeHtml(d.status) +
              '" data-cal-member="' +
              escapeHtml(c.id) +
              '" data-cal-date="' +
              escapeHtml(d.dateKey) +
              '">' +
              '<span>' +
              d.day +
              '</span>' +
              '<span class="cal-dot">' +
              dot +
              '</span>' +
              '</button>'
            );
          })
          .join('');

        return (
          '<div class="card">' +
          '  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
          '    <div style="display:flex;align-items:center;gap:10px;">' +
          '      <div class="avatar-circle avatar-sm" style="background:' +
          escapeHtml(c.softBg) +
          ';color:' +
          escapeHtml(c.color) +
          ';">' +
          escapeHtml(c.avatarEmoji) +
          '      </div>' +
          '      <div>' +
          '        <div style="font-weight:800;font-size:16px;">' +
          escapeHtml(c.name) +
          '        </div>' +
          '        <div style="font-size:12.5px;color:var(--text-muted);">Paga: ' +
          escapeHtml(Allowance.formatCurrency(sum.monthlyAllowance)) +
          ' · Penalización: -' +
          sum.dailyPenalty +
          ' €/día' +
          (c.exemptWeekdays && c.exemptWeekdays.length
            ? '<br />🗓️ Libre fijo: <strong>' + escapeHtml(Allowance.formatExemptWeekdays(c.exemptWeekdays)) + '</strong>'
            : '') +
          '</div>' +
          '      </div>' +
          '    </div>' +
          '    <div style="text-align:right;">' +
          '      <div style="font-size:24px;font-weight:800;color:' +
          escapeHtml(c.color) +
          ';">' +
          escapeHtml(Allowance.formatCurrency(sum.balance)) +
          '      </div>' +
          '      <div style="font-size:11.5px;color:var(--text-muted);">🔥 Racha: ' +
          streak +
          'd</div>' +
          '    </div>' +
          '  </div>' +
          '  <div class="progress-track">' +
          '    <div class="progress-fill" style="width:' +
          sum.percentRemaining +
          '%;background:' +
          escapeHtml(c.color) +
          ';"></div>' +
          '  </div>' +
          '  <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:12.5px;margin-bottom:12px;">' +
          '    <span class="badge badge-done">✅ ' +
          sum.doneDays +
          ' hechos</span>' +
          '    <span class="badge badge-rejected">❌ ' +
          sum.missedDays +
          ' fallados (-' +
          escapeHtml(Allowance.formatCurrency(sum.effectiveDeduction)) +
          ')</span>' +
          (sum.exemptDays > 0
            ? '<span class="badge badge-exempt">🛡️ ' + sum.exemptDays + ' exentos</span>'
            : '') +
          '  </div>' +
          '  <div class="calendar-weekdays">' +
          Allowance.WEEKDAY_SHORT_ES.map(function (w) {
            return '<div>' + w + '</div>';
          }).join('') +
          '  </div>' +
          '  <div class="calendar-grid">' +
          emptySlots +
          dayCells +
          '  </div>' +
          '  <div class="legend-row">' +
          '    <span class="legend-item"><span class="legend-swatch" style="background:#86efac;"></span>Hecho</span>' +
          '    <span class="legend-item"><span class="legend-swatch" style="background:#fca5a5;"></span>Fallado</span>' +
          '    <span class="legend-item"><span class="legend-swatch" style="background:#7dd3fc;"></span>Exento</span>' +
          '    <span class="legend-item"><span class="legend-swatch" style="background:#2563eb;"></span>Hoy</span>' +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    container.innerHTML =
      '<div class="month-bar">' +
      '  <button type="button" class="icon-circle-btn" id="prev-month-btn" aria-label="Mes anterior">◀</button>' +
      '  <div class="month-label">' +
      escapeHtml(Allowance.getMonthLabel(year, month)) +
      '  </div>' +
      '  <button type="button" class="icon-circle-btn" id="next-month-btn" aria-label="Mes siguiente">▶</button>' +
      '</div>' +
      cardsHtml;

    document.getElementById('prev-month-btn').addEventListener('click', function () {
      if (ui.selectedMonth === 1) {
        ui.selectedMonth = 12;
        ui.selectedYear--;
      } else {
        ui.selectedMonth--;
      }
      renderBalanceTab(container);
    });

    document.getElementById('next-month-btn').addEventListener('click', function () {
      if (ui.selectedMonth === 12) {
        ui.selectedMonth = 1;
        ui.selectedYear++;
      } else {
        ui.selectedMonth++;
      }
      renderBalanceTab(container);
    });

    container.querySelectorAll('[data-cal-date]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const mId = btn.getAttribute('data-cal-member');
        const dateKey = btn.getAttribute('data-cal-date');
        openDayDetailModal(mId, dateKey);
      });
    });
  }

  function openDayDetailModal(memberId, dateKey) {
    const state = AppDixie.Storage.getState();
    const active = getActiveMember();
    const target = getMemberById(memberId);
    if (!target) return;

    const parts = dateKey.split('-').map(Number);
    const sum = AppDixie.Allowance.calculateMonthlySummary({
      member: target,
      year: parts[0],
      month: parts[1],
      walks: state.walks,
      exemptions: state.exemptions,
      referenceDate: new Date(),
      trackingStartDate: state.settings.trackingStartDate
    });
    const dayInfo = sum.days.find(function (d) { return d.dateKey === dateKey; });
    if (!dayInfo) return;

    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.remove('hidden');

    const statusLabels = {
      done: '✅ Paseo completado',
      missed: '❌ Día sin paseo (descuenta -' + target.dailyPenalty + ' €)',
      rejected: '🚫 Paseo invalidado (descuenta -' + target.dailyPenalty + ' €)',
      exempt: '🛡️ Día exento / perdonado (no descuenta)',
      today_pending: '⏳ Día de hoy en curso (aún no descuenta)',
      today_rejected: '⚠️ Paseo invalidado hoy (puede volver a sacarlo)',
      future: '📅 Día futuro',
      not_started: '➖ Anterior al inicio del seguimiento'
    };

    const walk = dayInfo.walk;
    const photoSrc = walk
      ? AppDixie.Storage.getPhoto(walk.photoId) || walk.photoUrl || null
      : null;

    let bodyHtml =
      '<p style="margin:0 0 12px;font-weight:700;">' +
      escapeHtml(statusLabels[dayInfo.status] || dayInfo.status) +
      '</p>';

    if (dayInfo.exemption) {
      bodyHtml +=
        '<div class="info-banner" style="margin-bottom:12px;">Motivo de exención: <strong>' +
        escapeHtml(dayInfo.exemption.reason || 'Sin motivo indicado') +
        '</strong></div>';
    }

    if (walk) {
      bodyHtml +=
        (photoSrc
          ? '<img src="' +
            escapeHtml(photoSrc) +
            '" alt="Foto del paseo" style="width:100%;border-radius:14px;margin-bottom:10px;max-height:240px;object-fit:cover;" />'
          : '') +
        '<div class="walk-meta-line">' +
        '  <span>🕒 ' +
        escapeHtml(formatTime(walk.createdAt) || 'Manual') +
        '</span>' +
        (walk.distanceMeters !== null && walk.distanceMeters !== undefined
          ? '<span>📍 ' + escapeHtml(AppDixie.Allowance.formatDistance(walk.distanceMeters)) + ' de casa</span>'
          : '') +
        (walk.lat !== null && walk.lng !== null
          ? '<a href="' +
            escapeHtml(AppDixie.Media.getGoogleMapsUrl(walk.lat, walk.lng)) +
            '" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:700;">🗺️ Ver en Mapa</a>'
          : '') +
        '</div>' +
        (walk.note ? '<div style="font-size:13px;margin-bottom:10px;">📝 ' + escapeHtml(walk.note) + '</div>' : '');
    }

    if (active && active.role === 'parent') {
      bodyHtml += '<div style="border-top:1px solid var(--border);padding-top:12px;margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;">';
      if (dayInfo.exemption && !dayInfo.exemption.isWeekly) {
        bodyHtml +=
          '<button type="button" class="btn btn-danger-soft btn-sm" id="day-remove-exempt">Quitar exención</button>';
      } else if (dayInfo.exemption && dayInfo.exemption.isWeekly) {
        bodyHtml +=
          '<span style="font-size:12.5px;color:var(--text-muted);">🗓️ Exención semanal fija (editable en <strong>Padres</strong>).</span>';
      } else if (dayInfo.status === 'missed' || dayInfo.status === 'today_pending' || dayInfo.status === 'rejected') {
        bodyHtml +=
          '<button type="button" class="btn btn-secondary btn-sm" id="day-add-exempt">🛡️ Perdonar este día</button>';
      }
      if (!walk && (dayInfo.status === 'missed' || dayInfo.status === 'today_pending')) {
        bodyHtml +=
          '<button type="button" class="btn btn-primary btn-sm" id="day-manual-walk">✅ Registrar paseo manual</button>';
      }
      if (walk) {
        const nextStatus = walk.status === 'valid' ? 'rejected' : 'valid';
        bodyHtml +=
          '<button type="button" class="btn btn-secondary btn-sm" id="day-toggle-walk">' +
          (walk.status === 'valid' ? '🚫 Invalidar paseo' : '✅ Validar paseo') +
          '</button>';
      }
      bodyHtml += '</div>';
    }

    modalRoot.innerHTML =
      '<div class="modal-sheet">' +
      '  <div class="modal-header">' +
      '    <h2 class="modal-title">' +
      escapeHtml(target.avatarEmoji + ' ' + target.name + ' · ' + formatDisplayDate(dateKey)) +
      '    </h2>' +
      '    <button type="button" class="icon-circle-btn" id="close-day-modal">✕</button>' +
      '  </div>' +
      bodyHtml +
      '</div>';

    document.getElementById('close-day-modal').addEventListener('click', closeModal);

    const addExBtn = document.getElementById('day-add-exempt');
    if (addExBtn) {
      addExBtn.addEventListener('click', async function () {
        await AppDixie.Storage.addExemption({
          memberId: target.id,
          dateKey: dateKey,
          reason: 'Perdonado por los padres',
          createdBy: active.id
        });
        closeModal();
        renderApp();
        showToast('Día exento correctamente', 'success');
      });
    }

    const remExBtn = document.getElementById('day-remove-exempt');
    if (remExBtn) {
      remExBtn.addEventListener('click', async function () {
        await AppDixie.Storage.removeExemption(target.id, dateKey);
        closeModal();
        renderApp();
        showToast('Exención eliminada', 'success');
      });
    }

    const manualBtn = document.getElementById('day-manual-walk');
    if (manualBtn) {
      manualBtn.addEventListener('click', async function () {
        const gen = AppDixie.Media.generateDemoPhotoDataUrl({
          childName: target.name,
          dateLabel: formatDisplayDate(dateKey),
          timeLabel: 'Manual',
          distanceLabel: 'Registro de padres',
          accentColor: target.color
        });
        await AppDixie.Storage.addWalk(
          {
            memberId: target.id,
            dateKey: dateKey,
            createdAt: AppDixie.Allowance.parseLocalDate(dateKey).toISOString(),
            lat: null,
            lng: null,
            accuracy: null,
            isSimulatedGps: false,
            distanceMeters: null,
            status: 'valid',
            note: 'Registrado manualmente por los padres',
            manualEntry: true
          },
          gen.dataUrl
        );
        closeModal();
        renderApp();
        showToast('Paseo manual guardado', 'success');
      });
    }

    const toggleWalkBtn = document.getElementById('day-toggle-walk');
    if (toggleWalkBtn && walk) {
      toggleWalkBtn.addEventListener('click', async function () {
        const next = walk.status === 'valid' ? 'rejected' : 'valid';
        await AppDixie.Storage.updateWalk(walk.id, { status: next });
        closeModal();
        renderApp();
        showToast(next === 'valid' ? 'Paseo validado' : 'Paseo invalidado', 'success');
      });
    }
  }

  /* ============================
     WALKS GALLERY TAB
     ============================ */

  function renderWalksTab(container) {
    const state = AppDixie.Storage.getState();
    const active = getActiveMember();
    const children = getChildren();

    const chips = [{ id: 'all', label: 'Todos' }].concat(
      children.map(function (c) {
        return { id: c.id, label: c.avatarEmoji + ' ' + c.name };
      })
    );

    const filtered = state.walks
      .filter(function (w) {
        return ui.walksFilter === 'all' || w.memberId === ui.walksFilter;
      })
      .slice()
      .sort(function (a, b) {
        return b.createdAt.localeCompare(a.createdAt);
      });

    const chipsHtml = chips
      .map(function (ch) {
        return (
          '<button type="button" class="chip' +
          (ui.walksFilter === ch.id ? ' active' : '') +
          '" data-filter-id="' +
          escapeHtml(ch.id) +
          '">' +
          escapeHtml(ch.label) +
          '</button>'
        );
      })
      .join('');

    let listHtml = '';
    if (!filtered.length) {
      listHtml =
        '<div class="card empty-state">' +
        '  <div class="empty-emoji">🐾</div>' +
        '  <div style="font-weight:700;margin-bottom:4px;">Aún no hay paseos registrados</div>' +
        '  <div style="font-size:13px;">Cuando saquen a Dixie con foto y GPS aparecerán aquí con su ubicación en el mapa.</div>' +
        '</div>';
    } else {
      listHtml = filtered
        .slice(0, 60)
        .map(function (w) {
          const walker = getMemberById(w.memberId);
          const photoSrc = AppDixie.Storage.getPhoto(w.photoId) || w.photoUrl || null;
          const isMapOpen = !!ui.expandedMaps[w.id];
          const hasCoords = typeof w.lat === 'number' && typeof w.lng === 'number';

          const badge =
            w.status === 'valid'
              ? '<span class="badge badge-done">✅ Válido</span>'
              : '<span class="badge badge-rejected">🚫 Invalidado</span>';

          const distPart =
            w.distanceMeters !== null && w.distanceMeters !== undefined
              ? '<span>📍 ' + escapeHtml(AppDixie.Allowance.formatDistance(w.distanceMeters)) + ' de casa</span>'
              : hasCoords
              ? '<span>📍 ' + w.lat.toFixed(4) + ', ' + w.lng.toFixed(4) + '</span>'
              : '<span>📝 Sin GPS (manual)</span>';

          const gpsTypeTag = w.isSimulatedGps ? '<span>🧪 GPS prueba</span>' : '';

          const parentControls =
            active && active.role === 'parent'
              ? '<button type="button" class="btn btn-secondary btn-sm" data-toggle-walk="' +
                escapeHtml(w.id) +
                '">' +
                (w.status === 'valid' ? '🚫 Invalidar' : '✅ Validar') +
                '</button>' +
                '<button type="button" class="btn btn-danger-soft btn-sm" data-delete-walk="' +
                escapeHtml(w.id) +
                '">🗑️</button>'
              : '';

          return (
            '<div class="card walk-card">' +
            '  <div class="walk-photo-wrap">' +
            (photoSrc
              ? '<img class="walk-photo" src="' + escapeHtml(photoSrc) + '" alt="Foto paseo de Dixie" loading="lazy" />'
              : '<div class="walk-photo-placeholder">📷 Sin imagen guardada</div>') +
            '  </div>' +
            '  <div class="walk-body">' +
            '    <div class="walk-header">' +
            '      <div style="font-weight:800;font-size:15.5px;">' +
            escapeHtml((walker ? walker.avatarEmoji + ' ' + walker.name : w.memberId) + ' · ' + formatDisplayDate(w.dateKey)) +
            '      </div>' +
            badge +
            '    </div>' +
            '    <div class="walk-meta-line">' +
            '      <span>🕒 ' +
            escapeHtml(formatTime(w.createdAt) || 'Manual') +
            '</span>' +
            distPart +
            gpsTypeTag +
            '    </div>' +
            (w.note
              ? '<div style="font-size:13px;margin-bottom:8px;color:var(--text);">💬 ' + escapeHtml(w.note) + '</div>'
              : '') +
            (isMapOpen && hasCoords
              ? '<iframe class="map-frame" loading="lazy" title="Mapa del paseo" src="' +
                escapeHtml(AppDixie.Media.getOsmEmbedUrl(w.lat, w.lng)) +
                '"></iframe>'
              : '') +
            '    <div class="walk-actions">' +
            (hasCoords
              ? '<button type="button" class="btn btn-secondary btn-sm" data-map-toggle="' +
                escapeHtml(w.id) +
                '">' +
                (isMapOpen ? 'Ocultar mapa' : '🗺️ Ver mapa') +
                '</button>' +
                '<a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="' +
                escapeHtml(AppDixie.Media.getGoogleMapsUrl(w.lat, w.lng)) +
                '" target="_blank" rel="noopener noreferrer">↗️ Maps</a>'
              : '') +
            parentControls +
            '    </div>' +
            '  </div>' +
            '</div>'
          );
        })
        .join('');
    }

    container.innerHTML = '<div class="chip-row">' + chipsHtml + '</div>' + listHtml;

    container.querySelectorAll('[data-filter-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.walksFilter = btn.getAttribute('data-filter-id');
        renderWalksTab(container);
      });
    });

    container.querySelectorAll('[data-map-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-map-toggle');
        ui.expandedMaps[id] = !ui.expandedMaps[id];
        renderWalksTab(container);
      });
    });

    container.querySelectorAll('[data-toggle-walk]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.getAttribute('data-toggle-walk');
        const target = state.walks.find(function (w) { return w.id === id; });
        if (!target) return;
        const next = target.status === 'valid' ? 'rejected' : 'valid';
        await AppDixie.Storage.updateWalk(id, { status: next });
        renderWalksTab(container);
        showToast(next === 'valid' ? 'Paseo marcado como válido' : 'Paseo invalidado (descuenta si es día pasado)', 'success');
      });
    });

    container.querySelectorAll('[data-delete-walk]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.getAttribute('data-delete-walk');
        await AppDixie.Storage.deleteWalk(id);
        renderWalksTab(container);
        showToast('Paseo eliminado', 'success');
      });
    });
  }

  /* ============================
     ADMIN ("PADRES") TAB
     ============================ */

  function renderAdminTab(container) {
    const state = AppDixie.Storage.getState();
    const Allowance = AppDixie.Allowance;
    const children = getChildren();
    const now = new Date();
    const todayKey = Allowance.formatLocalDate(now);
    const home = state.settings.homeLocation;
    const supa = state.settings.supabase;
    const remCfg = Object.assign(
      {},
      AppDixie.CONFIG.DEFAULT_SETTINGS.reminders,
      state.settings.reminders || {}
    );
    const notifPerm = AppDixie.Notifications.getPermissionStatus();
    const permBadge =
      notifPerm === 'granted'
        ? '<span class="badge badge-done">✅ Activas en este dispositivo</span>'
        : notifPerm === 'denied'
        ? '<span class="badge badge-rejected">🚫 Bloqueadas en el navegador</span>'
        : notifPerm === 'unsupported'
        ? '<span class="badge badge-pending">ℹ️ Sin API nativa aquí</span>'
        : '<span class="badge badge-pending">⏳ Pendiente activar</span>';

    const settlementRows = children
      .map(function (c) {
        const sum = Allowance.calculateMonthlySummary({
          member: c,
          year: ui.selectedYear,
          month: ui.selectedMonth,
          walks: state.walks,
          exemptions: state.exemptions,
          referenceDate: now,
          trackingStartDate: state.settings.trackingStartDate
        });
        const pendingToday = sum.todayStatus === 'today_pending';
        const waText = encodeURIComponent(
          'Hola ' +
            c.name +
            ', recuerda sacar a Dixie hoy y subir la foto con GPS en App-Dixie 🐾 (llevas ' +
            Allowance.formatCurrency(sum.balance) +
            ' de paga este mes).'
        );

        return (
          '<div class="child-row">' +
          '  <div>' +
          '    <div style="font-weight:700;">' +
          escapeHtml(c.avatarEmoji + ' ' + c.name) +
          '</div>' +
          '    <div style="font-size:12.5px;color:var(--text-muted);">' +
          sum.doneDays +
          ' hechos · ' +
          sum.missedDays +
          ' fallos · -' +
          escapeHtml(Allowance.formatCurrency(sum.effectiveDeduction)) +
          '</div>' +
          '  </div>' +
          '  <div style="display:flex;align-items:center;gap:8px;">' +
          (pendingToday
            ? '<a class="btn btn-secondary btn-sm" style="text-decoration:none;" href="https://wa.me/?text=' +
              waText +
              '" target="_blank" rel="noopener noreferrer">📲 Recordar</a>'
            : '') +
          '    <strong style="font-size:16px;color:' +
          escapeHtml(c.color) +
          ';">' +
          escapeHtml(Allowance.formatCurrency(sum.balance)) +
          '</strong>' +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    const childOptionsHtml = children
      .map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>';
      })
      .join('');

    const weeklyExemptHtml = children
      .map(function (c) {
        const activeDays = Allowance.normalizeExemptWeekdays(c.exemptWeekdays);
        const pills = Allowance.WEEKDAY_SHORT_ES.map(function (label, idx) {
          const isOn = activeDays.indexOf(idx) !== -1;
          return (
            '<button type="button" class="weekday-pill' +
            (isOn ? ' active' : '') +
            '" data-weekly-child="' +
            escapeHtml(c.id) +
            '" data-weekly-day="' +
            idx +
            '" aria-pressed="' +
            (isOn ? 'true' : 'false') +
            '">' +
            label +
            '</button>'
          );
        }).join('');

        return (
          '<div class="weekly-child-block">' +
          '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
          '    <span style="font-weight:700;font-size:14.5px;">' +
          escapeHtml(c.avatarEmoji + ' ' + c.name) +
          '    </span>' +
          '    <span style="font-size:12px;color:var(--text-muted);" data-weekly-label="' +
          escapeHtml(c.id) +
          '">' +
          escapeHtml(Allowance.formatExemptWeekdays(activeDays)) +
          '    </span>' +
          '  </div>' +
          '  <div class="weekday-picker">' +
          pills +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    const membersEditHtml = state.members
      .map(function (m) {
        return (
          '<div style="border-bottom:1px solid var(--border);padding:10px 0;">' +
          '  <div style="font-weight:700;margin-bottom:6px;">' +
          escapeHtml(m.avatarEmoji + ' ' + m.name + (m.role === 'parent' ? ' (Padre/Madre)' : '')) +
          '  </div>' +
          '  <div class="' +
          (m.role === 'child' ? 'form-row-3' : 'form-group') +
          '">' +
          (m.role === 'child'
            ? '<div><label class="form-label">Paga (€)</label><input type="number" min="0" class="form-control" data-edit-allowance="' +
              escapeHtml(m.id) +
              '" value="' +
              m.monthlyAllowance +
              '" /></div>' +
              '<div><label class="form-label">Descuento (€)</label><input type="number" min="0" class="form-control" data-edit-penalty="' +
              escapeHtml(m.id) +
              '" value="' +
              m.dailyPenalty +
              '" /></div>'
            : '') +
          '    <div><label class="form-label">PIN (4 dígitos)</label><input type="text" maxlength="4" pattern="[0-9]{4}" class="form-control" data-edit-pin="' +
          escapeHtml(m.id) +
          '" value="' +
          escapeHtml(m.pin) +
          '" /></div>' +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    container.innerHTML =
      '<div class="card">' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
      '    <div style="font-weight:800;font-size:16px;">💶 Liquidación (' +
      escapeHtml(Allowance.getMonthLabel(ui.selectedYear, ui.selectedMonth)) +
      ')</div>' +
      '  </div>' +
      settlementRows +
      '</div>' +

      '<details class="admin-accordion" open>' +
      '  <summary><span>🔔 Avisos y Notificaciones (20h / 21h / 22h)</span><span>▾</span></summary>' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">' +
      permBadge +
      '    <button type="button" class="btn btn-secondary btn-sm" id="btn-admin-enable-notif">🔔 Activar en este móvil</button>' +
      '  </div>' +
      '  <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;margin-bottom:12px;">' +
      '    <input id="rem-enabled" type="checkbox"' +
      (remCfg.enabled ? ' checked' : '') +
      ' /> Activar avisos diarios automáticos' +
      '  </label>' +
      '  <div class="form-row-3 form-group">' +
      '    <div><label class="form-label">Aviso hijos (&lt;20h)</label><input id="rem-warn-time" type="time" class="form-control" value="' +
      escapeHtml(remCfg.childWarningTime) +
      '" /></div>' +
      '    <div><label class="form-label">Papá/Mamá (21h)</label><input id="rem-parent-time" type="time" class="form-control" value="' +
      escapeHtml(remCfg.parentReportTime) +
      '" /></div>' +
      '    <div><label class="form-label">Ultimátum (&lt;22h)</label><input id="rem-ultimatum-time" type="time" class="form-control" value="' +
      escapeHtml(remCfg.childUltimatumTime) +
      '" /></div>' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label">Canal ntfy.sh opcional (push con móvil bloqueado)</label>' +
      '    <input id="rem-ntfy-prefix" type="text" class="form-control" placeholder="Ej. familia-dixie-9482 (opcional)" value="' +
      escapeHtml(remCfg.ntfyTopicPrefix || '') +
      '" />' +
      '  </div>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
      '    <button type="button" id="btn-save-reminders" class="btn btn-primary btn-sm">Guardar horarios</button>' +
      '  </div>' +
      '  <div style="border-top:1px solid var(--border);padding-top:10px;">' +
      '    <div style="font-size:12.5px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">Probar notificaciones ahora:</div>' +
      '    <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '      <button type="button" id="btn-test-warn" class="btn btn-secondary btn-sm">⏰ Aviso hijos (&lt;20h)</button>' +
      '      <button type="button" id="btn-test-parent" class="btn btn-secondary btn-sm">📋 Parte Padres (21h)</button>' +
      '      <button type="button" id="btn-test-ultimatum" class="btn btn-danger-soft btn-sm">🚨 Ultimátum (&lt;22h)</button>' +
      '    </div>' +
      '  </div>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>✨ Pruebas rápidas y Copia de seguridad</span><span>▾</span></summary>' +
      '  <p style="margin:0 0 10px;font-size:13px;color:var(--text-muted);">Carga un mes de ejemplo para ver descuentos, calendario, fotos y mapas al instante.</p>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '    <button type="button" class="btn btn-primary btn-sm" id="btn-seed-demo">✨ Cargar datos de ejemplo</button>' +
      '    <button type="button" class="btn btn-danger-soft btn-sm" id="btn-clear-data">🗑️ Borrar paseos</button>' +
      '    <button type="button" class="btn btn-secondary btn-sm" id="btn-export-json">⬇️ Exportar copia</button>' +
      '    <button type="button" class="btn btn-secondary btn-sm" id="btn-import-json">⬆️ Importar copia</button>' +
      '    <input id="import-json-input" type="file" accept="application/json" class="file-input-hidden" />' +
      '  </div>' +
      '</details>' +

      '<details class="admin-accordion" open>' +
      '  <summary><span>🗓️ Días fijos libres cada semana</span><span>▾</span></summary>' +
      '  <p style="margin:0 0 8px;font-size:12.5px;color:var(--text-muted);">Marca los días de la semana en los que cada hijo queda exceptuado de sacar a Dixie (no descuenta paga ni recibe avisos esos días).</p>' +
      weeklyExemptHtml +
      '  <button type="button" id="btn-save-weekly-exempt" class="btn btn-primary btn-sm" style="margin-top:12px;">Guardar días fijos</button>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>🛡️ Perdonar / Eximir un día puntual</span><span>▾</span></summary>' +
      '  <div class="form-row-2 form-group">' +
      '    <div><label class="form-label">Hijo/a</label><select id="ex-member" class="form-control">' +
      childOptionsHtml +
      '</select></div>' +
      '    <div><label class="form-label">Fecha</label><input id="ex-date" type="date" class="form-control" value="' +
      todayKey +
      '" /></div>' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label">Motivo (ej. Enfermo, Excursión, Lluvia fuerte)</label>' +
      '    <input id="ex-reason" type="text" class="form-control" placeholder="Enfermo en casa" />' +
      '  </div>' +
      '  <button type="button" id="btn-add-exemption" class="btn btn-primary btn-sm">Guardar exención</button>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>📝 Registrar paseo manual</span><span>▾</span></summary>' +
      '  <div class="form-row-2 form-group">' +
      '    <div><label class="form-label">Hijo/a</label><select id="man-member" class="form-control">' +
      childOptionsHtml +
      '</select></div>' +
      '    <div><label class="form-label">Fecha</label><input id="man-date" type="date" class="form-control" value="' +
      todayKey +
      '" /></div>' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label">Nota</label>' +
      '    <input id="man-note" type="text" class="form-control" placeholder="Ej. Sin batería en el móvil" />' +
      '  </div>' +
      '  <button type="button" id="btn-add-manual-walk" class="btn btn-primary btn-sm">Registrar paseo válido</button>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>📍 Ubicación de Casa (distancia en metros)</span><span>▾</span></summary>' +
      '  <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px;">' +
      (home
        ? 'Casa configurada en: <strong>' + home.lat + ', ' + home.lng + '</strong>'
        : 'Aún no hay ubicación de casa configurada.') +
      '  </div>' +
      '  <div class="form-row-2 form-group">' +
      '    <div><label class="form-label">Latitud</label><input id="home-lat" type="number" step="0.000001" class="form-control" value="' +
      (home ? home.lat : '') +
      '" /></div>' +
      '    <div><label class="form-label">Longitud</label><input id="home-lng" type="number" step="0.000001" class="form-control" value="' +
      (home ? home.lng : '') +
      '" /></div>' +
      '  </div>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '    <button type="button" id="btn-gps-home" class="btn btn-secondary btn-sm">📍 Usar GPS actual</button>' +
      '    <button type="button" id="btn-save-home" class="btn btn-primary btn-sm">Guardar Casa</button>' +
      '  </div>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>💶 Editar Pagas, Descuentos y PINs</span><span>▾</span></summary>' +
      membersEditHtml +
      '  <button type="button" id="btn-save-members" class="btn btn-primary btn-sm" style="margin-top:12px;">Guardar cambios de familia</button>' +
      '</details>' +

      '<details class="admin-accordion">' +
      '  <summary><span>☁️ Conectar en Nube (Supabase para 5 móviles)</span><span>▾</span></summary>' +
      '  <p style="margin:0 0 10px;font-size:12.5px;color:var(--text-muted);">Cuando subáis la app a internet, pegad aquí los datos de vuestro proyecto gratuito Supabase (ver <code>README.md</code> y <code>supabase/schema.sql</code>).</p>' +
      '  <div class="form-group">' +
      '    <label class="form-label">URL de Supabase</label>' +
      '    <input id="supa-url" type="url" class="form-control" placeholder="https://xxxx.supabase.co" value="' +
      escapeHtml(supa.url) +
      '" />' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label">Supabase Anon Key</label>' +
      '    <input id="supa-key" type="password" class="form-control" placeholder="eyJ..." value="' +
      escapeHtml(supa.anonKey) +
      '" />' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label">Código familiar</label>' +
      '    <input id="supa-family" type="text" class="form-control" value="' +
      escapeHtml(supa.familyCode || 'dixie-familia') +
      '" />' +
      '  </div>' +
      '  <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;margin-bottom:12px;">' +
      '    <input id="supa-enabled" type="checkbox"' +
      (supa.enabled ? ' checked' : '') +
      ' /> Activar sincronización en la nube' +
      '  </label>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '    <button type="button" id="btn-test-supa" class="btn btn-secondary btn-sm">Probar conexión</button>' +
      '    <button type="button" id="btn-save-supa" class="btn btn-primary btn-sm">Guardar y sincronizar</button>' +
      '    <button type="button" id="btn-share-setup-link" class="btn btn-secondary btn-sm">📲 Enlace para otro móvil</button>' +
      '  </div>' +
      '</details>';

    // Wire Admin actions
    document.getElementById('btn-admin-enable-notif').addEventListener('click', async function () {
      const res = await AppDixie.Notifications.requestPermission();
      if (res === 'granted') {
        showToast('¡Notificaciones activadas en este dispositivo!', 'success');
      } else if (res === 'denied') {
        showToast('Permiso denegado en el navegador. Actívalo en ajustes.', 'error');
      } else {
        showToast('Notificaciones nativas no disponibles aquí (se mostrarán en la app).', 'error');
      }
      renderApp();
    });

    document.getElementById('btn-save-reminders').addEventListener('click', async function () {
      const nextSettings = JSON.parse(JSON.stringify(state.settings));
      nextSettings.reminders = {
        enabled: document.getElementById('rem-enabled').checked,
        childWarningTime: document.getElementById('rem-warn-time').value || '19:30',
        parentReportTime: document.getElementById('rem-parent-time').value || '21:00',
        childUltimatumTime: document.getElementById('rem-ultimatum-time').value || '21:45',
        ntfyTopicPrefix: document.getElementById('rem-ntfy-prefix').value.trim()
      };
      await AppDixie.Storage.saveSettings(nextSettings);
      showToast('Horarios de avisos guardados', 'success');
      syncNotificationsNow();
      renderApp();
    });

    document.getElementById('btn-test-warn').addEventListener('click', function () {
      const pending = AppDixie.Notifications.getPendingChildrenForDate({
        members: state.members,
        walks: state.walks,
        exemptions: state.exemptions,
        dateKey: todayKey
      });
      const sampleChild = pending[0] || children[0];
      const alert = AppDixie.Notifications.buildChildWarning(sampleChild, remCfg.childWarningTime);
      AppDixie.Notifications.deliverNotification(alert, { isTest: true });
      openNotificationPreviewModal(alert, 'Destinatario: móvil de ' + sampleChild.name + ' (' + remCfg.childWarningTime + 'h)');
    });

    document.getElementById('btn-test-parent').addEventListener('click', function () {
      const pending = AppDixie.Notifications.getPendingChildrenForDate({
        members: state.members,
        walks: state.walks,
        exemptions: state.exemptions,
        dateKey: todayKey
      });
      const alert = AppDixie.Notifications.buildParentReport(pending, remCfg.parentReportTime);
      AppDixie.Notifications.deliverNotification(alert, { isTest: true });
      openNotificationPreviewModal(alert, 'Destinatario: móviles de Papá y Mamá (' + remCfg.parentReportTime + 'h)');
    });

    document.getElementById('btn-test-ultimatum').addEventListener('click', function () {
      const pending = AppDixie.Notifications.getPendingChildrenForDate({
        members: state.members,
        walks: state.walks,
        exemptions: state.exemptions,
        dateKey: todayKey
      });
      const sampleChild = pending[0] || children[0];
      const alert = AppDixie.Notifications.pickFunnyUltimatum(sampleChild);
      AppDixie.Notifications.deliverNotification(alert, { isTest: true });
      openNotificationPreviewModal(
        alert,
        'Destinatario: móvil de ' + sampleChild.name + ' (' + remCfg.childUltimatumTime + 'h)',
        'https://wa.me/?text=' + encodeURIComponent(alert.body),
        { child: sampleChild, timeLabel: remCfg.childUltimatumTime }
      );
    });

    // Weekly recurring exempt day toggles
    container.querySelectorAll('[data-weekly-child]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const isActive = btn.classList.toggle('active');
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        const cId = btn.getAttribute('data-weekly-child');
        const selectedDays = [];
        container.querySelectorAll('[data-weekly-child="' + cId + '"].active').forEach(function (onBtn) {
          selectedDays.push(Number(onBtn.getAttribute('data-weekly-day')));
        });
        const lbl = container.querySelector('[data-weekly-label="' + cId + '"]');
        if (lbl) {
          lbl.textContent = Allowance.formatExemptWeekdays(selectedDays);
        }
      });
    });

    document.getElementById('btn-save-weekly-exempt').addEventListener('click', async function () {
      const updated = JSON.parse(JSON.stringify(state.members));
      for (let i = 0; i < updated.length; i++) {
        const m = updated[i];
        if (m.role !== 'child') continue;
        const selectedDays = [];
        container.querySelectorAll('[data-weekly-child="' + m.id + '"].active').forEach(function (onBtn) {
          selectedDays.push(Number(onBtn.getAttribute('data-weekly-day')));
        });
        m.exemptWeekdays = Allowance.normalizeExemptWeekdays(selectedDays);
      }
      try {
        await AppDixie.Storage.saveMembers(updated);
        showToast('Días fijos libres guardados', 'success');
        syncNotificationsNow();
        renderApp();
      } catch (err) {
        showToast('Error guardando días fijos: ' + err.message, 'error');
      }
    });

    document.getElementById('btn-seed-demo').addEventListener('click', async function () {
      await AppDixie.Storage.seedDemoData();
      renderApp();
      showToast('Datos de ejemplo cargados (mira también el mes pasado en Saldo)', 'success');
    });

    document.getElementById('btn-clear-data').addEventListener('click', async function () {
      await AppDixie.Storage.clearAllData();
      renderApp();
      showToast('Paseos y exenciones eliminados', 'success');
    });

    document.getElementById('btn-export-json').addEventListener('click', async function () {
      const json = await AppDixie.Storage.exportBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'app-dixie-copia-' + Allowance.formatLocalDate(new Date()) + '.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Copia exportada', 'success');
    });

    document.getElementById('btn-import-json').addEventListener('click', function () {
      document.getElementById('import-json-input').click();
    });

    document.getElementById('import-json-input').addEventListener('change', function (ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async function (e) {
        try {
          await AppDixie.Storage.importBackup(e.target.result);
          renderApp();
          showToast('Copia restaurada correctamente', 'success');
        } catch (err) {
          showToast(err.message || 'Error importando archivo', 'error');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btn-add-exemption').addEventListener('click', async function () {
      const mId = document.getElementById('ex-member').value;
      const dKey = document.getElementById('ex-date').value;
      const reason = document.getElementById('ex-reason').value.trim() || 'Exento por los padres';
      if (!dKey) return;
      await AppDixie.Storage.addExemption({
        memberId: mId,
        dateKey: dKey,
        reason: reason,
        createdBy: getActiveMember().id
      });
      showToast('Exención guardada para ' + formatDisplayDate(dKey), 'success');
      renderApp();
    });

    document.getElementById('btn-add-manual-walk').addEventListener('click', async function () {
      const mId = document.getElementById('man-member').value;
      const dKey = document.getElementById('man-date').value;
      const note = document.getElementById('man-note').value.trim() || 'Registrado por los padres';
      if (!dKey) return;
      const child = getMemberById(mId);
      const gen = AppDixie.Media.generateDemoPhotoDataUrl({
        childName: child ? child.name : mId,
        dateLabel: formatDisplayDate(dKey),
        timeLabel: 'Manual',
        distanceLabel: 'Registro de padres',
        accentColor: child ? child.color : '#2563EB'
      });
      await AppDixie.Storage.addWalk(
        {
          memberId: mId,
          dateKey: dKey,
          createdAt: Allowance.parseLocalDate(dKey).toISOString(),
          lat: null,
          lng: null,
          accuracy: null,
          isSimulatedGps: false,
          distanceMeters: null,
          status: 'valid',
          note: note,
          manualEntry: true
        },
        gen.dataUrl
      );
      showToast('Paseo manual registrado', 'success');
      renderApp();
    });

    document.getElementById('btn-gps-home').addEventListener('click', function () {
      AppDixie.Media.captureGeolocation()
        .then(function (loc) {
          document.getElementById('home-lat').value = loc.lat;
          document.getElementById('home-lng').value = loc.lng;
          showToast('Coordenadas de casa capturadas. Pulsa Guardar Casa.', 'success');
        })
        .catch(function (err) {
          showToast(err.message, 'error');
        });
    });

    document.getElementById('btn-save-home').addEventListener('click', async function () {
      const lat = parseFloat(document.getElementById('home-lat').value);
      const lng = parseFloat(document.getElementById('home-lng').value);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        showToast('Introduce latitud y longitud válidas', 'error');
        return;
      }
      const nextSettings = JSON.parse(JSON.stringify(state.settings));
      nextSettings.homeLocation = { lat: lat, lng: lng, label: 'Casa' };
      await AppDixie.Storage.saveSettings(nextSettings);
      showToast('Ubicación de casa guardada', 'success');
      renderApp();
    });

    document.getElementById('btn-save-members').addEventListener('click', async function () {
      const updated = JSON.parse(JSON.stringify(state.members));
      for (let i = 0; i < updated.length; i++) {
        const m = updated[i];
        const pinInput = container.querySelector('[data-edit-pin="' + m.id + '"]');
        if (pinInput) {
          const pinVal = pinInput.value.trim();
          if (!/^\d{4}$/.test(pinVal)) {
            showToast('El PIN de ' + m.name + ' debe tener 4 dígitos numéricos', 'error');
            return;
          }
          m.pin = pinVal;
        }
        if (m.role === 'child') {
          const allowEl = container.querySelector('[data-edit-allowance="' + m.id + '"]');
          const penEl = container.querySelector('[data-edit-penalty="' + m.id + '"]');
          m.monthlyAllowance = Math.max(0, Number(allowEl ? allowEl.value : m.monthlyAllowance));
          m.dailyPenalty = Math.max(0, Number(penEl ? penEl.value : m.dailyPenalty));
        }
      }
      await AppDixie.Storage.saveMembers(updated);
      showToast('Cambios familiares guardados', 'success');
      renderApp();
    });

    function readSupaForm() {
      return {
        url: document.getElementById('supa-url').value.trim(),
        anonKey: document.getElementById('supa-key').value.trim(),
        familyCode: document.getElementById('supa-family').value.trim() || 'dixie-familia',
        enabled: document.getElementById('supa-enabled').checked
      };
    }

    document.getElementById('btn-test-supa').addEventListener('click', async function () {
      try {
        await AppDixie.SupabaseAdapter.testConnection(readSupaForm());
        showToast('Conexión con Supabase correcta', 'success');
      } catch (err) {
        showToast(err.message || 'No se pudo conectar', 'error');
      }
    });

    document.getElementById('btn-save-supa').addEventListener('click', async function () {
      const cfg = readSupaForm();
      const nextSettings = JSON.parse(JSON.stringify(state.settings));
      nextSettings.supabase = cfg;
      try {
        await AppDixie.Storage.saveSettings(nextSettings);
        if (cfg.enabled) {
          await AppDixie.Storage.syncFromSupabase();
          showToast('Sincronizado con Supabase', 'success');
        } else {
          showToast('Configuración guardada (Modo Local)', 'success');
        }
      } catch (err) {
        showToast('Error al sincronizar: ' + err.message, 'error');
      }
      renderApp();
    });

    document.getElementById('btn-share-setup-link').addEventListener('click', function () {
      const cfg = readSupaForm();
      if (!cfg.url || !cfg.anonKey || !cfg.familyCode) {
        showToast('Primero rellena URL, Anon Key y Código familiar', 'error');
        return;
      }
      openMagicSetupModal(cfg);
    });
  }

  /* ============================
     MAGIC CLOUD SETUP LINK (5 PHONES)
     ============================ */

  function encodeSetupPayload(cfg) {
    const json = JSON.stringify({
      u: cfg.url,
      k: cfg.anonKey,
      f: cfg.familyCode
    });
    const b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeSetupPayload(token) {
    if (!token) return null;
    let b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json);
    if (!parsed || !parsed.u || !parsed.k || !parsed.f) return null;
    return {
      url: String(parsed.u).trim(),
      anonKey: String(parsed.k).trim(),
      familyCode: String(parsed.f).trim(),
      enabled: true
    };
  }

  function openMagicSetupModal(cfg) {
    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.remove('hidden');

    const baseAppUrl = global.location.href.split('#')[0].split('?')[0];
    const isLocalHost =
      global.location.protocol === 'file:' ||
      global.location.hostname === '127.0.0.1' ||
      global.location.hostname === 'localhost';
    const token = encodeSetupPayload(cfg);

    function computeFullLink(rawBase) {
      const cleaned = String(rawBase || '').trim().split('#')[0];
      return cleaned + '#setup=' + token;
    }

    let currentLink = computeFullLink(baseAppUrl);

    modalRoot.innerHTML =
      '<div class="modal-sheet">' +
      '  <div class="modal-header">' +
      '    <h2 class="modal-title">📲 Conectar otros móviles</h2>' +
      '    <button type="button" class="icon-circle-btn" id="close-magic-modal">✕</button>' +
      '  </div>' +
      (isLocalHost
        ? '<div class="info-banner" style="background:#fffbeb;border-color:#fcd34d;color:#92400e;">' +
          '<strong>⚠️ Estás en modo local:</strong> Para que funcione en otros móviles, pon aquí abajo la dirección pública de Netlify (ej. <code>https://tu-app.netlify.app/</code>) o abre este botón desde ese enlace.' +
          '</div>'
        : '<p style="margin:0 0 10px;font-size:13.5px;color:var(--text-muted);">Envía este enlace por WhatsApp a tu mujer y a los niños. Al abrirlo, su móvil quedará conectado automáticamente a la misma base de datos.</p>') +
      '  <div class="form-group">' +
      '    <label class="form-label" for="magic-base-url">Dirección web de App-Dixie</label>' +
      '    <input id="magic-base-url" type="url" class="form-control" value="' +
      escapeHtml(baseAppUrl) +
      '" />' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="magic-full-link">Enlace mágico generado</label>' +
      '    <textarea id="magic-full-link" class="form-control" rows="3" readonly style="font-size:12px;word-break:break-all;">' +
      escapeHtml(currentLink) +
      '</textarea>' +
      '  </div>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      '    <a id="magic-wa-btn" class="btn btn-primary btn-sm" style="text-decoration:none;" target="_blank" rel="noopener noreferrer" href="#">📲 Enviar por WhatsApp</a>' +
      '    <button type="button" id="magic-copy-btn" class="btn btn-secondary btn-sm">📋 Copiar enlace</button>' +
      '  </div>' +
      '</div>';

    const baseInput = document.getElementById('magic-base-url');
    const fullLinkEl = document.getElementById('magic-full-link');
    const waBtn = document.getElementById('magic-wa-btn');

    function refreshLink() {
      currentLink = computeFullLink(baseInput.value);
      fullLinkEl.value = currentLink;
      const msg =
        '🐾 Abre este enlace en tu móvil para entrar en App-Dixie ya conectado con la familia (luego guárdalo en tu pantalla de inicio):\n\n' +
        currentLink;
      waBtn.href = 'https://wa.me/?text=' + encodeURIComponent(msg);
    }

    refreshLink();
    baseInput.addEventListener('input', refreshLink);

    document.getElementById('close-magic-modal').addEventListener('click', closeModal);
    document.getElementById('magic-copy-btn').addEventListener('click', async function () {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(currentLink);
        } else {
          fullLinkEl.select();
          document.execCommand('copy');
        }
        showToast('Enlace mágico copiado', 'success');
      } catch (e) {
        fullLinkEl.select();
        showToast('Selecciona y copia el enlace del cuadro', 'error');
      }
    });
  }

  async function applyMagicSetupFromHashIfPresent() {
    const hash = global.location.hash || '';
    if (hash.indexOf('#setup=') !== 0) return;

    const token = hash.slice('#setup='.length);
    try {
      const supaCfg = decodeSetupPayload(token);
      if (!supaCfg) return;

      try {
        global.history.replaceState(
          null,
          '',
          global.location.pathname + global.location.search
        );
      } catch (e) {
        global.location.hash = '';
      }

      await AppDixie.Storage.connectCloudAndPull(supaCfg);
      // Force profile picker so each family member chooses their own avatar on their phone
      ui.activeMemberId = null;
      try {
        global.localStorage.removeItem(AppDixie.CONFIG.ACTIVE_MEMBER_KEY);
      } catch (e) {}
      showToast('☁️ ¡Móvil conectado a la familia en la nube!', 'success');
    } catch (err) {
      showToast('No se pudo aplicar el enlace de conexión: ' + err.message, 'error');
    }
  }

  /* ============================
     NOTIFICATION PREVIEW & SCHEDULER
     ============================ */

  function getNotificationContext() {
    return {
      activeMember: getActiveMember(),
      state: AppDixie.Storage.getState()
    };
  }

  function syncNotificationsNow() {
    if (!AppDixie.Notifications) return;
    AppDixie.Notifications.runCheck(getNotificationContext, function (alert) {
      showToast(alert.title + ': ' + alert.body, alert.type === 'child_ultimatum' ? 'error' : 'success');
      if (ui.activeTab === 'home') {
        renderApp();
      }
    });
  }

  function openNotificationPreviewModal(alert, recipientLabel, whatsappHref, ultimatumMeta) {
    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.remove('hidden');

    const totalVariants = AppDixie.Notifications.FUNNY_ULTIMATUMS.length;
    const variantBadge =
      ultimatumMeta && typeof alert.variantIndex === 'number'
        ? ' · Opción ' + (alert.variantIndex + 1) + ' de ' + totalVariants
        : '';

    modalRoot.innerHTML =
      '<div class="modal-sheet">' +
      '  <div class="modal-header">' +
      '    <h2 class="modal-title">Vista previa de notificación</h2>' +
      '    <button type="button" class="icon-circle-btn" id="close-notif-preview">✕</button>' +
      '  </div>' +
      '  <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px;">' +
      escapeHtml((recipientLabel || '') + variantBadge) +
      '  </div>' +
      '  <div class="notif-preview-phone" id="notif-preview-card">' +
      '    <div class="notif-preview-meta"><span>🐾 APP-DIXIE</span><span>AHORA</span></div>' +
      '    <div style="font-weight:800;font-size:15px;margin-bottom:4px;">' +
      escapeHtml(alert.title) +
      '    </div>' +
      '    <div style="font-size:13.5px;line-height:1.45;color:#e2e8f0;">' +
      escapeHtml(alert.body) +
      '    </div>' +
      '  </div>' +
      '  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">' +
      (ultimatumMeta
        ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-next-ultimatum">🔄 Ver otra opción (' +
          totalVariants +
          ')</button>'
        : '') +
      (whatsappHref
        ? '<a class="btn btn-primary btn-sm" style="text-decoration:none;" href="' +
          escapeHtml(whatsappHref) +
          '" target="_blank" rel="noopener noreferrer">📲 Enviar por WhatsApp</a>'
        : '') +
      '    <button type="button" class="btn btn-secondary btn-sm" id="close-notif-preview-btn">Cerrar</button>' +
      '  </div>' +
      '</div>';

    document.getElementById('close-notif-preview').addEventListener('click', closeModal);
    document.getElementById('close-notif-preview-btn').addEventListener('click', closeModal);

    const nextBtn = document.getElementById('btn-next-ultimatum');
    if (nextBtn && ultimatumMeta) {
      nextBtn.addEventListener('click', function () {
        const nextIdx =
          typeof alert.variantIndex === 'number'
            ? (alert.variantIndex + 1) % totalVariants
            : 0;
        const nextAlert = AppDixie.Notifications.pickFunnyUltimatum(ultimatumMeta.child, nextIdx);
        openNotificationPreviewModal(
          nextAlert,
          'Destinatario: móvil de ' + ultimatumMeta.child.name + ' (' + ultimatumMeta.timeLabel + 'h)',
          'https://wa.me/?text=' + encodeURIComponent(nextAlert.body),
          ultimatumMeta
        );
      });
    }
  }

  /* ============================
     CLOUD AUTO-REFRESH (iOS / PWA)
     ============================ */

  let lastCloudSyncMs = 0;
  let cloudSyncInFlight = false;

  async function refreshFromCloudIfEnabled(options) {
    const opts = options || {};
    const state = AppDixie.Storage.getState();
    if (!state.settings || !state.settings.supabase || !state.settings.supabase.enabled) {
      return;
    }
    const nowMs = Date.now();
    if (cloudSyncInFlight) return;
    if (!opts.force && nowMs - lastCloudSyncMs < 4000) return;

    cloudSyncInFlight = true;
    const btn = document.getElementById('cloud-sync-btn');
    if (btn) btn.style.opacity = '0.5';

    try {
      await AppDixie.Storage.syncFromSupabase();
      lastCloudSyncMs = Date.now();
      renderApp();
      if (!opts.silent) {
        showToast('Datos actualizados desde la nube', 'success');
      }
    } catch (err) {
      if (!opts.silent) {
        showToast('No se pudo actualizar: ' + (err.message || 'Sin conexión'), 'error');
      }
    } finally {
      cloudSyncInFlight = false;
      if (btn) btn.style.opacity = '1';
    }
  }

  /* ============================
     BOOT
     ============================ */

  async function boot() {
    registerServiceWorkerIfSupported();
    await AppDixie.Storage.init();
    await applyMagicSetupFromHashIfPresent();
    lastCloudSyncMs = Date.now();

    // Restore last logged-in user if valid
    try {
      const savedId = global.localStorage.getItem(AppDixie.CONFIG.ACTIVE_MEMBER_KEY);
      if (savedId && getMemberById(savedId)) {
        ui.activeMemberId = savedId;
      }
    } catch (e) {}

    const syncBtn = document.getElementById('cloud-sync-btn');
    if (syncBtn) {
      syncBtn.addEventListener('click', function () {
        refreshFromCloudIfEnabled({ silent: false, force: true });
      });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        refreshFromCloudIfEnabled({ silent: true, force: false });
      }
    });

    global.addEventListener('pageshow', function () {
      refreshFromCloudIfEnabled({ silent: true, force: false });
    });

    document.getElementById('switch-profile-btn').addEventListener('click', function () {
      ui.activeMemberId = null;
      try {
        global.localStorage.removeItem(AppDixie.CONFIG.ACTIVE_MEMBER_KEY);
      } catch (e) {}
      renderApp();
    });

    document.getElementById('bottom-nav').addEventListener('click', function (ev) {
      const btn = ev.target.closest('.nav-item');
      if (!btn) return;
      ui.activeTab = btn.getAttribute('data-tab');
      renderApp();
    });

    document.getElementById('modal-root').addEventListener('click', function (ev) {
      if (ev.target === ev.currentTarget) {
        closeModal();
      }
    });

    renderApp();
    AppDixie.Notifications.startScheduler(getNotificationContext, function (alert) {
      showToast(alert.title, alert.type === 'child_ultimatum' ? 'error' : 'success');
      if (ui.activeTab === 'home') {
        renderApp();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
