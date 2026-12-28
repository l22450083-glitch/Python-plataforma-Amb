window.documentoSeleccionado = null;
let _actualizacionSupervisionEnCurso = false;

function _escSupervision(valor) {
  return String(valor == null ? "" : valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function _fechaSupervision(valor) {
  if (!valor) return "—";
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? valor : fecha.toLocaleString("es-MX");
}

function _claseEstadoSupervision(estatus) {
  return {
    "Pendiente": "pendiente",
    "En revisión": "revision",
    "Aprobado": "aprobado",
    "Con observaciones": "observaciones",
    "Corregido": "corregido",
  }[estatus] || "sin-inventario";
}

function _actualizarFiltroAreaSupervision(documentos) {
  const filtro = document.getElementById("filtroAreaSupervision");
  if (!filtro) return;
  const seleccion = filtro.value;
  const areas = [...new Set(documentos.map(doc => doc.area).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "es"));
  filtro.innerHTML = `<option value="">Todas las áreas</option>${areas.map(area =>
    `<option value="${_escSupervision(area)}">${_escSupervision(area)}</option>`
  ).join("")}`;
  if (areas.includes(seleccion)) filtro.value = seleccion;
}

function _asegurarEncabezadosSupervision() {
  const cuerpo = document.getElementById("tablaSupervision");
  const tabla = cuerpo && cuerpo.closest("table");
  if (!tabla || !tabla.tHead) return;
  const encabezados = [
    "Área",
    "Carpeta / Subárea",
    "Archivo / Documento",
    "Tipo de archivo",
    "Fecha de carga",
    "Estatus",
    "Acciones",
  ];
  const fila = tabla.tHead.rows[0];
  if (fila && fila.cells.length === encabezados.length &&
      encabezados.every((texto, indice) => fila.cells[indice].textContent.trim() === texto)) return;
  tabla.tHead.innerHTML = `<tr>${encabezados.map(texto => `<th>${texto}</th>`).join("")}</tr>`;
}

function filtrarSupervision() {
  const tabla = document.getElementById("tablaSupervision");
  if (!tabla) return;
  _asegurarEncabezadosSupervision();
  const documentos = window.documentosRecibidosSupervision || [];
  const filtroArea = document.getElementById("filtroAreaSupervision");
  const filtroEstado = document.getElementById("filtroEstadoSupervision");
  const filtroFecha = document.getElementById("filtroFechaSupervision");
  const area = filtroArea ? filtroArea.value : "";
  const estado = filtroEstado ? filtroEstado.value : "";
  const fecha = filtroFecha ? filtroFecha.value : "";
  const filtrados = documentos.filter(doc =>
    (!area || doc.area === area) &&
    (!estado || doc.estatus === estado) &&
    (!fecha || String(doc.fecha || "").slice(0, 10) === fecha)
  );

  tabla.innerHTML = filtrados.length ? filtrados.map(doc => {
    const clase = _claseEstadoSupervision(doc.estatus);
    const tipo = doc.tipo || (/\.pdf$/i.test(doc.archivo || "") ? "PDF" : "Excel");
    return `<tr>
      <td>${_escSupervision(doc.area)}</td>
      <td>${_escSupervision(doc.subarea || "—")}</td>
      <td>${_escSupervision(doc.archivo)}</td>
      <td>${_escSupervision(tipo)}</td>
      <td>${_escSupervision(_fechaSupervision(doc.fecha))}</td>
      <td>
        <span class="estado-documento estado-${clase}">${_escSupervision(doc.estatus)}</span>
        ${doc.observaciones ? `<div class="observacion-documento">${_escSupervision(doc.observaciones)}</div>` : ""}
      </td>
      <td>
        <div class="acciones-documento">
          <button type="button" class="boton" onclick="abrirRevisionDocumento('${doc.id}')">Revisar</button>
          <button type="button" class="boton boton-verde" onclick="guardarDocumento('${doc.id}')">Guardar</button>
          <button type="button" class="boton boton-rojo" onclick="eliminarDocumento('${doc.id}')">Eliminar</button>
        </div>
      </td>
    </tr>`;
  }).join("") : `<tr><td class="tabla-vacia" colspan="7">${
    documentos.length ? "No hay inventarios que coincidan con los filtros." : "No hay archivos recibidos. Carga un Excel o PDF desde la sección de Áreas."
  }</td></tr>`;
}

function limpiarFiltrosSupervision() {
  ["filtroAreaSupervision", "filtroEstadoSupervision", "filtroFechaSupervision"].forEach(id => {
    const control = document.getElementById(id);
    if (control) control.value = "";
  });
  filtrarSupervision();
}

async function _solicitarDocumento(url, opciones) {
  const respuesta = await fetch(url, opciones);
  const data = await respuesta.json();
  if (!respuesta.ok) throw new Error(data.error || "La acción no se pudo completar.");
  return data;
}

async function actualizarTodo() {
  const listaAreas = document.getElementById("tablaSupervision");
  if (!window.supervisorAutenticado) {
    if (listaAreas) listaAreas.innerHTML = `<tr><td class="tabla-vacia" colspan="7">Inicia sesión para ver los inventarios recibidos.</td></tr>`;
    return;
  }
  if (_actualizacionSupervisionEnCurso) return;
  _actualizacionSupervisionEnCurso = true;
  try {
    const respuesta = await fetch("/api/documentos");
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudieron cargar los inventarios.");
    window.documentosPlataforma = [...(data.recibidos || []), ...(data.guardados || [])];
    const recibidos = data.recibidos || [];
    const guardados = data.guardados || [];
    const todos = recibidos.concat(guardados);
    const pendientes = todos.filter(doc => doc.estatus === "Pendiente").length;
    const aprobados = todos.filter(doc => doc.estatus === "Aprobado").length;
    const observados = todos.filter(doc => doc.estatus === "Con observaciones").length;
    document.getElementById("contPendientes").textContent = pendientes;
    document.getElementById("totalPendientesInicio").textContent = pendientes;
    document.getElementById("contAprobados").textContent = aprobados;
    document.getElementById("contObservaciones").textContent = observados;
    const elAprobadosInicio = document.getElementById("totalAprobadosInicio");
    const elObservacionesInicio = document.getElementById("totalObservacionesInicio");
    if (elAprobadosInicio) elAprobadosInicio.textContent = aprobados;
    if (elObservacionesInicio) elObservacionesInicio.textContent = observados;

    if (listaAreas) {
      window.documentosRecibidosSupervision = recibidos;
      _actualizarFiltroAreaSupervision(recibidos);
      filtrarSupervision();
    }
    renderizarGuardados(guardados);
    if (window.documentoSeleccionado) {
      const actual = window.documentosPlataforma.find(doc => doc.id === window.documentoSeleccionado.id);
      if (actual) {
        const cambioRevision =
          actual.estatus !== window.documentoSeleccionado.estatus ||
          actual.observaciones !== window.documentoSeleccionado.observaciones;
        window.documentoSeleccionado = actual;
        if (cambioRevision) revisarDocumento(actual.id);
      }
    }
  } catch (error) {
    if (listaAreas) listaAreas.innerHTML = `<tr><td class="tabla-vacia" colspan="7">${_escSupervision(error.message)}</td></tr>`;
  } finally {
    _actualizacionSupervisionEnCurso = false;
  }
}

async function abrirRevisionDocumento(id) {
  if (!window.supervisorAutenticado) {
    abrirModalLogin();
    return;
  }
  const documento = window.documentosPlataforma.find(doc => doc.id === id);
  if (!documento) return;
  revisarDocumento(id);
  if (["Pendiente", "Corregido"].includes(documento.estatus)) {
    try {
      await _solicitarDocumento(`/api/documentos/${id}/revision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estatus: "En revisión" }),
      });
      await actualizarTodo();
    } catch (error) {
      console.error("No se pudo actualizar el estatus de revisión:", error);
    }
  }
}

function renderizarGuardados(documentos) {
  const contenedor = document.getElementById("guardadosPorArea");
  if (!contenedor) return;
  const porArea = {};
  documentos.forEach(doc => {
    if (!porArea[doc.area]) porArea[doc.area] = [];
    porArea[doc.area].push(doc);
  });
  const areas = Object.keys(porArea).sort();
  if (!areas.length) {
    contenedor.innerHTML = `<div class="vacio-guardados">Aún no hay documentos archivados.</div>`;
    return;
  }
  contenedor.innerHTML = areas.map(area => `
    <details class="grupo-guardados">
      <summary>${_escSupervision(area)} <span>${porArea[area].length} archivo(s)</span></summary>
      <div class="lista-documentos">
        ${porArea[area].map(doc => `
          <article class="documento-card">
            <div class="documento-icono">${doc.tipo === "PDF" ? "📕" : "📊"}</div>
            <div class="documento-info">
              <strong>${_escSupervision(doc.archivo)}</strong>
              <span>${_escSupervision(doc.subarea || area)} · Guardado ${_escSupervision(_fechaSupervision(doc.fecha_guardado))}</span>
              <span class="estado-documento estado-${_claseEstadoSupervision(doc.estatus)}">${_escSupervision(doc.estatus)}</span>
            </div>
            <div class="documento-botones">
              <button type="button" class="boton" onclick="revisarDocumento('${doc.id}')">Revisar</button>
              <a class="boton boton-descarga" href="${doc.url_archivo}" download>Descargar original</a>
            </div>
          </article>`).join("")}
      </div>
    </details>`).join("");
}

function revisarDocumento(id) {
  if (!window.supervisorAutenticado) {
    abrirModalLogin();
    return;
  }
  const doc = window.documentosPlataforma.find(item => item.id === id);
  if (!doc) return;
  document.querySelectorAll(".revision-error-inline").forEach(aviso => aviso.remove());
  window.documentoSeleccionado = doc;
  const panel = document.getElementById("panelVisualInventario");
  const panelPdf = document.getElementById("panelPdfSupervision");
  if (doc.tipo === "PDF") {
    if (panel) panel.style.display = "none";
    if (panelPdf) panelPdf.style.display = "block";
    document.getElementById("tituloPdfSupervision").textContent =
      `${doc.area}${doc.subarea ? " · " + doc.subarea : ""} · ${doc.archivo}`;
    document.getElementById("descargarPdfSupervision").href = doc.url_archivo;
    document.getElementById("framePdfSupervision").src = `${doc.url_archivo}?inline=1`;
    panelPdf.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (panelPdf) panelPdf.style.display = "none";
  const excel = doc.excel || {};
  window.datos[doc.area] = Object.assign({}, excel, {
    archivo: doc.archivo,
    fecha: doc.fecha,
    estatus: doc.estatus,
    observaciones: doc.observaciones || "",
    excel_exacto: { sheets: excel.sheets || [] },
    sustancias: excel.sustancias || [],
    recordId: doc.id,
    subarea: doc.subarea || "",
    url_archivo: doc.url_archivo,
  });
  window.areaActiva = doc.area;
  if (typeof revisarEnSupervision === "function") revisarEnSupervision(doc.area);
  document.getElementById("metaArea").textContent = doc.subarea ? `${doc.area} · ${doc.subarea}` : doc.area;
  if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function guardarDocumento(id) {
  try {
    await _solicitarDocumento(`/api/documentos/${id}/guardar`, { method: "POST" });
    await actualizarTodo();
  } catch (error) {
    alert(error.message);
  }
}

function guardarDocumentoSeleccionado() {
  if (window.documentoSeleccionado) guardarDocumento(window.documentoSeleccionado.id);
}

async function eliminarDocumento(id) {
  if (!confirm("¿Eliminar definitivamente este archivo original?")) return;
  try {
    await _solicitarDocumento(`/api/documentos/${id}`, { method: "DELETE" });
    window.documentosPlataforma = window.documentosPlataforma.filter(doc => doc.id !== id);
    if (window.documentoSeleccionado && window.documentoSeleccionado.id === id) {
      window.documentoSeleccionado = null;
      document.getElementById("panelVisualInventario").style.display = "none";
      document.getElementById("panelPdfSupervision").style.display = "none";
    }
    await actualizarTodo();
  } catch (error) {
    alert(error.message);
  }
}

function eliminarDocumentoSeleccionado() {
  if (window.documentoSeleccionado) eliminarDocumento(window.documentoSeleccionado.id);
}

function abrirModalObservaciones() {
  if (!window.documentoSeleccionado) {
    alert("Primero selecciona un archivo para revisar.");
    return;
  }
  document.getElementById("txtObservaciones").value = "";
  document.getElementById("modalObservaciones").style.display = "flex";
}

function cerrarModalObs() {
  document.getElementById("modalObservaciones").style.display = "none";
}

async function guardarObservaciones() {
  const comentario = document.getElementById("txtObservaciones").value.trim();
  if (!window.documentoSeleccionado || !comentario) {
    alert("Escribe la observación que verá el área.");
    return;
  }
  try {
    await _solicitarDocumento(`/api/documentos/${window.documentoSeleccionado.id}/revision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estatus: "Con observaciones", observaciones: comentario }),
    });
    cerrarModalObs();
    await actualizarTodo();
  } catch (error) {
    alert(error.message);
  }
}

