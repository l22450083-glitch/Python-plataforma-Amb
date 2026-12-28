from __future__ import annotations
import datetime, hashlib, hmac, io, json, mimetypes, os, posixpath, secrets, threading, uuid, zipfile
import xml.etree.ElementTree as ET
from flask import Flask, render_template, request, jsonify, session, send_file
from werkzeug.utils import secure_filename

try:
    from openpyxl import load_workbook
    from openpyxl.utils import get_column_letter
    from openpyxl.utils.cell import coordinate_to_tuple
    from openpyxl.styles.colors import COLOR_INDEX
    HAS_OPENPYXL = True
except ImportError:
    COLOR_INDEX = ()
    HAS_OPENPYXL = False

try:
    from PIL import Image
except ImportError:
    Image = None

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config["MAX_CONTENT_LENGTH"] = 40 * 1024 * 1024
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("SESSION_COOKIE_SECURE", "").lower() in {"1", "true", "yes"}

SUPERVISOR_CORREO = os.environ.get("SUPERVISOR_CORREO", "omar.cid@ab-inbev.com").strip().lower()
SUPERVISOR_NOMBRE = os.environ.get("SUPERVISOR_NOMBRE", "Omar Cid Reyes").strip() or "Omar Cid Reyes"
SUPERVISOR_PASSWORD = os.environ.get("SUPERVISOR_PASSWORD", "")
DATOS_DIR = os.path.join(app.root_path, "datos_plataforma")
RECIBIDOS_DIR = os.path.join(DATOS_DIR, "recibidos")
DOCUMENTOS_JSON = os.path.join(DATOS_DIR, "documentos.json")
CALENDARIO_JSON = os.path.join(DATOS_DIR, "calendario.json")
AREAS_VALIDAS = {
    "PEOPLE", "MEDIO AMBIENTE", "INGENIERIA", "ENVASADO", "COCIMIENTOS",
    "MNE", "SYE", "CALIDAD", "LOGISTICA", "LABORATORIO CENTRAL", "TAG",
    "SST", "ALMACEN GENERAL", "CUARTOS FRIOS",
}
SUBAREAS_ENVASADO = {
    "INVENTARIOS CONTRATISTAS", "BODEGA DE IMPLEMENTOS", "BODEGA DE GRASAS",
    "TALLER 2", "TALLER 3", "PCM", "LAB METROLOGIA", "ECOLAB", "EXSAN",
    "NALCO", "CHEAMTREAT", "USOS",
}
DOCUMENTOS_LOCK = threading.RLock()
CALENDARIO_LOCK = threading.RLock()


def _leer_documentos() -> list:
    try:
        with open(DOCUMENTOS_JSON, "r", encoding="utf-8") as archivo:
            data = json.load(archivo)
        return data if isinstance(data, list) else []
    except FileNotFoundError:
        return []


def _guardar_documentos(documentos: list) -> None:
    os.makedirs(DATOS_DIR, exist_ok=True)
    temporal = DOCUMENTOS_JSON + ".tmp"
    with open(temporal, "w", encoding="utf-8") as archivo:
        json.dump(documentos, archivo, ensure_ascii=False, separators=(",", ":"))
    os.replace(temporal, DOCUMENTOS_JSON)


def _es_supervisor() -> bool:
    return bool(session.get("supervisor_correo"))


def _leer_eventos_calendario() -> list:
    try:
        with open(CALENDARIO_JSON, "r", encoding="utf-8") as archivo:
            data = json.load(archivo)
        return data if isinstance(data, list) else []
    except FileNotFoundError:
        return []


def _guardar_eventos_calendario(eventos: list) -> None:
    os.makedirs(DATOS_DIR, exist_ok=True)
    temporal = CALENDARIO_JSON + ".tmp"
    with open(temporal, "w", encoding="utf-8") as archivo:
        json.dump(eventos, archivo, ensure_ascii=False, separators=(",", ":"))
    os.replace(temporal, CALENDARIO_JSON)


def _fecha_hora_calendario(valor: str):
    try:
        fecha = datetime.datetime.fromisoformat(valor)
    except (TypeError, ValueError):
        return None
    if fecha.tzinfo is None:
        return fecha.astimezone()
    return fecha


def _estado_evento_calendario(evento: dict, documentos: list, hoy: datetime.date) -> str:
    creado = _fecha_hora_calendario(evento.get("creado_en"))
    fecha_limite = datetime.date.fromisoformat(evento["fecha_limite"])
    entregas = []
    if creado:
        for documento in documentos:
            if documento.get("area") != evento.get("area"):
                continue
            fecha_documento = _fecha_hora_calendario(documento.get("fecha"))
            if fecha_documento and fecha_documento >= creado:
                entregas.append(fecha_documento.date())
    if entregas:
        return "Entregada" if min(entregas) <= fecha_limite else "Entregada tarde"
    if fecha_limite < hoy:
        return "Vencida"
    if fecha_limite == hoy:
        return "Vence hoy"
    return "Programada"


def _evento_calendario_publico(evento: dict) -> dict:
    return {
        "id": evento["id"],
        "area": evento["area"],
        "fecha_limite": evento["fecha_limite"],
        "observaciones": evento.get("observaciones", ""),
        "estado": evento["estado"],
    }


NS = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
    "xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "mc": "http://schemas.openxmlformats.org/markup-compatibility/2006",
}
EMU_PER_PX = 9525.0
THEME_ORDER = [
    "lt1", "dk1", "lt2", "dk2",
    "accent1", "accent2", "accent3", "accent4", "accent5", "accent6",
    "hlink", "folHlink",
]


def _zip_path(base_file: str, target: str) -> str:
    if target.startswith("/"):
        return target.lstrip("/")
    return posixpath.normpath(posixpath.join(posixpath.dirname(base_file), target))


def _rels(zf: zipfile.ZipFile, part_path: str) -> dict:
    p = posixpath.join(posixpath.dirname(part_path), "_rels", posixpath.basename(part_path) + ".rels")
    if p not in zf.namelist():
        return {}
    root = ET.fromstring(zf.read(p))
    return {
        rel.attrib.get("Id", ""): {
            "type": rel.attrib.get("Type", ""),
            "target": _zip_path(part_path, rel.attrib.get("Target", "")),
            "mode": rel.attrib.get("TargetMode", ""),
        }
        for rel in root.findall("rel:Relationship", NS)
    }


