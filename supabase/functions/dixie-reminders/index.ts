// Supabase Edge Function: dixie-reminders
// Envía notificaciones en segundo plano con los móviles bloqueados usando ntfy.sh
// (sin necesidad de servidores propios ni certificados Apple/Google).
//
// Programación sugerida (Supabase Cron / pg_cron, hora España Europe/Madrid):
// - 19:30 -> ?mode=child_warning
// - 21:00 -> ?mode=parent_report
// - 21:45 -> ?mode=child_ultimatum

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const FUNNY_ULTIMATUMS = [
  '🚨 ¡ULTIMÁTUM DE DIXIE! 🐶 {name}, Dixie ya tiene la correa en la boca y mira tu hucha con pena… ¡Sal antes de las 22:00 o vuelan {penalty} €!',
  '⏰ ¡CÓDIGO ROJO PERRUNO! 🐾 {name}, Dixie amenaza con chivarse a Papá y Mamá. Corre a sacarla o hoy despides {penalty} € de tu paga.',
  '🐕💨 ¡Última llamada para {name}! El vuelo "Paseo de Dixie" despega antes de las 22:00. Si lo pierdes, tu paga encoge -{penalty} €.',
  '🆘 {name}, Dixie está haciendo huelga de ojitos tristes junto a la puerta 🥺 ¡Sácala con foto y GPS antes de decir adiós a {penalty} €!',
  '💸 ¡Alarma de hucha! {name}, a las 22:00 suena la campana y tus {penalty} € corren peligro. ¡Dixie pide pis y paseo YA! 🐾',
  '🕵️‍♀️ {name}, misión imposible antes de las 22:00: sacar a Dixie, hacer foto y volver antes de que se autodestruyan {penalty} € de tu paga.',
  '🐶📢 Atención, {name}: Dixie acaba de anunciar por megafonía que cruza las patas hasta las 22:00… ¡Rescata tus {penalty} €!',
  '🎭 Drama en el salón, {name}: Dixie se ha tirado al suelo en modo estatua esperando su paseo. ¡Salva el día y tus {penalty} € antes de las 22:00!',
  '⚡ ¡Modo turbo activado, {name}! Quedan pocos minutos para las 22:00. Un paseíto rápido con Dixie = {penalty} € salvados en tu cuenta.',
  '🐾💌 Nota oficial de Dixie para {name}: "Prometo portarme súper bien si salimos ya… y además no pierdes {penalty} €". ¡Faltan minutos!',
  '🏃💨 {name}, si bates el récord saliendo ahora con Dixie te llevas aplauso perruno y proteges tus {penalty} € antes del toque de las 22:00.',
  '🌙✨ Antes de que den las 22:00, {name}: Dixie quiere ver las estrellas (y un árbol del parque). ¡Sube foto + GPS y salva {penalty} €!'
];

function getMadridDateInfo(): { dateKey: string; weekdayIdx: number; year: number; month: number; day: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  const d = Number(parts.find((p) => p.type === 'day')?.value);
  const dateKey = `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const jsDay = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
  const weekdayIdx = (jsDay + 6) % 7; // 0=Mon..6=Sun
  return { dateKey, weekdayIdx, year: y, month: m, day: d };
}

function formatNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} y ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

async function pushNtfy(topic: string, title: string, body: string, priority = '3') {
  await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
    method: 'POST',
    headers: {
      Title: title,
      Priority: priority,
      Tags: 'dog,bell'
    },
    body
  });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const mode = url.searchParams.get('mode') || 'child_warning';
  const familyCode = url.searchParams.get('family') || 'dixie-familia';

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { dateKey, weekdayIdx, year, month, day } = getMadridDateInfo();

  const [{ data: settings }, { data: members }, { data: walks }, { data: exemptions }] =
    await Promise.all([
      supabase.from('dixie_settings').select('*').eq('family_code', familyCode).maybeSingle(),
      supabase.from('dixie_members').select('*').eq('family_code', familyCode),
      supabase
        .from('dixie_walks')
        .select('*')
        .eq('family_code', familyCode)
        .eq('date_key', dateKey)
        .eq('status', 'valid'),
      supabase
        .from('dixie_exemptions')
        .select('*')
        .eq('family_code', familyCode)
        .eq('date_key', dateKey)
    ]);

  if (!settings?.reminders_enabled || !settings?.ntfy_topic_prefix) {
    return new Response(JSON.stringify({ skipped: true, reason: 'reminders disabled or no ntfy prefix' }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const prefix = settings.ntfy_topic_prefix.trim();
  const validSet = new Set((walks || []).map((w: any) => w.member_id));
  const exemptSet = new Set((exemptions || []).map((e: any) => e.member_id));

  const children = (members || []).filter((m: any) => m.role === 'child');
  const parents = (members || []).filter((m: any) => m.role === 'parent');
  const pendingChildren = children.filter((c: any) => {
    if (validSet.has(c.member_key) || exemptSet.has(c.member_key)) return false;
    const weekly: number[] = Array.isArray(c.exempt_weekdays) ? c.exempt_weekdays : [];
    if (weekly.includes(weekdayIdx)) return false;
    return true;
  });

  const sent: string[] = [];

  if (mode === 'child_warning') {
    for (const c of pendingChildren) {
      await pushNtfy(
        `${prefix}-${c.member_key}`,
        'Aviso de Dixie (antes de las 20:00)',
        `¡Hola ${c.name}! Aún no has sacado a Dixie hoy. ¡Aún estás a tiempo de salvar tus ${c.daily_penalty} €!`,
        '3'
      );
      sent.push(c.member_key);
    }
  } else if (mode === 'child_ultimatum') {
    for (const c of pendingChildren) {
      const childHash = c.member_key.charCodeAt(0) + (c.member_key.charCodeAt(1) || 0) * 3;
      const seed = year * 372 + month * 31 + day + childHash;
      const tpl = FUNNY_ULTIMATUMS[seed % FUNNY_ULTIMATUMS.length];
      const msg = tpl
        .replace(/\{name\}/g, c.name)
        .replace(/\{penalty\}/g, String(c.daily_penalty));
      await pushNtfy(
        `${prefix}-${c.member_key}`,
        'ULTIMATUM DE DIXIE (antes de las 22:00)',
        msg,
        '4'
      );
      sent.push(c.member_key);
    }
  } else if (mode === 'parent_report' && pendingChildren.length > 0) {
    const names = pendingChildren.map((c: any) => c.name);
    const verb = names.length === 1 ? 'Aún no ha sacado' : 'Aún no han sacado';
    const body = `${verb} a Dixie hoy: ${formatNames(names)}.`;
    for (const p of parents) {
      await pushNtfy(`${prefix}-${p.member_key}`, 'Parte de Dixie (21:00)', body, '3');
      sent.push(p.member_key);
    }
  }

  return new Response(JSON.stringify({ ok: true, mode, dateKey, sent }), {
    headers: { 'Content-Type': 'application/json' }
  });
});
