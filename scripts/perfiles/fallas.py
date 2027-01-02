"""Las mismas tareas del día (`tareas.py`), pero con lo que pasa en la calle: sesión vencida, servidor caído, respuesta perdida, señal que
se corta, doble toque. Las hacen igual Android e iPhone; `averias.py` provoca cada falla.
    python fallas.py > fallas.json
Con FALLAS_VUELTA=1 o 2 a cada tarea le toca otra de las tres fallas del final.

Pasos nuevos, además de los de `tareas.py`: ("averia", modo) · ("dice", ""): tras una falla la app sigue viva y lo dice con palabras
que se entienden · ("otra", lo que se ve si no salió, clase de toque, botón): vuelve a tocar · ("doble", clase de toque, botón)
· ("espera", segundos) · ("verifica", cuántos pasos llevan a la pantalla): desde aquí se comprueba el resultado; si no se ve, vuelve a entrar.
· ("repuesta", ""): ya no quedan avisos de error.
"""
import json
import os

from tareas import CON_CAMARA, MODULO, TAREAS

VUELTA = int(os.environ.get("FALLAS_VUELTA") or 0)
# Llegan a una pantalla y no mandan nada.
SOLO_LLEGAN = {"Llegar a comprobar un viático", "Llegar a corregir la asistencia de alguien", "Pedir un permiso", "Asignarse una actividad",
               "Guardar una factura en borrador", "Llegar a cambiar un parámetro", "Llegar a cambiar a quién le suena un área", "Llegar a cambiar quién firma", "Llegar a enviar una cotización",
               # Se queda en el teléfono hasta «Mandar el plan».
               "Agregar al plan de mañana"}

VENTAS = ["Cotizaciones", "Documentos", "Aprobaciones", "Supervisión", "Desempeño", "Almacén", "Herramientas", "Vehículos", "Reuniones", "Viáticos"]
MODULOS = {
    "qa.campo": ["Servicios", "Desempeño", "Herramientas", "Vehículos", "Reuniones", "Viáticos"],
    "qa.soporte": ["Servicios", "Herramientas", "Viáticos"],
    "qa.diseno": ["Desempeño", "Herramientas", "Vehículos"],
    "operaciones": ["Proyectos", "Servicios", "Comercial", *VENTAS],
    "direccion.operaciones": ["Proyectos", "Aprobaciones", "Supervisión", "Desempeño"],
    "qa.arquitecto": ["Proyectos", "Documentos", "Cotizaciones"],
    "lizeth.antonio": ["Aprobaciones", "Vehículos", "Viáticos", "Almacén"],
    "tere.garcia": ["Aprobaciones", "Supervisión", "Desempeño", "Nómina", "Usuarios"],
    "administracion.ventas": ["Aprobaciones", "Herramientas", "Almacén"],
    "daniela.hernandez": ["Comercial", "Cotizaciones", "Facturación", "Gastos"],
    "gerencia": ["Ventas", "Aprobaciones", "Nómina", "Gastos", "Facturación", "Usuarios", "Control"],
    "finanzas": ["Facturación", "Gastos", "Viáticos"],
}
PESTANAS = [("Actividades", r"^Actividades(,|$)"), ("Asistencia", r"^Asistencia$"), ("Chat", r"^Chat(,|$)")]


# En iPhone una decisión que no pasó se dice en una alerta: hay que cerrarla para seguir.
DICE = [("dice", ""), ("si", r"^Entendido$")]


def con_fallas(numero, nombre, pasos):
    if nombre in SOLO_LLEGAN or nombre.startswith("Ver "):
        return [("averia", "vencida"), *pasos]
    # Cuántos pasos llevan a donde se ve el resultado; lo que siguió a la cámara se ve en las evidencias de la actividad.
    vista = 2 if pasos[0] == MODULO("")[0] else 4 if pasos[0] == CON_CAMARA else 1
    if nombre == "Subir la evidencia de una actividad":
        # La foto se toma sin señal: tiene que quedarse en el teléfono y subir sola.
        foto = next(i for i, p in enumerate(pasos) if p[1].startswith("^Tomar foto"))
        return [("averia", "vencida"), *pasos[:foto], ("averia", "corte"), *pasos[foto:-1], ("dice", ""), ("averia", "bien"), ("espera", "36"), ("verifica", "3"), pasos[-1]]
    i = max(n for n, p in enumerate(pasos) if p[0] in ("toca", "abajo"))
    clase, boton = pasos[i]
    fin = i + 1
    while fin < len(pasos) and pasos[fin][0] == "si":
        fin += 1
    confirma, comprueba = pasos[i + 1:fin], pasos[fin:]
    # «Cancelar» solo está con la hoja abierta: el error pudo dejar fuera de la vista el campo que se busca.
    abierta = next((f"{p[1]}|^Cancelar$" for p in comprueba if p[0] == "no"), boton)
    # Aprobar espera 5 s por si alguien lo deshace: la falla se ve cuando sale.
    sale = [("espera", "6")] if any("|Deshacer)" in p[1] for p in comprueba) else []
    if nombre.startswith("Asignar "):
        # Lo dice un aviso que se va a los segundos, y «Asignar» también está en la lista: cuenta que la hoja se cerró.
        abierta, comprueba = r"^Cancelar$", [("no", r"^Cancelar$")]
    # Lo que se mandó antes con foto y ubicación tiene que haber salido: la falla es para el último toque.
    foto = [("espera", "25")] if any("Obturador" in p[1] for p in pasos[1:i]) else []
    antes = [("averia", "vencida"), *pasos[:i], *foto, ("averia", "caido"), pasos[i], *confirma, *sale, *DICE]
    otra = [("otra", abierta, clase, boton), *confirma]
    falla = ("perdida", "doble", "corte")[(numero + VUELTA) % 3]
    if falla == "doble":
        medio = [("averia", "lento"), ("doble", clase, boton), *confirma, *sale, ("espera", "10"), ("averia", "bien")]
    else:
        medio = [("averia", falla), pasos[i], *confirma, *sale, *DICE, ("averia", "bien"), *otra, ("espera", "34")]
    return [*antes, *medio, ("verifica", str(vista)), *comprueba]


def sin_servidor(nombre, llegar):
    return (f"Sin servidor: {nombre}", [*llegar[:-1], ("averia", "lecturas"), llegar[-1], ("espera", "3"), ("dice", ""), ("averia", "bien"),
                                       ("si", r"^(Reintentar|Volver a intentar|Intentar de nuevo)$"), ("espera", "4"), ("repuesta", "")])


FALLAS = {
    cuenta: [(nombre, con_fallas(n, nombre, pasos)) for n, (nombre, pasos) in enumerate(lista)]
    + [sin_servidor(nombre, [("toca", patron)]) for nombre, patron in PESTANAS if not (cuenta in ("lizeth.antonio", "tere.garcia") and nombre != "Chat")]
    + [sin_servidor(nombre, MODULO(nombre)) for nombre in MODULOS[cuenta]]
    for cuenta, lista in TAREAS.items()
}

if __name__ == "__main__":
    print(json.dumps({cuenta: [{"nombre": n, "pasos": [list(p) for p in pasos]} for n, pasos in lista] for cuenta, lista in FALLAS.items()}, ensure_ascii=False))
