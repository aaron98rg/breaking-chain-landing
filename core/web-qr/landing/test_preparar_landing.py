import copy
import json
import re
import tempfile
import unittest
from pathlib import Path

import esquema
import preparar_landing as pl

ENV = {"APPS_SCRIPT_WEBAPP_URL": "https://script.google.com/macros/s/AKfycbx/exec", "LANDING_PUBLIC_KEY": "pub"}
FORM_OK = [
    {"id": "nombre", "tipo": "texto", "etiqueta": "Nombre", "obligatorio": True},
    {"id": "telefono", "tipo": "telefono", "etiqueta": "Teléfono", "obligatorio": True},
    {"id": "fecha", "tipo": "fecha", "etiqueta": "Fecha", "obligatorio": True},
    {"id": "servicio", "tipo": "select", "etiqueta": "Servicio", "opciones": ["Corte", "Color"], "duracion_min": 45},
]


def cliente(slug):
    return pl.cargar_cliente(slug)


class Esquema(unittest.TestCase):
    def test_clientes_actuales_validos(self):
        for slug in ("breaking-chain", "demo-peluqueria"):
            publico, faltan = pl.construir(slug, cliente(slug), ENV)
            self.assertEqual(faltan, [], slug)
            self.assertTrue(publico["sections"]["reservas"])
        self.assertEqual(pl.construir("breaking-chain", cliente("breaking-chain"), ENV)[0]["plan"], "pro")
        self.assertEqual(pl.construir("demo-peluqueria", cliente("demo-peluqueria"), ENV)[0]["plan"], "base")

    def test_alias_legacy(self):
        for valor, plan in (("Operativo", "base"), ("Legacy", "pro"), ("Creativo IA", "impulso"), ("creativo-ia", "impulso"), ("VIP", "medida"), ("impulso", "impulso"), (None, "base")):
            self.assertEqual(esquema.normalizar_plan(valor), (plan, None), valor)
        self.assertIsNotNone(esquema.normalizar_plan("premium")[1])

    def test_addons_por_plan_y_sobrescritura(self):
        r, e = esquema.validar({"plan": "base", "addons": {"subida_videos": True, "reservas": False}})
        self.assertEqual(e, [])
        self.assertTrue(r["addons"]["subida_videos"])
        self.assertFalse(r["sections"]["reservas"])
        self.assertTrue(esquema.validar({"plan": "impulso"})[0]["addons"]["concursos"])
        self.assertFalse(esquema.validar({"plan": "pro"})[0]["addons"]["anuncios_locales"])
        self.assertIn("addons.inventado", esquema.validar({"addons": {"inventado": True}})[1])
        self.assertIn("addons.reservas", esquema.validar({"addons": {"reservas": "si"}})[1])

    def test_bloques_completos_validos(self):
        completo = {
            "plan": "pro",
            "theme": {"bg": "#FFFFFF", "accent": "#2D604E", "radius": "12px", "font_display": "Fraunces", "animacion": "reducida"},
            "sections": {"firma": False},
            "forms": {"reservas": FORM_OK, "resenas": [{"id": "nombre", "tipo": "texto", "etiqueta": "Nombre"}, {"id": "valoracion", "tipo": "valoracion", "etiqueta": "Valoración"}]},
            "calendar": {"mes_activo": "2027-01", "dias_laborables": [2, 3, 4, 5, 6], "franjas": {"2": [["09:00", "14:00"], ["16:00", "20:00"]]}, "pais": "ES", "region": "ES-MD", "municipio": "Madrid", "festivos_propios": ["2027-05-15"], "bloqueados": ["2027-01-10"], "duracion_cita_min": 30, "capacidad": 2},
            "video_template": {"palette": ["#2D604E", "#F6F6F3"], "logo_url": "assets/logo.png", "font_display": "Fraunces", "intro_text": "Nuevos", "cta_text": "Reserva", "aspect_ratio": "9:16", "max_duration_sec": 30, "style_preset": "elegante", "music_tag": "acustica-suave", "provider": "shotstack", "ai_broll_enabled": False},
            "drive": {"raw_folder_id": "", "output_folder_id": ""},
        }
        r, e = esquema.validar(completo)
        self.assertEqual(e, [])
        self.assertFalse(r["sections"]["firma"])

    def test_forms_requieren_addon_y_texts(self):
        forms = {"resenas": [{"id": "nombre", "tipo": "texto", "etiqueta": "Nombre"}, {"id": "valoracion", "tipo": "valoracion", "etiqueta": "Nota"}]}
        self.assertIn("forms requiere addon formularios_dinamicos", esquema.validar({"plan": "base", "forms": forms})[1])
        self.assertEqual(esquema.validar({"plan": "pro", "forms": forms})[1], [])
        r, e = esquema.validar({"texts": {"lema": "Hola", "boton_reservas": "Pedir"}})
        self.assertEqual(e, [])
        self.assertEqual(r["texts"]["lema"], "Hola")
        self.assertIn("texts.otro", esquema.validar({"texts": {"otro": "x"}})[1])

    def test_errores_detectados(self):
        malos = {
            "theme": {"bg": "rojo", "radius": "100px", "animacion": "loca", "otro": 1},
            "forms": {"reservas": [{"id": "nombre", "tipo": "texto", "etiqueta": "Nombre"}, {"id": "nombre", "tipo": "select", "etiqueta": "X"}], "pedidos": []},
            "calendar": {"dias_laborables": [0, 8], "franjas": {"1": [["14:00", "09:00"]]}, "pais": "FR", "bloqueados": ["2027-13-01"], "region": "Madrid"},
            "video_template": {"aspect_ratio": "16:9", "max_duration_sec": 60, "logo_url": "/logo.png", "provider": "otro", "ai_broll_enabled": "si"},
            "drive": {"raw_folder_id": "x"},
        }
        e = esquema.validar(malos)[1]
        for esperado in ("theme.bg", "theme.radius", "theme.animacion", "theme.otro desconocido", "forms.reservas ids repetidos", "forms.reservas[1].opciones vacías", "forms.reservas requiere fecha", "forms.pedidos", "calendar.dias_laborables", "calendar.franjas.1", "calendar.pais", "calendar.bloqueados", "calendar.region", "video_template.aspect_ratio", "video_template.max_duration_sec", "video_template.logo_url", "video_template.provider", "video_template.ai_broll_enabled", "drive.raw_folder_id"):
            self.assertIn(esperado, e)

    def test_falta_obligatorio_falla(self):
        roto = copy.deepcopy(cliente("demo-peluqueria"))
        roto["nombre"] = ""
        faltan = pl.construir("demo-peluqueria", roto, ENV)[1]
        self.assertIn("nombre", faltan)
        self.assertIn("LANDING_PUBLIC_KEY", pl.construir("demo-peluqueria", cliente("demo-peluqueria"), {"APPS_SCRIPT_WEBAPP_URL": ENV["APPS_SCRIPT_WEBAPP_URL"]})[1])

    def test_plantilla_base_usa_sector(self):
        base = json.loads((pl.RAIZ / "clientes" / "_plantilla" / "config.json").read_text(encoding="utf-8"))
        self.assertIn(base["template"], esquema.MATRIX["sectores"])
        self.assertEqual(pl.construir("plantilla", base, ENV)[0]["template"], esquema.POR_SECTOR[base["template"]])

    def test_plantilla_resuelta_en_config_publica(self):
        bc = pl.construir("breaking-chain", cliente("breaking-chain"), ENV)[0]
        self.assertEqual((bc["template"], bc["familia"], bc["google_review_url"]), ("mesa", "cartel", ""))
        self.assertEqual(pl.construir("demo-peluqueria", cliente("demo-peluqueria"), ENV)[0]["template"], "estudio")
        c = copy.deepcopy(cliente("breaking-chain"))
        c["template"] = "taller-automocion"
        c["urls"]["google_maps_review"] = "https://g.page/r/abc/review"
        c["texts"] = {"estado": "Respuesta < 24 h"}
        publico, faltan = pl.construir("breaking-chain", c, ENV)
        self.assertEqual(faltan, [])
        self.assertEqual((publico["template"], publico["familia"]), ("taller", "consola"))
        self.assertEqual(publico["google_review_url"], "https://g.page/r/abc/review")
        self.assertEqual(publico["texts"]["estado"], "Respuesta < 24 h")
        c["template"] = ["raro"]
        c["urls"]["google_maps_review"] = "http://g.page/r/abc"
        publico, faltan = pl.construir("breaking-chain", c, ENV)
        self.assertEqual((publico["template"], publico["google_review_url"], faltan), ("mesa", "", []))

    def test_sin_calendario_no_se_bloquean_fines_de_semana(self):
        publico = pl.construir("breaking-chain", cliente("breaking-chain"), ENV)[0]
        self.assertIsNone(publico["calendar"])
        con = copy.deepcopy(cliente("breaking-chain"))
        con["calendar"] = {"dias_laborables": [1, 2, 3, 4, 5, 6, 7], "region": "ES-MD"}
        self.assertEqual(pl.construir("breaking-chain", con, ENV)[0]["calendar"]["dias_laborables"], [1, 2, 3, 4, 5, 6, 7])

    def test_calendario_publico_con_festivos(self):
        cal = pl.calendario_publico({"region": "ES-MD", "bloqueados": ["2027-02-02"]})
        self.assertIn("2026-12-25", cal["cerrados"])
        self.assertIn("2027-02-02", cal["cerrados"])
        madrid = set(pl.festivos_de("ES-MD")) - set(pl.festivos_de(""))
        self.assertTrue(madrid)

    def test_publico_sin_drive_ni_secretos_de_servidor(self):
        c = copy.deepcopy(cliente("breaking-chain"))
        c["drive"] = {"raw_folder_id": "1AbCdEfGhIjKlMnOp", "output_folder_id": "1ZyXwVuTsRqPoNm"}
        texto = json.dumps(pl.construir("breaking-chain", c, ENV)[0])
        self.assertNotIn("1AbCdEfGhIjKlMnOp", texto)
        self.assertNotIn("ADMIN", texto)

    def test_resolver_plantilla_nueva(self):
        self.assertEqual(esquema.resolver_plantilla("pulso", "restaurante"), "pulso")

    def test_resolver_plantilla_antigua(self):
        casos = {"restaurante": "mesa", "bar-cafeteria": "mesa", "pasteleria-panaderia": "mesa", "peluqueria": "estudio", "barberia": "barra", "estetica-unas": "estudio", "tienda-local": "barra", "generico": "barra", "clinica-consulta": "consulta", "fisioterapia-bienestar": "consulta", "gimnasio-entrenador": "pulso", "taller-automocion": "taller"}
        for viejo, nuevo in casos.items():
            self.assertEqual(esquema.resolver_plantilla(viejo, ""), nuevo, viejo)

    def test_resolver_plantilla_no_disponible_usa_sector(self):
        self.assertEqual(esquema.resolver_plantilla("inventada", "gimnasio-entrenador"), "pulso")
        self.assertEqual(esquema.resolver_plantilla("", "clinica-consulta"), "consulta")
        self.assertEqual(esquema.resolver_plantilla("inventada", ""), "mesa")

    def test_resolver_plantilla_tipos_raros(self):
        for template, sector in ((["mesa"], ""), ({"a": 1}, {}), ("", ["x"]), ("", {"tipo": ["x"]}), (None, None), (3, 4)):
            self.assertEqual(esquema.resolver_plantilla(template, sector), "mesa")

    def test_catalogo_completo(self):
        self.assertEqual(esquema.DISPONIBLES, ("mesa", "estudio", "consulta", "taller", "pulso", "barra"))
        self.assertEqual(list(esquema.MATRIX["plantillas"]), list(esquema.DISPONIBLES))

    def test_plantilla_elegida_gana_al_sector(self):
        c = dict(cliente("breaking-chain"), plantilla="barra")
        publico, faltan = pl.construir("breaking-chain", c, ENV)
        self.assertEqual(publico["template"], "barra")
        self.assertEqual(publico["familia"], "consola")
        self.assertEqual(publico["tenant_template"], c["template"])
        publico, _ = pl.construir("breaking-chain", dict(c, plantilla="inventada"), ENV)
        self.assertEqual(publico["template"], "mesa")

    def test_muestra_coincide_con_css(self):
        aqui = Path(pl.__file__).parent
        for n in esquema.DISPONIBLES:
            m = json.loads((aqui / "templates" / n / "template.json").read_text(encoding="utf-8"))["muestra"]
            css = (aqui / "templates" / n / "template.css").read_text(encoding="utf-8")
            for k, v in (("bg", "--t-bg"), ("ink", "--t-ink"), ("accent", "--t-accent")):
                self.assertIn(f"{v}: {m[k]};", css, n + k)

    def test_matrix_coherente(self):
        m = esquema.MATRIX
        for plan in m["planes"].values():
            self.assertEqual(sorted(plan["addons"]), sorted(m["addons"]))
        self.assertTrue(all(m["planes"]["impulso"]["addons"].values()))
        for alias, destino in m["alias"].items():
            self.assertIn(destino, m["planes"])
        self.assertEqual(sorted(m["plantilla_por_sector"]), sorted(m["sectores"]))
        self.assertTrue(set(m["plantilla_por_sector"].values()) <= set(esquema.DISPONIBLES))

    def test_comercial_sincronizado_y_vista_compartida(self):
        html = (pl.COMERCIAL / "index.html").read_text(encoding="utf-8")
        self.assertEqual(pl.sincronizar_comercial(html), html)
        with tempfile.TemporaryDirectory() as tmp:
            salida = Path(tmp)
            self.assertEqual(pl.construir_comercial(salida, ENV), [])
            self.assertFalse((salida / "automatik" / "demo").exists())
            self.assertTrue((salida / "automatik" / "movimiento.js").is_file())
            comercial = (salida / "automatik" / "index.html").read_text(encoding="utf-8")
            self.assertIn('"movimiento.js?v=', comercial)
            self.assertLess(comercial.index('"movimiento.js?v='), comercial.index('"comercial.js?v='))
            for rel in ("index.html", "movimiento.js", "agenda.js", "envio.js", "app.js", "fonts/inter.woff2", "templates/pulso/template.css", "templates/consulta/template.json"):
                self.assertTrue((salida / "automatik" / "vista" / rel).is_file(), rel)
            vista = json.loads((salida / "automatik" / "vista" / "config.json").read_text(encoding="utf-8"))
            self.assertEqual((vista["demo"], vista["nombre"], vista["template"]), (True, "Tu negocio", "mesa"))
            index = (salida / "automatik" / "vista" / "index.html").read_text(encoding="utf-8")
            self.assertIn('"movimiento.js?v=', index)
            self.assertNotIn("controles", index)
        for viejo in ("restaurante", "generico", "taller-automocion"):
            self.assertFalse((Path(pl.__file__).parent / "templates" / viejo).exists(), viejo)

    def test_comercial_css_objetivos_y_movimiento_reducido(self):
        css = (Path(pl.__file__).parent.parent / "commercial" / "comercial.css").read_text(encoding="utf-8")
        self.assertIn(".boton.compacto { min-height: 48px;", css)
        estilos = (Path(pl.__file__).parent / "styles.css").read_text(encoding="utf-8")
        self.assertIn("html:not([data-listo]) .intro, html:not([data-listo]) .tarjeta { visibility: hidden; }", estilos)
        self.assertIn(".linky-zona { position: relative; display: block; width: 100%; aspect-ratio: 320 / 340;", css)
        reducido = css[css.index("@media (prefers-reduced-motion: reduce)"):]
        self.assertIn(".flujo.visible .flujo-punto { animation: none; }", reducido)

    def test_tenant_template_conserva_sector_del_cliente(self):
        for slug in ("breaking-chain", "demo-peluqueria"):
            c = cliente(slug)
            publico = pl.construir(slug, c, ENV)[0]
            self.assertEqual((publico["template"], publico["tenant_template"]), (esquema.POR_SECTOR[c["template"]], c["template"]), slug)

    def test_texts_titular(self):
        self.assertEqual(esquema.validar({"texts": {"titular": "Tu mesa,\nhoy."}})[1], [])
        self.assertIn("texts.titular", esquema.validar({"texts": {"titular": "x" * 81}})[1])

    def test_colores_solo_rgb_o_rrggbb(self):
        for bueno in ("#abc", "#A1B2C3"):
            self.assertEqual(esquema.validar({"theme": {"accent": bueno}})[1], [], bueno)
            self.assertNotIn("branding.color_acento", pl.construir("breaking-chain", dict(cliente("breaking-chain"), branding={"color_acento": bueno}), ENV)[1])
        for malo in ("#abcd", "#AABBCCDD", "#12345", "abc"):
            self.assertIn("theme.accent", esquema.validar({"theme": {"accent": malo}})[1], malo)
            self.assertIn("branding.color_acento", pl.construir("breaking-chain", dict(cliente("breaking-chain"), branding={"color_acento": malo}), ENV)[1], malo)

    def test_bordes_de_campos_y_pildoras_contraste_3(self):
        def rgb(h):
            return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]

        def lum(c):
            c = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

        def ratio(a, b):
            x, y = sorted((lum(a), lum(b)), reverse=True)
            return (x + 0.05) / (y + 0.05)

        def mezcla(a, b, p):
            return [x * p + y * (1 - p) for x, y in zip(a, b)]

        def tokens(texto):
            return dict(re.findall(r"(--[a-z-]+):\s*(#[0-9A-Fa-f]{6});", texto))

        aqui = Path(pl.__file__).parent
        base = tokens((aqui / "styles.css").read_text(encoding="utf-8"))
        for n in esquema.DISPONIBLES:
            t = dict(base, **tokens((aqui / "templates" / n / "template.css").read_text(encoding="utf-8")))
            borde, sup, tinta = rgb(t["--t-borde"]), rgb(t["--t-surface"]), rgb(t["--t-ink"])
            campo = rgb(t["--t-campo"]) if "--t-campo" in t else mezcla(tinta, sup, 0.025)
            for fondo in (sup, campo, rgb(t["--t-bg"]), mezcla(tinta, sup, 0.045)):
                self.assertGreaterEqual(ratio(borde, fondo), 3, n)
        comercial = tokens((pl.COMERCIAL / "tokens-automatik.css").read_text(encoding="utf-8"))
        comercial.update(tokens((pl.COMERCIAL / "comercial.css").read_text(encoding="utf-8")))
        for fondo in ("--surface", "--bg"):
            self.assertGreaterEqual(ratio(rgb(comercial["--borde-control"]), rgb(comercial[fondo])), 3, fondo)
        css = (pl.COMERCIAL / "comercial.css").read_text(encoding="utf-8")
        self.assertIn("solid var(--borde-control); border-radius: var(--radius-pill)", css)
        self.assertIn("border: var(--line-thin) solid var(--borde-control); border-radius: var(--radius-md); background: var(--surface); color: var(--ink); font: var(--weight-regular)", css)

if __name__ == "__main__":
    unittest.main()
