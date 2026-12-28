
/* =====================================================
   SUPERVISIÓN AMBIENTAL
   GRUPO MODELO - PLANTA ZACATECAS
===================================================== */

/*
  IMPORTANTE:
  La seguridad se valida en Code.gs.
  Este archivo no almacena contraseñas.
*/

const CORREO_SUPERVISOR = "omar.cid@ab-inbev.com";

let sesionSupervisor = null;
let inventariosSupervision = [];
let inventarioEnRevision = null;


/* =====================================================
   CONEXIÓN CON GOOGLE APPS SCRIPT
===================================================== */

function ejecutarServidor(nombreFuncion, argumentos, exito, error) {

  if (typeof google === "undefined" || !google.script?.run) {
    mostrarMensajeSupervision(
      "No se pudo conectar con el servidor de la plataforma.",
      "error"
    );
    return;
  }

  let llamada = google.script.run
    .withSuccessHandler(exito)
    .withFailureHandler(error || function(err) {
      mostrarMensajeSupervision(
        err.message || "Ocurrió un error en el servidor.",
        "error"
      );
    });

  llamada[nombreFuncion](...argumentos);
}


/* =====================================================
   ABRIR SUPERVISIÓN AMBIENTAL
===================================================== */

function abrirSupervision() {

  const seccion = document.getElementById("supervision");
  const areas = document.getElementById("seccionAreas");
  const panelArea = document.getElementById("panelArea");

  if (areas) areas.hidden = true;
  if (panelArea) panelArea.hidden = true;

  if (seccion) {
    seccion.hidden = false;
    mostrarLoginSupervisor();
  }
}


/* =====================================================
   MOSTRAR INICIO DE SESIÓN
===================================================== */

function mostrarLoginSupervisor() {

  const contenedor = document.getElementById("supervision");

  if (!contenedor) return;

  sesionSupervisor = null;

  contenedor.innerHTML = `
    <div class="supervision-login">

      <div class="login-logo">🌿</div>

      <span class="etiqueta">PLATAFORMA AMBIENTAL</span>

      <h2>Supervisión Ambiental</h2>

      <p>Acceso exclusivo para el supervisor autorizado.</p>

      <form id="formLoginSupervisor">

        <label for="correoSupervisor">Correo electrónico</label>

        <input
          type="email"
          id="correoSupervisor"
          value="${CORREO_SUPERVISOR}"
          readonly
          required
        >

        <label for="passwordSupervisor">Contraseña</label>

        <input
          type="password"
          id="passwordSupervisor"
          placeholder="Ingresa tu contraseña"
          required
        >

        <button type="submit" class="boton-supervision">
          Iniciar sesión
        </button>

      </form>

      <button
        type="button"
        class="enlace-recuperacion"
        onclick="mostrarRecuperacionPassword()">
        ¿Olvidaste tu contraseña?
      </button>

      <div id="mensajeSupervision"></div>

      <button
        type="button"
        class="boton-volver"
        onclick="volverAreas()">
        ← Volver a las áreas
      </button>

    </div>
  `;

  document.getElementById("formLoginSupervisor")
    .addEventListener("submit", iniciarSesionSupervisor);
}


/* =====================================================
   INICIAR SESIÓN
===================================================== */

function iniciarSesionSupervisor(evento) {

  evento.preventDefault();

  const correo = CORREO_SUPERVISOR;
  const password = document.getElementById("passwordSupervisor").value;

  if (!password) {
    mostrarMensajeSupervision("Ingresa tu contraseña.", "error");
    return;
  }

  const boton = document.querySelector(
    "#formLoginSupervisor button[type='submit']"
  );

  boton.disabled = true;
  boton.textContent = "Verificando acceso...";

  ejecutarServidor(
    "verificarAccesoSupervisor",
    [correo, password],

    function(respuesta) {

      boton.disabled = false;
      boton.textContent = "Iniciar sesión";

      if (!respuesta || !respuesta.exito || !respuesta.token) {
        mostrarMensajeSupervision(
          respuesta?.mensaje || "No fue posible verificar el acceso.",
          "error"
        );
        return;
      }

      sesionSupervisor = respuesta.token;

      cargarPanelSupervision();

    },

    function(error) {

      boton.disabled = false;
      boton.textContent = "Iniciar sesión";

      mostrarMensajeSupervision(
        error.message || "Error al verificar el acceso.",
        "error"
      );

    }
  );

}


/* =====================================================
   RECUPERACIÓN DE CONTRASEÑA
===================================================== */

