function _escHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pintarPictogramasExcel(s) {
  if (s.pictograma_imgs && s.pictograma_imgs.length > 0) {
    return `<div style="display:flex; gap:6px; justify-content:center; align-items:center; flex-wrap:wrap;">` +
      s.pictograma_imgs
        .map(src => `<img src="${src}" alt="Pictograma SGA" style="width:46px; height:46px; object-fit:contain; border-radius:4px; padding:2px;">`)
        .join("") +
      `</div>`;
  }
  if (s.pictograma_img) {
    return `<img src="${s.pictograma_img}" alt="Pictograma SGA" style="width:46px; height:46px; object-fit:contain; display:block; margin:auto;">`;
  }
  return _escHtml(s.pictograma || "");
}

function renderizarLogosMembrete(info, idIzq, idDer) {
  const izq = document.getElementById(idIzq);
  const der = document.getElementById(idDer);
  if (!izq || !der) return;

  // Sin position: sticky para que los logos no se desplacen de su lugar
  [izq, der].forEach(el => {
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.flexShrink = "0";
    el.style.position = "";
    el.style.left = "";
    el.style.right = "";
    el.style.zIndex = "";
  });

  const logos = (info && Array.isArray(info.logos)) ? info.logos.filter(Boolean) : [];

  if (logos.length > 0) {
    izq.style.justifyContent = "flex-start";
    izq.innerHTML = `<img src="${logos[0]}" alt="Logo 1" style="width:auto; max-width:170px; height:46px; padding:3px 6px; border-radius:6px; object-fit:contain; flex-shrink:0;">`;
  } else {
    izq.innerHTML = "";
  }

  if (logos.length > 1) {
    der.style.justifyContent = "flex-end";
    der.innerHTML = `<img src="${logos[1]}" alt="Logo 2" style="width:auto; max-width:170px; height:52px; padding:3px; border-radius:6px; object-fit:contain; flex-shrink:0;">`;
  } else {
    der.innerHTML = "";
  }
}

function _construirTablaHoja(sheet) {
  const visibleCols = sheet.visible_cols && sheet.visible_cols.length
    ? sheet.visible_cols
    : (sheet.col_widths || []).map((_, idx) => idx + 1);
  const columnWidths = (sheet.col_widths || []).map(w => Math.max(Number(w) || 0, 1));
  const tableWidth = columnWidths.reduce((total, width) => total + width, 0);

  const colHtml = columnWidths
    .map(width => `<col style="width:${width}px; min-width:${width}px;">`)
    .join("");

  const rulerTds = visibleCols
    .map(c => `<td data-ruler-c="${c}" style="padding:0; margin:0; border:none; height:0; font-size:0; line-height:0;"></td>`)
    .join("");

  const rowsHtml = (sheet.rows || []).map(fila => {
    const tds = (fila.cells || []).map(celda => {
      const attrs = [];
      if (celda.rowspan > 1) attrs.push(`rowspan="${celda.rowspan}"`);
      if (celda.colspan > 1) attrs.push(`colspan="${celda.colspan}"`);
      const fontName = String(celda.font_name || "")
        .replace(/[\r\n\f]/g, " ")
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"');

      // Sin rayas de cuadrícula extra: solo respeta bordes explícitos de la celda si existen
      const estilos = [
        `border-top:${celda.bt || "none"}`,
        `border-bottom:${celda.bb || "none"}`,
        `border-left:${celda.bl || "none"}`,
        `border-right:${celda.br || "none"}`,
        "padding:2px 3px",
        `vertical-align:${celda.valign || "middle"}`,
        `text-align:${celda.align || "left"}`,
        `font-size:${celda.size || 12}px`,
        "line-height:normal",
        "box-sizing:border-box",
        "overflow:hidden",
      ];
      if (celda.bg) estilos.push(`background-color:${celda.bg}`);
      if (celda.color) estilos.push(`color:${celda.color}`);
      if (celda.bold) estilos.push("font-weight:700");
      if (fontName) estilos.push(`font-family:"${fontName}", sans-serif`);

      const textoHtml = celda.value
        ? `<div style="white-space:${celda.wrap ? "pre-wrap" : "pre"}; overflow:hidden;">${_escHtml(celda.value)}</div>`
        : "";

      return `<td ${attrs.join(" ")} style="${_escHtml(estilos.join(";"))}">${textoHtml}</td>`;
    }).join("");

    return `<tr data-row-r="${fila.row_num}" style="height:${fila.height_px || 24}px;">${tds}</tr>`;
  }).join("");

  return `
    <div class="excel-scale-wrapper" style="position:relative; display:inline-block;">
      <div class="excel-stage" style="position:relative; display:inline-block; transform-origin:top left;">
        <table class="tabla-excel-exacta" style="table-layout:fixed; border-collapse:collapse; width:${tableWidth}px; background:#ffffff; color:#000000; border:none;">
          <colgroup>${colHtml}</colgroup>
          <tbody>
            <tr class="excel-col-ruler" style="height:0; line-height:0; visibility:hidden;">${rulerTds}</tr>
            ${rowsHtml}
          </tbody>
        </table>
        <div class="excel-overlays" style="position:absolute; inset:0; pointer-events:none;"></div>
      </div>
    </div>
  `;
}

