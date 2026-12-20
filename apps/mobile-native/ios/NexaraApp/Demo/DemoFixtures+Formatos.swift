import Foundation

// La salida de la jornada y «Asignar actividad» con formato de la demostración (Programa Velocidad Core, Ola 3).

extension DemoStore {
    // MARK: Salida de la jornada

    /// `GET attendance/salida/riesgo`: el reloj que corre y lo ya empezado que vence hoy. Con el mundo del demo
    /// (hoy 09:41) corre AN-0156, que va en tiempo: salir detiene su reloj, pero ninguna actividad ha pasado de su
    /// hora límite, así que nada queda «No cumplida». Solo entra en `porCerrar` lo que ya venció hoy.
    func fxRiesgoSalida(now: Date) -> DemoJSON {
        let hoy = DemoClock.day(now)
        let abiertas = openOrder.compactMap { activity($0) }.filter { !isClosed($0) }
        func fila(_ a: DemoActivity) -> DemoJSON {
            dj(["id": a.id, "folio": a.folio, "titulo": a.titulo])
        }
        var corriendo: [DemoJSON] = []
        var porCerrar: [DemoJSON] = []
        for a in abiertas {
            if (sesionJSON(a)["enCurso"] as? Bool) == true {
                corriendo.append(fila(a))
                let tope = at(topeMin(a))
                if DemoClock.day(tope) == hoy && tope <= now { porCerrar.append(fila(a)) }
            }
        }
        return dj(["corriendo": corriendo, "porCerrar": porCerrar])
    }

    /// `POST attendance/salida/deshacer`: dentro de 10 minutos la jornada vuelve a quedar abierta.
    func deshacerSalidaDemo(now: Date) -> DemoRespuesta {
        guard let salida = myExit else {
            return (400, dj(["statusCode": 400, "message": "No hay una salida de hoy que deshacer"]))
        }
        guard now.timeIntervalSince(salida) <= 10 * 60 else {
            return (400, dj(["statusCode": 400, "message": "Ya pasaron los 10 minutos: pídele a tu jefe que la deshaga"]))
        }
        myExit = nil
        myExitPhoto = ""
        // Vuelven a correr los relojes que la salida había detenido.
        let reabiertos = pausadasPorSalida.filter { pausas[$0] != nil }
        for id in reabiertos {
            pausas[id] = nil
            sesionDesde[id] = now
        }
        pausadasPorSalida = []
        return (200, dj([
            "message": "Salida deshecha",
            "noCumplidasRegresadas": [String](),
            "relojesReabiertos": reabiertos.count,
        ]))
    }

    // MARK: Personas

    /// `GET users/assignable`.
    func fxUsuariosAsignables() -> [DemoJSON] {
        DemoData.people.map { persona in
            dj(["id": persona.id, "nombre": persona.nombre, "email": persona.email])
        }
    }

    // MARK: Formatos

    private func renglonDemo(
        _ titulo: String,
        kind: String = "tarea",
        tipo: String? = nil,
        tipoClave: String? = nil,
        sistema: String? = nil,
        base: Int,
        porUnidad: Int = 0,
        fotos: Int = 4,
        puntos: [DemoJSON] = []
    ) -> DemoJSON {
        var renglon = dj([
            "titulo": titulo,
            "coreKind": kind,
            "minutosBase": base,
            "minutosPorUnidad": porUnidad,
            "fotos": fotos,
            "puntos": puntos,
            "herramientas": [DemoJSON](),
        ])
        // Como la API (96ec38a97): el renglón trae su tipo del modelo único y su sistema; nil = null.
        renglon["tipo"] = tipo ?? NSNull()
        renglon["tipoClave"] = tipoClave ?? NSNull()
        renglon["sistema"] = sistema ?? NSNull()
        renglon["indicaciones"] = NSNull()
        return renglon
    }

    private func puntoDemo(_ nombre: String, _ momentos: [String]) -> DemoJSON {
        dj(["nombre": nombre, "momentos": momentos])
    }

