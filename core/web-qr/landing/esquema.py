import json
import re
from pathlib import Path

CORE = Path(__file__).resolve().parents[2]
MATRIX = json.loads((CORE / "plan_matrix.json").read_text(encoding="utf-8"))
ADDONS = tuple(MATRIX["addons"])
COLOR = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
FUENTE = re.compile(r"^[A-Za-z0-9 -]{1,60}$")
RADIO = re.compile(r"^([0-9]|[1-3][0-9]|40)px$")
FECHA = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")
MES = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
HORA = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
ID_CAMPO = re.compile(r"^[a-z][a-z0-9_]{0,30}$")
ID_DRIVE = re.compile(r"^[A-Za-z0-9_-]{10,80}$")
RUTA_RELATIVA = re.compile(r"^(?!/)(?!.*://)(?!.*\.\.)[A-Za-z0-9_./-]{1,120}$")
TAG = re.compile(r"^[a-z0-9-]{1,30}$")
TIPOS_CAMPO = ("texto", "email", "telefono", "fecha", "hora", "numero", "select", "textarea", "checkbox", "valoracion")
ANIMACION = ("completa", "reducida", "ninguna")
PROVEEDORES = ("shotstack", "remotion", "ffmpeg")
ESTILOS = ("limpio", "energico", "elegante")
SECCIONES = ("reservas", "resenas", "firma")
REQUISITOS_FORM = {"reservas": (("nombre",), ("fecha",), ("email", "telefono")), "resenas": (("nombre",), ("valoracion",)), "contacto": (("nombre",), ("email",))}


def normalizar_plan(valor):
    if valor in (None, ""):
        return MATRIX["plan_por_defecto"], None
    texto = re.sub(r"\s+", " ", str(valor).strip().lower())
    plan = MATRIX["alias"].get(texto, texto)
    if plan not in MATRIX["planes"]:
        return None, f"plan ({'|'.join(MATRIX['planes'])})"
    return plan, None


def resolver_addons(plan, extra):
    salida = dict(MATRIX["planes"][plan]["addons"])
    salida.update({k: v for k, v in (extra or {}).items() if k in ADDONS and isinstance(v, bool)})
    return salida


def _objeto(cliente, clave, errores):
    valor = cliente.get(clave)
    if valor is None:
        return {}
    if not isinstance(valor, dict):
        errores.append(clave)
        return {}
    return valor


def _theme(theme, errores):
    for k in ("bg", "surface", "ink", "accent"):
        if k in theme and not COLOR.match(str(theme[k])):
            errores.append(f"theme.{k}")
    if "radius" in theme and not RADIO.match(str(theme["radius"])):
        errores.append("theme.radius")
    for k in ("font_display", "font_body"):
        if k in theme and not FUENTE.match(str(theme[k])):
            errores.append(f"theme.{k}")
    if "animacion" in theme and theme["animacion"] not in ANIMACION:
        errores.append("theme.animacion")
    for k in theme:
        if k not in ("bg", "surface", "ink", "accent", "radius", "font_display", "font_body", "animacion"):
            errores.append(f"theme.{k} desconocido")