def _load_theme_colors(zf: zipfile.ZipFile) -> list:
    theme_path = "xl/theme/theme1.xml"
    if theme_path not in zf.namelist():
        return []
    root = ET.fromstring(zf.read(theme_path))
    scheme = root.find(".//a:clrScheme", NS)
    if scheme is None:
        return []
    by_name = {}
    for ch in scheme:
        tag = ch.tag.split("}")[-1]
        srgb = ch.find("a:srgbClr", NS)
        sys_c = ch.find("a:sysClr", NS)
        if srgb is not None and srgb.attrib.get("val"):
            by_name[tag] = "#" + srgb.attrib["val"][-6:]
        elif sys_c is not None and sys_c.attrib.get("lastClr"):
            by_name[tag] = "#" + sys_c.attrib["lastClr"][-6:]
    return [by_name.get(name) for name in THEME_ORDER]


def _apply_tint(hex_rgb: str, tint: float) -> str:
    h = hex_rgb.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    if tint > 0:
        r = round(r + (255 - r) * tint)
        g = round(g + (255 - g) * tint)
        b = round(b + (255 - b) * tint)
    elif tint < 0:
        r = round(r * (1.0 + tint))
        g = round(g * (1.0 + tint))
        b = round(b * (1.0 + tint))
    r, g, b = max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b))
    return f"#{r:02X}{g:02X}{b:02X}"


def _resolve_color(color_obj, theme_colors: list):
    if color_obj is None:
        return None
    ctype = getattr(color_obj, "type", None)
    if ctype == "theme":
        t_idx = getattr(color_obj, "theme", None)
        tint = float(getattr(color_obj, "tint", 0.0) or 0.0)
        if t_idx is not None and 0 <= t_idx < len(theme_colors) and theme_colors[t_idx]:
            return _apply_tint(theme_colors[t_idx], tint)
        return None
    if ctype == "indexed":
        idx = getattr(color_obj, "indexed", None)
        if idx is not None and idx not in {64, 65} and 0 <= idx < len(COLOR_INDEX):
            return "#" + str(COLOR_INDEX[idx])[-6:]
        return None
    rgb = getattr(color_obj, "rgb", None)
    if isinstance(rgb, str) and rgb not in {"00000000", ""} and len(rgb) in {6, 8}:
        return "#" + rgb[-6:]
    return None


def _border_css(side, theme_colors: list) -> str:
    if side is None or not side.style:
        return ""
    w = "2px" if side.style in {"medium", "thick"} else "1px"
    line = "dashed" if "dash" in side.style else ("dotted" if "dot" in side.style else ("double" if side.style == "double" else "solid"))
    col = _resolve_color(side.color, theme_colors) or "#94A3B8"
    return f"{w} {line} {col}"


def _save_media_url(raw_bytes: bytes, media_path: str, src_rect=None, xfrm=None) -> tuple:
    ext = posixpath.splitext(media_path)[1].lower() or ".png"
    mime = mimetypes.guess_type(media_path)[0] or "image/png"
    needs_crop = bool(src_rect and any(src_rect.get(k, 0) != 0 for k in ("l", "t", "r", "b")))
    needs_xfrm = bool(xfrm and (xfrm.get("rot", 0) != 0 or xfrm.get("flipH") or xfrm.get("flipV")))

    if Image is not None and (ext in {".emf", ".wmf", ".bmp", ".tif", ".tiff"} or needs_crop or needs_xfrm):
        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                img = img.convert("RGBA")
                if needs_crop:
                    w, h = img.size
                    l = max(0, round(w * (src_rect["l"] / 100000.0)))
                    t = max(0, round(h * (src_rect["t"] / 100000.0)))
                    r = min(w, round(w * (1.0 - src_rect["r"] / 100000.0)))
                    b = min(h, round(h * (1.0 - src_rect["b"] / 100000.0)))
                    if r > l and b > t:
                        img = img.crop((l, t, r, b))
                if xfrm:
                    tr = getattr(Image, "Transpose", Image)
                    if xfrm.get("flipH"):
                        img = img.transpose(tr.FLIP_LEFT_RIGHT)
                    if xfrm.get("flipV"):
                        img = img.transpose(tr.FLIP_TOP_BOTTOM)
                    rot = xfrm.get("rot", 0)
                    if rot:
                        img = img.rotate(-(rot / 60000.0), expand=True)
                out = io.BytesIO()
                img.save(out, format="PNG")
                raw_bytes, ext, mime = out.getvalue(), ".png", "image/png"
        except Exception:
            pass

    upload_dir = os.path.join(app.root_path, "static", "uploads", "excel_imgs")
    os.makedirs(upload_dir, exist_ok=True)
    fname = f"{hashlib.sha1(raw_bytes).hexdigest()[:16]}{ext}"
    fpath = os.path.join(upload_dir, fname)
    if not os.path.exists(fpath):
        with open(fpath, "wb") as f:
            f.write(raw_bytes)
    return f"/static/uploads/excel_imgs/{fname}", mime


def _cum(sizes: list) -> list:
    acc = [0.0]
    for s in sizes:
        acc.append(acc[-1] + s)
    return acc


def _idx_px(cum_pos: list, px: float) -> int:
    for idx in range(1, len(cum_pos)):
        if px <= cum_pos[idx]:
            return idx
    return max(1, len(cum_pos) - 1)


def _extract_pics(el: ET.Element) -> list:
    pics = []
    for ch in el:
        if ch.tag.endswith("Fallback"):
            continue
        if ch.tag.endswith("pic"):
            blip, src_rect, xfrm_info = None, None, {}
            for sub in ch.iter():
                stag = sub.tag.split("}")[-1]
                if stag == "blip" and blip is None:
                    blip = sub.attrib.get(f"{{{NS['r']}}}embed") or sub.attrib.get(f"{{{NS['r']}}}link")
                elif stag == "srcRect" and src_rect is None:
                    src_rect = {
                        "l": int(sub.attrib.get("l", "0")),
                        "t": int(sub.attrib.get("t", "0")),
                        "r": int(sub.attrib.get("r", "0")),
                        "b": int(sub.attrib.get("b", "0")),
                    }
                elif stag == "xfrm" and not xfrm_info:
                    xfrm_info = {
                        "rot": int(sub.attrib.get("rot", "0")),
                        "flipH": sub.attrib.get("flipH") in {"1", "true"},
                        "flipV": sub.attrib.get("flipV") in {"1", "true"},
                    }
            if blip:
                pics.append({"rid": blip, "src_rect": src_rect, "xfrm": xfrm_info})
        else:
            pics.extend(_extract_pics(ch))
    if not pics:
        blip, src_rect = None, None
        for sub in el.iter():
            if sub.tag.endswith("Fallback"):
                break
            stag = sub.tag.split("}")[-1]
            if stag == "blip" and blip is None:
                blip = sub.attrib.get(f"{{{NS['r']}}}embed") or sub.attrib.get(f"{{{NS['r']}}}link")
            elif stag == "srcRect" and src_rect is None:
                src_rect = {
                    "l": int(sub.attrib.get("l", "0")),
                    "t": int(sub.attrib.get("t", "0")),
                    "r": int(sub.attrib.get("r", "0")),
                    "b": int(sub.attrib.get("b", "0")),
                }
        if blip:
            pics.append({"rid": blip, "src_rect": src_rect, "xfrm": {}})
    return pics