function _posicionarOverlays(stageEl, overlayImgs, sheet) {
  if (!stageEl || !overlayImgs || overlayImgs.length === 0) return;
  const ovCont = stageEl.querySelector(".excel-overlays");
  if (!ovCont) return;

  const rulerTds = Array.from(stageEl.querySelectorAll("td[data-ruler-c]"));
  const rowTrs = Array.from(stageEl.querySelectorAll("tr[data-row-r]"));
  if (!rulerTds.length || !rowTrs.length) return;

  const findCol = (c) => rulerTds.find(td => Number(td.dataset.rulerC) >= c) || rulerTds[rulerTds.length - 1];
  const findRow = (r) => rowTrs.find(tr => Number(tr.dataset.rowR) >= r) || rowTrs[rowTrs.length - 1];

  const baseW = stageEl.offsetWidth;
  const baseH = stageEl.offsetHeight;
  if (!baseW || !baseH) return;

  const rect = stageEl.getBoundingClientRect();
  const scaleX = rect.width / baseW || 1;
  const scaleY = rect.height / baseH || 1;
  const colWidths = new Map();
  (sheet.visible_cols || []).forEach((col, idx) => {
    colWidths.set(Number(col), Number((sheet.col_widths || [])[idx]) || 0);
  });
  const rowHeights = new Map((sheet.rows || []).map(row => [
    Number(row.row_num),
    Number(row.height_px) || 0,
  ]));
  const locateEnd = (cells, start, offset, span) => {
    const startIdx = cells.findIndex(cell => cell.index >= start);
    if (startIdx < 0) return null;
    let remaining = Math.max(0, Number(offset) || 0) + Math.max(0, Number(span) || 0);
    for (let i = startIdx; i < cells.length; i++) {
      const cell = cells[i];
      const size = Math.max(0, Number(cell.size) || 0);
      if (remaining <= size) return { index: cell.index, offset: remaining };
      remaining -= size;
    }
    const last = cells[cells.length - 1];
    return last ? { index: last.index, offset: Number(last.size) || 0 } : null;
  };
  const visibleColumnCells = (sheet.visible_cols || []).map((col, idx) => ({
    index: Number(col),
    size: Number((sheet.col_widths || [])[idx]) || 0,
  }));
  const visibleRowCells = (sheet.rows || []).map(row => ({
    index: Number(row.row_num),
    size: Number(row.height_px) || 0,
  }));

  ovCont.innerHTML = "";
  overlayImgs.forEach(im => {
    const fromCol = Number(im.from_col || im.col);
    const fromRow = Number(im.from_row || im.row);
    const c1El = findCol(fromCol);
    const r1El = findRow(fromRow);
    if (!c1El || !r1El) return;

    const c1Rect = c1El.getBoundingClientRect();
    const r1Rect = r1El.getBoundingClientRect();
    const inCell = im.mode === "in_cell";
    const positionAt = (cellRect, offset, modelSize, axis) => {
      const rectStart = axis === "x" ? cellRect.left : cellRect.top;
      const stageStart = axis === "x" ? rect.left : rect.top;
      const axisScale = axis === "x" ? scaleX : scaleY;
      const renderedSize = (axis === "x" ? cellRect.width : cellRect.height) / axisScale;
      const factor = modelSize > 0 ? renderedSize / modelSize : 1;
      return (rectStart - stageStart) / axisScale + (Number(offset) || 0) * factor;
    };
    const left = positionAt(c1Rect, im.offset_x_px, colWidths.get(fromCol), "x");
    const top = positionAt(r1Rect, im.offset_y_px, rowHeights.get(fromRow), "y");

    let drawW;
    let drawH;
    if (inCell) {
      drawW = Number(im.width_px) || c1Rect.width / scaleX;
      drawH = Number(im.height_px) || r1Rect.height / scaleY;
    } else if (Number.isFinite(Number(im.end_col)) && Number.isFinite(Number(im.end_row)) &&
               Number.isFinite(Number(im.end_offset_x_px)) && Number.isFinite(Number(im.end_offset_y_px))) {
      const c2El = findCol(Number(im.end_col));
      const r2El = findRow(Number(im.end_row));
      if (!c2El || !r2El) return;
      const c2Rect = c2El.getBoundingClientRect();
      const r2Rect = r2El.getBoundingClientRect();
      const right = positionAt(c2Rect, im.end_offset_x_px, colWidths.get(Number(im.end_col)), "x");
      const bottom = positionAt(r2Rect, im.end_offset_y_px, rowHeights.get(Number(im.end_row)), "y");
      drawW = Math.max(0, right - left);
      drawH = Math.max(0, bottom - top);
    } else {
      const endCol = locateEnd(visibleColumnCells, fromCol, im.offset_x_px, im.width_px);
      const endRow = locateEnd(visibleRowCells, fromRow, im.offset_y_px, im.height_px);
      const c2El = endCol ? findCol(endCol.index) : findCol(Number(im.to_col));
      const r2El = endRow ? findRow(endRow.index) : findRow(Number(im.to_row));
      if (!c2El || !r2El) return;
      const c2Rect = c2El.getBoundingClientRect();
      const r2Rect = r2El.getBoundingClientRect();
      if (endCol && endRow) {
        const right = positionAt(c2Rect, endCol.offset, colWidths.get(endCol.index), "x");
        const bottom = positionAt(r2Rect, endRow.offset, rowHeights.get(endRow.index), "y");
        drawW = Math.max(0, right - left);
        drawH = Math.max(0, bottom - top);
      } else {
        const cellW = c1Rect.width / scaleX;
        const cellH = r1Rect.height / scaleY;
        const boxW = Math.max(cellW, ((c2Rect.right - rect.left) / scaleX) - left);
        const boxH = Math.max(cellH, ((r2Rect.bottom - rect.top) / scaleY) - top);
        const imageW = Number(im.width_px) || boxW;
        const imageH = Number(im.height_px) || boxH;
        const fit = Math.min(1, boxW / imageW, boxH / imageH);
        drawW = imageW * fit;
        drawH = imageH * fit;
      }
    }

    if (!inCell && (!(drawW > 0) || !(drawH > 0))) {
      drawW = Number(im.width_px) || c1Rect.width / scaleX;
      drawH = Number(im.height_px) || r1Rect.height / scaleY;
    }

    if (inCell) {
      const cellW = c1Rect.width / scaleX;
      const cellH = r1Rect.height / scaleY;
      const fit = Math.min(1, cellW / drawW, cellH / drawH);
      drawW *= fit;
      drawH *= fit;
    }

    const img = document.createElement("img");
    img.src = im.data_url;
    img.alt = im.filename || "Imagen";
    const finalLeft = inCell ? left + Math.max(0, (c1Rect.width / scaleX - drawW) / 2) : left;
    const finalTop = inCell ? top + Math.max(0, (r1Rect.height / scaleY - drawH) / 2) : top;
    img.style.cssText = `position:absolute; left:${finalLeft}px; top:${finalTop}px; width:${drawW}px; height:${drawH}px; object-fit:contain; object-position:top left; pointer-events:none;`;
    ovCont.appendChild(img);
  });
}

