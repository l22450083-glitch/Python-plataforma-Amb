window.AREAS_OPERATIVAS = window.AREAS_OPERATIVAS || [
  { nombre: "PEOPLE", icono: "👥", logo: "/static/logo-people.png", logoSinFondo: true },
  { nombre: "MEDIO AMBIENTE", icono: "🌿", logo: "/static/medio-ambiente-logo.png", logoSinFondo: true },
  { nombre: "INGENIERIA", icono: "⚙️" },
  { nombre: "ENVASADO", icono: "📦", logo: "/static/logo-envasado.png", logoSinFondo: true },
  { nombre: "COCIMIENTOS", icono: "🍺" },
  { nombre: "MNE", icono: "⚡" },
  { nombre: "SYE", icono: "🔧" },
  { nombre: "CALIDAD", icono: "🔍" },
  { nombre: "LOGISTICA", icono: "🚚", logo: "/static/logo-logistica.png", logoSinFondo: true },
  { nombre: "LABORATORIO CENTRAL", icono: "🧪" },
  { nombre: "SST", icono: "🦺" },
  { nombre: "TAG", icono: "💧" },
  { nombre: "ALMACEN GENERAL", icono: "🏭" },
  { nombre: "CUARTOS FRIOS", icono: "❄️" }
];

window.datos = window.datos || {};
if (typeof window.areaActiva === "undefined") {
  window.areaActiva = null;
}

