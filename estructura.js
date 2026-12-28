
/* =====================================================
   PLATAFORMA AMBIENTAL
   ARCHIVO: estructura.js
   MÓDULO 3: ESTRUCTURA Y DIVISIÓN DE ÁREAS
   ===================================================== */


/* =====================================================
   1. CONFIGURACIÓN DE LAS ÁREAS
   ===================================================== */

const AREAS_PLATAFORMA = [

    { nombre: "PEOPLE", icono: "👥" },

    { nombre: "MEDIO AMBIENTE", icono: "🌿" },

    { nombre: "INGENIERÍA", icono: "⚙️" },

    { nombre: "ENVASADO", icono: "📦" },

    { nombre: "COCIMIENTOS", icono: "🍺" },

    { nombre: "MNE", icono: "🔧" },

    { nombre: "SYE", icono: "⚡" },

    { nombre: "CALIDAD", icono: "🔍" },

    { nombre: "LOGÍSTICA", icono: "🚚" },

    { nombre: "LABORATORIO CENTRAL", icono: "🧪" },

    { nombre: "SERVICIO MÉDICO", icono: "🩺" },

    { nombre: "SST", icono: "🦺" },

    { nombre: "TAG", icono: "💧" }

];


/* =====================================================
   2. MOSTRAR TARJETAS DE LAS ÁREAS
   ===================================================== */

function mostrarAreas() {

    const contenedor = document.getElementById("contenedorAreas");

    if (!contenedor) return;

    contenedor.innerHTML = "";

    AREAS_PLATAFORMA.forEach(area => {

        const tarjeta = document.createElement("div");

        tarjeta.className = "tarjeta-area";

        const icono = document.createElement("div");

        icono.className = "icono-area";
        icono.textContent = area.icono;

        const nombre = document.createElement("h3");

        nombre.textContent = area.nombre;

        const boton = document.createElement("button");

        boton.type = "button";
        boton.textContent = "Abrir inventario";
        boton.className = "boton-entrar";

        boton.addEventListener("click", () => {

            seleccionarArea(area.nombre);

        });

        tarjeta.append(icono, nombre, boton);

        contenedor.appendChild(tarjeta);

    });

}


/* =====================================================
   3. MOSTRAR ÁREA SELECCIONADA
   ===================================================== */

function mostrarDetalleArea(area) {

    const panel = document.getElementById("panelArea");

    if (!panel) return;

    panel.hidden = false;

    const titulo = document.getElementById("tituloArea");

    if (titulo) {

        titulo.textContent = "Inventario químico - " + area;

    }

}


/* =====================================================
   4. VOLVER AL MENÚ DE ÁREAS
   ===================================================== */

function volverAreas() {

    const panel = document.getElementById("panelArea");

    if (panel) {

        panel.hidden = true;

    }

    const contenedor = document.getElementById("seccionAreas");

    if (contenedor) {

        contenedor.hidden = false;

    }

}


/* =====================================================
   5. NAVEGACIÓN ENTRE SECCIONES
   ===================================================== */

function mostrarSeccion(nombreSeccion) {

    const secciones = document.querySelectorAll(
        ".seccion-plataforma"
    );

    secciones.forEach(seccion => {

        seccion.hidden = true;

    });

    const seleccionada = document.getElementById(
        nombreSeccion
    );

    if (seleccionada) {

        seleccionada.hidden = false;

    }

}


/* =====================================================
   6. INICIALIZAR ESTRUCTURA
   ===================================================== */

document.addEventListener("DOMContentLoaded", function() {

    mostrarAreas();

    console.log(
        "Estructura de las 13 áreas iniciada correctamente."
    );

});
