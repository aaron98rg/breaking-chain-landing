import copy
import json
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
        roto["template"] = "inexistente"
        faltan = pl.construir("demo-peluqueria", roto, ENV)[1]
        self.assertIn("nombre", faltan)
        self.assertTrue(any(f.startswith("template") for f in faltan))
        self.assertIn("LANDING_PUBLIC_KEY", pl.construir("demo-peluqueria", cliente("demo-peluqueria"), {"APPS_SCRIPT_WEBAPP_URL": ENV["APPS_SCRIPT_WEBAPP_URL"]})[1])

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

    def test_experiencias_de_todas_las_plantillas_son_validas(self):
        for sector in esquema.SECTORES:
            self.assertEqual(esquema.validar_experiencia(sector, esquema.plantilla_fusionada(sector)), [], sector)

    def test_experiencia_invalida_da_errores(self):
        p = {"reservas": {"campos": [{"name": "Fecha", "type": "date"}], "experiencia": {
            "pasos": [{"titulo": "x" * 61, "campos": ["Fecha", "Fantasma"]}],
            "controles": {"Fecha": "ruleta"},
            "extras": [{"name": "Notas", "label": "Notas", "type": "chips"}],
            "franjas_defecto": [["25:00", "26:00"]]}}}
        errores = esquema.validar_experiencia("x", p)
        for trozo in ("titulo", "Fantasma", "ruleta", "Notas", "franjas_defecto"):
            self.assertTrue(any(trozo in e for e in errores), trozo)

    def test_matrix_coherente(self):
        m = esquema.MATRIX
        for plan in m["planes"].values():
            self.assertEqual(sorted(plan["addons"]), sorted(m["addons"]))
        self.assertTrue(all(m["planes"]["impulso"]["addons"].values()))
        for alias, destino in m["alias"].items():
            self.assertIn(destino, m["planes"])

    def test_comercial_sincronizado_y_doce_demos(self):
        html = (pl.COMERCIAL / "index.html").read_text(encoding="utf-8")
        self.assertEqual(pl.sincronizar_comercial(html), html)
        self.assertEqual(set(pl.DEMOS), set(esquema.SECTORES))
        self.assertEqual(len(esquema.SECTORES), 12)
        for sector in esquema.SECTORES:
            self.assertTrue((Path(pl.__file__).parent / "templates" / sector / "template.json").exists(), sector)


if __name__ == "__main__":
    unittest.main()
