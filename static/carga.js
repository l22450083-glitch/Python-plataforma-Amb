window.documentosPlataforma = window.documentosPlataforma || [];

function actualizarResumenTablero(resumen) {
  const valores = {
    totalPendientesInicio: resumen.pendientes,
    totalAprobadosInicio: resumen.aprobados,
    totalObservacionesInicio: resumen.observaciones,
    contPendientes: resumen.pendientes,
    contAprobados: resumen.aprobados,
    contObservaciones: resumen.observaciones,
  };
  Object.keys(valores).forEach(id => {
    const elemento = document.getElementById(id);
    if (elemento) elemento.textContent = valores[id];
  });
  const errorEl = document.getElementById("errorTablero");
  if (errorEl) errorEl.style.display = "none";
}

async function refrescarResumenTablero() {
  try {
    const respuesta = await fetch("/api/tablero");
    const resumen = await respuesta.json();
    if (!respuesta.ok) throw new Error(resumen.error || "No se pudo actualizar el tablero.");
    actualizarResumenTablero(resumen);
  } catch (error) {
    const errorEl = document.getElementById("errorTablero");
    if (errorEl) {
      errorEl.textContent = `No se pudieron actualizar los indicadores: ${error.message}`;
      errorEl.style.display = "block";
    }
    console.error("Error al actualizar los indicadores:", error);
  }
}