def _floating_imgs(zf: zipfile.ZipFile, sheet_path: str, col_cum: list, row_cum: list) -> list:
    imgs = []
    srels = _rels(zf, sheet_path)
    drawings = [v["target"] for v in srels.values() if v["type"].endswith("/drawing") and v["target"] in zf.namelist()]
    for dp in drawings:
        drels = _rels(zf, dp)
        root = ET.fromstring(zf.read(dp))
        anchors = []
        for ch in root:
            if ch.tag.endswith("AlternateContent"):
                choice = ch.find("mc:Choice", NS)
                if choice is not None:
                    anchors.extend(list(choice))
            else:
                anchors.append(ch)
        for anc in anchors:
            tag = anc.tag.split("}")[-1]
            if tag not in {"twoCellAnchor", "oneCellAnchor", "absoluteAnchor"}:
                continue
            pics = _extract_pics(anc)
            if not pics:
                continue

            if tag == "twoCellAnchor":
                fr, to = anc.find("xdr:from", NS), anc.find("xdr:to", NS)
                if fr is None or to is None:
                    continue
                fc, frow = int(fr.findtext("xdr:col", "0", NS)), int(fr.findtext("xdr:row", "0", NS))
                fco, fro = float(fr.findtext("xdr:colOff", "0", NS)) / EMU_PER_PX, float(fr.findtext("xdr:rowOff", "0", NS)) / EMU_PER_PX
                tc, trow = int(to.findtext("xdr:col", "0", NS)), int(to.findtext("xdr:row", "0", NS))
                tco, tro = float(to.findtext("xdr:colOff", "0", NS)) / EMU_PER_PX, float(to.findtext("xdr:rowOff", "0", NS)) / EMU_PER_PX
                x1 = (col_cum[fc] if 0 <= fc < len(col_cum) else col_cum[-1]) + fco
                y1 = (row_cum[frow] if 0 <= frow < len(row_cum) else row_cum[-1]) + fro
                x2 = (col_cum[tc] if 0 <= tc < len(col_cum) else col_cum[-1]) + tco
                y2 = (row_cum[trow] if 0 <= trow < len(row_cum) else row_cum[-1]) + tro
                w_px, h_px = max(20.0, x2 - x1), max(20.0, y2 - y1)
                row_i, col_i = _idx_px(row_cum, (y1 + y2) / 2.0), _idx_px(col_cum, (x1 + x2) / 2.0)
                from_r, from_c = frow + 1, fc + 1
                end_r, end_c = trow + 1, tc + 1
                offset_x_px, offset_y_px = fco, fro
                end_offset_x_px, end_offset_y_px = tco, tro
            elif tag == "oneCellAnchor":
                fr, ext = anc.find("xdr:from", NS), anc.find("xdr:ext", NS)
                if fr is None:
                    continue
                fc, frow = int(fr.findtext("xdr:col", "0", NS)), int(fr.findtext("xdr:row", "0", NS))
                fco, fro = float(fr.findtext("xdr:colOff", "0", NS)) / EMU_PER_PX, float(fr.findtext("xdr:rowOff", "0", NS)) / EMU_PER_PX
                w_px = float(ext.attrib.get("cx", "0")) / EMU_PER_PX if ext is not None else 48.0
                h_px = float(ext.attrib.get("cy", "0")) / EMU_PER_PX if ext is not None else 48.0
                x1 = (col_cum[fc] if 0 <= fc < len(col_cum) else col_cum[-1]) + fco
                y1 = (row_cum[frow] if 0 <= frow < len(row_cum) else row_cum[-1]) + fro
                row_i, col_i = _idx_px(row_cum, y1 + h_px / 2.0), _idx_px(col_cum, x1 + w_px / 2.0)
                from_r, from_c = frow + 1, fc + 1
                offset_x_px, offset_y_px = fco, fro
                end_c = _idx_px(col_cum, x1 + w_px)
                end_r = _idx_px(row_cum, y1 + h_px)
                end_offset_x_px = x1 + w_px - col_cum[end_c - 1]
                end_offset_y_px = y1 + h_px - row_cum[end_r - 1]
            else:
                pos, ext = anc.find("xdr:pos", NS), anc.find("xdr:ext", NS)
                x1 = float(pos.attrib.get("x", "0")) / EMU_PER_PX if pos is not None else 0.0
                y1 = float(pos.attrib.get("y", "0")) / EMU_PER_PX if pos is not None else 0.0
                w_px = float(ext.attrib.get("cx", "0")) / EMU_PER_PX if ext is not None else 48.0
                h_px = float(ext.attrib.get("cy", "0")) / EMU_PER_PX if ext is not None else 48.0
                end_c = _idx_px(col_cum, x1 + w_px)
                end_r = _idx_px(row_cum, y1 + h_px)
                from_r = _idx_px(row_cum, y1 + 1.0)
                from_c = _idx_px(col_cum, x1 + 1.0)
                row_i, col_i = from_r, from_c
                offset_x_px = x1 - col_cum[min(from_c - 1, len(col_cum) - 1)]
                offset_y_px = y1 - row_cum[min(from_r - 1, len(row_cum) - 1)]
                end_offset_x_px = x1 + w_px - col_cum[end_c - 1]
                end_offset_y_px = y1 + h_px - row_cum[end_r - 1]

            for p in pics:
                rid = p["rid"]
                if rid not in drels or drels[rid].get("mode") == "External":
                    continue
                mp = drels[rid]["target"]
                if mp not in zf.namelist():
                    continue
                url, mime = _save_media_url(zf.read(mp), mp, p["src_rect"], p["xfrm"])
                imgs.append({
                    "mode": "floating", "row": row_i, "col": col_i,
                    "from_row": from_r, "from_col": from_c,
                    "to_row": max(from_r, end_r), "to_col": max(from_c, end_c),
                    "width_px": round(w_px, 1), "height_px": round(h_px, 1),
                    "offset_x_px": round(offset_x_px, 1), "offset_y_px": round(offset_y_px, 1),
                    "end_row": end_r, "end_col": end_c,
                    "end_offset_x_px": round(end_offset_x_px, 1),
                    "end_offset_y_px": round(end_offset_y_px, 1),
                    "filename": posixpath.basename(mp), "mime": mime, "data_url": url,
                })
    return imgs


