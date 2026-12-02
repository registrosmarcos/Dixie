(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  const MONTH_NAMES_ES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const WEEKDAY_SHORT_ES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const WEEKDAY_NAMES_ES = [
    'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'
  ];

  function normalizeExemptWeekdays(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = Object.create(null);
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const n = Number(arr[i]);
      if (Number.isInteger(n) && n >= 0 && n <= 6 && !seen[n]) {
        seen[n] = true;
        out.push(n);
      }
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function getWeekdayIndexFromDateKey(dateKey) {
    const d = parseLocalDate(dateKey);
    return (d.getDay() + 6) % 7; // 0 = Lunes ... 6 = Domingo
  }

  function isWeeklyExemptDay(memberOrDays, dateOrKey) {
    const days = Array.isArray(memberOrDays)
      ? memberOrDays
      : memberOrDays && Array.isArray(memberOrDays.exemptWeekdays)
      ? memberOrDays.exemptWeekdays
      : [];
    if (!days.length) return false;
    const idx =
      dateOrKey instanceof Date
        ? (dateOrKey.getDay() + 6) % 7
        : getWeekdayIndexFromDateKey(dateOrKey);
    return days.indexOf(idx) !== -1;
  }

  function formatExemptWeekdays(exemptWeekdays) {
    const clean = normalizeExemptWeekdays(exemptWeekdays);
    if (!clean.length) return 'Ninguno (saca todos los días)';
    const names = clean.map(function (i) { return WEEKDAY_NAMES_ES[i]; });
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + ' y ' + names[1];
    return names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1];
  }

  /**
   * Formats a Date instance to 'YYYY-MM-DD' using local calendar fields (never UTC).
   */
  function formatLocalDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  /**
   * Parses 'YYYY-MM-DD' into a local Date at 00:00:00.
   */
  function parseLocalDate(dateStr) {
    const parts = String(dateStr).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }

  /**
   * Returns number of days in the given year & 1-based month (1..12).
   */
  function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  /**
   * Returns 'YYYY-MM-DD' for (year, month 1..12, day).
   */
  function makeDateKey(year, month, day) {
    return (
      String(year) +
      '-' +
      String(month).padStart(2, '0') +
      '-' +
      String(day).padStart(2, '0')
    );
  }

  /**
   * Returns 0-based Monday-first weekday index (0 = Mon ... 6 = Sun).
   */
  function getMondayFirstDayIndex(year, month, day) {
    const jsDay = new Date(year, month - 1, day).getDay(); // 0=Sun..6=Sat
    return (jsDay + 6) % 7;
  }

  /**
   * Haversine distance in meters between two lat/lng points, rounded to integer.
   */
  function haversineMeters(lat1, lng1, lat2, lng2) {
    if (
      typeof lat1 !== 'number' || typeof lng1 !== 'number' ||
      typeof lat2 !== 'number' || typeof lng2 !== 'number' ||
      Number.isNaN(lat1) || Number.isNaN(lng1) ||
      Number.isNaN(lat2) || Number.isNaN(lng2)
    ) {
      return null;
    }
    const R = 6371000;
    const toRad = function (deg) { return (deg * Math.PI) / 180; };
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function formatDistance(meters) {
    if (meters === null || meters === undefined || Number.isNaN(meters)) return '—';
    if (meters < 1000) return meters + ' m';
    const km = (meters / 1000).toFixed(1).replace('.', ',');
    return km + ' km';
  }

  function formatCurrency(amount, currency) {
    const cur = currency || '€';
    const num = Number(amount || 0);
    const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace('.', ',');
    return formatted + ' ' + cur;
  }

  function getMonthLabel(year, month) {
    return MONTH_NAMES_ES[month - 1] + ' ' + year;
  }

  /**
   * Computes the full monthly allowance summary for a child.
   * Rules:
   * - Cycle is day 1 to last day of month.
   * - Minimum balance is 0 € (never negative).
   * - Current day (todayKey) does NOT deduct yet until the day ends.
   * - Past days without a valid walk and without an exemption deduct dailyPenalty.
   * - Past days with only a rejected walk deduct dailyPenalty.
   */
  function calculateMonthlySummary(params) {
    const member = params.member;
    const year = params.year;
    const month = params.month;
    const walks = params.walks || [];
    const exemptions = params.exemptions || [];
    const referenceDate = params.referenceDate || new Date();
    const trackingStartDate = params.trackingStartDate || null;

    const todayKey = formatLocalDate(referenceDate);
    const daysInMonth = getDaysInMonth(year, month);

    // Index member walks and exemptions for fast lookup by dateKey
    const validWalkByDay = Object.create(null);
    const anyWalkByDay = Object.create(null);
    for (let i = 0; i < walks.length; i++) {
      const w = walks[i];
      if (!w || w.memberId !== member.id) continue;
      if (!anyWalkByDay[w.dateKey]) {
        anyWalkByDay[w.dateKey] = w;
      }
      if (w.status === 'valid' && !validWalkByDay[w.dateKey]) {
        validWalkByDay[w.dateKey] = w;
      }
    }

    const exemptionByDay = Object.create(null);
    for (let j = 0; j < exemptions.length; j++) {
      const ex = exemptions[j];
      if (!ex || ex.memberId !== member.id) continue;
      exemptionByDay[ex.dateKey] = ex;
    }

    const weeklyExemptList = normalizeExemptWeekdays(member.exemptWeekdays);

    const days = [];
    let doneDays = 0;
    let exemptDays = 0;
    let missedDays = 0;
    let todayStatus = null;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = makeDateKey(year, month, day);
      const validWalk = validWalkByDay[dateKey] || null;
      const anyWalk = anyWalkByDay[dateKey] || null;
      const explicitExemption = exemptionByDay[dateKey] || null;
      const weekdayIdx = getMondayFirstDayIndex(year, month, day);
      const isWeeklyFree = weeklyExemptList.indexOf(weekdayIdx) !== -1;
      const effectiveExemption =
        explicitExemption ||
        (isWeeklyFree
          ? {
              memberId: member.id,
              dateKey: dateKey,
              reason: 'Día fijo libre cada semana (' + WEEKDAY_NAMES_ES[weekdayIdx] + ')',
              isWeekly: true
            }
          : null);

      let status;
      if (validWalk) {
        status = 'done';
        doneDays++;
      } else if (trackingStartDate && dateKey < trackingStartDate) {
        status = 'not_started';
      } else if (dateKey > todayKey) {
        status = 'future';
      } else if (dateKey === todayKey) {
        if (effectiveExemption) {
          status = 'exempt';
          exemptDays++;
        } else if (anyWalk && anyWalk.status === 'rejected') {
          status = 'today_rejected';
        } else {
          status = 'today_pending';
        }
        todayStatus = status;
      } else {
        // Past day (dateKey < todayKey)
        if (effectiveExemption) {
          status = 'exempt';
          exemptDays++;
        } else if (anyWalk && anyWalk.status === 'rejected') {
          status = 'rejected';
          missedDays++;
        } else {
          status = 'missed';
          missedDays++;
        }
      }

      if (dateKey === todayKey && !todayStatus) {
        todayStatus = status;
      }

      days.push({
        day: day,
        dateKey: dateKey,
        status: status,
        walk: validWalk || anyWalk,
        exemption: effectiveExemption,
        isWeeklyExempt: isWeeklyFree
      });
    }

    const monthlyAllowance = Number(member.monthlyAllowance || 0);
    const dailyPenalty = Number(member.dailyPenalty || 0);
    const rawDeduction = missedDays * dailyPenalty;
    const balance = Math.max(0, monthlyAllowance - rawDeduction);
    const effectiveDeduction = monthlyAllowance - balance;
    const percentRemaining =
      monthlyAllowance > 0 ? Math.round((balance / monthlyAllowance) * 100) : 0;

    return {
      memberId: member.id,
      year: year,
      month: month,
      daysInMonth: daysInMonth,
      monthlyAllowance: monthlyAllowance,
      dailyPenalty: dailyPenalty,
      doneDays: doneDays,
      exemptDays: exemptDays,
      missedDays: missedDays,
      rawDeduction: rawDeduction,
      effectiveDeduction: effectiveDeduction,
      balance: balance,
      percentRemaining: percentRemaining,
      todayStatus: todayStatus,
      days: days
    };
  }

  /**
   * Computes consecutive valid walk streak ending today (or yesterday if today is still pending).
   * Exempt days preserve the streak without adding to the walk count.
   */
  function calculateStreak(params) {
    const memberId = params.memberId;
    const walks = params.walks || [];
    const exemptions = params.exemptions || [];
    const exemptWeekdays = normalizeExemptWeekdays(
      params.exemptWeekdays || (params.member && params.member.exemptWeekdays) || []
    );
    const referenceDate = params.referenceDate || new Date();
    const trackingStartDate = params.trackingStartDate || null;

    const validSet = Object.create(null);
    for (let i = 0; i < walks.length; i++) {
      const w = walks[i];
      if (w && w.memberId === memberId && w.status === 'valid') {
        validSet[w.dateKey] = true;
      }
    }

    const exemptSet = Object.create(null);
    for (let j = 0; j < exemptions.length; j++) {
      const ex = exemptions[j];
      if (ex && ex.memberId === memberId) {
        exemptSet[ex.dateKey] = true;
      }
    }

    const cursor = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      0, 0, 0, 0
    );

    function isDayExempt(dateObj, key) {
      if (exemptSet[key]) return true;
      if (!exemptWeekdays.length) return false;
      return exemptWeekdays.indexOf((dateObj.getDay() + 6) % 7) !== -1;
    }

    const todayKey = formatLocalDate(cursor);
    if (!validSet[todayKey] && !isDayExempt(cursor, todayKey)) {
      // Today is still pending: start checking from yesterday
      cursor.setDate(cursor.getDate() - 1);
    }

    let streak = 0;
    for (let step = 0; step < 365; step++) {
      const key = formatLocalDate(cursor);
      if (trackingStartDate && key < trackingStartDate) {
        break;
      }
      if (validSet[key]) {
        streak++;
      } else if (isDayExempt(cursor, key)) {
        // Exempt day (manual or weekly recurring) keeps the streak alive without incrementing walk count
      } else {
        break;
      }
      cursor.setDate(cursor.getDate() - 1);
    }

    return streak;
  }

  AppDixie.Allowance = {
    MONTH_NAMES_ES: MONTH_NAMES_ES,
    WEEKDAY_SHORT_ES: WEEKDAY_SHORT_ES,
    WEEKDAY_NAMES_ES: WEEKDAY_NAMES_ES,
    normalizeExemptWeekdays: normalizeExemptWeekdays,
    getWeekdayIndexFromDateKey: getWeekdayIndexFromDateKey,
    isWeeklyExemptDay: isWeeklyExemptDay,
    formatExemptWeekdays: formatExemptWeekdays,
    formatLocalDate: formatLocalDate,
    parseLocalDate: parseLocalDate,
    getDaysInMonth: getDaysInMonth,
    makeDateKey: makeDateKey,
    getMondayFirstDayIndex: getMondayFirstDayIndex,
    haversineMeters: haversineMeters,
    formatDistance: formatDistance,
    formatCurrency: formatCurrency,
    getMonthLabel: getMonthLabel,
    calculateMonthlySummary: calculateMonthlySummary,
    calculateStreak: calculateStreak
  };
})(window);