async function darVistoBueno() {
  if (!window.documentoSeleccionado) {
    alert("Primero selecciona un archivo para revisar.");
    return;
  }
  try {
    await _solicitarDocumento(`/api/documentos/${window.documentoSeleccionado.id}/revision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estatus: "Aprobado" }),
    });
    await actualizarTodo();
  } catch (error) {
    alert(error.message);
  }
}

window.actualizarTodo = actualizarTodo;
window.filtrarSupervision = filtrarSupervision;
window.limpiarFiltrosSupervision = limpiarFiltrosSupervision;
window.abrirRevisionDocumento = abrirRevisionDocumento;
window.revisarDocumento = revisarDocumento;
window.guardarDocumento = guardarDocumento;
window.guardarDocumentoSeleccionado = guardarDocumentoSeleccionado;
window.eliminarDocumento = eliminarDocumento;
window.eliminarDocumentoSeleccionado = eliminarDocumentoSeleccionado;
window.abrirModalObservaciones = abrirModalObservaciones;
window.cerrarModalObs = cerrarModalObs;
window.guardarObservaciones = guardarObservaciones;
window.darVistoBueno = darVistoBueno;

window.setInterval(() => {
  const paginaSupervision = document.getElementById("supervision");
  if (
    window.supervisorAutenticado &&
    paginaSupervision &&
    paginaSupervision.classList.contains("visible")
  ) {
    actualizarTodo();
  }
}, 15000);