def _rich_imgs(zf: zipfile.ZipFile) -> dict:
    names = set(zf.namelist())
    if not {"xl/metadata.xml", "xl/richData/rdRichValue.xml", "xl/richData/richValueRel.xml"}.issubset(names):
        return {}
    rv_rels = _rels(zf, "xl/richData/richValueRel.xml")
    rel_media = [rv_rels.get(el.attrib.get(f"{{{NS['r']}}}id", ""), {}).get("target", "") for el in ET.fromstring(zf.read("xl/richData/richValueRel.xml"))]
    img_idx = 0
    if "xl/richData/rdRichValueStructure.xml" in names:
        for s_el in ET.fromstring(zf.read("xl/richData/rdRichValueStructure.xml")):
            if s_el.attrib.get("t") == "_localImage":
                for i, k in enumerate(s_el):
                    if k.attrib.get("n") == "_rvRel:LocalImageIdentifier":
                        img_idx = i
                        break
    rv_list = list(ET.fromstring(zf.read("xl/richData/rdRichValue.xml")))
    meta = ET.fromstring(zf.read("xl/metadata.xml"))
    rich_t = None
    mtypes = meta.find("main:metadataTypes", NS)
    if mtypes is not None:
        for i, mt in enumerate(mtypes.findall("main:metadataType", NS), start=1):
            if mt.attrib.get("name") == "XLRICHVALUE":
                rich_t = str(i)
                break
    vm_map = {}
    val_meta = meta.find("main:valueMetadata", NS)
    if val_meta is None:
        return {}
    for vm_i, bk in enumerate(val_meta.findall("main:bk", NS), start=1):
        for rc in bk.findall("main:rc", NS):
            if rich_t and rc.attrib.get("t") != rich_t:
                continue
            rv_i = int(rc.attrib.get("v", "-1"))
            if 0 <= rv_i < len(rv_list):
                vals = [v.text for v in rv_list[rv_i]]
                if img_idx < len(vals) and vals[img_idx] is not None:
                    ri = int(vals[img_idx])
                    if 0 <= ri < len(rel_media) and rel_media[ri] in names:
                        url, mime = _save_media_url(zf.read(rel_media[ri]), rel_media[ri])
                        vm_map[vm_i] = (url, mime, posixpath.basename(rel_media[ri]))
    return vm_map


def _in_cell_imgs(zf: zipfile.ZipFile, sheet_path: str, vm_map: dict) -> list:
    if not vm_map or sheet_path not in zf.namelist():
        return []
    imgs = []
    for c_el in ET.fromstring(zf.read(sheet_path)).findall(".//main:sheetData/main:row/main:c", NS):
        vm, ref = c_el.attrib.get("vm"), c_el.attrib.get("r")
        if vm and ref and int(vm) in vm_map:
            r, c = coordinate_to_tuple(ref)
            url, mime, fname = vm_map[int(vm)]
            imgs.append({
                "mode": "in_cell", "row": r, "col": c,
                "from_row": r, "from_col": c, "to_row": r, "to_col": c,
                "width_px": 56.0, "height_px": 56.0,
                "filename": fname, "mime": mime, "data_url": url,
            })
    return imgs


def _sheet_paths(zf: zipfile.ZipFile) -> dict:
    wb_rels = _rels(zf, "xl/workbook.xml")
    return {
        sh.attrib.get("name", ""): wb_rels[sh.attrib.get(f"{{{NS['r']}}}id", "")]["target"]
        for sh in ET.fromstring(zf.read("xl/workbook.xml")).findall(".//main:sheets/main:sheet", NS)
        if sh.attrib.get(f"{{{NS['r']}}}id", "") in wb_rels
    }


def _fmt_val(v) -> str:
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def _extract_sustancias_resumen(rows_out: list) -> list:
    header_idx = 0
    for idx, row in enumerate(rows_out):
        non_empty = [c for c in row["cells"] if c["value"].strip()]
        if len(non_empty) >= 2:
            header_idx = idx
            break
    sustancias = []
    for row in rows_out[header_idx + 1:]:
        vals = [c["value"].strip() for c in row["cells"] if c["value"].strip()]
        imgs = [im["data_url"] for c in row["cells"] for im in c["images"]]
        if not vals and not imgs:
            continue
        sustancias.append({
            "nombre": vals[0] if len(vals) > 0 else "Registro",
            "ubicacion": vals[1] if len(vals) > 1 else "-",
            "min": vals[2] if len(vals) > 2 else "-",
            "max": vals[3] if len(vals) > 3 else "-",
            "consumo": vals[4] if len(vals) > 4 else "-",
            "clase": vals[5] if len(vals) > 5 else "-",
            "pictograma_imgs": imgs,
            "pictograma": "",
            "palabra": vals[6] if len(vals) > 6 else "-",
        })
    return sustancias


