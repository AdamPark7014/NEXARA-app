import Foundation

/// El reloj de la app: lo que antes era `Date()` cuando se quería decir «ahora».
///
/// Fuera del demo es el reloj real. En el modo demostración es el del demo (`DemoClock`): una mañana
/// fija, hoy a las 09:41 de México, congelada en capturas y pruebas de interfaz (en las pruebas unitarias
/// el reloj sigue siendo el real: ver `DemoClock.esVirtual`). Todo lo que compare un instante
/// contra «ahora» (cronómetros, «hace 5 min», «hoy / ayer», atrasadas, jornada abierta) debe leer
/// `NxClock.now` en lugar de `Date()`; si no, en el demo se contradice con los datos, que viven en
/// el reloj del demo.
///
/// Dos formas de usarlo:
///  - `NxClock.now` donde la pantalla o la regla toma «ahora» por su cuenta.
///  - `NxClock.resolve(ahora)` donde «ahora» llega como parámetro y la vista que llama lo saca de un
///    `TimelineView` o de un valor por omisión `Date()` (el reloj real): en el demo se ignora lo que llega
///    y se usa el del demo; fuera del demo devuelve el parámetro tal cual.
///
/// Lo que NO debe pasar por aquí: marcas de tiempo técnicas (caducidad de sesión, cola sin conexión,
/// espaciado de peticiones, GPS), que siguen en el reloj real.
enum NxClock {
    /// «Ahora» de la app.
    static var now: Date {
        DemoMode.isActive && DemoClock.esVirtual ? DemoClock.now : Date()
    }

    /// El «ahora» que debe usar una regla que lo recibe como parámetro (ver arriba).
    static func resolve(_ proposed: Date) -> Date {
        DemoMode.isActive && DemoClock.esVirtual ? DemoClock.now : proposed
    }

    /// Hoy a las 00:00 de México.
    static var startOfToday: Date {
        NxFormat.calendar.startOfDay(for: now)
    }
}
