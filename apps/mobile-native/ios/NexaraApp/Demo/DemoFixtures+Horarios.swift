import Foundation

// Horarios de la demostración (`GET attendance/horarios/mio` y `GET attendance/horarios`). La jornada de
// la empresa del demo es de 09:00 a 18:00 de lunes a viernes: quien entró entre 08:45 y 09:05 llegó a su hora.

extension DemoStore {
    static let horarioEntrada = "09:00"
    static let horarioSalida = "18:00"

    /// El día `AAAA-MM-DD` del demo: ¿es de lunes a viernes?
    private func diaLaborable(_ fecha: String) -> Bool {
        guard let dia = DemoClock.date(fromDay: fecha) else { return true }
        let semana = NxFormat.calendar.component(.weekday, from: dia)
        return semana != 1 && semana != 7
    }

    private func diaDeHorario(_ fecha: String) -> DemoJSON {
        let laborable = diaLaborable(fecha)
        var json = dj([
            "fecha": fecha,
            "programado": false,
            "trabaja": laborable,
            "extraMin": 0,
        ])
        if laborable {
            json["horario"] = dj(["horaEntrada": DemoStore.horarioEntrada, "horaSalida": DemoStore.horarioSalida])
        } else {
            json["horario"] = NSNull()
        }
        return json
    }

    /// Los días `desde`…`hasta` (ambos `AAAA-MM-DD`, máximo 31) como lista de días de horario.
    private func diasDeHorario(desde: String, hasta: String) -> [DemoJSON] {
        guard let inicio = DemoClock.date(fromDay: desde) else { return [] }
        let total = min(DemoClock.daysBetween(desde, hasta), 31)
        var dias: [DemoJSON] = []
        for desplazamiento in 0..<total {
            guard let fecha = NxFormat.calendar.date(byAdding: .day, value: desplazamiento, to: inicio) else { continue }
            dias.append(diaDeHorario(DemoClock.day(fecha)))
        }
        return dias
    }

    /// `GET attendance/horarios/mio`.
    func fxHorariosMio(desde: String, hasta: String) -> DemoJSON {
        dj([
            "hoy": DemoClock.day(epoch),
            "entradaHoyAt": isoOrNull(myEntry),
            "dias": diasDeHorario(desde: desde, hasta: hasta),
        ])
    }

    /// `GET attendance/horarios` (el equipo en un día).
    func fxHorariosEquipo(dia: String) -> DemoJSON {
        let personas: [DemoJSON] = DemoData.team.map { persona in
            dj([
                "id": persona.id,
                "nombre": persona.nombre,
                "puesto": persona.puesto,
                "puedeProgramar": true,
                "entradaHoyAt": isoOrNull(clockIn(for: persona.id)),
                "dias": diasDeHorario(desde: dia, hasta: dia),
            ])
        }
        return dj([
            "hoy": DemoClock.day(epoch),
            "personas": personas,
        ])
    }
}