def _campo(tipo_form, i, campo, errores):
    ruta = f"forms.{tipo_form}[{i}]"
    if not isinstance(campo, dict):
        errores.append(ruta)
        return None
    if not ID_CAMPO.match(str(campo.get("id", ""))):
        errores.append(f"{ruta}.id")
    if campo.get("tipo") not in TIPOS_CAMPO:
        errores.append(f"{ruta}.tipo")
    etiqueta = str(campo.get("etiqueta", "")).strip()
    if not 1 <= len(etiqueta) <= 60:
        errores.append(f"{ruta}.etiqueta")
    if len(str(campo.get("placeholder", ""))) > 80:
        errores.append(f"{ruta}.placeholder")
    if "obligatorio" in campo and not isinstance(campo["obligatorio"], bool):
        errores.append(f"{ruta}.obligatorio")
    opciones = campo.get("opciones", [])
    if not isinstance(opciones, list) or len(opciones) > 30 or any(not isinstance(o, str) or not 1 <= len(o) <= 60 for o in opciones):
        errores.append(f"{ruta}.opciones")
    elif campo.get("tipo") == "select" and not opciones:
        errores.append(f"{ruta}.opciones vacías")
    validacion = campo.get("validacion", {})
    if not isinstance(validacion, dict):
        errores.append(f"{ruta}.validacion")
    else:
        for k in ("min", "max"):
            if k in validacion and not isinstance(validacion[k], (int, float)):
                errores.append(f"{ruta}.validacion.{k}")
        if "maxlength" in validacion and not (isinstance(validacion["maxlength"], int) and 1 <= validacion["maxlength"] <= 2000):
            errores.append(f"{ruta}.validacion.maxlength")
        if "patron" in validacion:
            try:
                if len(str(validacion["patron"])) > 100:
                    raise re.error("largo")
                re.compile(str(validacion["patron"]))
            except re.error:
                errores.append(f"{ruta}.validacion.patron")
    if "duracion_min" in campo and not (tipo_form == "reservas" and isinstance(campo["duracion_min"], int) and 5 <= campo["duracion_min"] <= 480):
        errores.append(f"{ruta}.duracion_min")
    return campo.get("id")


def _forms(forms, errores):
    for tipo_form, campos in forms.items():
        if tipo_form not in REQUISITOS_FORM or not isinstance(campos, list) or not 1 <= len(campos) <= 20:
            errores.append(f"forms.{tipo_form}")
            continue
        ids = [_campo(tipo_form, i, c, errores) for i, c in enumerate(campos)]
        if len(set(ids)) != len(ids):
            errores.append(f"forms.{tipo_form} ids repetidos")
        for grupo in REQUISITOS_FORM[tipo_form]:
            if not any(g in ids for g in grupo):
                errores.append(f"forms.{tipo_form} requiere {'/'.join(grupo)}")


def _fechas(valor, nombre, errores):
    if not isinstance(valor, list) or len(valor) > 366 or any(not FECHA.match(str(f)) for f in valor):
        errores.append(nombre)


def validar_calendario(cal, errores, prefijo="calendar"):
    if "mes_activo" in cal and not MES.match(str(cal["mes_activo"])):
        errores.append(f"{prefijo}.mes_activo")
    dias = cal.get("dias_laborables", [1, 2, 3, 4, 5])
    if not isinstance(dias, list) or any(d not in range(1, 8) for d in dias):
        errores.append(f"{prefijo}.dias_laborables")
    franjas = cal.get("franjas", {})
    if not isinstance(franjas, dict):
        errores.append(f"{prefijo}.franjas")
    else:
        for dia, lista in franjas.items():
            ok = dia in [str(n) for n in range(1, 8)] and isinstance(lista, list) and len(lista) <= 6
            ok = ok and all(isinstance(f, list) and len(f) == 2 and all(HORA.match(str(h)) for h in f) and f[0] < f[1] for f in lista)
            if not ok:
                errores.append(f"{prefijo}.franjas.{dia}")
    if cal.get("pais", "ES") != "ES":
        errores.append(f"{prefijo}.pais")
    for k in ("region", "municipio"):
        if len(str(cal.get(k, ""))) > 60:
            errores.append(f"{prefijo}.{k}")
    if cal.get("region") and not re.match(r"^ES-[A-Z]{2}$", str(cal["region"])):
        errores.append(f"{prefijo}.region")
    for k in ("festivos_propios", "bloqueados"):
        if k in cal:
            _fechas(cal[k], f"{prefijo}.{k}", errores)
    for k, minimo, maximo in (("duracion_cita_min", 5, 480), ("capacidad", 1, 50)):
        if k in cal and not (isinstance(cal[k], int) and minimo <= cal[k] <= maximo):
            errores.append(f"{prefijo}.{k}")