    private func formatoDemo(
        _ id: Int,
        _ nombre: String,
        _ descripcion: String,
        usos: Int,
        unidad: String?,
        cantidad: Int,
        _ renglones: [DemoJSON]
    ) -> DemoJSON {
        var receta = dj(["cantidadPorOmision": cantidad, "renglones": renglones])
        receta["unidad"] = unidad ?? NSNull()
        return dj(["id": id, "nombre": nombre, "descripcion": descripcion, "usos": usos, "receta": receta])
    }

    /// `GET formatos-actividad`: los cinco atajos reales de la API (`formatosIniciales()`, 20-12-2026), con el tipo y el
    /// sistema de cada renglón.
    func fxFormatos() -> [DemoJSON] {
        let antes = "ANTES", despues = "DESPUES"
        let camaras = "Cámaras (CCTV)"
        let instalacion = formatoDemo(
            1, "Instalación de cámaras completa", "Del levantamiento a la entrega, por cantidad de cámaras.",
            usos: 12, unidad: "Cámaras", cantidad: 4,
            [
                renglonDemo("Levantamiento y marcado de puntos", tipo: "Levantamiento", tipoClave: "proyectos.levantamiento",
                            sistema: camaras, base: 30, puntos: [puntoDemo("Puntos marcados", [despues])]),
                renglonDemo("Canalización y cableado", tipo: "Cableado y canalización", tipoClave: "proyectos.cableado",
                            sistema: camaras, base: 0, porUnidad: 45, puntos: [puntoDemo("Canalización", [antes, despues])]),
                renglonDemo("Instalación de cámaras", tipo: "Instalación", tipoClave: "proyectos.instalacion",
                            sistema: camaras, base: 30, porUnidad: 45, puntos: [puntoDemo("Cámaras instaladas", [antes, despues])]),
                renglonDemo("Configuración de NVR y aplicación", tipo: "Configuración y soporte remoto",
                            tipoClave: "proyectos.configuracion", sistema: camaras, base: 15, porUnidad: 10, fotos: 2,
                            puntos: [puntoDemo("Rack y NVR", [despues])]),
                renglonDemo("Pruebas y puesta en marcha", tipo: "Otro: Pruebas y puesta en marcha",
                            tipoClave: "proyectos.pruebas", sistema: camaras, base: 60, fotos: 2,
                            puntos: [puntoDemo("Imagen de cada cámara", [despues])]),
                renglonDemo("Cierre y entrega al cliente", tipo: "Entrega", tipoClave: "proyectos.cierre",
                            sistema: camaras, base: 15, fotos: 2, puntos: [puntoDemo("Acta de entrega firmada", [despues])]),
            ]
        )
        let levantamiento = formatoDemo(
            2, "Levantamiento y cotización", "Ir a medir las áreas y dejar lista la cotización.",
            usos: 8, unidad: "Áreas", cantidad: 3,
            [
                renglonDemo("Levantamiento en sitio", tipo: "Levantamiento", tipoClave: "proyectos.levantamiento",
                            base: 0, porUnidad: 30, puntos: [puntoDemo("Áreas y medidas", [antes])]),
                renglonDemo("Cotización del proyecto", kind: "comercial", tipoClave: "proyectos.cotizacion", base: 80, fotos: 2),
            ]
        )
        let preventivo = formatoDemo(
            3, "Preventivo de póliza", "La visita de mantenimiento de una póliza, por cantidad de equipos.",
            usos: 7, unidad: "Equipos", cantidad: 6,
            [
                renglonDemo("Mantenimiento preventivo de equipos", kind: "servicio", tipoClave: "servicios.preventivo",
                            base: 20, porUnidad: 15, puntos: [puntoDemo("Equipos", [antes, despues])]),
                renglonDemo("Respaldo de configuración", tipo: "Configuración y soporte remoto",
                            tipoClave: "servicios.preventivo", base: 15, porUnidad: 10, fotos: 2),
                renglonDemo("Reporte de la visita al cliente", tipo: "Reporte / documentación",
                            tipoClave: "servicios.documentacion", base: 20, fotos: 2),
            ]
        )
        let correctivo = formatoDemo(
            4, "Correctivo urgente", "Una falla que no espera: diagnóstico, reparación y reporte.",
            usos: 3, unidad: nil, cantidad: 1,
            [
                renglonDemo("Diagnóstico y reparación", kind: "servicio", tipoClave: "servicios.emergencia",
                            base: 120, puntos: [puntoDemo("Falla encontrada", [antes, despues])]),
                renglonDemo("Reporte de la falla al cliente", tipo: "Reporte / documentación",
                            tipoClave: "servicios.documentacion", base: 20, fotos: 2),
            ]
        )
        let suministro = formatoDemo(
            5, "Entrega e instalación de suministro",
            "Preparar lo que compró el cliente, entregarlo e instalarlo, por cantidad de equipos.",
            usos: 2, unidad: "Equipos", cantidad: 4,
            [
                renglonDemo("Preparar y cargar el equipo", tipo: "Preparación de equipo", tipoClave: "comercial.entrega",
                            base: 15, fotos: 2, puntos: [puntoDemo("Equipo cargado", [despues])]),
                renglonDemo("Entrega al cliente", tipo: "Entrega", tipoClave: "comercial.entrega",
                            base: 15, fotos: 2, puntos: [puntoDemo("Acuse de recibido", [despues])]),
                renglonDemo("Instalación del equipo", tipo: "Instalación", tipoClave: "comercial.entrega",
                            base: 30, porUnidad: 45, puntos: [puntoDemo("Equipos instalados", [antes, despues])]),
            ]
        )
        return [instalacion, levantamiento, preventivo, correctivo, suministro]
    }