function _escEstructura(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function mostrarPagina(nombrePagina, btn) {
  if (nombrePagina === "supervision" || nombrePagina === "analitica") {
    try {
      const respuesta = await fetch("/api/supervisor/estado", { cache: "no-store" });
      const estado = await respuesta.json();
      if (!respuesta.ok) throw new Error(estado.error || "No se pudo validar el acceso.");
      window.supervisorAutenticado = Boolean(estado.autenticado);
      if (typeof _actualizarSesionSupervisor === "function") {
        _actualizarSesionSupervisor(estado.correo || "");
      }
    } catch (error) {
      console.error("No se pudo validar el acceso a Supervisión:", error);
      if (typeof abrirModalLogin === "function") abrirModalLogin();
      const errorEl = document.getElementById("errorLoginSupervisor");
      if (errorEl) {
        errorEl.textContent = `No se pudo validar el acceso: ${error.message}`;
        errorEl.style.display = "block";
      }
      return;
    }

    if (!window.supervisorAutenticado) {
      if (typeof abrirModalLogin === "function") abrirModalLogin();
      return;
    }
  }

  const paginas = document.querySelectorAll(".pagina");
  paginas.forEach((sec) => {
    sec.classList.remove("visible", "activa", "active");
    sec.style.display = "none";
  });

  const objetivo = document.getElementById(nombrePagina);
  if (objetivo) {
    objetivo.classList.add("visible");
    objetivo.style.display = "block";
  }

  document.querySelectorAll("nav .nav-boton").forEach((b) => {
    b.classList.remove("activo");
  });
  if (btn && btn.classList) {
    btn.classList.add("activo");
  } else {
    const matchBtn = Array.from(document.querySelectorAll("nav .nav-boton")).find((b) =>
      (b.getAttribute("onclick") || "").includes(`'${nombrePagina}'`)
    );
    if (matchBtn) matchBtn.classList.add("activo");
  }

  if (nombrePagina === "inicio" && typeof refrescarResumenTablero === "function") {
    refrescarResumenTablero();
  } else if (nombrePagina === "areas") {
    renderizarAreas();
  } else if (nombrePagina === "calendario") {
    if (typeof cargarEstadoSupervisor === "function") await cargarEstadoSupervisor();
    if (typeof actualizarCalendario === "function") actualizarCalendario();
  } else if (nombrePagina === "detalleArea" && typeof renderDetalleArea === "function") {
    renderDetalleArea();
  } else if (nombrePagina === "supervision" && typeof actualizarTodo === "function") {
    actualizarTodo();
  } else if (nombrePagina === "analitica" && typeof actualizarAnalitica === "function") {
    actualizarAnalitica();
  }
}

async function abrirArea(nombreArea) {
  if (!nombreArea) return;
  window.areaActiva = nombreArea;
  if (typeof areaActiva !== "undefined") {
    areaActiva = nombreArea;
  }

  if (typeof cargarDocumentosServidor === "function") {
    await cargarDocumentosServidor();
  }

  if (!window.datos[nombreArea]) {
    window.datos[nombreArea] = {
      area: nombreArea,
      archivo: "Sin archivo cargado",
      fecha: "--/--/----",
      estatus: "Pendiente",
      sustancias: []
    };
  }

  const tituloEl = document.getElementById("tituloDetalleArea");
  if (tituloEl) actualizarTituloDetalleArea(nombreArea);

  const metaAreaEl = document.getElementById("metaAreaDetalle");
  if (metaAreaEl) {
    metaAreaEl.textContent = nombreArea;
  }

  const panelTabla = document.getElementById("panelTablaArea");
  const info = window.datos[nombreArea];
  const tieneExcel = info && info.excel_exacto && Array.isArray(info.excel_exacto.sheets) && info.excel_exacto.sheets.length > 0;
  const cantSust = info && Array.isArray(info.sustancias) ? info.sustancias.length : 0;
  if (panelTabla) {
    panelTabla.style.display = (tieneExcel || cantSust > 0) ? "block" : "none";
  }

  const selectorSubarea = document.getElementById("subareaEnvasado");
  if (selectorSubarea) {
    selectorSubarea.style.display = nombreArea === "ENVASADO" ? "inline-block" : "none";
  }

  mostrarPagina("detalleArea");
  if (typeof renderDetalleArea === "function") {
    renderDetalleArea();
  }
  if (typeof renderizarApartadoPdfArea === "function") {
    renderizarApartadoPdfArea(nombreArea);
  }
  if (typeof renderizarDocumentosArea === "function") {
    renderizarDocumentosArea(nombreArea);
  }
  if (typeof actualizarPlazoArea === "function") {
    await actualizarPlazoArea(nombreArea);
  }
  const documentos = window.documentosPlataforma || [];
  const documentoReciente = documentos.find(doc => doc.area === nombreArea && !doc.guardado) ||
    documentos.find(doc => doc.area === nombreArea);
  if (documentoReciente && typeof verDocumentoArea === "function") {
    verDocumentoArea(documentoReciente.id);
  }
}

function renderizarAreas() {
  const grid = document.getElementById("gridAreas");
  if (!grid) return;

  const areas = Array.isArray(window.AREAS_OPERATIVAS) ? window.AREAS_OPERATIVAS : [];
  const estados = [
    { nombre: "Pendiente", clase: "pendiente" },
    { nombre: "En revisión", clase: "revision" },
    { nombre: "Aprobado", clase: "aprobado" },
    { nombre: "Con observaciones", clase: "observaciones" },
    { nombre: "Corregido", clase: "corregido" },
  ];

  grid.innerHTML = areas.map((item) => {
    const nombre = typeof item === "string" ? item : item.nombre;
    const icono = typeof item === "string" ? "🏢" : (item.icono || "🏢");
    const logoHtml = typeof item !== "string" && item.logo
      ? `<div class="tarjeta-logo-area${item.logoSinFondo ? " tarjeta-logo-sin-fondo" : ""}">
          <img src="${_escEstructura(item.logo)}" alt="Logo de ${_escEstructura(nombre)}"
            onerror="this.style.display='none'; this.nextElementSibling.style.display='grid';">
          <span class="tarjeta-logo-fallback" aria-hidden="true">${_escEstructura(icono)}</span>
        </div>`
      : `<div class="tarjeta-icono-area" aria-hidden="true">${_escEstructura(icono)}</div>`;
    const info = (window.datos && window.datos[nombre]) ? window.datos[nombre] : {};
    const documentos = (window.documentosPlataforma || []).filter(doc => doc.area === nombre);
    const cantSust = Array.isArray(info.sustancias) ? info.sustancias.length : 0;
    const tieneExcel = info.excel_exacto && Array.isArray(info.excel_exacto.sheets) && info.excel_exacto.sheets.length > 0;

    let badgeHtml = "";
    if (documentos.length > 0) {
      const resumenEstados = estados.filter(estado => estado.nombre !== "Con observaciones").map(estado => {
        const cantidad = documentos.filter(doc => doc.estatus === estado.nombre).length;
        return cantidad
          ? `<span class="estado-documento estado-${estado.clase}">${_escEstructura(estado.nombre)} · ${cantidad}</span>`
          : "";
      }).join("");
      badgeHtml = `
        <div class="resumen-estados-area">
          <span class="area-total-archivos">${documentos.length} archivo(s)</span>
          ${resumenEstados}
        </div>
      `;
    } else if (cantSust > 0 || tieneExcel) {
      const est = info.estatus || "Pendiente";
      const clase = estados.find(estado => estado.nombre === est);
      const textoCant = cantSust > 0 ? `${cantSust} reg.` : `${info.excel_exacto.sheets.length} hoja(s)`;
      const badgeEstado = est === "Con observaciones" ? "" :
        `<span class="estado-documento estado-${clase ? clase.clase : "sin-inventario"}">${_escEstructura(est)}</span>`;
      badgeHtml = `
        <div class="resumen-estados-area">
          ${badgeEstado}
          <span class="area-total-archivos">${_escEstructura(textoCant)}</span>
        </div>
      `;
    }

    return `
      <article class="tarjeta tarjeta-area" data-area="${_escEstructura(nombre)}">
        ${logoHtml}
        <div class="tarjeta-area-contenido">
          <h3>${_escEstructura(nombre)}</h3>
          ${badgeHtml}
          <button type="button" class="boton boton-entrada-area" onclick="abrirArea('${_escEstructura(nombre)}')">
            Abrir área
          </button>
        </div>
      </article>
    `;
  }).join("");
}

function actualizarTituloDetalleArea(nombreArea, subarea) {
  const titulo = document.getElementById("tituloDetalleArea");
  if (!titulo) return;

  const nombreVisible = `${nombreArea}${subarea ? ` · ${subarea}` : ""}`;
  const areaConLogo = (window.AREAS_OPERATIVAS || []).find(item =>
    typeof item !== "string" && item.nombre === nombreArea
  );
  if (areaConLogo && ["PEOPLE", "ENVASADO", "LOGISTICA"].includes(nombreArea)) {
    titulo.classList.add("titulo-detalle-logo-area");
    titulo.classList.remove("titulo-detalle-medio-ambiente");
    titulo.innerHTML = `
      <img class="logo-area-titulo" src="${_escEstructura(areaConLogo.logo)}" alt="">
      <span>${_escEstructura(nombreVisible)}</span>
    `;
    return;
  }

  titulo.classList.remove("titulo-detalle-logo-area");
  if (nombreArea === "MEDIO AMBIENTE") {
    titulo.classList.add("titulo-detalle-medio-ambiente");
    titulo.innerHTML = `
      <img class="logo-medio-ambiente-titulo" src="/static/medio-ambiente-logo.png" alt="">
      <span>${_escEstructura(nombreVisible)}</span>
    `;
    return;
  }

  titulo.classList.remove("titulo-detalle-medio-ambiente");
  titulo.textContent = `🏢 ${nombreVisible}`;
}

function renderizarTituloAreas() {
  const titulo = document.querySelector("#areas .bienvenida h2");
  if (!titulo || titulo.querySelector(".icono-oficina-areas")) return;

  titulo.classList.add("titulo-areas");
  titulo.innerHTML = `
    <span class="icono-oficina-areas" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <path d="M11 10V7.5A2.5 2.5 0 0 1 13.5 5h5A2.5 2.5 0 0 1 21 7.5V10" stroke="#77D99B" stroke-width="1.8" />
        <rect x="4" y="10" width="24" height="17" rx="3" fill="rgba(33, 118, 75, .24)" stroke="#77D99B" stroke-width="1.8" />
        <path d="M4.5 16h23M13 16v3h6v-3" stroke="#E1C879" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" />
      </svg>
    </span>
    <span>Inventarios químicos por área</span>
  `;
}

window.addEventListener("DOMContentLoaded", () => {
  window.supervisorAutenticado = false;
  renderizarTituloAreas();
  if (typeof cargarEstadoSupervisor === "function") cargarEstadoSupervisor();
  if (typeof cargarDocumentosServidor === "function") cargarDocumentosServidor();
  renderizarAreas();
});