def parse_excel_exact(file_bytes: bytes, filename: str) -> dict:
    wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
    zf = zipfile.ZipFile(io.BytesIO(file_bytes), "r")
    theme_colors = _load_theme_colors(zf)
    paths, vm_map, sheets_out, sustancias_all = _sheet_paths(zf), _rich_imgs(zf), [], []
    try:
        with zf:
            for name in wb.sheetnames:
                ws = wb[name]
                if not hasattr(ws, "merged_cells") or ws.sheet_state == "hidden":
                    continue
                raw_max_r, raw_max_c = ws.max_row or 0, ws.max_column or 0
                def_w = getattr(ws.sheet_format, "defaultColWidth", None) or 10.5
                def_h = getattr(ws.sheet_format, "defaultRowHeight", None) or 18.0

                default_col_px = round(def_w * 7.5 + 5.0, 1)
                default_row_px = round(def_h * (96.0 / 72.0), 1)
                col_w, hidden_cols = [], set()
                for c in range(1, raw_max_c + 1):
                    dim = ws.column_dimensions.get(get_column_letter(c))
                    if dim and dim.hidden:
                        hidden_cols.add(c)
                        col_w.append(0.0)
                    else:
                        w = dim.width if (dim and dim.width) else def_w
                        col_w.append(round(w * 7.5 + 5.0, 1))

                row_h, hidden_rows = [], set()
                for r in range(1, raw_max_r + 1):
                    dim = ws.row_dimensions.get(r)
                    if dim and dim.hidden:
                        hidden_rows.add(r)
                        row_h.append(0.0)
                    else:
                        h = dim.height if (dim and dim.height) else def_h
                        row_h.append(round(h * (96.0 / 72.0), 1))

                col_cum, row_cum = _cum(col_w), _cum(row_h)

                sp = paths.get(name, "")
                imgs = (_floating_imgs(zf, sp, col_cum, row_cum) + _in_cell_imgs(zf, sp, vm_map)) if sp else []
                if imgs:
                    required_cols = max(
                        [raw_max_c] + [
                            max(im.get("from_col", 0), im.get("end_col", 0), im.get("to_col", 0))
                            for im in imgs
                        ]
                    )
                    required_rows = max(
                        [raw_max_r] + [
                            max(im.get("from_row", 0), im.get("end_row", 0), im.get("to_row", 0))
                            for im in imgs
                        ]
                    )
                    while len(col_w) < required_cols:
                        col_w.append(default_col_px)
                    while len(row_h) < required_rows:
                        row_h.append(default_row_px)

                    col_cum, row_cum = _cum(col_w), _cum(row_h)
                    for im in imgs:
                        if im.get("mode") != "floating":
                            continue
                        start_col_idx = max(0, min(im["from_col"] - 1, len(col_cum) - 1))
                        start_row_idx = max(0, min(im["from_row"] - 1, len(row_cum) - 1))
                        end_x = col_cum[start_col_idx] + im["offset_x_px"] + im["width_px"]
                        end_y = row_cum[start_row_idx] + im["offset_y_px"] + im["height_px"]
                        while col_cum[-1] < end_x and len(col_w) < 16384:
                            col_w.append(default_col_px)
                            col_cum = _cum(col_w)
                        while row_cum[-1] < end_y and len(row_h) < 1048576:
                            row_h.append(default_row_px)
                            row_cum = _cum(row_h)
                    imgs = (_floating_imgs(zf, sp, col_cum, row_cum) + _in_cell_imgs(zf, sp, vm_map)) if sp else []

                for image_idx, image in enumerate(imgs):
                    image["image_id"] = f"{name}:{image_idx}"

                last_r, last_c = 0, 0
                for r in range(1, raw_max_r + 1):
                    if r in hidden_rows:
                        continue
                    for c in range(1, raw_max_c + 1):
                        if c in hidden_cols:
                            continue
                        v = ws.cell(row=r, column=c).value
                        if v is not None and str(v).strip() != "":
                            last_r, last_c = max(last_r, r), max(last_c, c)
                for im in imgs:
                    last_r = max(last_r, im["to_row"], im.get("end_row", 0))
                    last_c = max(last_c, im["to_col"], im.get("end_col", 0))
                for mr in ws.merged_cells.ranges:
                    if ws.cell(row=mr.min_row, column=mr.min_col).value is not None:
                        last_r, last_c = max(last_r, mr.max_row), max(last_c, mr.max_col)

                max_row, max_col = last_r, last_c
                if max_row == 0 or max_col == 0:
                    continue

                visible_cols = [c for c in range(1, max_col + 1) if c not in hidden_cols]
                merges, covered = {}, set()
                for mr in ws.merged_cells.ranges:
                    if mr.min_row > max_row or mr.min_col > max_col:
                        continue
                    end_r, end_c = min(mr.max_row, max_row), min(mr.max_col, max_col)
                    merge_rows = sum(1 for row in range(mr.min_row, end_r + 1) if row not in hidden_rows)
                    merge_cols = sum(1 for col in range(mr.min_col, end_c + 1) if col not in hidden_cols)
                    merges[(mr.min_row, mr.min_col)] = (merge_rows, merge_cols)
                    for r in range(mr.min_row, end_r + 1):
                        for c in range(mr.min_col, end_c + 1):
                            if (r, c) != (mr.min_row, mr.min_col):
                                covered.add((r, c))

                by_cell, overlay_imgs = {}, []
                for im in imgs:
                    overlay_imgs.append(im)
                    by_cell.setdefault((im["row"], im["col"]), []).append(im)

                rows_out = []
                for r in range(1, max_row + 1):
                    if r in hidden_rows:
                        continue
                    cells_out = []
                    for c in range(1, max_col + 1):
                        if c in hidden_cols or (r, c) in covered:
                            continue
                        cell = ws.cell(row=r, column=c)
                        font_name = cell.font.name if cell.font else None
                        rs, cs = merges.get((r, c), (1, 1))
                        c_imgs = []
                        for mr in range(r, r + rs):
                            for mc in range(c, c + cs):
                                c_imgs.extend(by_cell.get((mr, mc), []))

                        bg = None
                        if cell.fill and cell.fill.fill_type == "solid":
                            bg = _resolve_color(cell.fill.start_color, theme_colors)
                            if bg == "#000000" and getattr(cell.fill.start_color, "rgb", "") == "00000000":
                                bg = None

                        fg = (_resolve_color(cell.font.color, theme_colors) or "#000000") if cell.font else "#000000"
                        fsize = round(float(cell.font.size) * 1.2, 1) if (cell.font and cell.font.size) else 12.0
                        bold = bool(cell.font and cell.font.bold)
                        align = (cell.alignment.horizontal if cell.alignment else None) or "left"
                        valign = (cell.alignment.vertical if cell.alignment else None) or "middle"
                        if valign == "center":
                            valign = "middle"

                        bt = _border_css(cell.border.top if cell.border else None, theme_colors)
                        bb = _border_css(cell.border.bottom if cell.border else None, theme_colors)
                        bl = _border_css(cell.border.left if cell.border else None, theme_colors)
                        br = _border_css(cell.border.right if cell.border else None, theme_colors)

                        cells_out.append({
                            "row": r, "col": c, "rowspan": rs, "colspan": cs,
                            "value": _fmt_val(cell.value),
                            "font_name": font_name,
                            "bg": bg, "color": fg, "bold": bold, "size": fsize,
                            "align": align, "valign": valign,
                            "wrap": bool(cell.alignment and cell.alignment.wrap_text),
                            "bt": bt, "bb": bb, "bl": bl, "br": br,
                            "images": c_imgs,
                        })
                    rows_out.append({
                        "row_num": r,
                        "height_px": row_h[r - 1] if r - 1 < len(row_h) else 24.0,
                        "cells": cells_out,
                    })

                visible_col_w = [col_w[c - 1] for c in visible_cols]
                sustancias_all.extend(_extract_sustancias_resumen(rows_out))
                sheets_out.append({
                    "name": name,
                    "max_row": max_row,
                    "max_col": max_col,
                    "visible_cols": visible_cols,
                    "col_widths": visible_col_w,
                    "rows": rows_out,
                    "overlay_images": overlay_imgs,
                    "total_images": len(imgs),
                })
    finally:
        wb.close()

    return {
        "filename": filename,
        "sheets": sheets_out,
        "sustancias": sustancias_all,
    }


