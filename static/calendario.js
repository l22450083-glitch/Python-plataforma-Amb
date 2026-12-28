const _mesesCalendario = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];
let _eventosCalendario = [];
let _mesActualCalendario = new Date().getMonth();
let _anioActualCalendario = new Date().getFullYear();

function _escCalendario(valor) {
  return String(valor == null ? "" : valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function _fechaISOCalendario(fecha) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
}

function _fechaLegibleCalendario(fechaISO, opciones) {
  if (!fechaISO) return "Sin fecha";
  const fecha = new Date(`${fechaISO}T00:00:00`);
  return Number.isNaN(fecha.getTime())
    ? fechaISO
    : fecha.toLocaleDateString("es-MX", opciones || { day: "numeric", month: "long", year: "numeric" });
}

function _claseEstadoCalendario(estado) {
  if (estado === "Entregada") return "entregada";
  if (estado === "Vencida" || estado === "Entregada tarde") return "vencida";
  return "programada";
}

function _mostrarErrorCalendario(mensaje) {
  const error = document.getElementById("calendarioError");
  if (!error) return;
  error.textContent = mensaje || "";
  error.hidden = !mensaje;
}

function _mostrarMensajeCalendario(mensaje) {
  const aviso = document.getElementById("calendarioMensaje");
  if (!aviso) return;
  aviso.textContent = mensaje || "";
  aviso.hidden = !mensaje;
}

function _sincronizarControlesCalendario() {
  const mes = document.getElementById("calendarioMes");
  const anio = document.getElementById("calendarioAnio");
  if (mes) {
    mes.innerHTML = _mesesCalendario.map((nombre, indice) =>
      `<option value="${indice}">${nombre}</option>`
    ).join("");
    mes.value = String(_mesActualCalendario);
  }
  if (anio) anio.value = String(_anioActualCalendario);

  const esSupervisor = Boolean(window.supervisorAutenticado);
  const admin = document.getElementById("calendarioAdminPanel");
  const login = document.getElementById("calendarioLoginNotice");
  if (admin) admin.hidden = !esSupervisor;
  if (login) login.hidden = esSupervisor;

  const area = document.getElementById("calendarioArea");
  if (area && !area.options.length) {
    const areas = Array.isArray(window.AREAS_OPERATIVAS) ? window.AREAS_OPERATIVAS : [];
    area.innerHTML = `<option value="">Selecciona un área</option>${areas.map(item => {
      const nombre = typeof item === "string" ? item : item.nombre;
      return `<option value="${_escCalendario(nombre)}">${_escCalendario(nombre)}</option>`;
    }).join("")}`;
  }
}

async function _cargarEventosCalendario() {
  const respuesta = await fetch("/api/calendario", { cache: "no-store" });
  const data = await respuesta.json();
  if (!respuesta.ok) throw new Error(data.error || "No se pudieron cargar las fechas límite.");
  _eventosCalendario = Array.isArray(data.eventos) ? data.eventos : [];
}

function _renderizarGridCalendario() {
  const grid = document.getElementById("calendarioGrid");
  if (!grid) return;
  const mesBase = new Date(_anioActualCalendario, _mesActualCalendario, 1);
  const desplazamiento = (mesBase.getDay() + 6) % 7;
  const inicio = new Date(_anioActualCalendario, _mesActualCalendario, 1 - desplazamiento);
  const hoy = _fechaISOCalendario(new Date());
  const porFecha = {};

  _eventosCalendario.forEach(evento => {
    if (!porFecha[evento.fecha_limite]) porFecha[evento.fecha_limite] = [];
    porFecha[evento.fecha_limite].push(evento);
  });

  const celdas = [];
  for (let indice = 0; indice < 42; indice += 1) {
    const fecha = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + indice);
    const fechaISO = _fechaISOCalendario(fecha);
    const esMesActual = fecha.getMonth() === _mesActualCalendario;
    const eventos = porFecha[fechaISO] || [];
    const clases = [
      "calendario-dia",
      esMesActual ? "" : "calendario-dia-externo",
      fechaISO === hoy ? "calendario-dia-hoy" : ""
    ].filter(Boolean).join(" ");
    const lista = eventos.map(evento => {
      const estadoClase = _claseEstadoCalendario(evento.estado);
      return `<div class="calendario-evento-mini calendario-estado-${estadoClase}"
          title="${_escCalendario(`${evento.area}: ${evento.estado}`)}">${_escCalendario(evento.area)}</div>`;
    }).join("");
    celdas.push(`<div class="${clases}" role="gridcell">
      <button type="button" class="calendario-dia-numero" aria-label="Seleccionar ${_escCalendario(fechaISO)}"
        onclick="seleccionarDiaCalendario('${fechaISO}')">${fecha.getDate()}</button>
      <div class="calendario-eventos-dia">${lista}</div>
    </div>`);
  }
  grid.innerHTML = celdas.join("");
}

