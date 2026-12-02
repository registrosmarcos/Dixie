(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  function cleanUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function isJwt(token) {
    return typeof token === 'string' && token.split('.').length === 3 && token.indexOf('eyJ') === 0;
  }

  function headersFor(cfg, extra) {
    const h = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json'
    };
    if (isJwt(cfg.anonKey)) {
      h.Authorization = 'Bearer ' + cfg.anonKey;
    }
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        h[k] = extra[k];
      });
    }
    return h;
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binStr = atob(parts[1] || '');
    const len = binStr.length;
    const arr = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = binStr.charCodeAt(i);
    }
    return new Blob([arr], { type: mime });
  }

  async function requestJson(url, options) {
    const res = await fetch(url, options);
    if (!res.ok) {
      const txt = await res.text().catch(function () { return ''; });
      throw new Error('Supabase HTTP ' + res.status + (txt ? ': ' + txt.slice(0, 140) : ''));
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function testConnection(cfg) {
    if (!cfg || !cfg.url || !cfg.anonKey || !cfg.familyCode) {
      throw new Error('Faltan URL, Anon Key o Código Familiar.');
    }
    const base = cleanUrl(cfg.url);
    const endpoint =
      base +
      '/rest/v1/dixie_settings?family_code=eq.' +
      encodeURIComponent(cfg.familyCode) +
      '&select=family_code';
    await requestJson(endpoint, { headers: headersFor(cfg) });
    return true;
  }

  async function uploadPhoto(cfg, walkId, photoDataUrl) {
    if (!photoDataUrl) return null;
    const base = cleanUrl(cfg.url);
    const path = encodeURIComponent(cfg.familyCode) + '/' + encodeURIComponent(walkId) + '.jpg';
    const blob = dataUrlToBlob(photoDataUrl);
    const uploadHeaders = {
      apikey: cfg.anonKey,
      'Content-Type': blob.type || 'image/jpeg',
      'x-upsert': 'true'
    };
    if (isJwt(cfg.anonKey)) {
      uploadHeaders.Authorization = 'Bearer ' + cfg.anonKey;
    }
    const res = await fetch(base + '/storage/v1/object/walk-photos/' + path, {
      method: 'POST',
      headers: uploadHeaders,
      body: blob
    });
    if (!res.ok) {
      const txt = await res.text().catch(function () { return ''; });
      throw new Error('Error subiendo foto (' + res.status + '): ' + txt.slice(0, 120));
    }
    return base + '/storage/v1/object/public/walk-photos/' + path;
  }

  async function loadAll(cfg) {
    const base = cleanUrl(cfg.url);
    const fc = encodeURIComponent(cfg.familyCode);
    const h = headersFor(cfg);

    const results = await Promise.all([
      requestJson(base + '/rest/v1/dixie_members?family_code=eq.' + fc + '&select=*', { headers: h }),
      requestJson(base + '/rest/v1/dixie_walks?family_code=eq.' + fc + '&order=created_at.desc&select=*', { headers: h }),
      requestJson(base + '/rest/v1/dixie_exemptions?family_code=eq.' + fc + '&select=*', { headers: h }),
      requestJson(base + '/rest/v1/dixie_settings?family_code=eq.' + fc + '&select=*', { headers: h })
    ]);

    return {
      members: results[0] || [],
      walks: results[1] || [],
      exemptions: results[2] || [],
      settings: results[3] && results[3][0] ? results[3][0] : null
    };
  }

  async function saveWalk(cfg, walk, photoDataUrl) {
    const base = cleanUrl(cfg.url);
    let photoUrl = walk.photoUrl || null;
    if (photoDataUrl && photoDataUrl.indexOf('data:') === 0) {
      photoUrl = await uploadPhoto(cfg, walk.id, photoDataUrl);
    }

    const row = {
      id: walk.id,
      family_code: cfg.familyCode,
      member_id: walk.memberId,
      date_key: walk.dateKey,
      created_at: walk.createdAt,
      lat: walk.lat,
      lng: walk.lng,
      accuracy: walk.accuracy,
      is_simulated_gps: !!walk.isSimulatedGps,
      distance_meters: walk.distanceMeters,
      status: walk.status,
      note: walk.note || '',
      photo_url: photoUrl,
      manual_entry: !!walk.manualEntry
    };

    await requestJson(base + '/rest/v1/dixie_walks', {
      method: 'POST',
      headers: headersFor(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(row)
    });

    return photoUrl;
  }

  async function updateWalkStatus(cfg, walkId, status, note) {
    const base = cleanUrl(cfg.url);
    await requestJson(
      base + '/rest/v1/dixie_walks?id=eq.' + encodeURIComponent(walkId),
      {
        method: 'PATCH',
        headers: headersFor(cfg, { Prefer: 'return=minimal' }),
        body: JSON.stringify({ status: status, note: note || '' })
      }
    );
  }

  async function deleteWalk(cfg, walkId) {
    const base = cleanUrl(cfg.url);
    await requestJson(
      base + '/rest/v1/dixie_walks?id=eq.' + encodeURIComponent(walkId),
      {
        method: 'DELETE',
        headers: headersFor(cfg)
      }
    );
  }

  async function saveExemption(cfg, exemption) {
    const base = cleanUrl(cfg.url);
    const row = {
      id: exemption.id,
      family_code: cfg.familyCode,
      member_id: exemption.memberId,
      date_key: exemption.dateKey,
      reason: exemption.reason || '',
      created_by: exemption.createdBy || 'parent',
      created_at: exemption.createdAt
    };
    await requestJson(base + '/rest/v1/dixie_exemptions', {
      method: 'POST',
      headers: headersFor(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(row)
    });
  }

  async function deleteExemption(cfg, memberId, dateKey) {
    const base = cleanUrl(cfg.url);
    await requestJson(
      base +
        '/rest/v1/dixie_exemptions?family_code=eq.' +
        encodeURIComponent(cfg.familyCode) +
        '&member_id=eq.' +
        encodeURIComponent(memberId) +
        '&date_key=eq.' +
        encodeURIComponent(dateKey),
      {
        method: 'DELETE',
        headers: headersFor(cfg)
      }
    );
  }

  async function saveMembersAndSettings(cfg, members, settings) {
    const base = cleanUrl(cfg.url);
    const memberRows = members.map(function (m) {
      return {
        id: cfg.familyCode + '__' + m.id,
        family_code: cfg.familyCode,
        member_key: m.id,
        name: m.name,
        role: m.role,
        monthly_allowance: m.monthlyAllowance,
        daily_penalty: m.dailyPenalty,
        pin: m.pin,
        color: m.color,
        soft_bg: m.softBg,
        avatar_emoji: m.avatarEmoji,
        exempt_weekdays: Array.isArray(m.exemptWeekdays) ? m.exemptWeekdays : []
      };
    });

    await requestJson(base + '/rest/v1/dixie_members', {
      method: 'POST',
      headers: headersFor(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(memberRows)
    });

    await requestJson(base + '/rest/v1/dixie_settings', {
      method: 'POST',
      headers: headersFor(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify({
        family_code: cfg.familyCode,
        pet_name: settings.petName || 'Dixie',
        currency: settings.currency || '€',
        home_lat: settings.homeLocation ? settings.homeLocation.lat : null,
        home_lng: settings.homeLocation ? settings.homeLocation.lng : null,
        home_label: settings.homeLocation ? settings.homeLocation.label : null,
        tracking_start_date: settings.trackingStartDate || null,
        reminders_enabled: settings.reminders ? !!settings.reminders.enabled : true,
        child_warning_time: (settings.reminders && settings.reminders.childWarningTime) || '19:30',
        parent_report_time: (settings.reminders && settings.reminders.parentReportTime) || '21:00',
        child_ultimatum_time: (settings.reminders && settings.reminders.childUltimatumTime) || '21:45',
        ntfy_topic_prefix: (settings.reminders && settings.reminders.ntfyTopicPrefix) || ''
      })
    });
  }

  AppDixie.SupabaseAdapter = {
    testConnection: testConnection,
    loadAll: loadAll,
    saveWalk: saveWalk,
    updateWalkStatus: updateWalkStatus,
    deleteWalk: deleteWalk,
    saveExemption: saveExemption,
    deleteExemption: deleteExemption,
    saveMembersAndSettings: saveMembersAndSettings
  };
})(window);
