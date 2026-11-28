# ReservaYa: Sistema B (Reservas en Línea)

Proyecto de la materia **Desarrollo de Software Seguro (ISWZ3206)**, Universidad de las Américas (UDLA).

**Integrantes:** Lenín Arévalo, David Carvajal, Roberto Manosalvas, Ashlee Soledispa

## ¿Qué es?

ReservaYa es la aplicación web pública donde los clientes reservan una mesa en el restaurante desde su celular o computadora. Se integra con el **Sistema A (RestoAdmin)**: consulta allí la disponibilidad de mesas y le envía las reservas confirmadas para que la mesa quede bloqueada.

## Funcionalidades

- Registro e inicio de sesión de clientes.
- Búsqueda de mesas disponibles por fecha (hasta 30 días), hora y número de personas.
- Selección de mesa y confirmación de la reserva, con comentario opcional.
- Historial **Mis reservas**, con opción de cancelar las reservas futuras.

## Usuario de prueba

| Correo           | Contraseña  |
|------------------|-------------|
| cliente@demo.com | Cliente123! |

También puedes crear tu propia cuenta desde **Regístrate**.

## Integración con RestoAdmin

Toda la comunicación con el Sistema A está en `integracion.js`, que define el contrato de la API REST:

| Método | Endpoint                     | Uso                                   |
|--------|------------------------------|---------------------------------------|
| GET    | `/api/v1/disponibilidad`     | Mesas libres por fecha, hora y personas |
| POST   | `/api/v1/reservas`           | Enviar una reserva confirmada         |
| DELETE | `/api/v1/reservas/{id}`      | Cancelar una reserva                  |

Seguridad del canal: solo HTTPS, `Authorization: Bearer <JWT>` y `x-api-key` por sistema. RestoAdmin es la única fuente de verdad sobre el estado de las mesas.

> En esta versión (Sprint 1) la integración está en **modo simulado** (`MODO_SIMULADO = true`): usa el mismo catálogo de mesas de RestoAdmin para demostrar el flujo completo. La conexión real se implementa en el Sprint 3.

## Controles de seguridad implementados

- Contraseñas guardadas como **hash SHA-256 con sal**, nunca en texto plano.
- Política de contraseñas: mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo.
- **Bloqueo de cuenta** por 2 minutos tras 5 intentos fallidos.
- Mensajes de error genéricos en el login y el registro (no revelan qué correos están registrados).
- **Sesión con expiración** tras 30 minutos de inactividad.
- Cada cliente solo puede ver y cancelar **sus propias** reservas.
- **Límite de 3 reservas activas por cuenta** (mitiga el caso de abuso de acaparar mesas).
- Se revalida la disponibilidad justo antes de confirmar (evita la doble reserva).
- Validación de fechas, horas y cantidades, y renderizado sin `innerHTML` (protección contra XSS).
- **Content-Security-Policy** y cabeceras de seguridad (`vercel.json`).

## Alcance de esta versión (Sprint 1)

Prototipo **frontend**: los datos se guardan en el navegador (`localStorage`). Según la planificación:

- **Sprint 2:** backend en Node.js (Express) + PostgreSQL, bcrypt, JWT y 2FA opcional con app Authenticator (TOTP).
- **Sprint 3:** conexión real con la API de RestoAdmin (HTTPS + JWT + API key).
- **Sprint 4:** pruebas de penetración con OWASP ZAP y despliegue final.

## Ejecutar en local

No necesita instalar nada. Abre `index.html` en el navegador o usa un servidor local:

```bash
npx serve .
```

## Desplegar

1. Sube esta carpeta a un repositorio de GitHub.
2. En [vercel.com](https://vercel.com), elige **Add New → Project** e importa el repositorio.
3. Framework Preset: **Other**. Sin comando de build. Haz clic en **Deploy**.