@app.route("/")
def index():
    return render_template("Index.html")


@app.route("/api/supervisor/estado", methods=["GET"])
def supervisor_estado():
    correo = session.get("supervisor_correo", "")
    return jsonify({"autenticado": bool(correo), "correo": correo})


@app.route("/api/supervisor/login", methods=["POST"])
def supervisor_login():
    data = request.get_json(silent=True) or {}
    correo = (data.get("correo") or "").strip().lower()
    password = data.get("password") or ""
    if not SUPERVISOR_PASSWORD:
        return jsonify({"ok": False, "error": "El acceso de supervisión aún no está configurado en el servidor."}), 503
    if correo == SUPERVISOR_CORREO and hmac.compare_digest(password, SUPERVISOR_PASSWORD):
        session.clear()
        session["supervisor_correo"] = correo
        return jsonify({"ok": True, "correo": correo})
    return jsonify({"ok": False, "error": "Correo o contraseña incorrectos."}), 401


@app.route("/api/supervisor/logout", methods=["POST"])
def supervisor_logout():
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/calendario", methods=["GET", "POST"])
def calendario():
    if request.method == "GET":
        with CALENDARIO_LOCK:
            eventos = _leer_eventos_calendario()
        with DOCUMENTOS_LOCK:
            documentos = _leer_documentos()
        hoy = datetime.datetime.now().astimezone().date()
        for evento in eventos:
            evento["estado"] = _estado_evento_calendario(evento, documentos, hoy)
        return jsonify({"eventos": [_evento_calendario_publico(evento) for evento in eventos]})

    if not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para asignar fechas límite."}), 401
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Los datos de la fecha límite no son válidos."}), 400
    area = str(data.get("area") or "").strip().upper()
    fecha_limite = str(data.get("fecha_limite") or "").strip()
    observaciones = str(data.get("observaciones") or "").strip()
    evento_id = str(data.get("id") or "").strip()
    try:
        fecha_validada = datetime.date.fromisoformat(fecha_limite)
    except ValueError:
        return jsonify({"error": "Selecciona una fecha límite válida."}), 400
    if fecha_validada.isoformat() != fecha_limite:
        return jsonify({"error": "La fecha límite debe tener el formato AAAA-MM-DD."}), 400
    if area not in AREAS_VALIDAS:
        return jsonify({"error": "Selecciona un área válida."}), 400
    if len(observaciones) > 500:
        return jsonify({"error": "La indicación no puede superar 500 caracteres."}), 400

    ahora = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    with CALENDARIO_LOCK:
        eventos = _leer_eventos_calendario()
        evento = next((item for item in eventos if evento_id and item.get("id") == evento_id), None)
        if evento_id and not evento:
            return jsonify({"error": "No se encontró la fecha límite que quieres editar."}), 404
        if evento_id and any(
            item.get("id") != evento_id
            and item.get("area") == area
            and item.get("fecha_limite", "")[:4] == fecha_limite[:4]
            for item in eventos
        ):
            return jsonify({"error": "Ya existe una fecha límite para esa área y año."}), 409
        if not evento:
            evento = next((
                item for item in eventos
                if item.get("area") == area and item.get("fecha_limite", "")[:4] == fecha_limite[:4]
            ), None)
        if evento:
            if (
                evento.get("area") != area
                or evento.get("fecha_limite", "")[:4] != fecha_limite[:4]
            ):
                evento["creado_en"] = ahora
            evento.update({
                "area": area,
                "fecha_limite": fecha_limite,
                "observaciones": observaciones,
                "actualizado_en": ahora,
                "actualizado_por": session["supervisor_correo"],
            })
        else:
            evento = {
                "id": uuid.uuid4().hex,
                "area": area,
                "fecha_limite": fecha_limite,
                "observaciones": observaciones,
                "creado_en": ahora,
                "creado_por": session["supervisor_correo"],
            }
            eventos.append(evento)
        _guardar_eventos_calendario(eventos)
    with DOCUMENTOS_LOCK:
        documentos = _leer_documentos()
    evento["estado"] = _estado_evento_calendario(evento, documentos, datetime.datetime.now().astimezone().date())
    return jsonify({"evento": _evento_calendario_publico(evento)})


@app.route("/api/calendario/<evento_id>", methods=["DELETE"])
def eliminar_evento_calendario(evento_id):
    if not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para eliminar fechas límite."}), 401
    with CALENDARIO_LOCK:
        eventos = _leer_eventos_calendario()
        if not any(evento.get("id") == evento_id for evento in eventos):
            return jsonify({"error": "No se encontró la fecha límite."}), 404
        _guardar_eventos_calendario([evento for evento in eventos if evento.get("id") != evento_id])
    return jsonify({"ok": True})


def _documento_publico(documento: dict) -> dict:
    resultado = dict(documento)
    resultado.pop("storage_path", None)
    if (
        not resultado.get("revisado_por_nombre")
        and str(resultado.get("revisado_por") or "").strip().lower() == SUPERVISOR_CORREO
    ):
        resultado["revisado_por_nombre"] = SUPERVISOR_NOMBRE
    if (
        resultado.get("observaciones")
        and not resultado.get("observado_por_nombre")
        and str(resultado.get("observado_por") or resultado.get("revisado_por") or "").strip().lower() == SUPERVISOR_CORREO
    ):
        resultado["observado_por_nombre"] = SUPERVISOR_NOMBRE
    resultado["url_archivo"] = f"/api/documentos/{documento['id']}/archivo"
    return resultado