function mostrarRecuperacionPassword() {

  const contenedor = document.getElementById("supervision");

  contenedor.innerHTML = `
    <div class="supervision-login">

      <div class="login-logo">🔐</div>

      <h2>Recuperar contraseña</h2>

      <p>
        Se enviará un enlace de recuperación al correo autorizado.
      </p>

      <label>Correo electrónico</label>

      <input
        type="email"
        value="${CORREO_SUPERVISOR}"
        readonly
      >

      <button
        type="button"
        class="boton-supervision"
        onclick="solicitarRecuperacion()">
        Enviar enlace de recuperación
      </button>

      <div id="mensajeSupervision"></div>

      <button
        type="button"
        class="boton-volver"
        onclick="mostrarLoginSupervisor()">
        ← Regresar al inicio de sesión
      </button>

    </div>
  `;

}


function solicitarRecuperacion() {

  mostrarMensajeSupervision(
    "Solicitando enlace de recuperación...",
    "info"
  );

  ejecutarServidor(
    "enviarRestablecimientoSupervisor",
    [CORREO_SUPERVISOR],

    function(respuesta) {

      mostrarMensajeSupervision(
        respuesta?.mensaje ||
        "Si la cuenta está autorizada, recibirás instrucciones en tu correo.",
        respuesta?.exito ? "success" : "error"
      );

    }
  );

}


/* =====================================================
   MOSTRAR PANEL DEL SUPERVISOR
===================================================== */

function cargarPanelSupervision() {

  if (!sesionSupervisor) return;

  const contenedor = document.getElementById("supervision");

  contenedor.innerHTML = `
    <div class="panel-supervision">

      <div class="supervision-cabecera">

        <div>
          <span class="etiqueta">ACCESO AUTORIZADO</span>
          <h2>Supervisión Ambiental</h2>
          <p>Control y revisión de inventarios químicos.</p>
        </div>

        <div class="acciones-supervisor">

          <button
            type="button"
            class="boton-secundario"
            onclick="mostrarCambioPassword()">
            🔐 Cambiar contraseña
          </button>

          <button
            type="button"
            class="boton-cerrar"
            onclick="cerrarSesionSupervisor()">
            Cerrar sesión
          </button>

        </div>

      </div>

      <div class="resumen-supervision">

        <div class="resumen-card">
          <span>📁</span>
          <p>Inventarios recibidos</p>
          <strong id="totalInventarios">0</strong>
        </div>

        <div class="resumen-card">
          <span>🕒</span>
          <p>Pendientes de revisión</p>
          <strong id="totalPendientes">0</strong>
        </div>

        <div class="resumen-card">
          <span>✅</span>
          <p>Aprobados</p>
          <strong id="totalAprobados">0</strong>
        </div>

        <div class="resumen-card">
          <span>⚠️</span>
          <p>Con observaciones</p>
          <strong id="totalObservaciones">0</strong>
        </div>

      </div>

      <div class="inventarios-supervision">

        <div class="titulo-listado">
          <div>
            <h3>Inventarios de las áreas</h3>
            <p>Consulta y revisa los archivos recibidos.</p>
          </div>

          <button
            type="button"
            class="boton-secundario"
            onclick="cargarPanelSupervision()">
            ↻ Actualizar
          </button>
        </div>

        <div id="listaInventarios">
          <p>Cargando inventarios...</p>
        </div>

      </div>

      <div id="detalleRevision"></div>

      <div id="mensajeSupervision"></div>

    </div>
  `;

  obtenerInventariosSupervisor();

}


/* =====================================================
   CONSULTAR INVENTARIOS DE TODAS LAS ÁREAS
===================================================== */

function obtenerInventariosSupervisor() {

  if (!sesionSupervisor) return;

  ejecutarServidor(
    "obtenerInventariosSupervision",
    [sesionSupervisor],

    function(respuesta) {

      if (!respuesta || !respuesta.exito) {
        mostrarMensajeSupervision(
          respuesta?.mensaje || "No se pudieron consultar los inventarios.",
          "error"
        );
        return;
      }

      inventariosSupervision = respuesta.inventarios || [];

      actualizarResumenSupervision();
      mostrarListaInventarios();

    }
  );

}


/* =====================================================
   ACTUALIZAR CONTADORES
===================================================== */

