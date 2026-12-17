# Parqués Colombia: tareas que necesitan a una persona

Todo lo demás (ficha de la App Store, capturas, compilación, precio, edad) ya lo hizo Claude por la API. Estas tareas
solo se pueden hacer desde la web con la cuenta del dueño. Hazlas en este orden.

## 1. App Store Connect → Privacidad de la app (Apple no deja hacerlo por API)

1. Entra a https://appstoreconnect.apple.com → **Apps** → **Parqués Colombia** → en el menú de la izquierda,
   **Privacidad de la app** (App Privacy).
2. URL de la política de privacidad (si la pide): `https://parques-server-production.up.railway.app/privacidad`
3. **Recopilación de datos** → Empezar → "¿Recopilas datos de esta app?" → **Sí**.
4. Marca SOLO estos tipos de datos y toca **Guardar**:
   - Información de contacto → **Dirección de correo electrónico**
   - Contenido del usuario → **Fotos o videos** y **Otro contenido del usuario**
   - Identificadores → **ID de usuario**
   - Compras → **Historial de compras**
   - Uso → **Interacción con el producto**
5. Para CADA uno de esos tipos, responde igual:
   - Uso: solo **Funcionalidad de la app**.
   - ¿Vinculado a la identidad del usuario? → **Sí**.
   - ¿Se usa para rastrear? → **No**.
6. Toca **Publicar** (arriba a la derecha) para guardar las respuestas de privacidad.
7. NO envíes la app a revisión: eso lo hace Claude cuando le pasen el contacto (punto 2).

## 2. Datos de contacto para el revisor de Apple (solo los ve Apple)

Pásale a Claude: **nombre**, **apellido**, **teléfono con indicativo** (ej. `+57 300 123 4567`) y **correo**.
Con eso Claude llena la sección de revisión y envía la app a Apple.

## 3. Railway → pasar el servidor a un plan pagado (si no, el juego se apaga)

1. Entra a https://railway.com e inicia sesión.
2. Arriba a la derecha, la foto → **Account Settings** → **Plans** (o **Billing**).
3. Elige **Hobby** (unos US$5/mes) y agrega la tarjeta. Confirma que ya no diga "Trial".

## 4. Google Play (Android)

### 4a. Acceso para que Claude haga el resto por la API
1. En Play Console: **Configuración** (Setup) → **Acceso a la API** (API access). Si pide, vincula o crea un proyecto
   de Google Cloud.
2. **Crear cuenta de servicio** → abre Google Cloud → **Crear cuenta de servicio** con nombre `parques-play` → Listo →
   en la cuenta creada: **Claves** → **Agregar clave** → **JSON** (se descarga un archivo .json).
3. De vuelta en Play Console → **Usuarios y permisos** → **Invitar usuarios** → el correo de la cuenta de servicio
   (termina en `iam.gserviceaccount.com`) → permisos de la app **Parqués**: **Administrador** (o al menos: ver
   información de la app, editar ficha, administrar productos, versiones de prueba) → Invitar.
4. En GitHub: repositorio `fitness-life-ai` → **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret** → nombre `PARQUES_PLAY_SERVICE_ACCOUNT` → pega TODO el contenido del .json → Add secret.
   (No pegues ese archivo en ningún chat: es una clave secreta.)

### 4b. Formularios que Google solo deja llenar en la web
- **Contenido de la app → Clasificación del contenido**: categoría **Juego**; violencia, sexo, lenguaje, drogas: **No**;
  ¿interacción entre usuarios / chat? **Sí**; ¿comparte ubicación? **No**; ¿compras digitales? **Sí**;
  ¿juegos de azar simulados? **Sí (sin dinero real)**.
- **Contenido de la app → Seguridad de los datos**: mismos datos que Apple (correo, fotos, otro contenido del
  usuario, ID de usuario, historial de compras, interacción con la app); todos para **funcionalidad de la app**,
  **no compartidos con terceros**, **cifrados en tránsito: Sí**, **el usuario puede pedir que se borren: Sí**
  (desde Ajustes → Eliminar mi cuenta), URL de eliminación: `https://parques-server-production.up.railway.app/soporte`.
- **Contenido de la app → Público objetivo**: **13 años o más**. **Anuncios**: **No** (por ahora).
- **Política de privacidad**: `https://parques-server-production.up.railway.app/privacidad`

### 4c. RevenueCat (compras en Android)
1. https://app.revenuecat.com → proyecto de Parqués → **Apps** → **+ New** → **Google Play**, paquete `parques.app`.
2. Sube el mismo .json de la cuenta de servicio (credenciales de Google Play) donde lo pide.
3. Copia la **clave pública** que empieza por `goog_` y pásasela a Claude (esa sí se puede pegar).

### 4d. Prueba cerrada (si la cuenta de Google Play es personal)
Google exige **12 probadores** con la app instalada **14 días seguidos** antes de publicar. Consigue 12 correos de
Gmail de personas que la vayan a instalar y pásaselos a Claude (o agrégalos en Play Console → Pruebas →
Prueba cerrada → Probadores).