function _renderizarAgendaCalendario() {
  const titulo = document.getElementById("calendarioAgendaTitulo");
  const lista = document.getElementById("calendarioAgendaLista");
  if (!lista) return;
  if (titulo) titulo.textContent = `Fechas de ${_mesesCalendario[_mesActualCalendario]} ${_anioActualCalendario}`;

  const prefijo = `${_anioActualCalendario}-${String(_mesActualCalendario + 1).padStart(2, "0")}-`;
  const eventos = _eventosCalendario
    .filter(evento => String(evento.fecha_limite || "").startsWith(prefijo))
    .sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite) || a.area.localeCompare(b.area, "es"));
  if (!eventos.length) {
    lista.innerHTML = `<p class="calendario-agenda-vacia">No hay fechas asignadas para este mes.</p>`;
    return;
  }

  lista.innerHTML = `<div class="calendario-agenda-lista">${eventos.map(evento => {
    const estadoClase = _claseEstadoCalendario(evento.estado);
    const acciones = window.supervisorAutenticado ? `
      <div class="calendario-evento-acciones">
        <button type="button" class="boton" onclick="editarEventoCalendario('${_escCalendario(evento.id)}')">Editar</button>
        <button type="button" class="boton boton-rojo" onclick="eliminarEventoCalendario('${_escCalendario(evento.id)}')">Eliminar</button>
      </div>` : "";
    return `<article class="calendario-agenda-evento">
      <div class="calendario-agenda-cabecera">
        <span>${_escCalendario(evento.area)}</span>
        <span class="calendario-evento-mini calendario-estado-${estadoClase}">${_escCalendario(evento.estado)}</span>
      </div>
      <small>${_escCalendario(_fechaLegibleCalendario(evento.fecha_limite))}</small>
      ${evento.observaciones ? `<p>${_escCalendario(evento.observaciones)}</p>` : ""}
      ${acciones}
    </article>`;
  }).join("")}</div>`;
}

function _renderizarVistaCalendario() {
  _sincronizarControlesCalendario();
  _renderizarGridCalendario();
  _renderizarAgendaCalendario();
}

async function actualizarCalendario() {
  _mostrarErrorCalendario("");
  _mostrarMensajeCalendario("");
  _sincronizarControlesCalendario();
  try {
    await _cargarEventosCalendario();
    _renderizarVistaCalendario();
  } catch (error) {
    _mostrarErrorCalendario(error.message);
    const grid = document.getElementById("calendarioGrid");
    const agenda = document.getElementById("calendarioAgendaLista");
    if (grid) grid.innerHTML = "";
    if (agenda) agenda.innerHTML = "";
  }
}

function _sincronizarMesYAnioCalendario() {
  const mes = document.getElementById("calendarioMes");
  const anio = document.getElementById("calendarioAnio");
  if (mes) mes.value = String(_mesActualCalendario);
  if (anio) anio.value = String(_anioActualCalendario);
  _renderizarVistaCalendario();
}

function moverMesCalendario(cambio) {
  const fecha = new Date(_anioActualCalendario, _mesActualCalendario + cambio, 1);
  if (fecha.getFullYear() < 2000 || fecha.getFullYear() > 2100) {
    _mostrarErrorCalendario("El calendario permite consultar años entre 2000 y 2100.");
    return;
  }
  _mostrarErrorCalendario("");
  _mesActualCalendario = fecha.getMonth();
  _anioActualCalendario = fecha.getFullYear();
  _sincronizarMesYAnioCalendario();
}

function cambiarMesCalendario() {
  const control = document.getElementById("calendarioMes");
  if (!control) return;
  _mesActualCalendario = Number(control.value);
  _renderizarVistaCalendario();
}

function cambiarAnioCalendario() {
  const control = document.getElementById("calendarioAnio");
  const anio = Number(control && control.value);
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
    _mostrarErrorCalendario("El año debe estar entre 2000 y 2100.");
    if (control) control.value = String(_anioActualCalendario);
    return;
  }
  _mostrarErrorCalendario("");
  _anioActualCalendario = anio;
  _renderizarVistaCalendario();
}

function irAHoyCalendario() {
  const hoy = new Date();
  _mesActualCalendario = hoy.getMonth();
  _anioActualCalendario = hoy.getFullYear();
  _sincronizarMesYAnioCalendario();
}

function seleccionarDiaCalendario(fechaISO) {
  const id = document.getElementById("calendarioEventoId");
  const fecha = document.getElementById("calendarioFecha");
  if (id) id.value = "";
  if (fecha) fecha.value = fechaISO;
  document.getElementById("calendarioGuardar").textContent = "Guardar fecha";
  document.getElementById("calendarioCancelarEdicion").hidden = true;
  _mostrarMensajeCalendario("");
  _mostrarErrorCalendario("");
}

