const ESTADOS_ANALITICA = [
  { nombre: "Pendiente", id: "analiticaPendientes", color: "#f6ad55" },
  { nombre: "En revisión", id: "analiticaEnRevision", color: "#38d9ff" },
  { nombre: "Aprobado", id: "analiticaAprobados", color: "#41df9a" },
  { nombre: "Con observaciones", id: "analiticaObservaciones", color: "#ff5b91" },
  { nombre: "Corregido", id: "analiticaCorregidos", color: "#aa86ff" },
];

function _formatearFechaAnalitica(valor) {
  if (!valor) return "";
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? String(valor) : fecha.toLocaleString("es-MX");
}

async function actualizarAnalitica() {
  const errorEl = document.getElementById("analiticaError");
  if (!window.supervisorAutenticado) {
    if (errorEl) {
      errorEl.textContent = "Inicia sesión como supervisor para consultar esta sección.";
      errorEl.hidden = false;
    }
    return;
  }

  try {
    const respuesta = await fetch("/api/supervisor/analitica", { cache: "no-store" });
    const data = await respuesta.json();
    if (respuesta.status === 401) {
      window.supervisorAutenticado = false;
      if (typeof _actualizarSesionSupervisor === "function") _actualizarSesionSupervisor("");
      if (typeof mostrarPagina === "function") mostrarPagina("inicio");
      throw new Error(data.error || "La sesión de supervisión expiró.");
    }
    if (!respuesta.ok) throw new Error(data.error || "No se pudo cargar la analítica.");

    const conteos = data.estados || {};
    const total = Number(data.total) || 0;
    const items = ESTADOS_ANALITICA.map(estado => ({
      ...estado,
      cantidad: Number(conteos[estado.nombre]) || 0,
    }));
    const sinEstado = Number(conteos["Sin estado"]) || 0;
    if (sinEstado > 0) {
      items.push({ nombre: "Sin estado", color: "#8491a6", cantidad: sinEstado });
    }

    document.getElementById("analiticaTotal").textContent = total;
    document.getElementById("analiticaTotalDona").textContent = total;
    ESTADOS_ANALITICA.forEach(estado => {
      const el = document.getElementById(estado.id);
      if (el) el.textContent = Number(conteos[estado.nombre]) || 0;
    });

    let inicio = 0;
    const segmentos = items
      .filter(item => item.cantidad > 0 && total > 0)
      .map(item => {
        const fin = inicio + item.cantidad / total * 360;
        const segmento = `${item.color} ${inicio}deg ${fin}deg`;
        inicio = fin;
        return segmento;
      });
    document.getElementById("analiticaDona").style.background = segmentos.length
      ? `conic-gradient(${segmentos.join(", ")})`
      : "conic-gradient(#2c3949 0deg 360deg)";

    document.getElementById("analiticaLeyenda").innerHTML = items.map(item => {
      const porcentaje = total ? Math.round(item.cantidad / total * 100) : 0;
      return `<div class="analitica-leyenda-item">
        <span class="analitica-punto" style="--estado-color:${item.color}"></span>
        <span>${item.nombre}</span>
        <strong>${item.cantidad}</strong>
        <small>${porcentaje}%</small>
      </div>`;
    }).join("");

    document.getElementById("analiticaBarras").innerHTML = items.map(item => {
      const porcentaje = total ? item.cantidad / total * 100 : 0;
      return `<div class="analitica-barra-item">
        <div class="analitica-barra-meta">
          <span>${item.nombre}</span>
          <strong>${item.cantidad}</strong>
        </div>
        <div class="analitica-barra-fondo">
          <span style="width:${porcentaje}%;--estado-color:${item.color}"></span>
        </div>
      </div>`;
    }).join("");

    const actualizado = document.getElementById("analiticaActualizado");
    if (actualizado) actualizado.textContent = data.actualizado
      ? `Actualizado ${_formatearFechaAnalitica(data.actualizado)}`
      : "";
    if (errorEl) errorEl.hidden = true;
  } catch (error) {
    if (errorEl) {
      errorEl.textContent = error.message;
      errorEl.hidden = false;
    }
  }
}

window.actualizarAnalitica = actualizarAnalitica;

window.setInterval(() => {
  const pagina = document.getElementById("analitica");
  if (window.supervisorAutenticado && pagina && pagina.classList.contains("visible")) {
    actualizarAnalitica();
  }
}, 30000);
