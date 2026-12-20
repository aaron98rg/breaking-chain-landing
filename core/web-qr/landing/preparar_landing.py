import argparse
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
AQUI = Path(__file__).resolve().parent
PLANTILLAS = ("restaurante", "peluqueria", "generico")
ACTIVOS = ("index.html", "app.js", "styles.css", "custom.css", "templates")
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")
ID_FORM = re.compile(r"^[A-Za-z0-9_-]{3,80}$")
COLOR = re.compile(r"^#[0-9a-fA-F]{3,8}$")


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
    if not re.match(r"^https://script\.google\.com/macros/s/[\w-]+/exec$", exec_url or ""):
        faltan.append("landing.exec_url o APPS_SCRIPT_WEBAPP_URL")
    secreto = variable(env, "LANDING_PUBLIC_KEY")
    if not secreto:
        faltan.append("LANDING_PUBLIC_KEY")
    elif secreto == variable(env, "WEBHOOK_SECRET"):
        faltan.append("LANDING_PUBLIC_KEY debe ser distinta de WEBHOOK_SECRET")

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
    }
    return publico, faltan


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
    for recurso in ("styles.css", "custom.css", "app.js"):
        html = html.replace(f'"{recurso}"', f'"{recurso}?v={version}"')
    (destino / "index.html").write_text(html, encoding="utf-8")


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
    args = parser.parse_args()

    en_ci = bool(os.environ.get("CI"))
    env = leer_env(RAIZ / ".env")

    if args.todos:
        slugs = listar_clientes()
        if args.cliente:
            slugs = [s for s in slugs if s == args.cliente]
        if not slugs:
            sys.exit("No hay clientes que construir")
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
                escribir(publico, args.salida, True)
            print(f"[{slug}] OK")
        if errores and en_ci:
            sys.exit(1)
        return

    slug = args.cliente or "breaking-chain"
    publico, faltan = construir(slug, cargar_cliente(slug), env)
    if faltan:
        print("Faltan: " + ", ".join(faltan), file=sys.stderr)
        if en_ci:
            sys.exit(1)
    destino = args.salida or AQUI
    escribir(publico, destino, destino.resolve() != AQUI.resolve())
    print(f"Escrito {destino / 'config.json'}")


if __name__ == "__main__":
    main()
