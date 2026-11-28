/* ReservaYa - Sistema B (Reservas en Línea)
 * Prototipo Sprint 1: los datos se guardan en el navegador (localStorage).
 * Controles de seguridad incluidos:
 *  - Contraseñas guardadas como hash SHA-256 con sal (nunca en texto plano)
 *  - Política de contraseñas y bloqueo tras 5 intentos fallidos (2 minutos)
 *  - Mensajes de error genéricos (no revelan si un correo está registrado)
 *  - Sesión con expiración por inactividad (30 minutos)
 *  - Cada cliente solo ve y cancela SUS reservas (control de acceso por propietario)
 *  - Límite de 3 reservas activas por cuenta (caso de abuso: acaparar mesas)
 *  - Validación de entradas y render sin innerHTML (evita XSS)
 */
"use strict";

const DB_KEY = "reservaya_db_v1";
const SESSION_KEY = "reservaya_session";
const MAX_ATTEMPTS = 5;
const LOCK_MS = 2 * 60 * 1000;
const SESSION_MS = 30 * 60 * 1000;
const MAX_ACTIVAS = 3;
const DIAS_MAX = 30;
const HORAS = ["12:00", "13:00", "14:00", "15:00", "18:00", "19:00", "20:00", "21:00"];
const VISTAS = { reservar: "Reservar", mis: "Mis reservas" };

let db = null;
let vista = "reservar";
let busqueda = null; // { fecha, hora, personas, comentario, mesas: [], elegida }

/* ---------- utilidades ---------- */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c))); // texto siempre escapado
  }
  return el;
}
const $ = (id) => document.getElementById(id);
const uid = () => crypto.getRandomValues(new Uint32Array(2)).join("");
const limpiar = (s, max = 60) => String(s || "").trim().replace(/[<>]/g, "").slice(0, max);
const badge = (estado) => h("span", { class: "badge b-" + estado }, estado);
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function fechaISO(d) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}
const hoy = () => fechaISO(new Date());
const maxFecha = () => fechaISO(new Date(Date.now() + DIAS_MAX * 86400000));
const enElFuturo = (r) => new Date(`${r.fecha}T${r.hora}:00`).getTime() > Date.now();
const fechaBonita = (f) => new Date(`${f}T12:00:00`).toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" });

async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(salt + ":" + password);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newSalt() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function passwordValida(p) {
  return p.length >= 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
}

/* ---------- datos ---------- */
function guardar() { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

async function crearCliente(nombre, email, password) {
  const salt = newSalt();
  return { id: uid(), nombre, email, salt, hash: await hashPassword(password, salt), intentos: 0, bloqueadoHasta: 0 };
}

async function cargarDB() {
  try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch { db = null; }
  if (db && db.clientes) return;
  db = { clientes: [await crearCliente("Cliente Demo", "cliente@demo.com", "Cliente123!")], reservas: [] };
  guardar();
}

/* ---------- sesión ---------- */
function getSesion() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    if (!s || Date.now() > s.expira) { sessionStorage.removeItem(SESSION_KEY); return null; }
    const c = db.clientes.find((x) => x.id === s.userId);
    return c ? { ...s, nombre: c.nombre, email: c.email } : null;
  } catch { return null; }
}
function abrirSesion(id) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: id, expira: Date.now() + SESSION_MS }));
}
function renovarSesion() { const s = getSesion(); if (s) abrirSesion(s.userId); }

async function login(e) {
  e.preventDefault();
  const msg = $("login-msg");
  const email = limpiar($("login-email").value, 80).toLowerCase();
  const pass = $("login-pass").value;
  const c = db.clientes.find((x) => x.email === email);

  if (c && c.bloqueadoHasta > Date.now()) {
    msg.textContent = `Cuenta bloqueada por intentos fallidos. Intenta en ${Math.ceil((c.bloqueadoHasta - Date.now()) / 1000)} s.`;
    return;
  }
  if (!c || (await hashPassword(pass, c.salt)) !== c.hash) {
    if (c) {
      c.intentos += 1;
      if (c.intentos >= MAX_ATTEMPTS) { c.bloqueadoHasta = Date.now() + LOCK_MS; c.intentos = 0; }
      guardar();
    }
    msg.textContent = "Correo o contraseña incorrectos.";
    return;
  }
  c.intentos = 0; c.bloqueadoHasta = 0; guardar();
  abrirSesion(c.id);
  $("login-form").reset(); msg.textContent = "";
  vista = "reservar"; busqueda = null;
  render();
}

