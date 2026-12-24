import Foundation

/// La mesa de viáticos del demo: los tickets aprobados que esperan factura.
extension DemoBackend {
    func fxPorFacturar() -> DemoJSON {
        let gente = DemoData.team
        func ticket(_ id: Int, _ tipo: String, _ comercio: String, _ monto: Double, dias: Int, motivo: String, persona: Int) -> DemoJSON {
            let limite = String(DemoClock.iso(NxClock.now.addingTimeInterval(Double(dias) * 86_400)).prefix(10))
            return dj([
                "id": id, "tipo": tipo, "monto": monto, "estacionComercio": comercio,
                "fechaLimiteFacturacion": limite, "venceHoy": dias == 0, "archivos": [String](),
                "viatico": dj(["motivo": motivo, "User": dj(["nombre": gente[persona % gente.count].nombre])]),
            ])
        }
        return dj([
            "puedeFacturarTickets": true,
            "items": [
                ticket(9101, "GASOLINA", "G500 Reforma", 650, dias: 0, motivo: "Ruta de mantenimiento", persona: 1),
                ticket(9102, "ALIMENTACION", "Restaurante El Portal", 384.5, dias: 5, motivo: "Instalación en Angelópolis", persona: 2),
            ],
        ])
    }
}