    func routeFormatos(method: String, parts: [String], json: DemoJSON, now: Date) -> DemoRespuesta {
        if method == "GET" { return (200, fxFormatos()) }
        if method == "POST", parts.count >= 3, parts[2] == "aplicar" {
            return aplicarFormatoDemo(json: json)
        }
        return (200, DemoJSON())
    }

    /// `POST formatos-actividad/:id/aplicar`: una actividad por renglón. La `clave` evita duplicar.
    private func aplicarFormatoDemo(json: DemoJSON) -> DemoRespuesta {
        let clave = json["clave"] as? String ?? ""
        if !clave.isEmpty, let previa = formatoAplicaciones[clave] { return (200, previa) }
        let renglones = json["renglones"] as? [DemoJSON] ?? []
        let responsable = json["responsableId"] as? Int ?? DemoMode.meId
        // A las 10:00 del día elegido, la entrada de la oficina.
        var inicio = 30
        if let dia = json["fecha"] as? String, let cero = DemoClock.startOfDay(dia) {
            inicio = Int(cero.timeIntervalSince(epoch) / 60) + 600
        }
        var actividades: [DemoJSON] = []
        for renglon in renglones {
            nextActivityId += 1
            let id = nextActivityId
            let minutos = renglon["minutos"] as? Int ?? 60
            let titulo = renglon["titulo"] as? String ?? "Actividad nueva"
            let folio = "AN-0\(160 + extraActivities.count)"
            extraActivities.append(DemoActivity(
                id: id,
                folio: folio,
                titulo: titulo,
                kind: renglon["coreKind"] as? String ?? "tarea",
                clientServiceId: json["clientId"] as? Int ?? 0,
                projectId: nil,
                ownerId: responsable,
                creatorId: DemoMode.meId,
                prioridad: "media",
                estatus: "Asignada",
                startMin: inicio,
                maxMin: inicio + max(minutos, 60),
                finMin: nil,
                avance: 0,
                evidencia: "",
                indicaciones: renglon["indicaciones"] as? String ?? "",
                estimadoMin: minutos,
                descripcion: ""
            ))
            if responsable == DemoMode.meId { openOrder.append(id) }
            // El sistema del renglón pasa a la actividad (la API lo normaliza al crearla).
            if let sistema = renglon["sistema"] as? String, !sistema.isEmpty { sistemaCreado[id] = sistema }
            actividades.append(dj(["id": id, "anNumber": folio, "titulo": titulo]))
        }
        let respuesta = dj(["actividades": actividades, "fallidas": [DemoJSON]()])
        if !clave.isEmpty { formatoAplicaciones[clave] = respuesta }
        return (200, respuesta)
    }
}
