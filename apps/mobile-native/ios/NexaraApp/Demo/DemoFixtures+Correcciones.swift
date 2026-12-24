import Foundation

/// «Corregir» en el demo: la jornada, la comida y el permiso traen algo que corregir; lo demás, nada (el botón no sale).
extension DemoStore {
    func routeCorrecciones(method: String, parts: [String]) -> DemoJSON {
        if method == "POST" {
            return dj(["estado": "hecho", "mensaje": "Listo, quedó corregido."])
        }
        let modulo = parts.count >= 2 ? parts[1] : ""
        switch modulo {
        case "asistencia":
            return fxCorrecciones(titulo: "Tu jornada", opciones: [
                fxOpcionCorreccion(clave: "hora-entrada", titulo: "Corregir la hora de entrada", boton: "Pedir corrección", hora: "08:52"),
            ])
        case "comida":
            return fxCorrecciones(titulo: "Comida", opciones: [
                fxOpcionCorreccion(clave: "hora-salida", titulo: "Corregir la hora de salida", boton: "Pedir corrección", hora: "15:04"),
            ])
        case "permiso":
            var regresar = fxOpcionCorreccion(clave: "regresar", titulo: "Regresar a pendiente", boton: "Regresar a pendiente", hora: "")
            regresar["detalle"] = "Se quita la respuesta y se vuelve a decidir."
            regresar["modo"] = "directo"
            regresar["campos"] = [DemoJSON]()
            return fxCorrecciones(titulo: "Permiso", opciones: [regresar])
        case "kit":
            var revision = fxOpcionCorreccion(clave: "quitar-revision", titulo: "La última revisión está mal", boton: "Quitar revisión", hora: "")
            revision["detalle"] = "Se quita para que la registres otra vez."
            revision["modo"] = "directo"
            revision["campos"] = [DemoJSON]()
            return fxCorrecciones(titulo: "Herramienta del kit", opciones: [revision])
        case "recepcion":
            var deshacer = fxOpcionCorreccion(clave: "deshacer-recepcion", titulo: "Se recibió mal", boton: "Deshacer recepción", hora: "")
            deshacer["detalle"] = "Las piezas salen del almacén y la orden vuelve a esperarlas, para que la recibas otra vez."
            deshacer["modo"] = "directo"
            deshacer["destructiva"] = true
            deshacer["campos"] = [DemoJSON]()
            return fxCorrecciones(titulo: "GR-000013 de PO-000019", opciones: [deshacer])
        default:
            return fxCorrecciones(titulo: "Corregir", opciones: [])
        }
    }

    private func fxCorrecciones(titulo: String, opciones: [DemoJSON]) -> DemoJSON {
        dj(["titulo": titulo, "motivoMinimo": 10, "opciones": opciones, "solicitudes": [DemoJSON]()])
    }

    private func fxOpcionCorreccion(clave: String, titulo: String, boton: String, hora: String) -> DemoJSON {
        dj([
            "clave": clave,
            "titulo": titulo,
            "detalle": "Pon la hora que de verdad fue.",
            "boton": boton,
            "destructiva": false,
            "modo": "pedir",
            "aQuien": "tu jefe",
            "pideMotivo": true,
            "campos": [dj(["clave": "hora", "tipo": "hora", "etiqueta": "Hora correcta", "obligatorio": true, "valor": hora])],
        ])
    }
}