async function registrar(e) {
  e.preventDefault();
  const msg = $("reg-msg");
  const nombre = limpiar($("reg-name").value, 60);
  const email = limpiar($("reg-email").value, 80).toLowerCase();
  const p1 = $("reg-pass").value, p2 = $("reg-pass2").value;

  if (nombre.length < 3) return (msg.textContent = "Ingresa tu nombre completo.");
  if (!emailValido(email)) return (msg.textContent = "Correo inválido.");
  if (!passwordValida(p1)) return (msg.textContent = "La contraseña no cumple la política de seguridad.");
  if (p1 !== p2) return (msg.textContent = "Las contraseñas no coinciden.");
  if (db.clientes.some((x) => x.email === email)) {
    // mensaje genérico para no confirmar qué correos están registrados
    return (msg.textContent = "No se pudo crear la cuenta con esos datos.");
  }
  const c = await crearCliente(nombre, email, p1);
  db.clientes.push(c); guardar();
  $("register-form").reset(); msg.textContent = "";
  mostrarRegistro(false);
  abrirSesion(c.id);
  render();
}

function mostrarRegistro(si) {
  $("login-form").classList.toggle("hidden", si);
  $("register-form").classList.toggle("hidden", !si);
  $("login-msg").textContent = ""; $("reg-msg").textContent = "";
}
function logout() { sessionStorage.removeItem(SESSION_KEY); busqueda = null; render(); }

/* ---------- render ---------- */
function render() {
  const s = getSesion();
  $("login-view").classList.toggle("hidden", !!s);
  $("app-view").classList.toggle("hidden", !s);
  if (!s) return;

  $("session-info").textContent = s.nombre;
  const nav = $("nav"); nav.replaceChildren();
  Object.entries(VISTAS).forEach(([v, t]) =>
    nav.append(h("button", { class: v === vista ? "active" : "", onclick: () => { vista = v; render(); } }, t)));

  const main = $("main"); main.replaceChildren();
  main.append(vista === "mis" ? vMis(s) : vReservar(s));
}

function misReservas(s) { return db.reservas.filter((r) => r.clienteId === s.userId); }
function activas(s) { return misReservas(s).filter((r) => r.estado === "confirmada" && enElFuturo(r)); }

function vReservar(s) {
  const wrap = h("div", {},
    h("div", { class: "hero" }, h("h2", {}, "Reserva tu mesa"),
      h("p", { class: "muted" }, "Elige fecha, hora y número de personas. La disponibilidad se consulta en RestoAdmin.")));

  const nAct = activas(s).length;
  if (nAct >= MAX_ACTIVAS) {
    wrap.append(h("div", { class: "card" },
      h("p", {}, `Ya tienes ${MAX_ACTIVAS} reservas activas, que es el máximo por cuenta. Cancela una para hacer otra.`)));
    return wrap;
  }

  const fecha = h("input", { type: "date", min: hoy(), max: maxFecha(), value: busqueda?.fecha || fechaISO(new Date(Date.now() + 86400000)), required: true });
  const hora = h("select", {}, HORAS.map((x) => h("option", { value: x, selected: busqueda?.hora === x }, x)));
  const personas = h("input", { type: "number", min: "1", max: "6", value: busqueda?.personas || 2, required: true });
  const comentario = h("input", { type: "text", maxlength: "120", placeholder: "Ej.: cumpleaños, silla para bebé", value: busqueda?.comentario || "" });
  const estado = h("p", { class: "msg" });

  wrap.append(h("form", { class: "card section", onsubmit: async (e) => {
    e.preventDefault();
    const f = fecha.value, ho = hora.value, p = parseInt(personas.value, 10);
    if (!f || f < hoy() || f > maxFecha()) return (estado.textContent = `Elige una fecha entre hoy y los próximos ${DIAS_MAX} días.`);
    if (!HORAS.includes(ho)) return (estado.textContent = "Hora inválida.");
    if (!(p >= 1 && p <= 6)) return (estado.textContent = "Número de personas entre 1 y 6.");
    if (!enElFuturo({ fecha: f, hora: ho })) return (estado.textContent = "Esa hora ya pasó. Elige otra.");
    estado.textContent = "Consultando disponibilidad en RestoAdmin…";
    try {
      const mesas = await Integracion.consultarDisponibilidad(f, ho, p, db.reservas);
      busqueda = { fecha: f, hora: ho, personas: p, comentario: limpiar(comentario.value, 120), mesas, elegida: null };
      render();
    } catch (err) { estado.textContent = err.message; }
  } },
    h("div", { class: "form-row" },
      h("label", {}, "Fecha", fecha), h("label", {}, "Hora", hora), h("label", {}, "Personas", personas)),
    h("div", { class: "form-row section" }, h("label", {}, "Comentario (opcional)", comentario)),
    h("div", { class: "form-row" },
      h("button", { class: "btn primary", type: "submit" }, "Buscar disponibilidad"),
      h("span", { class: "muted" }, `Reservas activas: ${nAct} de ${MAX_ACTIVAS}`)),
    estado));

  if (busqueda) wrap.append(resultados(s));
  return wrap;
}

