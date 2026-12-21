import argparse
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path

import esquema

RAIZ = Path(__file__).resolve().parents[3]
AQUI = Path(__file__).resolve().parent
PLANTILLAS = esquema.SECTORES
ACTIVOS = ("index.html", "efectos.js", "controles.js", "app.js", "styles.css", "custom.css", "templates")
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")
ID_FORM = re.compile(r"^[A-Za-z0-9_-]{3,80}$")
COLOR = re.compile(r"^#[0-9a-fA-F]{3,8}$")
EXEC = re.compile(r"^https://script\.google\.com/macros/s/[\w-]+/exec$")
COMERCIAL = AQUI.parent / "commercial"
SLUG_COMERCIAL = "automatik"
FORM_CONTACTO_ID = "automatik-contacto"
DEMOS = {
    "restaurante": ["Mesa", "Barra", "Terraza"],
    "bar-cafeteria": ["Mesa", "Barra", "Terraza"],
    "pasteleria-panaderia": ["Tarta", "Pan por encargo", "Bandeja de dulces"],
    "peluqueria": ["Corte", "Color", "Peinado"],
    "barberia": ["Corte", "Barba", "Corte y barba"],
    "estetica-unas": ["Manicura", "Pedicura", "Tratamiento facial"],
    "fisioterapia-bienestar": ["Fisioterapia", "Masaje", "Valoración"],
    "gimnasio-entrenador": ["Clase grupal", "Entrenamiento personal", "Valoración física"],
    "taller-automocion": ["Revisión", "Cambio de aceite", "Neumáticos", "Diagnosis"],
    "tienda-local": ["Recogida en tienda", "Encargo"],
    "clinica-consulta": ["Primera consulta", "Revisión", "Seguimiento"],
    "generico": [],
}
FESTIVOS = json.loads((RAIZ / "core" / "festivos" / "es.json").read_text(encoding="utf-8"))


def leer_env(ruta):
    valores = {}
    if ruta.is_file():
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                clave, _, valor = linea.partition("=")
                valores[clave.strip()] = valor.strip().rstrip(",;").strip().strip('"').strip("'")
    return valores


def variable(env, nombre):
    return os.environ.get(nombre) or env.get(nombre) or ""


def cargar_cliente(slug):
    ruta = RAIZ / "clientes" / slug / "config.json"
    if not ruta.is_file():
        sys.exit(f"No existe {ruta}")
    return json.loads(ruta.read_text(encoding="utf-8"))


def listar_clientes():
    base = RAIZ / "clientes"
    return sorted(
        p.name for p in base.iterdir()
        if p.is_dir() and not p.name.startswith("_") and (p / "config.json").is_file()
    )


def construir(slug, cliente, env):
    landing = cliente.get("landing", {})
    faltan = []

    tenant_id = cliente.get("tenant_id") or slug
    if not SLUG.match(tenant_id):
        faltan.append("tenant_id")
    nombre = (cliente.get("nombre") or "").strip()
    if not nombre:
        faltan.append("nombre")
    plantilla = cliente.get("template") or ""
    if plantilla not in PLANTILLAS:
        faltan.append("template (" + "|".join(PLANTILLAS) + ")")

    exec_url = landing.get("exec_url") or variable(env, "APPS_SCRIPT_WEBAPP_URL")
    if not EXEC.match(exec_url or ""):
        faltan.append("landing.exec_url o APPS_SCRIPT_WEBAPP_URL")
    secreto = variable(env, "LANDING_PUBLIC_KEY")
    if not secreto:
        faltan.append("LANDING_PUBLIC_KEY")

    reservas = cliente.get("form_reservas_id") or landing.get("form_reservas_id") or variable(env, "FORM_RESERVAS_ID")
    resenas = cliente.get("form_resenas_id") or landing.get("form_resenas_id") or variable(env, "FORM_RESENAS_ID")
    for etiqueta, valor in (("form_reservas_id", reservas), ("form_resenas_id", resenas)):
        if not ID_FORM.match(valor or ""):
            faltan.append(etiqueta)
    if reservas and reservas == resenas:
        faltan.append("form_reservas_id y form_resenas_id deben ser distintos")

    qr = (cliente.get("urls", {}).get("landing_qr") or "").strip()
    if not qr.startswith("https://"):
        faltan.append("urls.landing_qr")

    branding = {}
    for clave, valor in (cliente.get("branding") or {}).items():
        if clave.startswith("color_") and not COLOR.match(str(valor)):
            faltan.append(f"branding.{clave}")
        else:
            branding[clave] = valor

    resuelto, errores = esquema.validar(cliente)
    faltan.extend(errores)
    worker = variable(env, "AUTOMATIK_WORKER_URL").rstrip("/")
    sector = cliente.get("sector") or {}
    publico = {
        "tenant_id": tenant_id,
        "nombre": nombre,
        "template": plantilla,
        "branding": branding,
        "sector": sector,
        "whatsapp": cliente.get("urls", {}).get("whatsapp", ""),
        "exec_url": exec_url,
        "secret": secreto,
        "form_ids": {"reservas": reservas, "resenas": resenas},
        "version": version_activos(),
        "comercial_url": f"../{SLUG_COMERCIAL}/",
        "plan": resuelto["plan"],
        "addons": resuelto["addons"],
        "sections": resuelto["sections"],
        "theme": resuelto["theme"],
        "forms": resuelto["forms"],
        "texts": resuelto["texts"],
        "calendar": calendario_publico(resuelto["calendar"]) if resuelto["addons"]["calendario_mensual"] and resuelto["calendar"] else None,
        "disponibilidad_url": f"{worker}/api/publico/disponibilidad?tenant={tenant_id}" if worker.startswith("https://") and resuelto["addons"]["calendario_mensual"] else "",
    }
    return publico, faltan


