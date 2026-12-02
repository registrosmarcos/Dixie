# App-Dixie 🐾

Aplicación web móvil (**PWA**) para hacer el seguimiento diario de los paseos de **Dixie** por **Emma, Clara y Matías**, con verificación por **foto + GPS** y cálculo automático de su paga mensual en **euros (€)**.

---

## 1. Cómo abrirla ahora mismo en este PC (Modo Local)
1. Haz doble clic en **`iniciar-app-dixie.bat`** (se abrirá automáticamente en tu navegador en `http://127.0.0.1:8080/`).
   - También puedes abrir directamente `index.html` con doble clic en cualquier navegador.
2. **PINs iniciales** (cámbialos cuando quieras en *Padres → Editar Pagas, Descuentos y PINs*):
   - **Emma**: `1111` (90 €/mes, -9 €/día sin paseo)
   - **Clara**: `2222` (50 €/mes, -5 €/día sin paseo)
   - **Matías**: `3333` (30 €/mes, -3 €/día sin paseo)
   - **Papá** y **Mamá**: `0000` (Acceso administrador)
3. Para probar rápidamente cómo queda un mes completo con descuentos, entra como **Papá** o **Mamá**, ve a la pestaña **Padres** y pulsa **✨ Cargar datos de ejemplo**, luego mira la pestaña **Saldo** (y pulsa `◀` para ver el mes anterior).

---

## 2. Reglas de la paga implementadas
- **1 paseo al día** por cada hijo, a **cualquier hora del día**.
- **Válido automáticamente** al subir **foto + geolocalización GPS**.
- **Ciclo mensual**: del **día 1 al último día** de cada mes.
- El día actual en curso no descuenta mientras no termine; cuando acaba un día sin paseo válido (ni exención de los padres), se descuenta la penalización diaria.
- **Saldo mínimo 0 €**: nunca queda en negativo.
- Los padres pueden invalidar paseos, perdonar/eximir días (enfermedad, lluvia, excursión), registrar paseos manuales y fijar la ubicación de casa para ver a cuántos metros se hizo cada foto.
- **Avisos y notificaciones automáticas** (horarios editables en *Padres → Avisos y Notificaciones*):
  - **19:30 h (antes de las 20:00)**: aviso al hijo/a que todavía no haya sacado a Dixie.
  - **21:00 h**: parte automático a **Papá y Mamá** indicando exactamente quién falta hoy (con botón directo para mandar ultimátum por WhatsApp).
  - **21:45 h (antes de las 22:00)**: **ultimátum gracioso** rotativo al hijo/a que siga pendiente.
  - En modo local funcionan con notificaciones del navegador y banners en la app (puedes probar las 3 al instante desde el panel de Padres). Para recibir avisos con la **pantalla bloqueada y la app cerrada** en los 5 móviles, despliega `supabase/functions/dixie-reminders/index.ts` en Supabase Cron + canal gratuito en la app móvil `ntfy` (configurando un prefijo único en *Padres → Canal ntfy.sh*).

---

## 3. Cómo usarla entre los 5 móviles (gratis en la nube)

Cuando queráis que Emma, Clara, Matías, tu mujer y tú compartáis los datos en tiempo real desde cada móvil:

### Paso A — Base de datos gratuita en Supabase (5 minutos)
1. Crea una cuenta gratuita en [supabase.com](https://supabase.com) y un proyecto nuevo.
2. En el menú lateral entra en **SQL Editor**, copia el contenido de `supabase/schema.sql` y pulsa **Run**.
3. Ve a **Project Settings → API** y copia:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key**

### Paso B — Publicar la app con HTTPS gratis (Netlify Drop)
1. Entra en [app.netlify.com/drop](https://app.netlify.com/drop).
2. Arrastra la carpeta completa `w:\Antigravity\App-Dixie` dentro de la página.
3. En segundos te dará un enlace `https://...netlify.app`. *(El HTTPS es obligatorio para que iPhone y Android permitan usar la cámara y el GPS).*

### Paso C — Conectar e instalar en los 5 móviles
1. En el enlace nuevo de Netlify, entra en tu móvil como **Papá** o **Mamá** (`0000`) → **Padres → Conectar en Nube (Supabase)**.
2. Pega tu **URL**, **Anon Key**, elige un **Código familiar** (ej. `dixie-casa`), marca **Activar sincronización** y pulsa **Guardar y sincronizar**.
3. En esa misma pantalla pulsa **📲 Enlace para otro móvil** y envíalo por WhatsApp a tu mujer, Emma, Clara y Matías: al abrirlo en sus teléfonos se conectarán automáticamente sin copiar claves.
4. Instala la app en cada móvil:
   - **iPhone (Safari)**: abre el enlace → botón **Compartir** (cuadrado con flecha) → **Añadir a pantalla de inicio**.
   - **Android (Chrome)**: abre el enlace → menú `⋮` → **Instalar aplicación** / **Añadir a pantalla de inicio**.

---

## 4. Pruebas automatizadas
Con el servidor local activo, abre `http://127.0.0.1:8080/tests/allowance-tests.html` para ejecutar las 23 pruebas unitarias del motor de cálculo de pagas y avisos.