@app.route("/api/documentos", methods=["GET"])
def listar_documentos():
    area_solicitada = (request.args.get("area") or "").strip().upper()
    if area_solicitada and area_solicitada not in AREAS_VALIDAS:
        return jsonify({"error": "Selecciona un área válida."}), 400
    with DOCUMENTOS_LOCK:
        documentos = [
            _documento_publico(doc)
            for doc in _leer_documentos()
            if not doc.get("reemplazado_por")
        ]
    if _es_supervisor():
        recibidos = [doc for doc in documentos if not doc.get("guardado")]
        guardados = [doc for doc in documentos if doc.get("guardado")]
    elif area_solicitada:
        recibidos = [
            doc for doc in documentos
            if not doc.get("guardado")
            and not doc.get("oculto_en_area")
            and str(doc.get("area") or "").strip().upper() == area_solicitada
        ]
        guardados = [
            doc for doc in documentos
            if doc.get("guardado")
            and not doc.get("oculto_en_area")
            and str(doc.get("area") or "").strip().upper() == area_solicitada
        ]
    else:
        recibidos = [
            doc for doc in documentos
            if not doc.get("guardado") and not doc.get("oculto_en_area")
        ]
        guardados = []
    return jsonify({"recibidos": recibidos, "guardados": guardados})


@app.route("/api/tablero", methods=["GET"])
def resumen_tablero():
    with DOCUMENTOS_LOCK:
        documentos = [doc for doc in _leer_documentos() if not doc.get("reemplazado_por")]
    return jsonify({
        "pendientes": sum(1 for doc in documentos if doc.get("estatus") == "Pendiente"),
        "aprobados": sum(1 for doc in documentos if doc.get("estatus") == "Aprobado"),
        "observaciones": sum(1 for doc in documentos if doc.get("estatus") == "Con observaciones"),
        "total": len(documentos),
    })


@app.route("/api/supervisor/analitica", methods=["GET"])
def supervisor_analitica():
    if not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para consultar la analítica."}), 401
    estados = ["Pendiente", "En revisión", "Aprobado", "Con observaciones", "Corregido"]
    with DOCUMENTOS_LOCK:
        documentos = [
            doc for doc in _leer_documentos()
            if not doc.get("reemplazado_por")
        ]
    conteos = {estado: 0 for estado in estados}
    conteos["Sin estado"] = 0
    for documento in documentos:
        estado = documento.get("estatus")
        categoria = estado if isinstance(estado, str) and estado in conteos else "Sin estado"
        conteos[categoria] += 1
    return jsonify({
        "total": len(documentos),
        "estados": conteos,
        "actualizado": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    })


@app.route("/api/documentos", methods=["POST"])
def recibir_documento():
    archivo = request.files.get("archivo")
    area = (request.form.get("area") or "").strip().upper()
    subarea = (request.form.get("subarea") or "").strip().upper()
    if area not in AREAS_VALIDAS:
        return jsonify({"error": "Selecciona un área válida."}), 400
    if area == "ENVASADO" and subarea not in SUBAREAS_ENVASADO:
        return jsonify({"error": "Selecciona un apartado válido de Envasado."}), 400
    if area != "ENVASADO":
        subarea = ""
    if not archivo or not archivo.filename:
        return jsonify({"error": "Selecciona un archivo."}), 400

    original = secure_filename(archivo.filename)
    extension = os.path.splitext(original)[1].lower()
    if extension not in {".xlsx", ".xls", ".pdf"}:
        return jsonify({"error": "Solo se permiten archivos Excel (.xlsx) o PDF."}), 400

    contenido = archivo.read()
    if not contenido:
        return jsonify({"error": "El archivo está vacío."}), 400
    if extension == ".pdf":
        if not contenido.startswith(b"%PDF-"):
            return jsonify({"error": "El archivo no parece ser un PDF válido."}), 400
        datos_excel = None
        tipo = "PDF"
    else:
        if extension == ".xls":
            return jsonify({"error": "El formato .xls antiguo no admite conservar imágenes. Guarda el archivo como .xlsx y vuelve a cargarlo."}), 400
        if not HAS_OPENPYXL:
            return jsonify({"error": "Falta instalar openpyxl para leer Excel."}), 500
        try:
            datos_excel = parse_excel_exact(contenido, original)
        except Exception as error:
            return jsonify({"error": f"No se pudo leer el Excel: {error}"}), 400
        tipo = "Excel"

    documento_id = uuid.uuid4().hex
    nombre_guardado = f"{documento_id}{extension}"
    carpeta_area = secure_filename(area.lower()) or "area"
    carpeta = os.path.join(RECIBIDOS_DIR, carpeta_area)
    os.makedirs(carpeta, exist_ok=True)
    ruta = os.path.join(carpeta, nombre_guardado)
    with open(ruta, "wb") as destino:
        destino.write(contenido)

    fecha = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    documento = {
        "id": documento_id,
        "area": area,
        "subarea": subarea,
        "archivo": original,
        "tipo": tipo,
        "fecha": fecha,
        "estatus": "Pendiente",
        "observaciones": "",
        "guardado": False,
        "storage_path": ruta,
    }
    if datos_excel:
        documento["excel"] = datos_excel
    with DOCUMENTOS_LOCK:
        documentos = _leer_documentos()
        nombre_normalizado = original.casefold()
        anterior = next((
            doc for doc in documentos
            if doc.get("estatus") == "Con observaciones"
            and not doc.get("guardado")
            and not doc.get("reemplazado_por")
            and not doc.get("oculto_en_area")
            and str(doc.get("area") or "").casefold() == area.casefold()
            and str(doc.get("subarea") or "").casefold() == subarea.casefold()
            and str(doc.get("archivo") or "").casefold() == nombre_normalizado
        ), None)
        if anterior:
            documento["estatus"] = "Corregido"
            documento["corrige_id"] = anterior["id"]
            anterior["reemplazado_por"] = documento_id
            anterior["fecha_reemplazo"] = fecha
        documentos.insert(0, documento)
        try:
            _guardar_documentos(documentos)
        except OSError:
            os.remove(ruta)
            raise
    return jsonify({"documento": _documento_publico(documento)}), 201


@app.route("/api/documentos/<documento_id>/archivo", methods=["GET"])
def descargar_archivo_documento(documento_id):
    with DOCUMENTOS_LOCK:
        documento = next((doc for doc in _leer_documentos() if doc.get("id") == documento_id), None)
    if not documento:
        return jsonify({"error": "No se encontró el archivo."}), 404
    if documento.get("guardado") and not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para acceder al archivo guardado."}), 401
    ruta = documento.get("storage_path", "")
    if not os.path.isfile(ruta):
        return jsonify({"error": "El archivo original ya no está disponible en el servidor."}), 404
    inline = request.args.get("inline") == "1" and documento.get("tipo") == "PDF"
    return send_file(
        ruta,
        as_attachment=not inline,
        download_name=documento.get("archivo", "documento"),
        mimetype="application/pdf" if documento.get("tipo") == "PDF" else None,
    )


