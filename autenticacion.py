
import sqlite3
from pathlib import Path
from werkzeug.security import generate_password_hash, check_password_hash

# Base de datos de la plataforma
RUTA_DB = Path(__file__).resolve().parent / "inventarios_plataforma.db"

# Correo autorizado para Supervisión Ambiental
CORREO_SUPERVISOR = "omar.cid@ab-inbev.com"


def conectar():
    conexion = sqlite3.connect(RUTA_DB)
    conexion.row_factory = sqlite3.Row
    conexion.execute("PRAGMA foreign_keys = ON")
    return conexion


def registrar_usuario(nombre, correo, password, rol="area", area_id=None):
    correo = correo.strip().lower()

    if not nombre or not correo or not password:
        return False, "Completa todos los campos."

    if rol not in ("area", "supervisor"):
        return False, "Rol no válido."

    if rol == "supervisor":
        if correo != CORREO_SUPERVISOR:
            return False, "Correo no autorizado para Supervisión Ambiental."
        area_id = None

    elif area_id is None:
        return False, "Debes seleccionar un área."

    password_hash = generate_password_hash(password)

    conexion = conectar()

    try:
        conexion.execute("""
            INSERT INTO usuarios
            (nombre, correo, password_hash, rol, area_id)
            VALUES (?, ?, ?, ?, ?)
        """, (nombre, correo, password_hash, rol, area_id))

        conexion.commit()
        return True, "Usuario registrado correctamente."

    except sqlite3.IntegrityError:
        return False, "El correo ya está registrado o el área no existe."

    finally:
        conexion.close()


def iniciar_sesion(correo, password):
    correo = correo.strip().lower()

    conexion = conectar()

    try:
        usuario = conexion.execute("""
            SELECT usuarios.id, usuarios.nombre,
                   usuarios.correo, usuarios.password_hash,
                   usuarios.rol, usuarios.area_id,
                   areas.nombre AS nombre_area
            FROM usuarios
            LEFT JOIN areas ON usuarios.area_id = areas.id
            WHERE usuarios.correo = ?
        """, (correo,)).fetchone()

        if not usuario:
            return None

        if not check_password_hash(usuario["password_hash"], password):
            return None

        if usuario["rol"] == "supervisor":
            if usuario["correo"] != CORREO_SUPERVISOR:
                return None

        return {
            "id": usuario["id"],
            "nombre": usuario["nombre"],
            "correo": usuario["correo"],
            "rol": usuario["rol"],
            "area_id": usuario["area_id"],
            "area": usuario["nombre_area"]
        }

    finally:
        conexion.close()


def obtener_usuario(usuario_id):
    conexion = conectar()

    try:
        usuario = conexion.execute("""
            SELECT id, nombre, correo, rol, area_id
            FROM usuarios
            WHERE id = ?
        """, (usuario_id,)).fetchone()

        if not usuario:
            return None

        if usuario["rol"] == "supervisor":
            if usuario["correo"] != CORREO_SUPERVISOR:
                return None

        return dict(usuario)

    finally:
        conexion.close()