function _aplicarEscalaExcel(hojaDiv, scaleVal, overlayImgs, sheet) {
  const wrapper = hojaDiv.querySelector(".excel-scale-wrapper");
  const stage = hojaDiv.querySelector(".excel-stage");
  if (!wrapper || !stage) return;

  stage.style.transform = `scale(${scaleVal})`;
  wrapper.style.width = `${Math.ceil(stage.offsetWidth * scaleVal)}px`;
  wrapper.style.height = `${Math.ceil(stage.offsetHeight * scaleVal)}px`;

  requestAnimationFrame(() => _posicionarOverlays(stage, overlayImgs || [], sheet || {}));
}

function _imagenesHojaOverlay(sheet) {
  const overlayImages = Array.isArray(sheet.overlay_images)
    ? sheet.overlay_images.filter(im => im && im.data_url)
    : [];
  const cellImages = [];
  (sheet.rows || []).forEach(row =>
    (row.cells || []).forEach(cell =>
      (cell.images || []).forEach(im => {
        if (im && im.data_url) cellImages.push(im);
      })
    )
  );
  if (!overlayImages.length) return cellImages;

  const keyOf = (im) => im.image_id || JSON.stringify([
    im.data_url, im.filename, im.mode, im.from_row || im.row, im.from_col || im.col,
    im.to_row, im.to_col, im.end_row, im.end_col, im.end_offset_x_px, im.end_offset_y_px,
    im.width_px, im.height_px, im.offset_x_px, im.offset_y_px,
  ]);
  const overlayCounts = new Map();
  overlayImages.forEach(im => {
    const key = keyOf(im);
    overlayCounts.set(key, (overlayCounts.get(key) || 0) + 1);
  });

  const images = overlayImages.slice();
  cellImages.forEach(im => {
    const key = keyOf(im);
    const count = overlayCounts.get(key) || 0;
    if (count > 0) {
      overlayCounts.set(key, count - 1);
    } else {
      images.push(im);
    }
  });
  return images;
}

