
/* =====================================================
   VISUALIZACIÓN DE INVENTARIOS QUÍMICOS
   PLATAFORMA AMBIENTAL - GRUPO MODELO
===================================================== */


/* VARIABLES GENERALES */

let hojaActual = 0;
let inventarioVisualizado = null;
let areaVisualizada = "";


/* =====================================================
   OBTENER EL INVENTARIO DEL ÁREA
===================================================== */

function obtenerLibroDelArea(area) {

  if (typeof inventariosCargados === "undefined") {
    return null;
  }

  const registro = inventariosCargados.get(area);

  if (!registro) {
    return null;
  }

  return registro.libro || null;
}


/* =====================================================
   MOSTRAR EL INVENTARIO
===================================================== */

function mostrarInventarioVisual(area) {

  const contenedor = document.getElementById("contenedorInventario");

  if (!contenedor) return;

  areaVisualizada = area;

  const libro = obtenerLibroDelArea(area);

  if (!libro) {
    inventarioVisualizado = null;

    contenedor.innerHTML = `
      <div class="mensaje-inicial">
        <span>📁</span>
        <h3>Aún no se ha cargado un inventario</h3>
        <p>Selecciona un archivo Excel para visualizar la información.</p>
      </div>
    `;

    return;
  }

  inventarioVisualizado = libro;
  hojaActual = 0;

  construirPestanasHojas();
  mostrarHojaExcel(hojaActual);
}


/* =====================================================
   CREAR PESTAÑAS PARA LAS HOJAS DEL EXCEL
===================================================== */

function construirPestanasHojas() {

  const contenedor = document.getElementById("contenedorInventario");

  if (!contenedor || !inventarioVisualizado) return;

  const hojas = inventarioVisualizado.SheetNames;

  contenedor.innerHTML = `
    <div class="encabezado-inventario">
      <div>
        <span class="etiqueta">INVENTARIO CARGADO</span>
        <h3>Información del inventario químico</h3>
        <p>Área: ${escaparTexto(areaVisualizada)}</p>
      </div>
    </div>

    <div class="pestanas-hojas" id="pestanasHojas"></div>

    <div class="contenedor-tabla">
      <div id="tablaInventario"></div>
    </div>
  `;

  const pestanas = document.getElementById("pestanasHojas");

  hojas.forEach((nombre, indice) => {

    const boton = document.createElement("button");

    boton.type = "button";
    boton.className = "boton-hoja";

    boton.textContent = nombre;

    boton.addEventListener("click", () => {
      hojaActual = indice;
      mostrarHojaExcel(indice);
    });

    pestanas.appendChild(boton);

  });
}


/* =====================================================
   MOSTRAR UNA HOJA DEL ARCHIVO EXCEL
===================================================== */

function mostrarHojaExcel(indice) {

  if (!inventarioVisualizado) return;

  const hojas = inventarioVisualizado.SheetNames;
  const nombreHoja = hojas[indice];

  if (!nombreHoja) return;

  const hoja = inventarioVisualizado.Sheets[nombreHoja];

  if (!hoja) return;

  const datos = XLSX.utils.sheet_to_json(hoja, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: true
  });

  actualizarPestanaActiva(indice);
  construirTabla(datos);

}


/* =====================================================
   INDICAR QUÉ PESTAÑA ESTÁ SELECCIONADA
===================================================== */

function actualizarPestanaActiva(indice) {

  const botones = document.querySelectorAll(".boton-hoja");

  botones.forEach((boton, i) => {

    boton.classList.toggle("activa", i === indice);

  });

}


/* =====================================================
   CONSTRUIR LA TABLA DEL INVENTARIO
===================================================== */

function construirTabla(datos) {

  const contenedor = document.getElementById("tablaInventario");

  if (!contenedor) return;

  contenedor.innerHTML = "";

  if (!datos || datos.length === 0) {

    contenedor.innerHTML = `
      <div class="mensaje-inicial">
        <h3>Esta hoja no contiene información</h3>
      </div>
    `;

    return;
  }

  const tabla = document.createElement("table");
  tabla.className = "tabla-quimicos";

  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");

  /* ENCABEZADOS */

  const primeraFila = datos[0] || [];
  const filaEncabezado = document.createElement("tr");

  primeraFila.forEach((valor, columna) => {

    const th = document.createElement("th");

    th.textContent = valor !== "" ? valor : `Columna ${columna + 1}`;

    filaEncabezado.appendChild(th);

  });

  thead.appendChild(filaEncabezado);

  /* FILAS DE INFORMACIÓN */

  for (let fila = 1; fila < datos.length; fila++) {

    const tr = document.createElement("tr");

    primeraFila.forEach((_, columna) => {

      const td = document.createElement("td");

      const valor = datos[fila]?.[columna] ?? "";

      td.textContent = valor;

      td.dataset.fila = fila;
      td.dataset.columna = columna;

      tr.appendChild(td);

    });

    tbody.appendChild(tr);

  }

  tabla.appendChild(thead);
  tabla.appendChild(tbody);

  contenedor.appendChild(tabla);

}


/* =====================================================
   EVITAR QUE EL TEXTO DEL ÁREA INTERPRETE HTML
===================================================== */

function escaparTexto(texto) {

  const elemento = document.createElement("span");

  elemento.textContent = texto ?? "";

  return elemento.innerHTML;

}


/* =====================================================
   ACTUALIZAR LA VISTA CUANDO SE CARGUE UN EXCEL
===================================================== */

document.addEventListener("inventarioCargado", function(evento) {

  const area = evento.detail?.area || areaSeleccionada;

  if (area) {
    mostrarInventarioVisual(area);
  }

});


/* =====================================================
   CAMBIAR DE ÁREA Y CONSULTAR SU INVENTARIO
===================================================== */

document.addEventListener("areaSeleccionada", function(evento) {

  const area = evento.detail?.area || areaSeleccionada;

  if (area) {
    mostrarInventarioVisual(area);
  }

});


/* =====================================================
   INICIALIZACIÓN
===================================================== */

document.addEventListener("DOMContentLoaded", function() {

  if (typeof areaSeleccionada !== "undefined" && areaSeleccionada) {
    mostrarInventarioVisual(areaSeleccionada);
  }

});
