import Foundation

// Días festivos de la demostración (`GET festivos/mio`). Por omisión no hay festivo hoy: la ruta
// contesta `null` y «Mi día» se ve normal. Con `NEXARA_DEMO_FESTIVO=descansa|labora` hoy es un
// «Descanso obligatorio» del tipo pedido (el día de hoy es el real de México: no se le pone el nombre
// de una fiesta que no cae hoy), con los datos de las capturas de Android (`CapturasMiDiaTest`:
// horario 10:00–14:00, pago doble y la nota de dirección), y Navidad y Año Nuevo en los próximos.

extension DemoStore {
    /// Nombre del festivo de hoy en el demo: no afirma una fecha (hoy es el día real de México, no una fecha fija).
    static let nombreFestivoDeHoy = "Descanso obligatorio"

    /// El festivo de hoy pedido por `DemoMode.festivoHoy`; nil = la ruta contesta `null`.
    func fxFestivosMio() -> DemoJSON? {
        guard let modo = DemoMode.festivoHoy else { return nil }
        // El mismo «hoy» de México con el que la pantalla decide si la respuesta cuenta.
        let hoy = AttendanceClock.today()
        let labora = modo == "labora"
        var festivoHoy = festivoDemo(hoy, nombre: Self.nombreFestivoDeHoy, trabaja: labora)
        // Hoy cae en un día hábil cualquiera (el 4 de diciembre en las capturas): no hay festivo de ley ese día,
        // así que es un día que da la empresa. Navidad y Año Nuevo, en «Próximos», sí son de ley.
        festivoHoy["origen"] = "EMPRESA"
        if labora {
            festivoHoy["como"] = dj([
                "trabaja": true,
                "horario": dj(["entrada": "10:00", "salida": "14:00"]),
                "pagoDoble": true,
            ])
            festivoHoy["nota"] = "Cerramos la entrega del corporativo. Quien abre la bodega llega a las 09:45."
        }
        return dj([
            "hoy": hoy,
            "festivoHoy": festivoHoy,
            "proximos": [
                festivoDemo(siguienteFecha(mes: 12, dia: 25, despuesDe: hoy), nombre: "Navidad", trabaja: false),
                festivoDemo(siguienteFecha(mes: 1, dia: 1, despuesDe: hoy), nombre: "Año Nuevo", trabaja: false),
            ],
        ])
    }

    /// Un festivo de ley sin horario propio ni nota.
    private func festivoDemo(_ fecha: String, nombre: String, trabaja: Bool) -> DemoJSON {
        dj([
            "fecha": fecha,
            "nombre": nombre,
            "origen": "LEY",
            "finDeSemana": esFinDeSemana(fecha),
            "nota": NSNull(),
            "como": dj(["trabaja": trabaja, "horario": NSNull(), "pagoDoble": false]),
        ])
    }

    /// `GET festivos` y `PUT|DELETE festivos/:fecha`: dos de ley y lo que se marque en la sesión.
    func routeCalendarioFestivos(method: String, fecha: String?, json: DemoJSON) -> DemoJSON {
        let hoy = AttendanceClock.today()
        let ley = [(12, 25, "Navidad"), (1, 1, "Año Nuevo")].map { mes, dia, nombre -> DemoJSON in
            let f = siguienteFecha(mes: mes, dia: dia, despuesDe: hoy)
            return dj([
                "fecha": f, "nombre": nombre, "origen": "LEY", "modo": "NO_SE_LABORA", "personas": [Int](),
                "pagoDoble": true, "avisar": true, "guardado": false, "finDeSemana": esFinDeSemana(f),
            ])
        }
        if let fecha, method == "PUT" {
            var dia = json
            let deLey = ley.first { $0["fecha"] as? String == fecha }
            dia["fecha"] = fecha
            dia["origen"] = deLey == nil ? "EMPRESA" : "LEY"
            if let nombre = deLey?["nombre"] { dia["nombre"] = nombre }
            dia["guardado"] = true
            dia["finDeSemana"] = esFinDeSemana(fecha)
            festivosMarcados[fecha] = dia
            return dia
        }
        if let fecha, method == "DELETE" {
            let quitado = festivosMarcados.removeValue(forKey: fecha) != nil
            return dj(["quitado": quitado, "fecha": fecha])
        }
        let sinCambios = ley.filter { festivosMarcados[$0["fecha"] as? String ?? ""] == nil }
        let items = (sinCambios + Array(festivosMarcados.values))
            .sorted { ($0["fecha"] as? String ?? "") < ($1["fecha"] as? String ?? "") }
        return dj([
            "hoy": hoy, "puedeEditar": true, "items": items,
            "personas": [dj(["id": 9001, "nombre": "Ana López", "puesto": "Técnica"]), dj(["id": 9002, "nombre": "Carlos Méndez", "puesto": "Técnico"])],
        ])
    }

    /// La siguiente fecha `AAAA-MM-DD` con ese mes y día, después de `hoy` (este año o el que sigue).
    private func siguienteFecha(mes: Int, dia: Int, despuesDe hoy: String) -> String {
        let anio = Int(hoy.prefix(4)) ?? 2026
        let esteAnio = String(format: "%04d-%02d-%02d", anio, mes, dia)
        // Las fechas ISO se comparan bien como texto.
        return esteAnio > hoy ? esteAnio : String(format: "%04d-%02d-%02d", anio + 1, mes, dia)
    }

    private func esFinDeSemana(_ fecha: String) -> Bool {
        guard let fechaDia = AttendanceClock.date(fromDay: fecha) else { return false }
        let semana = AttendanceClock.calendar.component(.weekday, from: fechaDia)
        return semana == 1 || semana == 7
    }
}