def _video(vt, errores):
    paleta = vt.get("palette", [])
    if not isinstance(paleta, list) or len(paleta) > 6 or any(not COLOR.match(str(c)) for c in paleta):
        errores.append("video_template.palette")
    if "logo_url" in vt and vt["logo_url"] and not RUTA_RELATIVA.match(str(vt["logo_url"])):
        errores.append("video_template.logo_url")
    for k in ("font_display", "font_body"):
        if k in vt and not FUENTE.match(str(vt[k])):
            errores.append(f"video_template.{k}")
    for k, largo in (("intro_text", 80), ("cta_text", 60)):
        if len(str(vt.get(k, ""))) > largo:
            errores.append(f"video_template.{k}")
    if vt.get("aspect_ratio", "9:16") != "9:16":
        errores.append("video_template.aspect_ratio")
    duracion = vt.get("max_duration_sec", 30)
    if not isinstance(duracion, int) or not 5 <= duracion <= 30:
        errores.append("video_template.max_duration_sec")
    if vt.get("style_preset", "limpio") not in ESTILOS:
        errores.append("video_template.style_preset")
    if "music_tag" in vt and not TAG.match(str(vt["music_tag"])):
        errores.append("video_template.music_tag")
    if vt.get("provider", "ffmpeg") not in PROVEEDORES:
        errores.append("video_template.provider")
    if not isinstance(vt.get("ai_broll_enabled", False), bool):
        errores.append("video_template.ai_broll_enabled")


TEXTOS = {"titular": 80, "lema": 120, "etiqueta": 40, "boton_reservas": 40, "boton_resenas": 40, "estado": 60}


def validar(cliente):
    errores = []
    plan, error = normalizar_plan(cliente.get("plan"))
    if error:
        errores.append(error)
        plan = MATRIX["plan_por_defecto"]
    addons_extra = _objeto(cliente, "addons", errores)
    for k, v in addons_extra.items():
        if k not in ADDONS or not isinstance(v, bool):
            errores.append(f"addons.{k}")
    addons = resolver_addons(plan, addons_extra)
    theme = _objeto(cliente, "theme", errores)
    _theme(theme, errores)
    secciones = _objeto(cliente, "sections", errores)
    for k, v in secciones.items():
        if k not in SECCIONES or not isinstance(v, bool):
            errores.append(f"sections.{k}")
    forms = _objeto(cliente, "forms", errores)
    _forms(forms, errores)
    if forms and not addons["formularios_dinamicos"]:
        errores.append("forms requiere addon formularios_dinamicos")
    calendario = _objeto(cliente, "calendar", errores)
    validar_calendario(calendario, errores)
    video = _objeto(cliente, "video_template", errores)
    _video(video, errores)
    textos = _objeto(cliente, "texts", errores)
    for k, v in textos.items():
        if k not in TEXTOS or not isinstance(v, str) or len(v.strip()) > TEXTOS[k]:
            errores.append(f"texts.{k}")
    drive = _objeto(cliente, "drive", errores)
    for k in ("raw_folder_id", "output_folder_id"):
        if drive.get(k) and not ID_DRIVE.match(str(drive[k])):
            errores.append(f"drive.{k}")
    visibles = {
        "reservas": secciones.get("reservas", True) and addons["reservas"],
        "resenas": secciones.get("resenas", True) and addons["resenas_buzon_privado"],
        "firma": secciones.get("firma", True),
    }
    if not visibles["reservas"] and not visibles["resenas"]:
        errores.append("sections: al menos reservas o resenas visible")
    return {"plan": plan, "addons": addons, "sections": visibles, "theme": theme, "forms": forms, "calendar": calendario, "video_template": video, "texts": textos}, errores


DISPONIBLES = ("mesa", "consulta", "pulso")
FAMILIA = {"mesa": "cartel", "estudio": "cartel", "consulta": "cartel", "taller": "consola", "pulso": "consola", "barra": "consola"}
POR_SECTOR = MATRIX["plantilla_por_sector"]


def resolver_plantilla(template, sector):
    if isinstance(sector, dict):
        sector = sector.get("tipo", "")
    template = template if isinstance(template, str) else ""
    sector = sector if isinstance(sector, str) else ""
    if template in DISPONIBLES:
        return template
    if template in POR_SECTOR:
        return POR_SECTOR[template]
    if sector in POR_SECTOR:
        return POR_SECTOR[sector]
    return "mesa"