function editarEventoCalendario(eventoId) {
  if (!window.supervisorAutenticado) return;
  const evento = _eventosCalendario.find(item => item.id === eventoId);
  if (!evento) return;
  document.getElementById("calendarioEventoId").value = evento.id;
  document.getElementById("calendarioArea").value = evento.area;
  document.getElementById("calendarioFecha").value = evento.fecha_limite;
  document.getElementById("calendarioObservaciones").value = evento.observaciones || "";
  document.getElementById("calendarioGuardar").textContent = "Actualizar fecha";
  document.getElementById("calendarioCancelarEdicion").hidden = false;
  _mostrarErrorCalendario("");
  _mostrarMensajeCalendario("");
  document.getElementById("calendarioAdminPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function cancelarEdicionCalendario() {
  const formulario = document.getElementById("formularioCalendario");
  if (formulario) formulario.reset();
  document.getElementById("calendarioEventoId").value = "";
  document.getElementById("calendarioGuardar").textContent = "Guardar fecha";
  document.getElementById("calendarioCancelarEdicion").hidden = true;
  _mostrarErrorCalendario("");
  _mostrarMensajeCalendario("");
}

async function guardarEventoCalendario(eventoFormulario) {
  eventoFormulario.preventDefault();
  if (!window.supervisorAutenticado) {
    _mostrarErrorCalendario("Inicia sesión como supervisor para asignar fechas límite.");
    return;
  }
  const payload = {
    id: document.getElementById("calendarioEventoId").value,
    area: document.getElementById("calendarioArea").value,
    fecha_limite: document.getElementById("calendarioFecha").value,
    observaciones: document.getElementById("calendarioObservaciones").value
  };
  _mostrarErrorCalendario("");
  _mostrarMensajeCalendario("");
  try {
    const respuesta = await fetch("/api/calendario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudo guardar la fecha límite.");
    cancelarEdicionCalendario();
    const fecha = new Date(`${data.evento.fecha_limite}T00:00:00`);
    _mesActualCalendario = fecha.getMonth();
    _anioActualCalendario = fecha.getFullYear();
    _mostrarMensajeCalendario(`Fecha límite guardada para ${data.evento.area}.`);
    await _cargarEventosCalendario();
    _renderizarVistaCalendario();
    if (window.areaActiva && typeof actualizarPlazoArea === "function") {
      await actualizarPlazoArea(window.areaActiva);
    }
  } catch (error) {
    _mostrarErrorCalendario(error.message);
  }
}

async function eliminarEventoCalendario(eventoId) {
  if (!window.supervisorAutenticado) return;
  const evento = _eventosCalendario.find(item => item.id === eventoId);
  if (!evento || !confirm(`¿Eliminar la fecha límite de ${evento.area}?`)) return;
  _mostrarErrorCalendario("");
  _mostrarMensajeCalendario("");
  try {
    const respuesta = await fetch(`/api/calendario/${encodeURIComponent(eventoId)}`, { method: "DELETE" });
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudo eliminar la fecha límite.");
    _mostrarMensajeCalendario(`Se eliminó la fecha límite de ${evento.area}.`);
    await _cargarEventosCalendario();
    _renderizarVistaCalendario();
    if (window.areaActiva && typeof actualizarPlazoArea === "function") {
      await actualizarPlazoArea(window.areaActiva);
    }
  } catch (error) {
    _mostrarErrorCalendario(error.message);
  }
}

async function actualizarPlazoArea(area) {
  const aviso = document.getElementById("avisoPlazoArea");
  if (!aviso) return;
  if (!area) {
    aviso.hidden = true;
    return;
  }
  try {
    await _cargarEventosCalendario();
    const anio = new Date().getFullYear();
    const evento = _eventosCalendario.find(item => item.area === area && item.fecha_limite.startsWith(`${anio}-`));
    if (!evento) {
      aviso.className = "aviso-plazo-area";
      aviso.innerHTML = `<strong>Fecha límite ${anio}:</strong><p>El supervisor aún no ha asignado una fecha para ${_escCalendario(area)}.</p>`;
      aviso.hidden = false;
      return;
    }
    aviso.className = `aviso-plazo-area calendario-estado-${_claseEstadoCalendario(evento.estado)}`;
    aviso.innerHTML = `<strong>Fecha límite ${anio}: ${_escCalendario(_fechaLegibleCalendario(evento.fecha_limite))} · ${_escCalendario(evento.estado)}</strong>
      ${evento.observaciones ? `<p>${_escCalendario(evento.observaciones)}</p>` : ""}`;
    aviso.hidden = false;
  } catch (error) {
    aviso.className = "aviso-plazo-area calendario-estado-vencida";
    aviso.innerHTML = `<strong>No se pudo consultar la fecha límite.</strong><p>${_escCalendario(error.message)}</p>`;
    aviso.hidden = false;
  }
}

window.actualizarCalendario = actualizarCalendario;
window.actualizarPlazoArea = actualizarPlazoArea;
window.moverMesCalendario = moverMesCalendario;
window.cambiarMesCalendario = cambiarMesCalendario;
window.cambiarAnioCalendario = cambiarAnioCalendario;
window.irAHoyCalendario = irAHoyCalendario;
window.seleccionarDiaCalendario = seleccionarDiaCalendario;
window.editarEventoCalendario = editarEventoCalendario;
window.cancelarEdicionCalendario = cancelarEdicionCalendario;
window.guardarEventoCalendario = guardarEventoCalendario;
window.eliminarEventoCalendario = eliminarEventoCalendario;
