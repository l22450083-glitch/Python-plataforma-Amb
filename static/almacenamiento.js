const AREAS = [
  { id: "PEOPLE", icono: "👥" },
  { id: "MEDIO AMBIENTE", icono: "🌿" },
  { id: "INGENIERIA", icono: "⚙️" },
  { id: "ENVASADO", icono: "📦" },
  { id: "COCIMIENTOS", icono: "🍺" },
  { id: "MNE", icono: "⚡" },
  { id: "SYE", icono: "🔧" },
  { id: "CALIDAD", icono: "🔍" },
  { id: "LOGISTICA", icono: "🚚" },
  { id: "LABORATORIO CENTRAL", icono: "🧪" },
  { id: "SST", icono: "🦺" },
  { id: "TAG", icono: "💧" },
  { id: "ALMACEN GENERAL", icono: "🏭" },
  { id: "CUARTOS FRIOS", icono: "❄️" }
];

const CLAVE_DATOS = "plataforma_modelo_limpia";
const CLAVE_GUARDADOS_AREA = "plataforma_modelo_guardados_por_area";

// Inicia limpio en 0 sin inventarios precargados
let datos = JSON.parse(localStorage.getItem(CLAVE_DATOS)) || {};
let guardadosPorArea = JSON.parse(localStorage.getItem(CLAVE_GUARDADOS_AREA)) || {};
let areaActiva = null;
window.datos = datos;
window.areaActiva = areaActiva;

function normalizarAreaId(area) {
  return String(area || "GENERAL").trim().toUpperCase();
}

function guardarDatos() {
  localStorage.setItem(CLAVE_DATOS, JSON.stringify(datos));
  localStorage.setItem(CLAVE_GUARDADOS_AREA, JSON.stringify(guardadosPorArea));
  if (typeof actualizarTodo === "function") {
    actualizarTodo();
  }
}

function guardarInventarioSupervisorPorArea(areaParam, inventarioParam) {
  const area = normalizarAreaId(areaParam || areaActiva);
  const origen = inventarioParam || (datos && datos[area]);
  if (!area || !origen) return null;

  if (!Array.isArray(guardadosPorArea[area])) {
    guardadosPorArea[area] = [];
  }

  const copia = JSON.parse(JSON.stringify(origen));
  copia.area = area;
  copia.departamento = area;
  copia.guardadoEnPlataforma = true;
  copia.fechaGuardadoSupervisor = new Date().toLocaleString("es-MX");

  const indiceExistente = guardadosPorArea[area].findIndex(
    (item) => item && item.archivo && item.archivo === copia.archivo
  );

  if (indiceExistente >= 0) {
    guardadosPorArea[area][indiceExistente] = copia;
  } else {
    guardadosPorArea[area].unshift(copia);
  }

  if (datos && datos[area]) {
    datos[area].estatus = "Guardado";
  }

  guardarDatos();
  return copia;
}

function eliminarInventarioDeBandeja(areaParam) {
  const area = normalizarAreaId(areaParam || areaActiva);
  if (!area) return;

  // Solo borra de "datos" (recibidos/área activa); NO borra "guardadosPorArea[area]"
  if (datos && Object.prototype.hasOwnProperty.call(datos, area)) {
    delete datos[area];
  }

  guardarDatos();
}

function obtenerGuardadosPorArea(areaParam = null) {
  if (areaParam) {
    return guardadosPorArea[normalizarAreaId(areaParam)] || [];
  }
  return guardadosPorArea;
}