function resultados(s) {
  const b = busqueda;
  const box = h("div", { class: "card" },
    h("h3", {}, `Mesas disponibles: ${fechaBonita(b.fecha)}, ${b.hora}, ${b.personas} persona(s)`));
  if (!b.mesas.length) {
    box.append(h("p", { class: "muted" }, "No hay mesas disponibles para ese horario. Prueba con otra hora."));
    return box;
  }
  box.append(h("div", { class: "grid section" }, b.mesas.map((m) =>
    h("div", { class: "mesa elegible" + (b.elegida === m.numero ? " seleccionada" : ""), onclick: () => { b.elegida = m.numero; render(); } },
      h("h3", {}, `Mesa ${m.numero}`), h("div", { class: "muted" }, `Hasta ${m.capacidad} personas`),
      b.elegida === m.numero ? h("span", { class: "badge b-reservada" }, "✓ Seleccionada") : h("span", { class: "muted" }, "Toca para elegir")))));
  const msg = h("p", { class: "msg" });
  box.append(h("div", { class: "form-row" },
    h("button", { class: "btn primary", disabled: !b.elegida, onclick: async (e) => {
      e.target.disabled = true;
      if (activas(s).length >= MAX_ACTIVAS) { msg.textContent = "Alcanzaste el máximo de reservas activas."; return; }
      // revalidar disponibilidad antes de confirmar (evita doble reserva)
      const libres = await Integracion.consultarDisponibilidad(b.fecha, b.hora, b.personas, db.reservas);
      if (!libres.some((m) => m.numero === b.elegida)) { msg.textContent = "Esa mesa acaba de ser reservada. Elige otra."; busqueda.mesas = libres; busqueda.elegida = null; render(); return; }
      const reserva = { id: uid(), clienteId: s.userId, cliente: s.nombre, mesa: b.elegida, fecha: b.fecha, hora: b.hora, personas: b.personas, comentario: b.comentario, estado: "confirmada", creada: Date.now() };
      try {
        const r = await Integracion.enviarReserva({ mesa: reserva.mesa, fecha: reserva.fecha, hora: reserva.hora, personas: reserva.personas, cliente: reserva.cliente });
        reserva.sincronizado = r.sincronizado;
        db.reservas.push(reserva); guardar();
        busqueda = null; vista = "mis"; render();
      } catch (err) { msg.textContent = err.message; e.target.disabled = false; }
    } }, b.elegida ? `Confirmar reserva en mesa ${b.elegida}` : "Elige una mesa"),
    msg));
  return box;
}

function vMis(s) {
  const lista = misReservas(s).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).reverse();
  return h("div", {},
    h("h2", {}, "Mis reservas"),
    h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Fecha"), h("th", {}, "Hora"), h("th", {}, "Mesa"), h("th", {}, "Personas"), h("th", {}, "Estado"), h("th", {}, "Acción"))),
      h("tbody", {}, lista.length === 0
        ? h("tr", {}, h("td", { colspan: "6", class: "muted" }, "Aún no tienes reservas."))
        : lista.map((r) => h("tr", {},
          h("td", {}, fechaBonita(r.fecha), r.comentario ? h("div", { class: "muted" }, r.comentario) : null),
          h("td", {}, r.hora), h("td", {}, `Mesa ${r.mesa}`), h("td", {}, r.personas),
          h("td", {}, badge(r.estado), r.estado === "confirmada" ? h("div", { class: "sync" }, Integracion.MODO_SIMULADO ? "Enviada a RestoAdmin (simulado)" : "Sincronizada con RestoAdmin") : null),
          h("td", {}, r.estado === "confirmada" && enElFuturo(r)
            ? h("button", { class: "btn small danger", onclick: async () => {
              if (!confirm("¿Cancelar esta reserva?")) return;
              const sesion = getSesion();
              if (!sesion || r.clienteId !== sesion.userId) return; // solo el dueño puede cancelar
              await Integracion.cancelarReserva(r.id);
              r.estado = "cancelada"; guardar(); render();
            } }, "Cancelar")
            : "—"))))));
}

/* ---------- inicio ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  await cargarDB();
  $("login-form").addEventListener("submit", login);
  $("register-form").addEventListener("submit", registrar);
  $("go-register").addEventListener("click", () => mostrarRegistro(true));
  $("go-login").addEventListener("click", () => mostrarRegistro(false));
  $("logout").addEventListener("click", logout);
  ["click", "keydown"].forEach((ev) => document.addEventListener(ev, renovarSesion));
  setInterval(() => { if (!getSesion() && !$("app-view").classList.contains("hidden")) render(); }, 30000);
  render();
});