function renderizarExcelExactoEnWrap(panel, info) {
  const wrap = panel ? panel.querySelector(".tabla-visual-wrap") : null;
  if (!wrap) return false;

  const mainEl = panel.closest("main");
  if (mainEl) {
    mainEl.style.minWidth = "0";
    mainEl.style.maxWidth = "100%";
  }
  panel.style.minWidth = "0";
  panel.style.maxWidth = "100%";
  wrap.style.minWidth = "0";
  wrap.style.maxWidth = "100%";
  wrap.style.overflowX = "hidden";

  const tablaFija = wrap.querySelector("table.tabla-excel-oficial");
  let cont = wrap.querySelector(".excel-exacto-container");

  const sheets = (info && info.excel_exacto && info.excel_exacto.sheets) ? info.excel_exacto.sheets : [];
  if (sheets.length === 0) {
    if (cont) cont.style.display = "none";
    if (tablaFija) tablaFija.style.display = "";
    return false;
  }

  if (tablaFija) tablaFija.style.display = "none";
  if (!cont) {
    cont = document.createElement("div");
    cont.className = "excel-exacto-container";
    wrap.appendChild(cont);
  }
  cont.style.display = "block";
  cont.style.maxWidth = "100%";

  let activeIdx = 0;
  let currentZoom = 0.85;

  const tabsHtml = sheets.length > 1
    ? sheets.map((sh, i) => `
        <button type="button" class="boton tab-hoja-excel" data-idx="${i}"
          style="padding:6px 12px; font-size:12px; background:${i === 0 ? "#0F5132" : "#E2E8F0"}; color:${i === 0 ? "#FFFFFF" : "#1E293B"};">
          📄 ${_escHtml(sh.name)}
        </button>
      `).join("")
    : "";

  const controlesHtml = `
    <div style="display:flex; gap:6px; align-items:center; margin-left:auto; flex-wrap:wrap;">
      <button type="button" class="boton btn-scroll-izq" title="Recorrer a la izquierda" style="padding:4px 10px; font-size:12px; background:#334155; color:#FFFFFF;">◀</button>
      <button type="button" class="boton btn-scroll-der" title="Recorrer a la derecha" style="padding:4px 10px; font-size:12px; background:#334155; color:#FFFFFF;">▶</button>
      <span style="font-size:12px; color:#475569; font-weight:700; margin-left:6px;">Vista:</span>
      <button type="button" class="boton btn-zoom-excel" data-z="0.7" style="padding:4px 10px; font-size:12px; background:#E2E8F0; color:#1E293B;">70%</button>
      <button type="button" class="boton btn-zoom-excel" data-z="0.85" style="padding:4px 10px; font-size:12px; background:#0F5132; color:#FFFFFF;">85%</button>
      <button type="button" class="boton btn-zoom-excel" data-z="1" style="padding:4px 10px; font-size:12px; background:#E2E8F0; color:#1E293B;">100%</button>
      ${info.url_archivo ? `<a class="boton boton-descarga" href="${_escHtml(info.url_archivo)}" download>Descargar Excel original</a>` : ""}
    </div>
  `;

  cont.innerHTML = `
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
      ${tabsHtml}
      ${controlesHtml}
    </div>
    <div class="excel-scroll-box" style="overflow-x:auto; overflow-y:visible; width:100%; max-width:100%; border:none; border-radius:6px; background:#fff; padding-bottom:4px;">
      <div class="excel-hoja-activa"></div>
    </div>
  `;

  const scrollBox = cont.querySelector(".excel-scroll-box");
  const hojaDiv = cont.querySelector(".excel-hoja-activa");

  cont.querySelector(".btn-scroll-izq").addEventListener("click", () => {
    scrollBox.scrollBy({ left: -320, behavior: "smooth" });
  });
  cont.querySelector(".btn-scroll-der").addEventListener("click", () => {
    scrollBox.scrollBy({ left: 320, behavior: "smooth" });
  });

  const pintarHoja = () => {
    const sh = sheets[activeIdx];
    hojaDiv.innerHTML = _construirTablaHoja(sh);
    const overlayImgs = _imagenesHojaOverlay(sh);
    _aplicarEscalaExcel(hojaDiv, currentZoom, overlayImgs, sh);
    setTimeout(() => _aplicarEscalaExcel(hojaDiv, currentZoom, overlayImgs, sh), 120);
  };

  pintarHoja();

  cont.querySelectorAll(".tab-hoja-excel").forEach(btn => {
    btn.addEventListener("click", () => {
      activeIdx = Number(btn.dataset.idx);
      cont.querySelectorAll(".tab-hoja-excel").forEach((b, j) => {
        b.style.background = j === activeIdx ? "#0F5132" : "#E2E8F0";
        b.style.color = j === activeIdx ? "#FFFFFF" : "#1E293B";
      });
      scrollBox.scrollLeft = 0;
      pintarHoja();
    });
  });

  cont.querySelectorAll(".btn-zoom-excel").forEach(btn => {
    btn.addEventListener("click", () => {
      currentZoom = Number(btn.dataset.z);
      cont.querySelectorAll(".btn-zoom-excel").forEach(b => {
        const activo = Number(b.dataset.z) === currentZoom;
        b.style.background = activo ? "#0F5132" : "#E2E8F0";
        b.style.color = activo ? "#FFFFFF" : "#1E293B";
      });
      _aplicarEscalaExcel(hojaDiv, currentZoom, _imagenesHojaOverlay(sheets[activeIdx]), sheets[activeIdx]);
    });
  });

  return true;
}

