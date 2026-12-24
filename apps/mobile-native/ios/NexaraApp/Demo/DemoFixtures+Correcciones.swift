import Foundation

/// «Corregir» en el demo: la jornada, la comida y la reunión traen algo que corregir; lo demás, nada (el botón no sale).
extension DemoBackend {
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