def festivos_de(region):
    salida = []
    for lista in FESTIVOS["anios"].values():
        salida.extend(f["fecha"] for f in lista if not f["regiones"] or (region and region in f["regiones"]))
    return sorted(set(salida))


def calendario_publico(cal):
    return {
        "dias_laborables": cal.get("dias_laborables", [1, 2, 3, 4, 5]),
        "franjas": cal.get("franjas", {}),
        "cerrados": sorted(set(festivos_de(cal.get("region", "")) + cal.get("festivos_propios", []) + cal.get("bloqueados", []))),
        "duracion_cita_min": cal.get("duracion_cita_min", 30),
    }


def version_activos():
    h = hashlib.sha256()
    for nombre in ACTIVOS:
        origen = AQUI / nombre
        archivos = sorted(origen.rglob("*")) if origen.is_dir() else [origen]
        for a in archivos:
            if a.is_file():
                h.update(str(a.relative_to(AQUI)).encode("utf-8"))
                h.update(a.read_bytes())
    return h.hexdigest()[:10]


def copiar_activos(destino):
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in ACTIVOS:
        origen = AQUI / nombre
        if not origen.exists():
            continue
        if origen.is_dir():
            if (destino / nombre).exists():
                shutil.rmtree(destino / nombre)
            shutil.copytree(origen, destino / nombre)
        else:
            shutil.copyfile(origen, destino / nombre)
    version = version_activos()
    html = (destino / "index.html").read_text(encoding="utf-8")
    for recurso in ("styles.css", "custom.css", "efectos.js", "controles.js", "app.js"):
        html = html.replace(f'"{recurso}"', f'"{recurso}?v={version}"')
    (destino / "index.html").write_text(html, encoding="utf-8")


def huella(carpeta):
    h = hashlib.sha256()
    for a in sorted(carpeta.rglob("*")):
        if a.is_file():
            h.update(str(a.relative_to(carpeta)).encode("utf-8"))
            h.update(a.read_bytes())
    return h.hexdigest()[:10]


ETIQUETAS_ADDON = {
    "reservas": "Reservas y agenda del día",
    "resenas_buzon_privado": "Buzón privado de reseñas",
    "qr_fisico": "QR físico en tu local",
    "portal_cliente": "Portal del negocio",
    "calendario_mensual": "Calendario mensual con festivos",
    "subida_videos": "Subida de vídeos desde el móvil",
    "edicion_automatizada": "Edición de vídeo lista para publicar",
    "formularios_dinamicos": "Formularios a tu medida",
    "anuncios_locales": "Campaña de anuncios local",
    "concursos": "Concurso mensual",
}


ENTREGABLES_BASE = ("reservas", "resenas_buzon_privado", "calendario_mensual")


def euros(valor):
    return f"{valor} €"


def lineas_plan(plan):
    lineas = [f"{plan['expositores_qr']} expositor{'es' if plan['expositores_qr'] > 1 else ''} QR" + (f" + {plan['pegatinas']} pegatinas" if plan["pegatinas"] else "")]
    if plan["videos_mes"]:
        lineas.append(f"{plan['videos_mes']} vídeos al mes (máx. {plan['max_duracion_sec']} s, {plan['revisiones_video']} revisión)")
    if plan["clips_ia"]:
        lineas.append(f"Hasta {plan['clips_ia']} clips IA cortos (4-6 s)")
    if plan["campanas_locales"]:
        lineas.append(f"{plan['campanas_locales']} campaña local al mes (inversión a tu cargo)")
    if plan["concursos_mes"]:
        lineas.append(f"{plan['concursos_mes']} concurso al mes")
    lineas.append(f"{plan['cambios_menores_mes']} cambio{'s' if plan['cambios_menores_mes'] > 1 else ''} menor{'es' if plan['cambios_menores_mes'] > 1 else ''} al mes")
    return lineas