function renderDetalleArea() {
  if (!areaActiva || !datos[areaActiva]) return;
  const info = datos[areaActiva];

  actualizarTituloDetalleArea(areaActiva);
  document.getElementById("metaAreaDetalle").textContent = areaActiva;
  document.getElementById("metaArchivoDetalle").textContent = info.archivo;
  document.getElementById("metaFechaDetalle").textContent = info.fecha;

  renderizarLogosMembrete(info, "contenedorLogoIzqArea", "contenedorLogoDerArea");

  const avisoObservaciones = document.getElementById("avisoObservacionesArea");
  if (avisoObservaciones) {
    avisoObservaciones.style.display = info.observaciones ? "block" : "none";
  }
  const mensajeObservaciones = document.getElementById("mensajeObservacionesArea");
  if (mensajeObservaciones) mensajeObservaciones.textContent = info.observaciones || "";
  const avisoAprobado = document.getElementById("avisoAprobadoArea");
  if (avisoAprobado) avisoAprobado.style.display = info.estatus === "Aprobado" ? "block" : "none";

  const tieneExcel = info.excel_exacto && info.excel_exacto.sheets && info.excel_exacto.sheets.length > 0;
  const tieneDatos = tieneExcel || (info.sustancias && info.sustancias.length > 0);

  const panelTabla = document.getElementById("panelTablaArea");
  if (panelTabla) {
    panelTabla.style.setProperty("display", tieneDatos ? "block" : "none", "important");
  }

  if (renderizarExcelExactoEnWrap(panelTabla, info)) {
    return;
  }

  const tbody = document.getElementById("tablaSustanciasArea");
  if (!tbody) return;

  tbody.innerHTML = (info.sustancias || []).map((s, i) => `
    <tr>
      <td><strong>${_escHtml(s.nombre)}</strong></td>
      <td>${_escHtml(s.ubicacion)}</td>
      <td>${_escHtml(s.min)}</td>
      <td>${_escHtml(s.max)}</td>
      <td>${_escHtml(s.consumo)}</td>
      <td>${_escHtml(s.clase)}</td>
      <td>${pintarPictogramasExcel(s)}</td>
      <td>${_escHtml(s.palabra)}</td>
      <td>
        <button type="button" class="boton" onclick="editarSustancia(${i})">✏️</button>
        <button type="button" class="boton boton-rojo" onclick="borrarSustancia(${i})">Eliminar</button>
      </td>
    </tr>
  `).join("");
}