function actualizarResumenSupervision() {

  const total = inventariosSupervision.length;

  const pendientes = inventariosSupervision.filter(
    item => item.estado === "Pendiente" ||
            item.estado === "En revisión"
  ).length;

  const aprobados = inventariosSupervision.filter(
    item => item.estado === "Aprobado"
  ).length;

  const observaciones = inventariosSupervision.filter(
    item => item.estado === "Con observaciones"
  ).length;

  document.getElementById("totalInventarios").textContent = total;
  document.getElementById("totalPendientes").textContent = pendientes;
  document.getElementById("totalAprobados").textContent = aprobados;
  document.getElementById("totalObservaciones").textContent = observaciones;

}


/* =====================================================
   MOSTRAR LISTA DE INVENTARIOS
===================================================== */

function mostrarListaInventarios() {

  const contenedor = document.getElementById("listaInventarios");

  if (!contenedor) return;

  if (inventariosSupervision.length === 0) {

    contenedor.innerHTML = `
      <div class="mensaje-inicial">
        <span>📂</span>
        <h3>No hay inventarios recibidos</h3>
        <p>Cuando las áreas envíen sus archivos, aparecerán aquí.</p>
      </div>
    `;

    return;
  }

  contenedor.innerHTML = "";

  inventariosSupervision.forEach((inventario, indice) => {

    const tarjeta = document.createElement("div");

    tarjeta.className = "inventario-supervisor-card";

    const titulo = document.createElement("h4");
    titulo.textContent = inventario.area || "Área sin nombre";

    const archivo = document.createElement("p");
    archivo.textContent = inventario.nombreArchivo || "Inventario químico";

    const estado = document.createElement("span");
    estado.className = "estado-inventario";
    estado.textContent = inventario.estado || "Pendiente";

    const fecha = document.createElement("p");
    fecha.textContent = "Fecha: " + (inventario.fecha || "No disponible");

    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-supervision";
    boton.textContent = "Revisar inventario";

    boton.addEventListener("click", () => {
      abrirRevisionInventario(indice);
    });

    tarjeta.append(titulo, archivo, estado, fecha, boton);

    contenedor.appendChild(tarjeta);

  });

}


/* =====================================================
   ABRIR REVISIÓN DE UN INVENTARIO
===================================================== */

function abrirRevisionInventario(indice) {

  inventarioEnRevision = inventariosSupervision[indice];

  if (!inventarioEnRevision) return;

  const contenedor = document.getElementById("detalleRevision");

  contenedor.innerHTML = `
    <div class="detalle-supervision">

      <h3>Revisión del inventario</h3>

      <p><strong>Área:</strong> ${escaparSupervision(inventarioEnRevision.area)}</p>

      <p><strong>Archivo:</strong> ${escaparSupervision(inventarioEnRevision.nombreArchivo)}</p>

      <p><strong>Estado:</strong> ${escaparSupervision(inventarioEnRevision.estado)}</p>

      <div id="vistaPreviaSupervisor">
        <p>Solicitando información del inventario...</p>
      </div>

      <label for="observacionSupervisor">
        Observaciones del supervisor
      </label>

      <textarea
        id="observacionSupervisor"
        rows="5"
        placeholder="Escribe aquí las correcciones que debe realizar el área..."></textarea>

      <div class="acciones-revision">

        <button
          type="button"
          class="boton-observacion"
          onclick="enviarObservacionSupervisor()">
          Enviar observaciones
        </button>

        <button
          type="button"
          class="boton-aprobar"
          onclick="cambiarEstadoInventario('Aprobado')">
          ✓ Aprobar inventario
        </button>

        <button
          type="button"
          class="boton-secundario"
          onclick="descargarInventarioSupervisor()">
          ⬇ Descargar Excel
        </button>

      </div>

    </div>
  `;

  contenedor.scrollIntoView({ behavior: "smooth" });

  consultarDetalleInventario();

}


/* =====================================================
   CONSULTAR INFORMACIÓN DEL INVENTARIO SELECCIONADO
===================================================== */

function consultarDetalleInventario() {

  if (!sesionSupervisor || !inventarioEnRevision) return;

  ejecutarServidor(
    "obtenerDetalleInventarioSupervision",
    [sesionSupervisor, inventarioEnRevision.id],

    function(respuesta) {

      const contenedor = document.getElementById("vistaPreviaSupervisor");

      if (!contenedor) return;

      if (!respuesta?.exito) {
        contenedor.textContent =
          respuesta?.mensaje || "No se pudo mostrar el inventario.";
        return;
      }

      const tabla = document.createElement("table");
      tabla.className = "tabla-quimicos";

      (respuesta.filas || []).forEach((fila, indice) => {

        const tr = document.createElement("tr");

        fila.forEach(valor => {

          const celda = document.createElement(indice === 0 ? "th" : "td");
          celda.textContent = valor ?? "";

          tr.appendChild(celda);

        });

        tabla.appendChild(tr);

      });

      contenedor.innerHTML = "";
      contenedor.appendChild(tabla);

    }
  );

}


