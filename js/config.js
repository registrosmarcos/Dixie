(function (global) {
  'use strict';

  const AppDixie = (global.AppDixie = global.AppDixie || {});

  AppDixie.CONFIG = {
    APP_NAME: 'App-Dixie',
    PET_NAME: 'Dixie',
    CURRENCY: '€',
    STORAGE_VERSION: 1,
    DB_NAME: 'AppDixieDB',
    DB_VERSION: 1,
    LOCAL_FALLBACK_KEY: 'app_dixie_state_v1',
    ACTIVE_MEMBER_KEY: 'app_dixie_active_member_id',
    NOTIFICATIONS_SENT_KEY: 'app_dixie_notif_sent_v1',
    DEFAULT_MEMBERS: [
      {
        id: 'emma',
        name: 'Emma',
        role: 'child',
        monthlyAllowance: 90,
        dailyPenalty: 9,
        pin: '1111',
        color: '#7C3AED',
        softBg: '#F3E8FF',
        avatarEmoji: '👧🏽',
        exemptWeekdays: []
      },
      {
        id: 'clara',
        name: 'Clara',
        role: 'child',
        monthlyAllowance: 50,
        dailyPenalty: 5,
        pin: '2222',
        color: '#0D9488',
        softBg: '#CCFBF1',
        avatarEmoji: '👧🏻',
        exemptWeekdays: []
      },
      {
        id: 'matias',
        name: 'Matías',
        role: 'child',
        monthlyAllowance: 30,
        dailyPenalty: 3,
        pin: '3333',
        color: '#D97706',
        softBg: '#FEF3C7',
        avatarEmoji: '👦🏽',
        exemptWeekdays: []
      },
      {
        id: 'papa',
        name: 'Papá',
        role: 'parent',
        monthlyAllowance: 0,
        dailyPenalty: 0,
        pin: '0000',
        color: '#2563EB',
        softBg: '#DBEAFE',
        avatarEmoji: '👨🏻'
      },
      {
        id: 'mama',
        name: 'Mamá',
        role: 'parent',
        monthlyAllowance: 0,
        dailyPenalty: 0,
        pin: '0000',
        color: '#4F46E5',
        softBg: '#E0E7FF',
        avatarEmoji: '👩🏻'
      }
    ],
    DEFAULT_SETTINGS: {
      petName: 'Dixie',
      currency: '€',
      homeLocation: null,
      trackingStartDate: null,
      reminders: {
        enabled: true,
        childWarningTime: '19:30',
        parentReportTime: '21:00',
        childUltimatumTime: '21:45',
        ntfyTopicPrefix: ''
      },
      supabase: {
        enabled: true,
        url: 'https://djyakqqqrhrrvsphewkv.supabase.co',
        anonKey: 'sb_publishable_gKE4MvphSDuoLekJZiGoPg_kkLPxS0K',
        familyCode: 'dixie-familia'
      }
    }
  };
})(window);