def html_planes():
    m = esquema.MATRIX
    publicos = [(k, v) for k, v in m["planes"].items() if v["publico"]]
    tarjetas = []
    for i, (clave, plan) in enumerate(publicos):
        destacado = clave == "pro"
        previas = [ETIQUETAS_ADDON[a] for a in ENTREGABLES_BASE] if i == 0 else [f"<strong>Todo lo de {publicos[i - 1][1]['nombre']}, más:</strong>"]
        items = "".join(f"<li>{l}</li>" for l in previas + lineas_plan(plan))
        tarjetas.append(
            f'<article class="plan revela recorte{" destacado" if destacado else ""}">'
            + ('<p class="mono-label sello">Recomendado</p>' if destacado else "")
            + f'<h3>{plan["nombre"]}</h3><p class="precio tabular"><span>{plan["cuota"]}</span> € / mes + IVA</p>'
            + f'<p class="alta tabular">Alta {euros(plan["alta"])} · <strong>piloto {euros(plan["alta_piloto"])}</strong></p>'
            + f'<p class="resumen">{plan["resumen"]}</p><ul>{items}</ul>'
            + f'<a class="boton{" primario" if destacado else ""}" href="#contacto" data-plan="{plan["nombre"]}">Elegir {plan["nombre"]}</a></article>'
        )
    medida = m["planes"]["medida"]
    return '<div class="planes">' + "".join(tarjetas) + f'</div><p class="nota-medida revela">¿Tu caso es distinto? <a href="#contacto" data-plan="{medida["nombre"]}">Plan {medida["nombre"]}</a>: {medida["resumen"].lower()}</p>'


def html_tabla():
    m = esquema.MATRIX
    publicos = [v for v in m["planes"].values() if v["publico"]]
    def fila(titulo, valores):
        celdas = "".join(f'<td{" class=\"no\"" if v in ("No", "0") else ""}>{v}</td>' for v in valores)
        return f'<tr><th scope="row">{titulo}</th>{celdas}</tr>'
    filas = [
        fila("Cuota mensual (+ IVA)", [euros(p["cuota"]) for p in publicos]),
        fila("Alta estándar", [euros(p["alta"]) for p in publicos]),
        fila(f"Alta piloto ({m['plazas_piloto']} primeros locales)", [euros(p["alta_piloto"]) for p in publicos]),
        fila("Expositores QR", [str(p["expositores_qr"]) for p in publicos]),
        fila("Pegatinas QR", [str(p["pegatinas"]) for p in publicos]),
        fila("Vídeos al mes (máx. 30 s, 1 revisión)", [str(p["videos_mes"]) for p in publicos]),
        fila("Clips IA cortos (4-6 s)", [str(p["clips_ia"]) for p in publicos]),
        fila("Cambios menores al mes", [str(p["cambios_menores_mes"]) for p in publicos]),
        fila("Cupón automático por cada reseña", ["Sí" for p in publicos]),
    ]
    filas += [fila(ETIQUETAS_ADDON[a], ["Sí" if p["addons"][a] else "No" for p in publicos]) for a in m["addons"]]
    cabecera = "".join(f'<th scope="col">{p["nombre"]}</th>' for p in publicos)
    return f'<table class="tabular"><thead><tr><th scope="col">Entregable</th>{cabecera}</tr></thead><tbody>{"".join(filas)}</tbody></table>'


def html_extras():
    m = esquema.MATRIX
    extras = "".join(f'<li><span>{e["nombre"]}</span><span class="tabular">{euros(e["precio"])} + IVA</span></li>' for e in m["extras"])
    condiciones = "".join(f"<li>{c}</li>" for c in m["condiciones"])
    return f'<div class="extras"><div><h3>Extras a la carta</h3><ul class="lista-extras">{extras}</ul></div><div><h3>Condiciones</h3><ul class="lista-condiciones">{condiciones}</ul></div></div>'


def html_opciones_plan():
    nombres = [v["nombre"] for v in esquema.MATRIX["planes"].values()] + ["No lo sé"]
    return "".join(f"<option>{n}</option>" for n in nombres)


BLOQUES = {"planes": html_planes, "tabla": html_tabla, "extras": html_extras, "opciones-plan": html_opciones_plan}
MARCA = re.compile(r"(<!-- generado:([a-z-]+) -->)(.*?)(<!-- /generado:\2 -->)", re.S)


def sincronizar_comercial(html):
    return MARCA.sub(lambda m: m.group(1) + BLOQUES[m.group(2)]() + m.group(4), html)


