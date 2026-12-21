import argparse
import json
import sys
import urllib.request
from datetime import date, timedelta
from pathlib import Path

DESTINO = Path(__file__).resolve().parent / "es.json"
URL = "https://date.nager.at/api/v3/PublicHolidays/{anio}/ES"
FIJOS = (("01-01", "Año Nuevo"), ("01-06", "Epifanía del Señor"), ("05-01", "Fiesta del Trabajo"), ("08-15", "Asunción de la Virgen"), ("10-12", "Fiesta Nacional de España"), ("11-01", "Todos los Santos"), ("12-06", "Día de la Constitución"), ("12-08", "Inmaculada Concepción"), ("12-25", "Navidad"))


def pascua(anio):
    a, b, c = anio % 19, anio // 100, anio % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mes = (h + l - 7 * m + 114) // 31
    dia = (h + l - 7 * m + 114) % 31 + 1
    return date(anio, mes, dia)


def respaldo(anio):
    lista = [{"fecha": f"{anio}-{md}", "nombre": n, "regiones": None} for md, n in FIJOS]
    lista.append({"fecha": (pascua(anio) - timedelta(days=2)).isoformat(), "nombre": "Viernes Santo", "regiones": None})
    return sorted(lista, key=lambda x: x["fecha"])


def descargar(anio):
    peticion = urllib.request.Request(URL.format(anio=anio), headers={"User-Agent": "automatik-festivos"})
    with urllib.request.urlopen(peticion, timeout=20) as r:
        datos = json.loads(r.read().decode("utf-8"))
    return [{"fecha": d["date"], "nombre": d.get("localName") or d.get("name"), "regiones": d.get("counties")} for d in datos]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--anios", nargs="+", type=int, default=[2026, 2027])
    parser.add_argument("--sin-red", action="store_true")
    args = parser.parse_args()
    salida = {"fuente": {}, "anios": {}}
    for anio in args.anios:
        try:
            if args.sin_red:
                raise OSError("sin red")
            salida["anios"][str(anio)] = descargar(anio)
            salida["fuente"][str(anio)] = "date.nager.at"
        except (OSError, ValueError, KeyError) as error:
            salida["anios"][str(anio)] = respaldo(anio)
            salida["fuente"][str(anio)] = "respaldo-estatico"
            print(f"{anio}: respaldo estático ({error})", file=sys.stderr)
    DESTINO.write_text(json.dumps(salida, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(salida["fuente"]))


if __name__ == "__main__":
    main()