function _escDocumento(valor) {
  return String(valor == null ? "" : valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function cargarDocumentosServidor() {
  try {
    const area = !window.supervisorAutenticado && window.areaActiva
      ? `?area=${encodeURIComponent(window.areaActiva)}`
      : "";
    const respuesta = await fetch(`/api/documentos${area}`);
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudieron cargar los documentos guardados.");
    window.documentosPlataforma = [...(data.recibidos || []), ...(data.guardados || [])];
    if (typeof renderizarAreas === "function") renderizarAreas();
    if (typeof renderizarDocumentosArea === "function" && window.areaActiva) {
      renderizarDocumentosArea(window.areaActiva);
    }
    if (typeof actualizarTodo === "function" && window.supervisorAutenticado) actualizarTodo();
  } catch (error) {
    console.error("Error al cargar los documentos del servidor:", error);
    const contenedor = document.getElementById("documentosArea");
    if (contenedor) contenedor.innerHTML = `<p role="alert">No se pudieron cargar los documentos: ${_escDocumento(error.message)}</p>`;
  }
}

function renderizarDocumentosArea(area) {
  const contenedor = document.getElementById("documentosArea");
  if (!contenedor) return;
  const documentos = window.documentosPlataforma.filter(doc => doc.area === area);
  if (!documentos.length) {
    contenedor.innerHTML = `
      <details class="archivos-area-plegable">
        <summary>📂 Archivos del área <span>0</span></summary>
        <p class="archivos-area-vacio">Aún no hay documentos cargados.</p>
      </details>`;
    return;
  }
  contenedor.innerHTML = `
    <details class="archivos-area-plegable">
      <summary>📂 Archivos del área <span>${documentos.length}</span></summary>
      <div class="lista-documentos">
      ${documentos.map(doc => {
        const puedeVer = !doc.guardado || window.supervisorAutenticado;
        return `
        <article class="documento-card">
          <div class="documento-icono">${doc.tipo === "PDF" ? "📕" : "📊"}</div>
          <div class="documento-info">
            <strong>${_escDocumento(doc.archivo)}</strong>
            <span>${_escDocumento(doc.subarea || area)} · ${_escDocumento(doc.fecha || "")}</span>
            <span class="estado-documento estado-${doc.estatus === "Con observaciones" ? "observaciones" : doc.estatus === "Aprobado" ? "aprobado" : "pendiente"}">${_escDocumento(doc.estatus)}${doc.guardado ? " · Guardado" : ""}</span>
          </div>
          <div class="documento-botones">
            ${puedeVer ? `
              <button type="button" class="boton" onclick="verDocumentoArea('${doc.id}')">Ver</button>
              <a class="boton boton-descarga" href="${_escDocumento(doc.url_archivo)}" download>Descargar original</a>
            ` : ""}
            <button type="button" class="boton boton-rojo" title="Quitar de la vista del área" onclick="eliminarDocumentoArea('${doc.id}', '${_escDocumento(doc.area)}')">Quitar</button>
          </div>
        </article>
        `;
      }).join("")}
      </div>
    </details>`;
}

function _usarDocumentoEnDetalle(doc) {
  window.documentoSeleccionado = doc;
  const pdfPanel = document.getElementById("visorDocumentoArea");
  const excelPanel = document.getElementById("panelTablaArea");
  if (doc.tipo === "PDF") {
    window.areaActiva = doc.area;
    if (typeof areaActiva !== "undefined") areaActiva = doc.area;
    window.datos[doc.area] = Object.assign({}, window.datos[doc.area] || {}, {
      archivo: doc.archivo,
      fecha: doc.fecha,
      estatus: doc.estatus,
      observaciones: doc.observaciones || "",
      sustancias: [],
      excel_exacto: { sheets: [] },
      recordId: doc.id,
      subarea: doc.subarea || "",
      revisado_por: doc.revisado_por || "",
      revisado_por_nombre: doc.revisado_por_nombre || "",
      observado_por: doc.observado_por || "",
      observado_por_nombre: doc.observado_por_nombre || "",
      fecha_revision: doc.fecha_revision || "",
      fecha_inicio_revision: doc.fecha_inicio_revision || "",
      fecha_observacion: doc.fecha_observacion || "",
    });
    if (typeof renderDetalleArea === "function") renderDetalleArea();
    if (excelPanel) excelPanel.style.display = "none";
    const frame = document.getElementById("frameDocumentoArea");
    const titulo = document.getElementById("tituloDocumentoArea");
    const descarga = document.getElementById("descargarDocumentoArea");
    if (titulo) titulo.textContent = `${doc.subarea ? doc.subarea + " · " : ""}${doc.archivo}`;
    if (descarga) descarga.href = doc.url_archivo;
    if (frame) {
      frame.src = `${doc.url_archivo}?inline=1`;
      frame.style.display = "block";
    }
    if (pdfPanel) pdfPanel.style.display = "block";
    return;
  }
  if (pdfPanel) pdfPanel.style.display = "none";
  const datosExcel = doc.excel || {};
  window.datos[doc.area] = Object.assign({}, datosExcel, {
    archivo: doc.archivo,
    fecha: doc.fecha,
    estatus: doc.estatus,
    observaciones: doc.observaciones || "",
    excel_exacto: { sheets: datosExcel.sheets || [] },
    sustancias: datosExcel.sustancias || [],
    recordId: doc.id,
    subarea: doc.subarea || "",
    tipo: doc.tipo,
    url_archivo: doc.url_archivo,
    revisado_por: doc.revisado_por || "",
    revisado_por_nombre: doc.revisado_por_nombre || "",
    observado_por: doc.observado_por || "",
    observado_por_nombre: doc.observado_por_nombre || "",
    fecha_revision: doc.fecha_revision || "",
    fecha_inicio_revision: doc.fecha_inicio_revision || "",
    fecha_observacion: doc.fecha_observacion || "",
  });
  window.areaActiva = doc.area;
  const nombre = document.getElementById("metaAreaDetalle");
  const titulo = document.getElementById("tituloDetalleArea");
  if (nombre) nombre.textContent = doc.subarea || doc.area;
  if (titulo) actualizarTituloDetalleArea(doc.area, doc.subarea);
  if (excelPanel) excelPanel.style.display = "block";
  if (typeof renderDetalleArea === "function") renderDetalleArea();
}

function verDocumentoArea(id) {
  const doc = window.documentosPlataforma.find(item => item.id === id);
  if (doc) _usarDocumentoEnDetalle(doc);
}

async function cargarDocumentoArea(event) {
  const input = event.target;
  const archivo = input.files && input.files[0];
  if (!archivo) return;
  if (!window.areaActiva) {
    alert("Selecciona primero un área.");
    input.value = "";
    return;
  }
  const selector = document.getElementById("subareaEnvasado");
  const subarea = window.areaActiva === "ENVASADO" && selector ? selector.value : "";
  if (window.areaActiva === "ENVASADO" && !subarea) {
    alert("Selecciona el apartado de Envasado para este archivo.");
    input.value = "";
    return;
  }
  const form = new FormData();
  form.append("archivo", archivo);
  form.append("area", window.areaActiva);
  form.append("subarea", subarea);
  try {
    const respuesta = await fetch("/api/documentos", { method: "POST", body: form });
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudo guardar el archivo.");
    window.documentosPlataforma.unshift(data.documento);
    renderizarDocumentosArea(window.areaActiva);
    _usarDocumentoEnDetalle(data.documento);
    refrescarResumenTablero();
    if (typeof actualizarTodo === "function" && window.supervisorAutenticado) actualizarTodo();
  } catch (error) {
    console.error("Error al cargar documento:", error);
    alert(`No se pudo cargar el archivo: ${error.message}`);
  } finally {
    input.value = "";
  }
}

async function eliminarDocumentoArea(id, areaParam) {
  if (!confirm("¿Quitar este archivo de la vista del área? Supervisión Ambiental conservará el registro y el archivo original. Solo el supervisor puede eliminarlo definitivamente.")) return;
  try {
    const areaEliminada = String(areaParam || window.areaActiva || "").trim().toUpperCase();
    const area = encodeURIComponent(areaEliminada);
    const respuesta = await fetch(`/api/documentos/${id}?area=${area}`, { method: "DELETE" });
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudo quitar el archivo de la vista del área.");
    const eraSeleccionado = window.documentoSeleccionado && window.documentoSeleccionado.id === id;
    const eraInventarioVisible = window.datos[areaEliminada] && window.datos[areaEliminada].recordId === id;
    window.documentosPlataforma = window.documentosPlataforma.filter(doc => doc.id !== id);
    if (eraSeleccionado || eraInventarioVisible) {
      const siguiente = window.documentosPlataforma.find(doc =>
        doc.area === areaEliminada && !doc.guardado
      );
      if (siguiente) {
        _usarDocumentoEnDetalle(siguiente);
      } else {
        window.documentoSeleccionado = null;
        ["avisoObservacionesArea", "avisoAprobadoArea"].forEach(id => {
          const aviso = document.getElementById(id);
          if (aviso) aviso.style.display = "none";
        });
        if (eraInventarioVisible) {
          delete window.datos[areaEliminada];
          localStorage.setItem("plataforma_modelo_limpia", JSON.stringify(window.datos));
        }
      }
    }
    renderizarDocumentosArea(areaEliminada);
    if (!window.documentoSeleccionado) {
      const visor = document.getElementById("visorDocumentoArea");
      const panel = document.getElementById("panelTablaArea");
      if (visor) visor.style.display = "none";
      if (panel) panel.style.display = "none";
    }
    if (typeof renderizarAreas === "function") renderizarAreas();
    refrescarResumenTablero();
    if (typeof actualizarTodo === "function") actualizarTodo();
  } catch (error) {
    alert(`No se pudo eliminar el archivo: ${error.message}`);
  }
}

async function eliminarArchivoSeleccionadoArea() {
  const area = window.areaActiva;
  const seleccionado = window.documentoSeleccionado;
  let documento = seleccionado && seleccionado.area === area
    ? seleccionado
    : (window.documentosPlataforma || []).find(doc => doc.area === area);
  if (!documento && area) {
    try {
      const respuesta = await fetch(`/api/documentos?area=${encodeURIComponent(area)}`);
      const data = await respuesta.json();
      if (!respuesta.ok) throw new Error(data.error || "No se pudieron consultar los archivos del área.");
      window.documentosPlataforma = [...(data.recibidos || []), ...(data.guardados || [])];
      documento = window.documentosPlataforma.find(doc => doc.area === area);
      renderizarDocumentosArea(area);
    } catch (error) {
      alert(`No se pudo consultar el inventario: ${error.message}`);
      return;
    }
  }
  if (documento) {
    await eliminarDocumentoArea(documento.id);
    return;
  }
  const info = area && window.datos ? window.datos[area] : null;
  const archivo = String(info && info.archivo || "").trim();
  const tieneHojasExcel = Boolean(
    info && info.excel_exacto &&
    Array.isArray(info.excel_exacto.sheets) &&
    info.excel_exacto.sheets.length
  );
  const tieneSustancias = Boolean(info && Array.isArray(info.sustancias) && info.sustancias.length);
  const hayInventarioLocal =
    (archivo && archivo.toLowerCase() !== "sin archivo cargado" && archivo.toLowerCase() !== "sin archivo") ||
    tieneHojasExcel ||
    tieneSustancias;
  if (!hayInventarioLocal) {
    alert("No hay un archivo seleccionado para eliminar. Selecciona uno de la lista.");
    return;
  }
  if (!confirm(`¿Eliminar el inventario mostrado de ${area}? Esta acción no se puede deshacer.`)) return;
  if (typeof eliminarInventarioSoloVista === "function") {
    eliminarInventarioSoloVista(area);
  } else {
    delete window.datos[area];
    localStorage.setItem("plataforma_modelo_limpia", JSON.stringify(window.datos));
  }
  ["avisoObservacionesArea", "avisoAprobadoArea"].forEach(id => {
    const aviso = document.getElementById(id);
    if (aviso) aviso.style.display = "none";
  });
  const panelTabla = document.getElementById("panelTablaArea");
  if (panelTabla) panelTabla.style.display = "none";
  window.documentoSeleccionado = null;
  renderizarDocumentosArea(area);
  const visor = document.getElementById("visorDocumentoArea");
  if (visor) visor.style.display = "none";
}

window.cargarDocumentosServidor = cargarDocumentosServidor;
window.renderizarDocumentosArea = renderizarDocumentosArea;
window.verDocumentoArea = verDocumentoArea;
window.eliminarDocumentoArea = eliminarDocumentoArea;
window.eliminarArchivoSeleccionadoArea = eliminarArchivoSeleccionadoArea;
window.cargarDocumentoArea = cargarDocumentoArea;
window.refrescarResumenTablero = refrescarResumenTablero;

window.addEventListener("DOMContentLoaded", () => {
  refrescarResumenTablero();
  const botonEliminar = document.getElementById("btnEliminarArchivoArea");
  if (botonEliminar) {
    botonEliminar.addEventListener("click", () => {
      eliminarArchivoSeleccionadoArea();
    });
  }
  window.setInterval(() => {
    const inicio = document.getElementById("inicio");
    if (inicio && inicio.classList.contains("visible")) refrescarResumenTablero();
  }, 15000);
});