/* =====================================================
   ENVIAR OBSERVACIONES AL ÁREA
===================================================== */

function enviarObservacionSupervisor() {

  if (!sesionSupervisor || !inventarioEnRevision) return;

  const campo = document.getElementById("observacionSupervisor");
  const observacion = campo.value.trim();

  if (!observacion) {
    mostrarMensajeSupervision(
      "Escribe una observación antes de enviarla.",
      "error"
    );
    return;
  }

  ejecutarServidor(
    "guardarObservacionSupervision",
    [
      sesionSupervisor,
      inventarioEnRevision.id,
      observacion
    ],

    function(respuesta) {

      mostrarMensajeSupervision(
        respuesta?.mensaje ||
        "Se procesó la solicitud de observaciones.",
        respuesta?.exito ? "success" : "error"
      );

      if (respuesta?.exito) {
        campo.value = "";
        obtenerInventariosSupervisor();
      }

    }
  );

}


/* =====================================================
   APROBAR INVENTARIO
===================================================== */

function cambiarEstadoInventario(estado) {

  if (!sesionSupervisor || !inventarioEnRevision) return;

  ejecutarServidor(
    "actualizarEstadoSupervision",
    [
      sesionSupervisor,
      inventarioEnRevision.id,
      estado
    ],

    function(respuesta) {

      mostrarMensajeSupervision(
        respuesta?.mensaje ||
        "Se procesó la actualización del inventario.",
        respuesta?.exito ? "success" : "error"
      );

      if (respuesta?.exito) {
        obtenerInventariosSupervisor();
      }

    }
  );

}


/* =====================================================
   DESCARGAR INVENTARIO EXCEL
===================================================== */

function descargarInventarioSupervisor() {

  if (!sesionSupervisor || !inventarioEnRevision) return;

  ejecutarServidor(
    "descargarExcelSupervision",
    [
      sesionSupervisor,
      inventarioEnRevision.id
    ],

    function(respuesta) {

      if (!respuesta?.exito || !respuesta.archivoBase64) {
        mostrarMensajeSupervision(
          respuesta?.mensaje || "No se pudo descargar el archivo.",
          "error"
        );
        return;
      }

      const caracteres = atob(respuesta.archivoBase64);
      const numeros = new Array(caracteres.length);

      for (let i = 0; i < caracteres.length; i++) {
        numeros[i] = caracteres.charCodeAt(i);
      }

      const bytes = new Uint8Array(numeros);

      const blob = new Blob(
        [bytes],
        {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        }
      );

      const url = URL.createObjectURL(blob);

      const enlace = document.createElement("a");

      enlace.href = url;
      enlace.download = respuesta.nombreArchivo || "Inventario_Quimico.xlsx";

      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();

      URL.revokeObjectURL(url);

    }
  );

}


/* =====================================================
   CAMBIAR CONTRASEÑA
===================================================== */

function mostrarCambioPassword() {

  const contenedor = document.getElementById("detalleRevision");

  contenedor.innerHTML = `
    <div class="detalle-supervision">

      <h3>Cambiar contraseña</h3>

      <p>Solicita un enlace seguro de restablecimiento en tu correo autorizado.</p>

      <button
        type="button"
        class="boton-supervision"
        onclick="solicitarRecuperacion()">
        Enviar enlace a mi correo
      </button>

    </div>
  `;

}


/* =====================================================
   CERRAR SESIÓN
===================================================== */

function cerrarSesionSupervisor() {

  if (sesionSupervisor) {

    ejecutarServidor(
      "cerrarSesionSupervisor",
      [sesionSupervisor],
      function() {},
      function() {}
    );

  }

  sesionSupervisor = null;
  inventariosSupervision = [];
  inventarioEnRevision = null;

  mostrarLoginSupervisor();

}


/* =====================================================
   MENSAJES DEL SISTEMA
===================================================== */

function mostrarMensajeSupervision(mensaje, tipo) {

  const contenedor = document.getElementById("mensajeSupervision");

  if (!contenedor) return;

  contenedor.textContent = mensaje;

  contenedor.className = "mensaje-supervision " + (tipo || "info");

}


/* =====================================================
   PROTEGER TEXTO MOSTRADO EN HTML
===================================================== */

function escaparSupervision(texto) {

  const elemento = document.createElement("div");

  elemento.textContent = texto ?? "";

  return elemento.innerHTML;

}
