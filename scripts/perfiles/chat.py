"""Mensajes de video y stickers del chat, usados como los usa la persona, con lo que pasa en la calle.
    python chat.py > chat.json   (las de iPhone: su simulador no tiene cámara, así que solo stickers)

Pasos nuevos, además de los de `tareas.py` y `fallas.py`: ("mantiene", patrón): lo deja apretado · ("galeria", archivo): pone una foto en el
teléfono. Solo Android: ("adb", orden) · ("abre", ""): cierra la app y la vuelve a abrir · ("punto", "x,y" en % de la pantalla): mientras graba,
la pantalla no se está quieta y Android no deja leerla · ("nomando", ruta): nada salió a esa ruta en esta tarea · ("limpio", ""): no quedó
en el teléfono ninguna grabación de esta tarea · ("mueve", ""): lo que se ve cambia, o sea que el video corre.
"""
import json

SALA = [("toca", r"^Chat(,|$)"), ("toca", r"^#? ?[Gg]eneral(,|\.|$)")]
GRABAR = [*SALA, ("mantiene", r"^Tomar una foto$")]
TERMINAR, CANCELAR_GRABANDO = ("punto", "50,84.7"), ("punto", "50,91.7")
STICKERS = [*SALA, ("toca", r"^Stickers$")]
SUBIR, MANDAR = r"/chat/upload", r"/chat/channels/[^/]+/messages"
PERMISOS = ("CAMERA", "RECORD_AUDIO")
APP = "mx.nexara.mobile.nativeapp"
QUITAR_PERMISOS = [("adb", f"pm {que} {APP} android.permission.{p}{marca}") for p in PERMISOS for que, marca in (("revoke", ""), ("clear-permission-flags", " user-set user-fixed"))]
DAR_PERMISOS = [("adb", f"pm grant {APP} android.permission.{p}") for p in PERMISOS]
NEGAR = [("si", r"^(No permitir|Don.t allow)$"), ("si", r"^(No permitir|Don.t allow|No permitir ni volver a preguntar)$")]
FOTO = [("galeria", "prueba.png"), ("toca", r"^Crear( un sticker desde una foto)?$"), ("espera", "6"), ("toca", r"^(Se tomó|Foto toma|Photo t|Foto,|Photo,|Foto del|Fotografía|Imagen,|Image,)")]

