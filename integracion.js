/* Cliente de integración con el Sistema A (RestoAdmin).
 *
 * Contrato de la API REST (Sprint 3):
 *   GET    {API_URL}/api/v1/disponibilidad?fecha=YYYY-MM-DD&hora=HH:MM&personas=N
 *   POST   {API_URL}/api/v1/reservas          body: { mesa, fecha, hora, personas, cliente }
 *   DELETE {API_URL}/api/v1/reservas/{id}
 *   Cabeceras: Authorization: Bearer <JWT>  ·  x-api-key: <API key de ReservaYa>
 *   Solo por HTTPS. RestoAdmin es la única fuente de verdad sobre el estado de las mesas.
 *
 * En esta versión (Sprint 1) MODO_SIMULADO = true: las respuestas se generan localmente
 * con el mismo catálogo de mesas de RestoAdmin, para poder demostrar el flujo completo.
 * Nunca se guardan claves en este archivo: en producción vendrán de variables de entorno del backend.
 */
"use strict";

const Integracion = (() => {
  const MODO_SIMULADO = true;
  const API_URL = "https://restoadmin.example.com"; // se reemplaza en el Sprint 3

  // Catálogo de mesas de RestoAdmin (mismo que el Sistema A)
  const MESAS = [
    { numero: 1, capacidad: 2 }, { numero: 2, capacidad: 2 },
    { numero: 3, capacidad: 4 }, { numero: 4, capacidad: 4 },
    { numero: 5, capacidad: 6 }, { numero: 6, capacidad: 6 },
  ];

  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  async function consultarDisponibilidad(fecha, hora, personas, reservasExistentes) {
    if (!MODO_SIMULADO) {
      const url = `${API_URL}/api/v1/disponibilidad?` + new URLSearchParams({ fecha, hora, personas });
      const r = await fetch(url, { headers: { Authorization: "Bearer <JWT>" } });
      if (!r.ok) throw new Error("No se pudo consultar la disponibilidad.");
      return r.json();
    }
    await espera(250);
    const ocupadas = new Set(reservasExistentes
      .filter((x) => x.estado === "confirmada" && x.fecha === fecha && x.hora === hora)
      .map((x) => x.mesa));
    return MESAS.filter((m) => m.capacidad >= personas && !ocupadas.has(m.numero));
  }

  async function enviarReserva(reserva) {
    if (!MODO_SIMULADO) {
      const r = await fetch(`${API_URL}/api/v1/reservas`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer <JWT>" },
        body: JSON.stringify(reserva),
      });
      if (!r.ok) throw new Error("RestoAdmin rechazó la reserva.");
      return r.json();
    }
    await espera(250);
    return { ok: true, sincronizado: new Date().toISOString() };
  }

  async function cancelarReserva(id) {
    if (!MODO_SIMULADO) {
      const r = await fetch(`${API_URL}/api/v1/reservas/${encodeURIComponent(id)}`, {
        method: "DELETE", headers: { Authorization: "Bearer <JWT>" },
      });
      if (!r.ok) throw new Error("No se pudo cancelar en RestoAdmin.");
      return r.json();
    }
    await espera(150);
    return { ok: true };
  }

  return { consultarDisponibilidad, enviarReserva, cancelarReserva, MODO_SIMULADO };
})();
