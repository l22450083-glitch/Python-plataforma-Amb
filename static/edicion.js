function editarSustancia(i) {
  const s = datos[areaActiva].sustancias[i];
  document.getElementById("editIndex").value = i;
  document.getElementById("modalTitulo").textContent = "✏️ Editar Sustancia Química";
  document.getElementById("editNombre").value = s.nombre;
  document.getElementById("editUbicacion").value = s.ubicacion;
  document.getElementById("editMin").value = s.min;
  document.getElementById("editMax").value = s.max;
  document.getElementById("editConsumo").value = s.consumo;
  document.getElementById("editClase").value = s.clase;
  document.getElementById("editPictograma").value = s.pictograma;
  document.getElementById("editPalabra").value = s.palabra;
  document.getElementById("modalEditar").style.display = "flex";
}

function guardarSustancia() {
  if (!areaActiva) return;
  const idx = parseInt(document.getElementById("editIndex").value);
  const nueva = {
    nombre: document.getElementById("editNombre").value || "Sustancia sin nombre",
    ubicacion: document.getElementById("editUbicacion").value || "Planta",
    min: document.getElementById("editMin").value,
    max: document.getElementById("editMax").value,
    consumo: document.getElementById("editConsumo").value,
    clase: document.getElementById("editClase").value || "General",
    pictograma: document.getElementById("editPictograma").value,
    palabra: document.getElementById("editPalabra").value
  };
  if (idx >= 0) datos[areaActiva].sustancias[idx] = nueva;
  else datos[areaActiva].sustancias.push(nueva);

  cerrarModal();
  guardarDatos();
  if (document.getElementById("panelVisualInventario").style.display === "block") {
    revisarEnSupervision(areaActiva);
  }
}

function borrarSustancia(i) {
  if (!areaActiva) return;
  datos[areaActiva].sustancias.splice(i, 1);
  guardarDatos();
}

// Elimina el inventario SOLO de la vista / bandeja actual (no borra lo guardado por área)
function eliminarInventarioSoloVista(areaParam) {
  const area = String(areaParam || areaActiva || "").trim().toUpperCase();
  if (!area) return;

  if (datos && Object.prototype.hasOwnProperty.call(datos, area)) {
    delete datos[area];
  }

  localStorage.setItem("plataforma_modelo_limpia", JSON.stringify(datos || {}));

  if (typeof actualizarTodo === "function") {
    actualizarTodo();
  }
}

let _revisionSesionSupervisor = 0;

function cerrarModal() { document.getElementById("modalEditar").style.display = "none"; }
function abrirModalLogin() {
  const modal = document.getElementById("modalLoginSupervisor");
  if (modal) modal.style.display = "flex";
  const error = document.getElementById("errorLoginSupervisor");
  if (error) error.style.display = "none";
}
function cerrarModalLogin() { document.getElementById("modalLoginSupervisor").style.display = "none"; }

async function cargarEstadoSupervisor() {
  const revision = ++_revisionSesionSupervisor;
  try {
    const respuesta = await fetch("/api/supervisor/estado", { cache: "no-store" });
    const estado = await respuesta.json();
    if (revision !== _revisionSesionSupervisor) return;
    window.supervisorAutenticado = Boolean(estado.autenticado);
    _actualizarSesionSupervisor(estado.correo || "");
  } catch (error) {
    console.error("No se pudo consultar la sesión del supervisor:", error);
  }
}

function _actualizarSesionSupervisor(correo) {
  const lbl = document.getElementById("lblCorreoSupervisor");
  const info = document.getElementById("infoSupervisorActivo");
  const boton = document.getElementById("btnIngresarSupervisor");
  if (lbl) lbl.textContent = correo;
  if (info) info.style.display = correo ? "flex" : "none";
  if (boton) boton.style.display = correo ? "none" : "inline-block";
}

async function autenticarSupervisor() {
  const correo = document.getElementById("txtCorreoSupervisor").value.trim();
  const password = document.getElementById("txtPasswordSupervisor").value;
  const errorEl = document.getElementById("errorLoginSupervisor");
  try {
    const respuesta = await fetch("/api/supervisor/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ correo, password }),
    });
    const data = await respuesta.json();
    if (!respuesta.ok) throw new Error(data.error || "No se pudo iniciar sesión.");
    _revisionSesionSupervisor += 1;
    window.supervisorAutenticado = true;
    _actualizarSesionSupervisor(data.correo);
    document.getElementById("txtPasswordSupervisor").value = "";
    cerrarModalLogin();
    if (typeof mostrarPagina === "function") mostrarPagina("supervision");
    if (typeof actualizarTodo === "function") actualizarTodo();
  } catch (error) {
    if (errorEl) {
      errorEl.textContent = error.message;
      errorEl.style.display = "block";
    }
  }
}

async function cerrarSesionSupervisor() {
  try {
    const respuesta = await fetch("/api/supervisor/logout", { method: "POST" });
    if (!respuesta.ok) throw new Error("No se pudo cerrar la sesión en el servidor.");
  } catch (error) {
    console.error("No se pudo cerrar la sesión de supervisión:", error);
    alert(error.message);
    return;
  }
  _revisionSesionSupervisor += 1;
  window.supervisorAutenticado = false;
  _actualizarSesionSupervisor("");
  const panel = document.getElementById("panelVisualInventario");
  const pdfPanel = document.getElementById("panelPdfSupervision");
  if (panel) panel.style.display = "none";
  if (pdfPanel) pdfPanel.style.display = "none";
  if (typeof mostrarPagina === "function") mostrarPagina("inicio");
}