VIDEO = [
    ("Mandar un mensaje de video y verlo", [*GRABAR, ("espera", "10"), TERMINAR, ("ve", r"^Enviar$"), ("ve", r"^0:\d\d de 1:00$"), ("toca", r"^Enviar$"),
        ("ve", r"^Mensaje de video, dura 0:"), ("toca", r"^Mensaje de video, dura 0:"), ("mueve", ""), ("no", r"No se pudo ver")]),
    ("Grabar se detiene solo al minuto", [*GRABAR, ("espera", "75"), ("ve", r"^(0:59|1:00) de 1:00$"), ("toca", r"^Enviar$"), ("ve", r"^Mensaje de video, dura (0:59|1:00)")]),
    ("Cancelar mientras graba", [*GRABAR, ("espera", "8"), CANCELAR_GRABANDO, ("ve", r"^Tomar una foto$"), ("nomando", SUBIR), ("limpio", "")]),
    ("Cancelar después de grabar", [*GRABAR, ("espera", "8"), TERMINAR, ("ve", r"^Enviar$"), ("toca", r"^Cancelar$"), ("ve", r"^Tomar una foto$"), ("nomando", SUBIR), ("limpio", "")]),
    ("Repetir y mandar el segundo", [*GRABAR, ("espera", "8"), TERMINAR, ("toca", r"^Repetir$"), ("toca", r"^Grabar$"), ("espera", "4"), TERMINAR, ("toca", r"^Enviar$"), ("no", r"^Repetir$"), ("ve", r"^Mensaje de video, dura 0:")]),
    ("Cambiar de cámara", [*GRABAR, ("espera", "8"), TERMINAR, ("toca", r"^Repetir$"), ("toca", r"^Cambiar de cámara$"), ("toca", r"^Grabar$"), ("espera", "4"), TERMINAR, ("ve", r"^Enviar$")]),
    ("Mandar sin señal y reintentar", [*GRABAR, ("espera", "8"), TERMINAR, ("ve", r"^Enviar$"), ("averia", "corte"), ("toca", r"^Enviar$"), ("ve", r"^Tu mensaje de video no se envió$"), ("dice", ""),
        ("averia", "bien"), ("espera", "5"), ("toca", r"^Reintentar$"), ("no", r"^Tu mensaje de video no se envió$"), ("ve", r"^Mensaje de video, dura 0:")]),
    ("Mandar con el servidor caído y descartar", [*GRABAR, ("espera", "8"), TERMINAR, ("ve", r"^Enviar$"), ("averia", "caido"), ("toca", r"^Enviar$"), ("ve", r"^Tu mensaje de video no se envió$"), ("dice", ""),
        ("averia", "bien"), ("toca", r"^Descartar$"), ("no", r"^Tu mensaje de video no se envió$"), ("limpio", "")]),
    ("Mandar con señal lenta", [*GRABAR, ("espera", "8"), TERMINAR, ("ve", r"^Enviar$"), ("averia", "lento"), ("toca", r"^Enviar$"), ("espera", "10"), ("ve", r"^Mensaje de video, dura 0:")]),
    ("Negar cámara y micrófono", [*QUITAR_PERMISOS, ("abre", ""), *GRABAR, *NEGAR, ("ve", r"^Para grabar hace falta el permiso"), ("toca", r"^Dar permiso$"), *NEGAR,
        ("ve", r"está negado\. Actívalo en Ajustes"), ("ve", r"^Abrir Ajustes$"), ("toca", r"^Cancelar$"), ("ve", r"^Tomar una foto$"), ("nomando", SUBIR)]),
    ("Dar el permiso y grabar", [*QUITAR_PERMISOS, ("abre", ""), *GRABAR, ("si", r"^(Mientras la app está en uso|Mientras se usa la app|While using the app)$"), ("si", r"^(Mientras la app está en uso|Mientras se usa la app|While using the app)$"),
        ("espera", "8"), TERMINAR, ("ve", r"^Enviar$"), *DAR_PERMISOS]),
]
STICKER = [
    ("Crear un sticker y mandarlo", [*STICKERS, *FOTO, ("ve", r"^La parte de la foto"), ("toca", r"^Círculo$"), ("abajo", r"^Crear( sticker)?$"), ("ve", r"^Mandar mi sticker 1$"), ("toca", r"^Mandar mi sticker 1$"), ("ve", r"^Sticker$")]),
    ("Guardar un sticker de la conversación", [*SALA, ("mantiene", r"^Sticker$"), ("toca", r"^Guardar en mis stickers$"), ("toca", r"^Stickers$"), ("ve", r"^Mandar mi sticker 1$")]),
    ("Crear un sticker sin señal", [*STICKERS, *FOTO, ("averia", "corte"), ("abajo", r"^Crear( sticker)?$"), ("dice", ""), ("averia", "bien"), ("espera", "3"), ("abajo", r"^Crear( sticker)?$"), ("ve", r"^Mandar mi sticker 2$")]),
    ("Mandar un sticker con el servidor caído", [*STICKERS, ("averia", "caido"), ("toca", r"^Mandar mi sticker 1$"), ("dice", "")]),
    ("Mandar un sticker y perder la respuesta", [*STICKERS, ("averia", "perdida"), ("toca", r"^Mandar mi sticker 1$"), ("averia", "bien"), ("espera", "8"), ("ve", r"^Sticker$")]),
    ("Quitar mis stickers", [*STICKERS, ("toca", r"^Editar$"), *[("si", r"^Quitar mi sticker 1$")] * 4, ("no", r"^Quitar mi sticker"), ("ve", r"^Hazlos con tus fotos")]),
]
TAREAS = {"qa.campo": VIDEO + STICKER}

if __name__ == "__main__":
    print(json.dumps({"qa.campo": [{"nombre": n, "pasos": [list(p) for p in pasos]} for n, pasos in STICKER]}, ensure_ascii=False))
