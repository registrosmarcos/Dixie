(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  const FUNNY_ULTIMATUMS = [
    '🚨 ¡ULTIMÁTUM DE DIXIE! 🐶 {name}, Dixie ya tiene la correa en la boca y mira tu hucha con pena… ¡Sal antes de las 22:00 o vuelan {penalty}!',
    '⏰ ¡CÓDIGO ROJO PERRUNO! 🐾 {name}, Dixie amenaza con chivarse a Papá y Mamá. Corre a sacarla o hoy despides {penalty} de tu paga.',
    '🐕💨 ¡Última llamada para {name}! El vuelo "Paseo de Dixie" despega antes de las 22:00. Si lo pierdes, tu paga encoge -{penalty}.',
    '🆘 {name}, Dixie está haciendo huelga de ojitos tristes junto a la puerta 🥺 ¡Sácala con foto y GPS antes de decir adiós a {penalty}!',
    '💸 ¡Alarma de hucha! {name}, a las 22:00 suena la campana y tus {penalty} corren peligro. ¡Dixie pide pis y paseo YA! 🐾',
    '🕵️‍♀️ {name}, misión imposible antes de las 22:00: sacar a Dixie, hacer foto y volver antes de que se autodestruyan {penalty} de tu paga.',
    '🐶📢 Atención, {name}: Dixie acaba de anunciar por megafonía que cruza las patas hasta las 22:00… ¡Rescata tus {penalty}!',
    '🎭 Drama en el salón, {name}: Dixie se ha tirado al suelo en modo estatua esperando su paseo. ¡Salva el día y tus {penalty} antes de las 22:00!',
    '⚡ ¡Modo turbo activado, {name}! Quedan pocos minutos para las 22:00. Un paseíto rápido con Dixie = {penalty} salvados en tu cuenta.',
    '🐾💌 Nota oficial de Dixie para {name}: "Prometo portarme súper bien si salimos ya… y además no pierdes {penalty}". ¡Faltan minutos!',
    '🏃💨 {name}, si bates el récord saliendo ahora con Dixie te llevas aplauso perruno y proteges tus {penalty} antes del toque de las 22:00.',
    '🌙✨ Antes de que den las 22:00, {name}: Dixie quiere ver las estrellas (y un árbol del parque). ¡Sube foto + GPS y salva {penalty}!'
  ];

  let schedulerTimer = null;
  let visibilityBound = false;
  let lastRandomUltimatumIdx = -1;

  function parseTimeToMinutes(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return null;
    const parts = hhmm.split(':');
    if (parts.length !== 2) return null;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
      return null;
    }
    return h * 60 + m;
  }

  function formatNameList(names) {
    if (!names || !names.length) return '';
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + ' y ' + names[1];
    return names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1];
  }

  /**
   * Returns child members who still have neither a valid walk nor an exemption on dateKey.
   */
  function getPendingChildrenForDate(params) {
    const members = params.members || [];
    const walks = params.walks || [];
    const exemptions = params.exemptions || [];
    const dateKey = params.dateKey;

    return members.filter(function (m) {
      if (!m || m.role !== 'child') return false;
      const hasValidWalk = walks.some(function (w) {
        return w && w.memberId === m.id && w.dateKey === dateKey && w.status === 'valid';
      });
      if (hasValidWalk) return false;

      const hasExemption = exemptions.some(function (ex) {
        return ex && ex.memberId === m.id && ex.dateKey === dateKey;
      });
      if (hasExemption) return false;

      // Exclude children whose recurring weekly schedule exempts this weekday
      if (
        AppDixie.Allowance &&
        typeof AppDixie.Allowance.isWeeklyExemptDay === 'function' &&
        AppDixie.Allowance.isWeeklyExemptDay(m, dateKey)
      ) {
        return false;
      }

      return true;
    });
  }

  function buildChildWarning(child, warningTime) {
    const penalty = AppDixie.Allowance.formatCurrency(child.dailyPenalty);
    return {
      type: 'child_warning',
      urgency: 'warning',
      title: '🐾 Aviso de Dixie (antes de las 20:00)',
      body:
        '¡Hola ' +
        child.name +
        '! Aún no has registrado el paseo de Dixie hoy' +
        (warningTime ? ' (' + warningTime + 'h)' : '') +
        '. ¡Aún estás a tiempo de salvar tus ' +
        penalty +
        '!'
    };
  }

  function pickFunnyUltimatum(child, seedIndex) {
    const penalty = AppDixie.Allowance.formatCurrency(child.dailyPenalty);
    let idx;
    if (typeof seedIndex === 'number') {
      idx = Math.abs(seedIndex) % FUNNY_ULTIMATUMS.length;
    } else {
      idx = Math.floor(Math.random() * FUNNY_ULTIMATUMS.length);
      if (idx === lastRandomUltimatumIdx && FUNNY_ULTIMATUMS.length > 1) {
        idx = (idx + 1) % FUNNY_ULTIMATUMS.length;
      }
      lastRandomUltimatumIdx = idx;
    }
    const body = FUNNY_ULTIMATUMS[idx]
      .replace(/\{name\}/g, child.name)
      .replace(/\{penalty\}/g, penalty);

    return {
      type: 'child_ultimatum',
      urgency: 'ultimatum',
      variantIndex: idx,
      title: '🚨 Ultimátum de Dixie (antes de las 22:00)',
      body: body
    };
  }

  function buildParentReport(pendingChildren, reportTime) {
    const timeLabel = reportTime || '21:00';
    if (!pendingChildren || pendingChildren.length === 0) {
      return {
        type: 'parent_report',
        urgency: 'ok',
        hasPending: false,
        title: '🎉 Parte de Dixie (' + timeLabel + 'h)',
        body: '¡Todo cumplido hoy! Emma, Clara y Matías ya sacaron a Dixie.'
      };
    }

    const names = pendingChildren.map(function (c) { return c.name; });
    const verb = names.length === 1 ? 'Aún no ha sacado' : 'Aún no han sacado';
    return {
      type: 'parent_report',
      urgency: 'parent-report',
      hasPending: true,
      pendingIds: pendingChildren.map(function (c) { return c.id; }),
      title: '📋 Parte de Dixie (' + timeLabel + 'h)',
      body: verb + ' a Dixie hoy: ' + formatNameList(names) + '.'
    };
  }

  /**
   * Pure evaluation function: calculates which alerts are due right now and which in-app banner should show.
   */
  const FALLBACK_REMINDERS = {
    enabled: true,
    childWarningTime: '19:30',
    parentReportTime: '21:00',
    childUltimatumTime: '21:45',
    ntfyTopicPrefix: ''
  };

  function evaluateDueAlerts(params) {
    const activeMember = params.activeMember;
    const members = params.members || [];
    const walks = params.walks || [];
    const exemptions = params.exemptions || [];
    const reminders = Object.assign(
      {},
      FALLBACK_REMINDERS,
      (AppDixie.CONFIG && AppDixie.CONFIG.DEFAULT_SETTINGS && AppDixie.CONFIG.DEFAULT_SETTINGS.reminders) || {},
      params.reminders || {}
    );
    const now = params.now instanceof Date ? params.now : new Date();
    const alreadySentSet = params.alreadySentSet || Object.create(null);

    if (!activeMember || !reminders.enabled) {
      return { dueNotifications: [], activeBanner: null, pendingChildren: [] };
    }

    const dateKey = AppDixie.Allowance.formatLocalDate(now);
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const warnMin = parseTimeToMinutes(reminders.childWarningTime);
    const reportMin = parseTimeToMinutes(reminders.parentReportTime);
    const ultimatumMin = parseTimeToMinutes(reminders.childUltimatumTime);

    const pendingChildren = getPendingChildrenForDate({
      members: members,
      walks: walks,
      exemptions: exemptions,
      dateKey: dateKey
    });

    const dueNotifications = [];
    let activeBanner = null;

    if (activeMember.role === 'child') {
      const isPending = pendingChildren.some(function (c) {
        return c.id === activeMember.id;
      });
      if (isPending) {
        // Deterministic funny message rotating across all 12 options each day & per child
        const childHash =
          activeMember.id.charCodeAt(0) + (activeMember.id.charCodeAt(1) || 0) * 3;
        const daySeed =
          now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate() + childHash;

        if (ultimatumMin !== null && currentMin >= ultimatumMin) {
          const ultimatum = pickFunnyUltimatum(activeMember, daySeed);
          const key = dateKey + '|' + activeMember.id + '|child_ultimatum';
          activeBanner = ultimatum;
          if (!alreadySentSet[key]) {
            dueNotifications.push(Object.assign({ key: key }, ultimatum));
          }
        } else if (warnMin !== null && currentMin >= warnMin) {
          const warning = buildChildWarning(activeMember, reminders.childWarningTime);
          const key = dateKey + '|' + activeMember.id + '|child_warning';
          activeBanner = warning;
          if (!alreadySentSet[key]) {
            dueNotifications.push(Object.assign({ key: key }, warning));
          }
        }
      }
    } else if (activeMember.role === 'parent') {
      if (reportMin !== null && currentMin >= reportMin && pendingChildren.length > 0) {
        const report = buildParentReport(pendingChildren, reminders.parentReportTime);
        const key = dateKey + '|' + activeMember.id + '|parent_report';
        activeBanner = report;
        if (!alreadySentSet[key]) {
          dueNotifications.push(Object.assign({ key: key }, report));
        }
      }
    }

    return {
      dueNotifications: dueNotifications,
      activeBanner: activeBanner,
      pendingChildren: pendingChildren
    };
  }

  /* ============================
     SENT-ALERT LEDGER (LOCAL)
     ============================ */

  function loadSentMap() {
    try {
      const raw = global.localStorage.getItem(AppDixie.CONFIG.NOTIFICATIONS_SENT_KEY);
      if (!raw) return Object.create(null);
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : Object.create(null);
    } catch (e) {
      return Object.create(null);
    }
  }

  function markAlertSent(key) {
    const map = loadSentMap();
    const todayPrefix = AppDixie.Allowance.formatLocalDate(new Date()) + '|';
    // Keep only today's keys so storage stays tiny
    Object.keys(map).forEach(function (k) {
      if (k.indexOf(todayPrefix) !== 0) delete map[k];
    });
    map[key] = new Date().toISOString();
    try {
      global.localStorage.setItem(AppDixie.CONFIG.NOTIFICATIONS_SENT_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  /* ============================
     BROWSER & MOBILE DELIVERY
     ============================ */

  function getPermissionStatus() {
    if (!('Notification' in global)) return 'unsupported';
    return global.Notification.permission;
  }

  async function requestPermission() {
    if (!('Notification' in global)) {
      return 'unsupported';
    }
    try {
      return await global.Notification.requestPermission();
    } catch (e) {
      return 'denied';
    }
  }

  async function sendOptionalNtfyPush(reminders, member, alert) {
    const prefix = reminders && reminders.ntfyTopicPrefix ? String(reminders.ntfyTopicPrefix).trim() : '';
    if (!prefix || !member || !alert) return false;
    const topic = encodeURIComponent(prefix + '-' + member.id);
    try {
      await fetch('https://ntfy.sh/' + topic, {
        method: 'POST',
        headers: {
          Title: alert.title.replace(/[^\x20-\x7E]/g, '').trim() || 'App-Dixie',
          Priority: alert.type === 'child_ultimatum' ? '4' : '3',
          Tags: 'dog,bell'
        },
        body: alert.body
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function deliverNotification(alert, options) {
    const opts = options || {};
    const perm = getPermissionStatus();
    let nativeSent = false;

    if (perm === 'granted') {
      const notifOptions = {
        body: alert.body,
        icon: './assets/dixie-icon.svg',
        badge: './assets/dixie-icon.svg',
        tag: alert.key || alert.type,
        renotify: !!opts.isTest,
        vibrate: alert.type === 'child_ultimatum' ? [200, 100, 200, 100, 300] : [180, 80, 180],
        data: { url: './index.html' }
      };

      try {
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          const reg = await navigator.serviceWorker.ready;
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(alert.title, notifOptions);
            nativeSent = true;
          }
        }
      } catch (e) {
        // Fallback to direct Notification API
      }

      if (!nativeSent) {
        try {
          new global.Notification(alert.title, notifOptions);
          nativeSent = true;
        } catch (e) {}
      }
    }

    if (opts.reminders && opts.member) {
      sendOptionalNtfyPush(opts.reminders, opts.member, alert);
    }

    return nativeSent;
  }

  function runCheck(getContextFn, onAlertTriggered) {
    const ctx = getContextFn();
    if (!ctx || !ctx.activeMember) return null;

    const sentMap = loadSentMap();
    const evaluation = evaluateDueAlerts({
      activeMember: ctx.activeMember,
      members: ctx.state.members,
      walks: ctx.state.walks,
      exemptions: ctx.state.exemptions,
      reminders: ctx.state.settings.reminders,
      now: new Date(),
      alreadySentSet: sentMap
    });

    evaluation.dueNotifications.forEach(function (alert) {
      markAlertSent(alert.key);
      deliverNotification(alert, {
        reminders: ctx.state.settings.reminders,
        member: ctx.activeMember
      });
      if (typeof onAlertTriggered === 'function') {
        onAlertTriggered(alert);
      }
    });

    return evaluation;
  }

  function startScheduler(getContextFn, onAlertTriggered) {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
    }
    runCheck(getContextFn, onAlertTriggered);
    schedulerTimer = setInterval(function () {
      runCheck(getContextFn, onAlertTriggered);
    }, 30000);

    if (!visibilityBound) {
      visibilityBound = true;
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
          runCheck(getContextFn, onAlertTriggered);
        }
      });
    }
  }

  AppDixie.Notifications = {
    FUNNY_ULTIMATUMS: FUNNY_ULTIMATUMS,
    parseTimeToMinutes: parseTimeToMinutes,
    formatNameList: formatNameList,
    getPendingChildrenForDate: getPendingChildrenForDate,
    buildChildWarning: buildChildWarning,
    pickFunnyUltimatum: pickFunnyUltimatum,
    buildParentReport: buildParentReport,
    evaluateDueAlerts: evaluateDueAlerts,
    getPermissionStatus: getPermissionStatus,
    requestPermission: requestPermission,
    deliverNotification: deliverNotification,
    runCheck: runCheck,
    startScheduler: startScheduler
  };
})(window);