function revisarEnSupervision(area) {
  if (!window.supervisorAutenticado) {
    if (typeof abrirModalLogin === "function") abrirModalLogin("supervision");
    return;
  }
  areaActiva = area;
  const info = datos[area];
  if (!info) return;

  const panel = document.getElementById("panelVisualInventario");
  if (panel) panel.style.display = "block";

  document.getElementById("metaArea").textContent = area;
  document.getElementById("metaFecha").textContent = info.fecha;

  renderizarLogosMembrete(info, "contenedorLogoIzqSup", "contenedorLogoDerSup");

  const badge = document.getElementById("badgeEstatusVisual");
  if (badge) {
    badge.textContent = info.estatus;
    badge.style.background = info.estatus === "Aprobado" ? "#DCFCE7" : info.estatus === "Con observaciones" ? "#FEE2E2" : "#FEF3C7";
    badge.style.color = info.estatus === "Aprobado" ? "#166534" : info.estatus === "Con observaciones" ? "#991B1B" : "#B45309";
  }

  if (renderizarExcelExactoEnWrap(panel, info)) {
    return;
  }

  const cuerpo = document.getElementById("cuerpoTablaExcelOficial");
  if (!cuerpo) return;

  cuerpo.innerHTML = (info.sustancias || []).map((s, i) => `
    <tr>
      <td>${_escHtml(area)}</td>
      <td><strong>${_escHtml(s.nombre)}</strong></td>
      <td>${_escHtml(s.ubicacion)}</td>
      <td>${_escHtml(s.min)}</td>
      <td>${_escHtml(s.max)}</td>
      <td>${_escHtml(s.consumo)}</td>
      <td>${_escHtml(s.clase)}</td>
      <td>${pintarPictogramasExcel(s)}</td>
      <td>${_escHtml(s.palabra)}</td>
      <td>${_escHtml(s.hds_epp || "Sí / Sí")}</td>
      <td><button type="button" class="boton" onclick="editarSustancia(${i})">✏️</button></td>
    </tr>
  `).join("");
}