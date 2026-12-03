(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  const state = {
    members: [],
    settings: null,
    walks: [],
    exemptions: [],
    photoCache: Object.create(null),
    db: null,
    useFallbackOnly: false
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function openDatabase() {
    return new Promise(function (resolve) {
      if (!global.indexedDB) {
        state.useFallbackOnly = true;
        resolve(null);
        return;
      }
      try {
        const req = global.indexedDB.open(
          AppDixie.CONFIG.DB_NAME,
          AppDixie.CONFIG.DB_VERSION
        );
        req.onupgradeneeded = function (ev) {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('photos')) {
            db.createObjectStore('photos', { keyPath: 'id' });
          }
        };
        req.onsuccess = function (ev) {
          state.db = ev.target.result;
          resolve(state.db);
        };
        req.onerror = function () {
          state.useFallbackOnly = true;
          resolve(null);
        };
      } catch (e) {
        state.useFallbackOnly = true;
        resolve(null);
      }
    });
  }

  function idbGet(storeName, key) {
    return new Promise(function (resolve) {
      if (!state.db) {
        resolve(null);
        return;
      }
      try {
        const tx = state.db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function idbPut(storeName, value) {
    return new Promise(function (resolve) {
      if (!state.db) {
        resolve(false);
        return;
      }
      try {
        const tx = state.db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.put(value);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      } catch (e) {
        resolve(false);
      }
    });
  }

  function idbGetAll(storeName) {
    return new Promise(function (resolve) {
      if (!state.db) {
        resolve([]);
        return;
      }
      try {
        const tx = state.db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { resolve([]); };
      } catch (e) {
        resolve([]);
      }
    });
  }

  function idbDelete(storeName, key) {
    return new Promise(function (resolve) {
      if (!state.db) {
        resolve(false);
        return;
      }
      try {
        const tx = state.db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      } catch (e) {
        resolve(false);
      }
    });
  }

  function idbClear(storeName) {
    return new Promise(function (resolve) {
      if (!state.db) {
        resolve(false);
        return;
      }
      try {
        const tx = state.db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function persistMeta() {
    const payload = {
      version: AppDixie.CONFIG.STORAGE_VERSION,
      members: state.members,
      settings: state.settings,
      walks: state.walks,
      exemptions: state.exemptions
    };

    if (state.db && !state.useFallbackOnly) {
      await idbPut('meta', { key: 'appState', value: payload });
    }
    try {
      global.localStorage.setItem(
        AppDixie.CONFIG.LOCAL_FALLBACK_KEY,
        JSON.stringify(payload)
      );
    } catch (e) {
      // Ignore quota errors on fallback mirror when photos are in IndexedDB
    }
  }

  async function init() {
    await openDatabase();

    let loaded = null;
    if (state.db && !state.useFallbackOnly) {
      const record = await idbGet('meta', 'appState');
      if (record && record.value) {
        loaded = record.value;
      }
      const photos = await idbGetAll('photos');
      photos.forEach(function (p) {
        if (p && p.id && p.dataUrl) {
          state.photoCache[p.id] = p.dataUrl;
        }
      });
    }

    if (!loaded) {
      try {
        const raw = global.localStorage.getItem(AppDixie.CONFIG.LOCAL_FALLBACK_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch (e) {
        loaded = null;
      }
    }

    if (loaded) {
      state.members = (Array.isArray(loaded.members) && loaded.members.length
        ? loaded.members
        : clone(AppDixie.CONFIG.DEFAULT_MEMBERS)
      ).map(function (m) {
        return Object.assign({ exemptWeekdays: [] }, m, {
          exemptWeekdays: AppDixie.Allowance.normalizeExemptWeekdays(m.exemptWeekdays)
        });
      });
      state.settings = Object.assign(
        clone(AppDixie.CONFIG.DEFAULT_SETTINGS),
        loaded.settings || {}
      );
      const defaultSupa = clone(AppDixie.CONFIG.DEFAULT_SETTINGS.supabase);
      const savedSupa = (loaded.settings && loaded.settings.supabase) || {};
      // If this device was previously opened in empty Local mode (e.g. iOS Home Screen icon),
      // automatically adopt preconfigured family cloud credentials from config.js.
      if ((!savedSupa.url || !savedSupa.anonKey) && defaultSupa.enabled && defaultSupa.url && defaultSupa.anonKey) {
        state.settings.supabase = defaultSupa;
      } else {
        state.settings.supabase = Object.assign(defaultSupa, savedSupa);
      }
      state.settings.reminders = Object.assign(
        clone(AppDixie.CONFIG.DEFAULT_SETTINGS.reminders),
        (loaded.settings && loaded.settings.reminders) || {}
      );
      state.walks = Array.isArray(loaded.walks) ? loaded.walks : [];
      state.exemptions = Array.isArray(loaded.exemptions) ? loaded.exemptions : [];
    } else {
      state.members = clone(AppDixie.CONFIG.DEFAULT_MEMBERS);
      state.settings = clone(AppDixie.CONFIG.DEFAULT_SETTINGS);
      state.walks = [];
      state.exemptions = [];
      await persistMeta();
    }

    // If cloud sync is enabled, try pulling latest state
    if (state.settings.supabase && state.settings.supabase.enabled) {
      try {
        await syncFromSupabase();
      } catch (e) {
        // Keep local cache if offline
      }
    }

    return getState();
  }

  function getState() {
    return {
      members: state.members,
      settings: state.settings,
      walks: state.walks,
      exemptions: state.exemptions
    };
  }

  function getPhoto(photoId) {
    if (!photoId) return null;
    return state.photoCache[photoId] || null;
  }

  async function savePhoto(photoId, dataUrl) {
    if (!photoId || !dataUrl) return;
    state.photoCache[photoId] = dataUrl;
    if (state.db && !state.useFallbackOnly) {
      await idbPut('photos', { id: photoId, dataUrl: dataUrl });
    }
  }

  async function saveMembers(members) {
    state.members = clone(members);
    await persistMeta();
    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.saveMembersAndSettings(
        state.settings.supabase,
        state.members,
        state.settings
      );
    }
  }

  async function saveSettings(newSettings) {
    state.settings = clone(newSettings);
    await persistMeta();
    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.saveMembersAndSettings(
        state.settings.supabase,
        state.members,
        state.settings
      );
    }
  }

  /**
   * Saves cloud credentials locally and pulls shared family state from Supabase
   * without overwriting existing cloud members/settings with fresh device defaults.
   */
  async function connectCloudAndPull(supaCfg) {
    state.settings.supabase = clone(supaCfg);
    await persistMeta();
    if (supaCfg && supaCfg.enabled) {
      await syncFromSupabase();
    }
    return getState();
  }

  async function addWalk(walk, photoDataUrl) {
    const entry = clone(walk);
    if (!entry.id) {
      entry.id = 'walk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    }
    if (photoDataUrl) {
      const photoId = 'photo_' + entry.id;
      entry.photoId = photoId;
      await savePhoto(photoId, photoDataUrl);
    }

    state.walks.unshift(entry);
    await persistMeta();

    if (state.settings.supabase && state.settings.supabase.enabled) {
      const remoteUrl = await AppDixie.SupabaseAdapter.saveWalk(
        state.settings.supabase,
        entry,
        photoDataUrl
      );
      if (remoteUrl) {
        entry.photoUrl = remoteUrl;
        await persistMeta();
      }
    }
    return entry;
  }

  async function updateWalk(walkId, patch) {
    const idx = state.walks.findIndex(function (w) { return w.id === walkId; });
    if (idx === -1) return null;
    state.walks[idx] = Object.assign({}, state.walks[idx], patch);
    await persistMeta();

    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.updateWalkStatus(
        state.settings.supabase,
        walkId,
        state.walks[idx].status,
        state.walks[idx].note
      );
    }
    return state.walks[idx];
  }

  async function deleteWalk(walkId) {
    const target = state.walks.find(function (w) { return w.id === walkId; });
    state.walks = state.walks.filter(function (w) { return w.id !== walkId; });
    if (target && target.photoId) {
      delete state.photoCache[target.photoId];
      await idbDelete('photos', target.photoId);
    }
    await persistMeta();

    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.deleteWalk(state.settings.supabase, walkId);
    }
  }

  async function addExemption(exemption) {
    // Replace any existing exemption for same member and day
    state.exemptions = state.exemptions.filter(function (ex) {
      return !(ex.memberId === exemption.memberId && ex.dateKey === exemption.dateKey);
    });
    const entry = Object.assign(
      {
        id: 'ex_' + exemption.memberId + '_' + exemption.dateKey,
        createdAt: new Date().toISOString()
      },
      exemption
    );
    state.exemptions.push(entry);
    await persistMeta();

    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.saveExemption(state.settings.supabase, entry);
    }
    return entry;
  }

  async function removeExemption(memberId, dateKey) {
    state.exemptions = state.exemptions.filter(function (ex) {
      return !(ex.memberId === memberId && ex.dateKey === dateKey);
    });
    await persistMeta();

    if (state.settings.supabase && state.settings.supabase.enabled) {
      await AppDixie.SupabaseAdapter.deleteExemption(
        state.settings.supabase,
        memberId,
        dateKey
      );
    }
  }

  async function syncFromSupabase() {
    const cfg = state.settings.supabase;
    if (!cfg || !cfg.url || !cfg.anonKey || !cfg.familyCode) {
      throw new Error('Configuración de Supabase incompleta.');
    }
    const remote = await AppDixie.SupabaseAdapter.loadAll(cfg);

    if (remote.members && remote.members.length) {
      state.members = remote.members.map(function (r) {
        return {
          id: r.member_key,
          name: r.name,
          role: r.role,
          monthlyAllowance: Number(r.monthly_allowance || 0),
          dailyPenalty: Number(r.daily_penalty || 0),
          pin: r.pin || '0000',
          color: r.color || '#2563EB',
          softBg: r.soft_bg || '#DBEAFE',
          avatarEmoji: r.avatar_emoji || '🙂',
          exemptWeekdays: AppDixie.Allowance.normalizeExemptWeekdays(r.exempt_weekdays)
        };
      });
    }

    if (remote.settings) {
      state.settings.petName = remote.settings.pet_name || 'Dixie';
      state.settings.currency = remote.settings.currency || '€';
      state.settings.trackingStartDate = remote.settings.tracking_start_date || null;
      if (remote.settings.home_lat !== null && remote.settings.home_lng !== null) {
        state.settings.homeLocation = {
          lat: Number(remote.settings.home_lat),
          lng: Number(remote.settings.home_lng),
          label: remote.settings.home_label || 'Casa'
        };
      }
      state.settings.reminders = Object.assign(
        clone(AppDixie.CONFIG.DEFAULT_SETTINGS.reminders),
        state.settings.reminders || {},
        {
          enabled: remote.settings.reminders_enabled !== false,
          childWarningTime: remote.settings.child_warning_time || '19:30',
          parentReportTime: remote.settings.parent_report_time || '21:00',
          childUltimatumTime: remote.settings.child_ultimatum_time || '21:45',
          ntfyTopicPrefix: remote.settings.ntfy_topic_prefix || ''
        }
      );
    }

    state.walks = (remote.walks || []).map(function (w) {
      return {
        id: w.id,
        memberId: w.member_id,
        dateKey: w.date_key,
        createdAt: w.created_at,
        lat: w.lat !== null ? Number(w.lat) : null,
        lng: w.lng !== null ? Number(w.lng) : null,
        accuracy: w.accuracy !== null ? Number(w.accuracy) : null,
        isSimulatedGps: !!w.is_simulated_gps,
        distanceMeters: w.distance_meters !== null ? Number(w.distance_meters) : null,
        status: w.status || 'valid',
        note: w.note || '',
        photoUrl: w.photo_url || null,
        manualEntry: !!w.manual_entry
      };
    });

    state.exemptions = (remote.exemptions || []).map(function (ex) {
      return {
        id: ex.id,
        memberId: ex.member_id,
        dateKey: ex.date_key,
        reason: ex.reason || '',
        createdBy: ex.created_by || 'parent',
        createdAt: ex.created_at
      };
    });

    await persistMeta();
    return getState();
  }

  /**
   * Seeds realistic demo walks & exemptions across the previous month (plus earlier days of current month)
   * so parents and children can see real allowance deductions, calendar colors, photos, and GPS maps immediately.
   */
  async function seedDemoData() {
    const Allowance = AppDixie.Allowance;
    const Media = AppDixie.Media;

    if (!state.settings.homeLocation) {
      state.settings.homeLocation = {
        lat: 40.4153,
        lng: -3.6845,
        label: 'Casa (ejemplo)'
      };
    }
    state.settings.trackingStartDate = null;

    state.walks = [];
    state.exemptions = [];
    state.photoCache = Object.create(null);
    await idbClear('photos');

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const curDay = now.getDate();

    const prevDate = new Date(curYear, curMonth - 2, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth() + 1;
    const prevDays = Allowance.getDaysInMonth(prevYear, prevMonth);

    const children = state.members.filter(function (m) { return m.role === 'child'; });
    const home = state.settings.homeLocation;

    // Specific demo pattern for previous month so each child shows realistic outcomes:
    // Emma: missed days 6 and 19 (-18 € -> 72 €), exempt day 14 (Excursión escolar)
    // Clara: missed days 4, 11, 22 (-15 € -> 35 €)
    // Matias: missed day 9 (-3 € -> 27 €), exempt day 20 (Resfriado)
    const missedPrev = {
      emma: [6, 19],
      clara: [4, 11, 22],
      matias: [9]
    };
    const exemptPrev = {
      emma: [{ day: 14, reason: 'Excursión escolar' }],
      clara: [],
      matias: [{ day: 20, reason: 'Resfriado en casa' }]
    };

    const photoTemplates = Object.create(null);
    for (let c = 0; c < children.length; c++) {
      const child = children[c];
      const gen = Media.generateDemoPhotoDataUrl({
        childName: child.name,
        dateLabel: 'Paseo verificado',
        timeLabel: c === 0 ? '18:20' : c === 1 ? '17:45' : '19:05',
        distanceLabel: '260 m de casa',
        accentColor: child.color
      });
      const sharedPhotoId = 'photo_demo_' + child.id;
      await savePhoto(sharedPhotoId, gen.dataUrl);
      photoTemplates[child.id] = { photoId: sharedPhotoId, photoSizeKB: gen.sizeKB };
    }

    function createWalkRecord(child, year, month, day, hour, minute) {
      const dateKey = Allowance.makeDateKey(year, month, day);
      const created = new Date(year, month - 1, day, hour, minute, 0);
      const loc = Media.createSimulatedLocation(home);
      const dist = Allowance.haversineMeters(home.lat, home.lng, loc.lat, loc.lng);
      const tpl = photoTemplates[child.id];
      return {
        id: 'demo_' + child.id + '_' + dateKey,
        memberId: child.id,
        dateKey: dateKey,
        createdAt: created.toISOString(),
        lat: loc.lat,
        lng: loc.lng,
        accuracy: 12,
        isSimulatedGps: true,
        distanceMeters: dist,
        status: 'valid',
        note: '',
        photoId: tpl.photoId,
        photoSizeKB: tpl.photoSizeKB,
        manualEntry: false
      };
    }

    // Fill previous month
    for (let c = 0; c < children.length; c++) {
      const child = children[c];
      const missList = missedPrev[child.id] || [];
      const exList = exemptPrev[child.id] || [];

      for (let d = 1; d <= prevDays; d++) {
        const exItem = exList.find(function (x) { return x.day === d; });
        if (exItem) {
          state.exemptions.push({
            id: 'ex_' + child.id + '_' + Allowance.makeDateKey(prevYear, prevMonth, d),
            memberId: child.id,
            dateKey: Allowance.makeDateKey(prevYear, prevMonth, d),
            reason: exItem.reason,
            createdBy: 'papa',
            createdAt: new Date(prevYear, prevMonth - 1, d, 21, 0).toISOString()
          });
          continue;
        }
        if (missList.indexOf(d) !== -1) {
          continue;
        }
        const hour = child.id === 'emma' ? 18 : child.id === 'clara' ? 17 : 19;
        const minute = (d * 7 + c * 11) % 50;
        state.walks.push(createWalkRecord(child, prevYear, prevMonth, d, hour, minute));
      }
    }

    // Fill earlier days of current month (if today > day 1)
    for (let d = 1; d < curDay; d++) {
      for (let c = 0; c < children.length; c++) {
        const child = children[c];
        // Leave 1 realistic missed day for Clara on day 2 if curDay > 3
        if (child.id === 'clara' && d === 2 && curDay > 3) continue;
        const hour = child.id === 'emma' ? 18 : child.id === 'clara' ? 17 : 19;
        state.walks.push(createWalkRecord(child, curYear, curMonth, d, hour, (d * 9) % 55));
      }
    }

    // On today, mark Clara as already walked so the Today screen shows both done & pending states
    const clara = children.find(function (m) { return m.id === 'clara'; });
    if (clara) {
      state.walks.push(
        createWalkRecord(
          clara,
          curYear,
          curMonth,
          curDay,
          Math.max(8, Math.min(20, now.getHours() - 1)),
          15
        )
      );
    }

    // Sort newest first
    state.walks.sort(function (a, b) {
      return b.createdAt.localeCompare(a.createdAt);
    });

    await persistMeta();
    return getState();
  }

  async function clearAllData() {
    state.walks = [];
    state.exemptions = [];
    state.photoCache = Object.create(null);
    await idbClear('photos');
    await persistMeta();
    return getState();
  }

  async function exportBackup() {
    const photos = Object.assign({}, state.photoCache);
    return JSON.stringify(
      {
        app: 'App-Dixie',
        exportedAt: new Date().toISOString(),
        version: AppDixie.CONFIG.STORAGE_VERSION,
        members: state.members,
        settings: state.settings,
        walks: state.walks,
        exemptions: state.exemptions,
        photos: photos
      },
      null,
      2
    );
  }

  async function importBackup(jsonText) {
    const data = JSON.parse(jsonText);
    if (!data || !Array.isArray(data.members) || !Array.isArray(data.walks)) {
      throw new Error('El archivo no es una copia válida de App-Dixie.');
    }
    state.members = data.members;
    state.settings = Object.assign(clone(AppDixie.CONFIG.DEFAULT_SETTINGS), data.settings || {});
    state.settings.reminders = Object.assign(
      clone(AppDixie.CONFIG.DEFAULT_SETTINGS.reminders),
      (data.settings && data.settings.reminders) || {}
    );
    state.settings.supabase = Object.assign(
      clone(AppDixie.CONFIG.DEFAULT_SETTINGS.supabase),
      (data.settings && data.settings.supabase) || {}
    );
    state.walks = data.walks;
    state.exemptions = Array.isArray(data.exemptions) ? data.exemptions : [];
    state.photoCache = Object.create(null);
    await idbClear('photos');

    if (data.photos && typeof data.photos === 'object') {
      const ids = Object.keys(data.photos);
      for (let i = 0; i < ids.length; i++) {
        await savePhoto(ids[i], data.photos[ids[i]]);
      }
    }
    await persistMeta();
    return getState();
  }

  AppDixie.Storage = {
    init: init,
    getState: getState,
    getPhoto: getPhoto,
    saveMembers: saveMembers,
    saveSettings: saveSettings,
    connectCloudAndPull: connectCloudAndPull,
    addWalk: addWalk,
    updateWalk: updateWalk,
    deleteWalk: deleteWalk,
    addExemption: addExemption,
    removeExemption: removeExemption,
    syncFromSupabase: syncFromSupabase,
    seedDemoData: seedDemoData,
    clearAllData: clearAllData,
    exportBackup: exportBackup,
    importBackup: importBackup
  };
})(window);
