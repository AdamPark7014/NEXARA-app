import Foundation

/// Demo de los préstamos de vehículos: quién trae cada unidad (`vehicles/estatus`) y la flotilla para pedir con fecha.
extension DemoStore {
    func routePrestamos(method: String, parts: [String]) -> DemoRespuesta? {
        guard parts.first == "vehicles", parts.count >= 2 else { return nil }
        if method == "GET", parts[1] == "estatus" {
            return (200, dj(["vehiculos": prestamosFilas(), "acceso": dj(["gestiona": true, "inventario": true])]))
        }
        if method == "POST", parts[1] == "prestamos", parts.last == "liberar", parts.contains("61") { vehicleAssigned = false }
        // Pedir más tiempo, extender, asignar y reportar se aceptan; el demo no lleva su historial.
        return method == "POST" && ["prestamos", "unidades"].contains(parts[1]) && parts.last != "gasolina" ? (200, dj(["ok": true])) : nil
    }

    /// `GET asignaciones/opciones` y `GET asignaciones/personas/:id/actividades`: a quién y a qué trabajo se le asigna.
    func fxAsignaciones(_ parts: [String]) -> Any {
        if parts.last == "recursos" {
            return [
                dj(["tipo": "viatico", "id": 401, "titulo": "Comida en sitio", "detalle": "\(DemoData.person(102).nombre) · $300.00", "estado": "Por depositar", "tono": "info"]),
                dj(["tipo": "herramienta", "id": 402, "titulo": "Taladro inalámbrico", "detalle": DemoData.person(102).nombre, "estado": "Apartada", "tono": "info"]),
            ]
        }
        if parts.last == "actividades" {
            return [
                dj(["id": 9001, "folio": "NEX-AN-5154", "titulo": "Revisión de cámaras", "fecha": iso(180), "de": "Hotel Casa Azul", "responsable": DemoData.person(102).nombre]),
                dj(["id": 9002, "folio": "NEX-AN-5161", "titulo": "Instalar control de acceso", "fecha": iso(1620), "de": "Clínica Santa Elena", "responsable": DemoData.person(103).nombre]),
            ]
        }
        return dj([
            "puede": dj(["vehiculo": true, "viatico": true, "herramienta": true, "material": true]),
            "solicitarA": dj(["id": 102, "nombre": DemoData.person(102).nombre]),
            "personas": [102, 103, 104].map { id -> DemoJSON in
                dj(["id": id, "nombre": DemoData.person(id).nombre, "puesto": DemoData.person(id).puesto])
            },
        ])
    }

    func fxFlotillaPedible() -> [DemoJSON] {
        [
            dj(["id": 12, "nombre": "Nissan NP300", "placas": "DEM-456-B", "disponible": true]),
            dj(["id": 13, "nombre": "Chevrolet Aveo", "placas": "DEM-789-C", "disponible": true]),
            dj(["id": 14, "nombre": "Toyota Hilux", "placas": "DEM-321-D", "disponible": false, "ocupadoHasta": iso(1500)]),
        ]
    }

    private func prestamosFilas() -> [DemoJSON] {
        func persona(_ id: Int) -> DemoJSON { dj(["id": id, "nombre": DemoData.person(id).nombre, "telefono": "222 555 01\(id % 100)"]) }
        return [
            dj([
                "id": 14, "nombre": "Toyota Hilux", "placas": "DEM-321-D", "estado": "PRESTADO", "prestamoId": 63,
                "conQuien": persona(102), "destinoNombre": "Clínica Santa Elena", "desde": iso(-1500), "hasta": iso(180),
                "extension": dj(["hasta": iso(1620), "motivo": "Falta colocar dos cámaras y termino mañana."]),
            ]),
            dj([
                "id": 11, "nombre": "Ford Ranger", "placas": "DEM-123-A", "estado": "PRESTADO", "prestamoId": 61,
                "conQuien": persona(104), "destinoNombre": "Hotel Casa Azul", "desde": iso(-45), "hasta": iso(300),
            ]),
            dj(["id": 12, "nombre": "Nissan NP300", "placas": "DEM-456-B", "estado": "DISPONIBLE"]),
            dj(["id": 13, "nombre": "Chevrolet Aveo", "placas": "DEM-789-C", "estado": "DISPONIBLE"]),
        ]
    }
}
