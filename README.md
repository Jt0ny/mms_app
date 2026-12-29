# Sistema MMS — Sistema Integral de Gestión de Manufactura

Aplicación web para la gestión de inventario (materia prima y materiales), catálogo de recetas y clientes, sincronización e importación de pedidos, planificación automática por operadores, registro diario de producción, control de mermas y panel de indicadores.

El acceso opera bajo dos roles:
- **Supervisor:** administración completa de catálogos, usuarios, sincronización, planificación, mermas y dashboard general.
- **Operador:** consulta de su planificación asignada, registro de producción diaria y reporte de mermas.

---

## Tecnologías principales

- **Frontend:** Vue 3, Vue Router 5, Vite 8 (con HTTPS local mediante `@vitejs/plugin-basic-ssl`), CSS nativo con variables de diseño.
- **Backend y Base de Datos:** Supabase (PostgreSQL, Auth, Row Level Security, funciones RPC y Edge Functions).
- **Integraciones y utilidades:** Axios (sincronización con APIs externas), SheetJS (`xlsx` para importación de pedidos desde Excel) y `@heroicons/vue`.
- **Despliegue:** Contenedor multi-etapa con Node 22 y `nginxinc/nginx-unprivileged` compatible con Docker y Red Hat OpenShift (`public/config.js` en tiempo de ejecución).

## Requisitos previos

- **Node.js** 20 o superior (recomendado Node 22 LTS) y **npm**.
- Un proyecto activo en [Supabase](https://supabase.com/dashboard).

---

## 1. Configuración de Base de Datos en Supabase

Desde el **SQL Editor** de tu proyecto en Supabase, ejecuta los scripts de la carpeta `db/` en este orden:

1. `db/01_schema.sql` — Tablas, restricciones e índices del sistema.
2. `db/02_rpc_functions.sql` — Funciones transaccionales y auxiliares de autenticación (`obtener_usuarios_rol`, `obtener_usuarios_id`, producción, planificación, etc.).
3. `db/03_rls_policies.sql` — Políticas de seguridad a nivel de fila (RLS) por rol.

---

## 2. Despliegue de la Edge Function (`crear-usuario`)

El módulo de usuarios utiliza la Edge Function ubicada en `supabase/functions/crear-usuario/index.ts`. Esta función verifica que quien hace la petición tenga rol `supervisor` (mediante el RPC `obtener_usuarios_rol`), crea el usuario en `auth.users` con privilegios de administrador y lo vincula en `public.usuarios` (con reversión automática si falla la inserción).

> **Variables de entorno de la función:** No es necesario crear secretos manuales (`secrets set`). Supabase inyecta automáticamente `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` en el entorno de ejecución de la Edge Function.

### Opción A — Despliegue por terminal con Supabase CLI (recomendado)

No necesitas instalar el CLI de forma global; puedes ejecutarlo directamente con `npx` desde la raíz del proyecto (`mms_app/`):

1. **Iniciar sesión en Supabase** (abrirá el navegador para autorizar el acceso):
   ```bash
   npx supabase login
   ```

2. **Vincular el repositorio local con tu proyecto de Supabase:**
   *(El `<PROJECT_REF>` es el código de 20 caracteres que aparece en la URL de tu proyecto `https://<PROJECT_REF>.supabase.co` o en **Project Settings → General → Reference ID**).*
   ```bash
   npx supabase link --project-ref <PROJECT_REF>
   ```

3. **Desplegar la función `crear-usuario`:**
   ```bash
   npx supabase functions deploy crear-usuario
   ```
   *(Alternativa directa sin ejecutar `link`: `npx supabase functions deploy crear-usuario --project-ref <PROJECT_REF>`).*

4. **Verificar que la función figure como `ACTIVE`:**
   ```bash
   npx supabase functions list
   ```

Una vez desplegada, quedará disponible en:
`https://<PROJECT_REF>.supabase.co/functions/v1/crear-usuario`

### Opción B — Despliegue desde Supabase Dashboard (sin terminal)

1. Ingresa a tu proyecto en **Supabase Dashboard** y abre **Edge Functions** en el menú lateral.
2. Haz clic en **Deploy a new function** → **Via Editor**.
3. Asigna como nombre exacto **`crear-usuario`**.
4. Reemplaza el código de plantilla por el contenido completo de `supabase/functions/crear-usuario/index.ts`.
5. Haz clic en **Deploy function** (manteniendo activada la verificación de JWT por defecto).

---

## 3. Configuración y ejecución local del Frontend

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Configurar variables de entorno:** copia `.env.example` a `.env` y completa los valores:

   | Variable | Descripción |
   | :--- | :--- |
   | `VITE_SUPABASE_URL` | URL del proyecto en Supabase (`https://<PROJECT_REF>.supabase.co`) |
   | `VITE_SUPABASE_ANON_KEY` | Clave pública (`anon` / `publishable key`) del proyecto en Supabase |
   | `VITE_API_PEDIDOS_URL` | Endpoint externo para sincronización de pedidos |
   | `VITE_API_MATERIA_PRIMA_URL` | Endpoint externo para sincronización de materia prima |
   | `VITE_API_MATERIALES_URL` | Endpoint externo para sincronización de materiales |

3. **Comandos disponibles:**
   - `npm run dev` — Inicia el servidor de desarrollo en HTTPS (`https://localhost:5173`).
   - `npm run build` — Compila la aplicación para producción en la carpeta `dist/`.
   - `npm run preview` — Sirve localmente la compilación generada en `dist/`.

---

## 4. Despliegue en contenedor (Docker / OpenShift)

Para construir la imagen de producción desde la raíz del proyecto:

```bash
docker build -f "Docker/Red hat/Dockerfile" -t mms_app .
```

La guía detallada de despliegue, manifiestos y configuración dinámica de variables en OpenShift se encuentra en `Docker/Red hat/README.md`.

---

## Estructura del proyecto

```text
├── db/
│   ├── 01_schema.sql          # Tablas, restricciones e índices
│   ├── 02_rpc_functions.sql   # Funciones PostgreSQL / RPC
│   └── 03_rls_policies.sql    # Políticas Row Level Security (RLS)
├── Docker/
│   └── Red hat/               # Dockerfile, nginx.conf, entrypoint.sh y deployment.yml
├── public/
│   └── config.js              # Inyección dinámica de variables de entorno en producción
├── src/
│   ├── assets/                # Recursos gráficos e identidad visual
│   ├── client/                # Clientes de Supabase y APIs externas
│   ├── components/            # Componentes Vue organizados por módulo
│   ├── composables/           # Estado reactivo compartido (auth, catálogos, mensajes)
│   ├── pages/                 # Vistas principales del sistema
│   ├── router/                # Rutas y guardias de navegación por rol
│   ├── utils/                 # Utilidades de fechas, alertas de stock y tiempos
│   └── style.css              # Sistema de diseño y estilos globales
└── supabase/
    └── functions/
        └── crear-usuario/     # Edge Function (Deno) para alta de usuarios por supervisor
```