@app.route("/api/documentos/<documento_id>/revision", methods=["POST"])
def revisar_documento(documento_id):
    if not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para revisar inventarios."}), 401
    data = request.get_json(silent=True) or {}
    estatus = data.get("estatus")
    observaciones = str(data.get("observaciones") or "").strip()
    if estatus not in {"En revisión", "Aprobado", "Con observaciones"}:
        return jsonify({"error": "Estatus de revisión no válido."}), 400
    if estatus == "Con observaciones" and not observaciones:
        return jsonify({"error": "Escribe la observación que verá el área."}), 400
    with DOCUMENTOS_LOCK:
        documentos = _leer_documentos()
        documento = next((doc for doc in documentos if doc.get("id") == documento_id), None)
        if not documento:
            return jsonify({"error": "No se encontró el inventario."}), 404
        if estatus == "En revisión" and documento.get("estatus") not in {"Pendiente", "Corregido", "En revisión"}:
            return jsonify({"error": "Solo se puede iniciar la revisión de inventarios pendientes o corregidos."}), 409
        documento["estatus"] = estatus
        documento["revisado_por"] = session["supervisor_correo"]
        documento["revisado_por_nombre"] = SUPERVISOR_NOMBRE
        fecha_revision = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
        documento["fecha_revision"] = fecha_revision
        if estatus == "En revisión":
            documento["fecha_inicio_revision"] = fecha_revision
        elif estatus == "Con observaciones":
            documento["observaciones"] = observaciones
            documento["observado_por"] = session["supervisor_correo"]
            documento["observado_por_nombre"] = SUPERVISOR_NOMBRE
            documento["fecha_observacion"] = fecha_revision
        _guardar_documentos(documentos)
    return jsonify({"documento": _documento_publico(documento)})


@app.route("/api/documentos/<documento_id>/guardar", methods=["POST"])
def guardar_documento_supervisor(documento_id):
    if not _es_supervisor():
        return jsonify({"error": "Inicia sesión como supervisor para guardar inventarios."}), 401
    with DOCUMENTOS_LOCK:
        documentos = _leer_documentos()
        documento = next((doc for doc in documentos if doc.get("id") == documento_id), None)
        if not documento:
            return jsonify({"error": "No se encontró el inventario."}), 404
        ruta_anterior = documento.get("storage_path", "")
        if not os.path.isfile(ruta_anterior):
            return jsonify({"error": "El archivo original ya no está disponible en el servidor."}), 404
        ruta_nueva = ruta_anterior
        if not documento.get("guardado"):
            area_dir = secure_filename(documento.get("area", "").lower()) or "area"
            carpeta_guardados = os.path.join(DATOS_DIR, "guardados_supervisor", area_dir)
            os.makedirs(carpeta_guardados, exist_ok=True)
            ruta_nueva = os.path.join(carpeta_guardados, os.path.basename(ruta_anterior))
            os.replace(ruta_anterior, ruta_nueva)
            documento["storage_path"] = ruta_nueva
        documento["guardado"] = True
        documento["fecha_guardado"] = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
        try:
            _guardar_documentos(documentos)
        except OSError:
            if ruta_nueva != ruta_anterior and os.path.isfile(ruta_nueva):
                os.replace(ruta_nueva, ruta_anterior)
            raise
    return jsonify({"documento": _documento_publico(documento)})


@app.route("/api/documentos/<documento_id>", methods=["DELETE"])
def eliminar_documento(documento_id):
    with DOCUMENTOS_LOCK:
        documentos = _leer_documentos()
        documento = next((doc for doc in documentos if doc.get("id") == documento_id), None)
        if not documento:
            return jsonify({"error": "No se encontró el inventario."}), 404
        area_solicitante = (request.args.get("area") or "").strip().upper()
        if not area_solicitante:
            if not _es_supervisor():
                return jsonify({"error": "Solo Supervisión Ambiental puede eliminar definitivamente un archivo."}), 403
            _guardar_documentos([doc for doc in documentos if doc.get("id") != documento_id])
            ruta = documento.get("storage_path", "")
            if os.path.isfile(ruta):
                os.remove(ruta)
            return jsonify({"ok": True})
        if area_solicitante != str(documento.get("area") or "").strip().upper():
            return jsonify({"error": "El área solo puede quitar sus propios archivos de su vista."}), 403
        documento["oculto_en_area"] = True
        documento["fecha_oculto_area"] = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
        _guardar_documentos(documentos)
    return jsonify({"ok": True, "oculto_en_area": True})


@app.errorhandler(413)
def archivo_demasiado_grande(_error):
    return jsonify({"error": "El archivo supera el límite de 40 MB."}), 413


@app.route("/api/leer-excel", methods=["POST"])
def leer_excel():
    if not HAS_OPENPYXL:
        return jsonify({"error": "Falta instalar openpyxl: pip install openpyxl pillow"}), 500
    if "archivo" not in request.files:
        return jsonify({"error": "No se envió ningún archivo"}), 400
    archivo = request.files["archivo"]
    if not archivo.filename:
        return jsonify({"error": "Nombre de archivo vacío"}), 400
    if archivo.filename.lower().endswith(".xls"):
        return jsonify({"error": "El formato antiguo .xls no admite imágenes OOXML; guárdalo como .xlsx en Excel y súbelo de nuevo."}), 400
    try:
        return jsonify(parse_excel_exact(archivo.read(), archivo.filename))
    except Exception as e:
        return jsonify({"error": f"Error leyendo el Excel: {str(e)}"}), 500


if __name__ == "__main__":
    if not HAS_OPENPYXL:
        print("[AVISO] Falta instalar openpyxl. Ejecuta: pip install openpyxl pillow")
    if Image is None:
        print("[AVISO] Falta instalar pillow (necesario para recortar pictogramas). Ejecuta: pip install pillow")
    if not SUPERVISOR_PASSWORD:
        print("[AVISO] Define SUPERVISOR_PASSWORD en el entorno para habilitar el acceso de supervisión.")
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5000"))
    print(f"Iniciando servidor en: http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=False)