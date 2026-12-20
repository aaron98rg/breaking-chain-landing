import argparse
import json
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
AQUI = Path(__file__).resolve().parent


def leer_env(ruta):
    valores = {}
    if ruta.is_file():
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                clave, _, valor = linea.partition("=")
                valores[clave.strip()] = valor.strip().rstrip(",;").strip().strip('"').strip("'")
    return valores


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--slug", default="breaking-chain")
    parser.add_argument("--salida", type=Path, default=AQUI / "config.json")
    args = parser.parse_args()

    ruta = RAIZ / "clientes" / args.slug / "config.json"
    if not ruta.is_file():
        sys.exit(f"No existe {ruta}")
    cliente = json.loads(ruta.read_text(encoding="utf-8"))
    landing = cliente.get("landing", {})

    env = leer_env(RAIZ / ".env")
    secreto = os.environ.get("WEBHOOK_SECRET") or env.get("WEBHOOK_SECRET") or "REEMPLAZAR"

    publico = {
        "nombre": cliente.get("nombre", ""),
        "exec_url": landing.get("exec_url") or os.environ.get("APPS_SCRIPT_WEBAPP_URL") or env.get("APPS_SCRIPT_WEBAPP_URL") or "REEMPLAZAR",
        "secret": secreto,
        "form_ids": {
            "reservas": os.environ.get("FORM_RESERVAS_ID") or env.get("FORM_RESERVAS_ID") or landing.get("form_reservas_id", ""),
            "resenas": os.environ.get("FORM_RESENAS_ID") or env.get("FORM_RESENAS_ID") or landing.get("form_resenas_id", ""),
        },
    }
    faltan = []
    if publico["exec_url"] == "REEMPLAZAR":
        faltan.append("landing.exec_url o APPS_SCRIPT_WEBAPP_URL")
    if secreto == "REEMPLAZAR":
        faltan.append("WEBHOOK_SECRET")
    for clave in ("reservas", "resenas"):
        if not publico["form_ids"][clave]:
            faltan.append(f"landing.form_{clave}_id")
    if faltan:
        print("Faltan: " + ", ".join(faltan), file=sys.stderr)
        if os.environ.get("CI"):
            sys.exit(1)
    args.salida.write_text(json.dumps(publico, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Escrito {args.salida}")


if __name__ == "__main__":
    main()