def construir_comercial(salida, env):
    exec_url = variable(env, "APPS_SCRIPT_WEBAPP_URL")
    clave = variable(env, "LANDING_PUBLIC_KEY")
    faltan = [n for n, v in (("APPS_SCRIPT_WEBAPP_URL", EXEC.match(exec_url or "")), ("LANDING_PUBLIC_KEY", clave)) if not v]
    if faltan:
        return faltan
    original = (COMERCIAL / "index.html").read_text(encoding="utf-8")
    if sincronizar_comercial(original) != original or len(MARCA.findall(original)) != len(BLOQUES):
        return ["bloques generados de index.html desactualizados: ejecuta --sincronizar-comercial"]
    destino = salida / SLUG_COMERCIAL
    if destino.exists():
        shutil.rmtree(destino)
    shutil.copytree(COMERCIAL, destino)
    version = huella(COMERCIAL)
    html = (destino / "index.html").read_text(encoding="utf-8")
    for recurso in ("tokens-automatik.css", "comercial.css", "linky.js", "comercial.js"):
        html = html.replace(f'"{recurso}"', f'"{recurso}?v={version}"')
    (destino / "index.html").write_text(html, encoding="utf-8")
    publico = {"tenant_id": SLUG_COMERCIAL, "exec_url": exec_url, "secret": clave, "form_id": FORM_CONTACTO_ID}
    (destino / "config.json").write_text(json.dumps(publico, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for plantilla, servicios in DEMOS.items():
        demo = {
            "tenant_id": "demo",
            "nombre": "Tu negocio",
            "template": plantilla,
            "branding": {},
            "sector": {"servicios": servicios},
            "whatsapp": "",
            "exec_url": "",
            "secret": "",
            "form_ids": {"reservas": "demo-reservas", "resenas": "demo-resenas"},
            "version": version_activos(),
            "comercial_url": "",
            "demo": True,
        }
        escribir(demo, destino / "demo" / plantilla, True)
    return []


def escribir(publico, destino, copiar):
    if copiar:
        copiar_activos(destino)
    destino.mkdir(parents=True, exist_ok=True)
    (destino / "config.json").write_text(json.dumps(publico, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cliente", "--slug", dest="cliente", default=None)
    parser.add_argument("--todos", action="store_true")
    parser.add_argument("--raiz", default=None)
    parser.add_argument("--salida", type=Path, default=None)
    parser.add_argument("--sincronizar-comercial", action="store_true")
    args = parser.parse_args()

    if args.sincronizar_comercial:
        ruta = COMERCIAL / "index.html"
        ruta.write_text(sincronizar_comercial(ruta.read_text(encoding="utf-8")), encoding="utf-8")
        print(f"Sincronizado {ruta}")
        return

    errores_plantillas = [e for n in esquema.SECTORES for e in esquema.validar_experiencia(n, esquema.plantilla_fusionada(n))]
    if errores_plantillas:
        sys.exit("Plantillas inválidas: " + "; ".join(errores_plantillas))

    env = leer_env(RAIZ / ".env")

    if args.todos:
        slugs = listar_clientes()
        if args.cliente:
            slugs = [s for s in slugs if s == args.cliente]
        if not slugs:
            sys.exit("No hay clientes que construir")
        if SLUG_COMERCIAL in slugs:
            sys.exit(f"El slug {SLUG_COMERCIAL} está reservado para la landing comercial")
        if not args.salida:
            sys.exit("--todos requiere --salida")
        raiz = args.raiz
        if raiz and raiz not in slugs:
            sys.exit(f"--raiz {raiz} no está entre los clientes construidos")
        errores = False
        for slug in slugs:
            publico, faltan = construir(slug, cargar_cliente(slug), env)
            if faltan:
                errores = True
                print(f"[{slug}] Faltan: " + ", ".join(faltan), file=sys.stderr)
                continue
            escribir(publico, args.salida / slug, True)
            if slug == raiz:
                escribir(dict(publico, comercial_url=f"{SLUG_COMERCIAL}/"), args.salida, True)
            print(f"[{slug}] OK")
        faltan = construir_comercial(args.salida, env)
        if faltan:
            errores = True
            print(f"[{SLUG_COMERCIAL}] Faltan: " + ", ".join(faltan), file=sys.stderr)
        else:
            print(f"[{SLUG_COMERCIAL}] OK")
        if errores:
            sys.exit(1)
        return

    slug = args.cliente or "breaking-chain"
    publico, faltan = construir(slug, cargar_cliente(slug), env)
    if faltan:
        print("Faltan: " + ", ".join(faltan), file=sys.stderr)
        sys.exit(1)
    destino = args.salida or AQUI
    escribir(publico, destino, destino.resolve() != AQUI.resolve())
    print(f"Escrito {destino / 'config.json'}")


if __name__ == "__main__":
    main()
