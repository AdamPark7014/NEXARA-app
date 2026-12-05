import Foundation

// Perfil v2 en la demostración (dirección v2, punto 6): la semana en barras L–V.
//
// - «Tu semana» sale de `GET attendance/range` (lo propio). El demo ya lo contestaba vacío (solo servía para las
//   faltas justificadas); aquí se le suman los días de la semana en curso: lo que ya checó cada día (entradas y
//   salidas de `historicPunches`, que son las mismas de Asistencia) y, hoy, lo que lleva desde las 08:52 hasta las
//   09:41. Así la gráfica cuadra con «Asistencia» y con el reloj fijo del demo.
// - «Tus aprobaciones» (`workflow/mi-firma`) y «Cuando no esté» (`workflow/delegaciones/*`) se contestan en
//   `DemoFixtures+Delegaciones`.

extension DemoStore {
    /// `GET attendance/range` propio con las horas de cada día del rango (`days` en la raíz, como lo manda el API
    /// para una sola persona). Los días que aún no llegan, los de descanso y las faltas sueltas no traen renglón.
    func fxPerfilRangoPropio(from: String, to: String, now: Date) -> DemoJSON {
        var json = fxAttendanceRange(from: from, to: to)
        guard let inicio = DemoClock.startOfDay(from) else { return json }
        let hoy = DemoClock.day(now)
        var dias: [DemoJSON] = []
        var total = 0
        for desplazamiento in 0..<7 {
            guard let fecha = NxFormat.calendar.date(byAdding: .day, value: desplazamiento, to: inicio) else { continue }
            let clave = DemoClock.day(fecha)
            if clave > to { break }
            var minutos = 0
            var abierto = false
            if clave == hoy {
                if let entrada = myEntry {
                    minutos = DemoClock.minutes(from: entrada, to: myExit ?? now)
                    abierto = myExit == nil
                }
            } else if clave < hoy, let par = historicPunches(day: clave, personId: DemoMode.meId) {
                minutos = DemoClock.minutes(from: par.entry, to: par.exit)
            }
            guard minutos > 0 else { continue }
            dias.append(dj(["date": clave, "totalMinutes": minutos, "isOpen": abierto]))
            total += minutos
        }
        json["days"] = dias
        json["totalMinutes"] = total
        return json
    }
}
