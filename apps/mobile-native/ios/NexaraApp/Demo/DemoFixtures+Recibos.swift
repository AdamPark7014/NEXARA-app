import UIKit

// Recibos de nómina firmados en la demostración (docs/RECIBOS-NOMINA.md, 20-12-2026). Las formas son las del DTO del
// API (`recibos-nomina.service.ts` → `dto`); nada es real y ninguna firma ni correo sale del teléfono.
//
//  · `GET  me/recibos-nomina`                      — los de la persona del demo y cuántos faltan por firmar.
//  · `GET  me/recibos-nomina/:id`                  — el detalle con sus correos (dirección ve el de cualquiera).
//  · `GET  me/recibos-nomina/:id/pdf`              — un PDF dibujado aquí mismo.
//  · `GET  me/recibos-nomina/:id/firma`            — el trazo de la firma, en PNG.
//  · `GET  me/recibos-nomina/:id/correos/:cid/html`— el correo tal como salió.
//  · `POST me/recibos-nomina/:id/firmar`           — firma (multipart): lo pasa a FIRMADO y manda el segundo correo.
//  · `GET  employee-payments/control-semanal/recibos?semana=` — los de la semana y si el rol puede emitir.
//  · `POST …/recibos/emitir`, `…/recibos/:id/reenviar`, `…/recibos/:id/anular`.
//
// Sembrado (se vuelve a sembrar cuando cambia el `epoch`, es decir, en cada entrada al demo):
//   · 9801 — de la persona del demo, de la semana pasada, POR FIRMAR  (correo en «modo prueba»).
//   · 9800 — de la persona del demo, de hace dos semanas, FIRMADO     (con firma y sus dos correos).
//   · 9802 — de la persona 102, de la semana pasada, POR FIRMAR       (para ver «Recibo: por firmar» en Pago semanal).
// La persona 108 queda con la semana pagada y sin recibo: ahí sale «Emitir recibo». Si se completa el pago de otra
// persona en «Pago semanal», `registrar-pago` contesta `reciboId` (ver `recibosDemoEmitirAlCompletar`).
//
// Con `NEXARA_DEMO_ROL` (alguien de campo) todo lo de dirección contesta 403.

private final class RecibosDemoEstado {
    static let shared = RecibosDemoEstado()
    var epoch: Date?
    var filas: [ReciboDemoFila] = []
    var siguienteId = 9803
    var siguienteConsecutivo = 32
    var siguienteCorreoId = 9_100_300
}

private struct CorreoReciboDemo {
    let id: Int
    let tipo: String
    let modo: String
    let estado: String
    let enviadoAt: Date
    let entregadoAt: Date?
    let abiertoAt: Date?
}

private struct ReciboDemoFila {
    let id: Int
    let consecutivo: Int
    let userId: Int
    let lunes: String
    let sueldoCentavos: Int
    let ajusteCentavos: Int
    let motivoAjuste: String
    var estado: String
    let emitidoAt: Date
    var firmadoAt: Date?
    var anuladoAt: Date?
    var motivoAnulacion: String?
    var correos: [CorreoReciboDemo]

    var totalCentavos: Int { sueldoCentavos + ajusteCentavos }
    var folio: String { String(format: "RN-2026-%05d", consecutivo) }
}

/// Lo que cobra cada persona de la semana pasada del demo (el mismo sueldo y ajuste de «Pago semanal»).
private let recibosDemoPlantilla: [Int: (sueldo: Int, ajuste: Int, motivo: String)] = [
    1: (580_000, 40_000, "Horas extra aprobadas: cierre de mes"),
    102: (385_000, 30_000, "Horas extra aprobadas: cierre del tablero del hotel"),
    104: (321_000, 0, ""),
    106: (345_000, 0, ""),
    109: (307_550, 18_000, "Horas extra aprobadas: visita de obra en Atlixco"),
    108: (298_000, 0, ""),
    101: (312_000, 24_000, "Horas extra aprobadas: junta de seguimiento"),
]

/// Un trazo de firma de mentira, dibujado una sola vez.
private enum RecibosDemoFirma {
    static let png: Data = {
        let tamano = CGSize(width: 600, height: 200)
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        formato.opaque = false
        let imagen = UIGraphicsImageRenderer(size: tamano, format: formato).image { _ in
            let trazo = UIBezierPath()
            trazo.move(to: CGPoint(x: 40, y: 130))
            trazo.addCurve(to: CGPoint(x: 190, y: 90), controlPoint1: CGPoint(x: 70, y: 40), controlPoint2: CGPoint(x: 130, y: 40))
            trazo.addCurve(to: CGPoint(x: 330, y: 120), controlPoint1: CGPoint(x: 240, y: 150), controlPoint2: CGPoint(x: 270, y: 60))
            trazo.addCurve(to: CGPoint(x: 540, y: 70), controlPoint1: CGPoint(x: 400, y: 170), controlPoint2: CGPoint(x: 470, y: 40))
            trazo.lineWidth = 4
            trazo.lineCapStyle = .round
            trazo.lineJoinStyle = .round
            UIColor(red: 0.07, green: 0.09, blue: 0.16, alpha: 1).setStroke()
            trazo.stroke()
        }
        return imagen.pngData() ?? Data()
    }()

    /// `firmaEmpleadoUrl` en la demo: el PNG va dentro de la propia liga, así no hay red de por medio.
    static var enlace: String { "data:image/png;base64," + png.base64EncodedString() }
}

extension DemoStore {

    // MARK: Ruteo

    /// `me/recibos-nomina/*` y `employee-payments/control-semanal/recibos/*`. `nil` = esta ruta no es de aquí.
    func routeRecibosNomina(method: String, parts: [String], query: [String: String], json: DemoJSON) -> DemoReply? {
        if parts.count >= 2, parts[0] == "me", parts[1] == "recibos-nomina" {
            recibosAsegurar()
            return recibosPropios(method: method, parts: parts)
        }
        if parts.count >= 3, parts[0] == "employee-payments", parts[1] == "control-semanal", parts[2] == "recibos" {
            recibosAsegurar()
            return recibosDeDireccion(method: method, parts: parts, query: query, json: json)
        }
        return nil
    }

    /// Lo que el servidor hace solo cuando un pago completa la semana: emite el recibo y devuelve su id. `nil` si esa
    /// persona ya tiene uno vigente en esa semana. Se llama desde `registrar-pago` de la demo.
    func recibosDemoEmitirAlCompletar(
        semana: String,
        userId: Int,
        sueldoCentavos: Int,
        ajusteCentavos: Int,
        motivo: String
    ) -> Int? {
        recibosAsegurar()
        let estado = RecibosDemoEstado.shared
        if estado.filas.contains(where: { $0.userId == userId && $0.lunes == semana && $0.estado != "ANULADO" }) { return nil }
        let fila = recibosNueva(
            userId: userId, lunes: semana, sueldo: sueldoCentavos, ajuste: ajusteCentavos, motivo: motivo
        )
        return fila.id
    }

    // MARK: Siembra

    private func recibosAsegurar() {
        let estado = RecibosDemoEstado.shared
        guard estado.epoch != epoch else { return }
        estado.epoch = epoch
        let ahora = DemoClock.now
        let pasada = recibosLunes(haceSemanas: 1)
        let antepasada = recibosLunes(haceSemanas: 2)
        let propio = recibosDemoPlantilla[DemoMode.meId] ?? (sueldo: 580_000, ajuste: 40_000, motivo: "")
        let otro = recibosDemoPlantilla[102] ?? (sueldo: 385_000, ajuste: 30_000, motivo: "")
        estado.siguienteId = 9803
        estado.siguienteConsecutivo = 32
        estado.siguienteCorreoId = 9_100_300
        estado.filas = [
            ReciboDemoFila(
                id: 9801, consecutivo: 31, userId: DemoMode.meId, lunes: pasada,
                sueldoCentavos: propio.sueldo, ajusteCentavos: propio.ajuste, motivoAjuste: propio.motivo,
                estado: "PENDIENTE_FIRMA", emitidoAt: ahora.addingTimeInterval(-3 * 3_600),
                firmadoAt: nil, anuladoAt: nil, motivoAnulacion: nil,
                correos: [
                    CorreoReciboDemo(
                        id: 9_100_101, tipo: "EMITIDO", modo: "prueba", estado: "ENTREGADO",
                        enviadoAt: ahora.addingTimeInterval(-3 * 3_600),
                        entregadoAt: ahora.addingTimeInterval(-3 * 3_600 + 40), abiertoAt: nil
                    ),
                ]
            ),
            ReciboDemoFila(
                id: 9800, consecutivo: 27, userId: DemoMode.meId, lunes: antepasada,
                sueldoCentavos: 565_000, ajusteCentavos: 0, motivoAjuste: "",
                estado: "FIRMADO", emitidoAt: ahora.addingTimeInterval(-6 * 86_400),
                firmadoAt: ahora.addingTimeInterval(-6 * 86_400 + 5_400), anuladoAt: nil, motivoAnulacion: nil,
                correos: [
                    CorreoReciboDemo(
                        id: 9_100_090, tipo: "EMITIDO", modo: "real", estado: "ABIERTO",
                        enviadoAt: ahora.addingTimeInterval(-6 * 86_400),
                        entregadoAt: ahora.addingTimeInterval(-6 * 86_400 + 30),
                        abiertoAt: ahora.addingTimeInterval(-6 * 86_400 + 3_600)
                    ),
                    CorreoReciboDemo(
                        id: 9_100_091, tipo: "FIRMADO", modo: "prueba", estado: "ENTREGADO",
                        enviadoAt: ahora.addingTimeInterval(-6 * 86_400 + 5_400),
                        entregadoAt: ahora.addingTimeInterval(-6 * 86_400 + 5_430), abiertoAt: nil
                    ),
                ]
            ),
            ReciboDemoFila(
                id: 9802, consecutivo: 30, userId: 102, lunes: pasada,
                sueldoCentavos: otro.sueldo, ajusteCentavos: otro.ajuste, motivoAjuste: otro.motivo,
                estado: "PENDIENTE_FIRMA", emitidoAt: ahora.addingTimeInterval(-5 * 3_600),
                firmadoAt: nil, anuladoAt: nil, motivoAnulacion: nil,
                correos: [
                    CorreoReciboDemo(
                        id: 9_100_102, tipo: "EMITIDO", modo: "real", estado: "ENVIADO",
                        enviadoAt: ahora.addingTimeInterval(-5 * 3_600), entregadoAt: nil, abiertoAt: nil
                    ),
                ]
            ),
        ]
    }

    // MARK: Días

    /// El lunes de hace `haceSemanas` semanas (1 = la semana pasada, la que abre «Pago semanal»).
    private func recibosLunes(haceSemanas: Int) -> String {
        let hoy = PagosRules.dia(DemoClock.day(DemoClock.now)) ?? PagosRules.Dia(anio: 2026, mes: 12, dia: 14)
        let lunes = PagosRules.sumar(PagosRules.lunes(de: hoy), dias: -7 * haceSemanas)
        return String(format: "%04d-%02d-%02d", lunes.anio, lunes.mes, lunes.dia)
    }

    private func recibosSumar(_ dia: String, dias: Int) -> String {
        guard let base = PagosRules.dia(dia) else { return dia }
        let otro = PagosRules.sumar(base, dias: dias)
        return String(format: "%04d-%02d-%02d", otro.anio, otro.mes, otro.dia)
    }

    // MARK: Respuestas

    private func recibosJson(_ payload: Any, status: Int = 200) -> DemoReply {
        if JSONSerialization.isValidJSONObject(payload),
           let data = try? JSONSerialization.data(withJSONObject: payload, options: []) {
            return DemoReply(status: status, data: data)
        }
        return DemoReply(status: status, data: Data("{}".utf8))
    }

    private func recibosError(_ status: Int, _ mensaje: String) -> DemoReply {
        recibosJson(dj(["statusCode": status, "message": mensaje]), status: status)
    }

    /// Dirección ve y administra todos; quien tiene un rol de campo solo ve los suyos.
    private var recibosEsDireccion: Bool { DemoMode.rol == nil }

    // MARK: Lo propio

    private func recibosPropios(method: String, parts: [String]) -> DemoReply {
        let estado = RecibosDemoEstado.shared
        // me/recibos-nomina
        if parts.count == 2 {
            guard method == "GET" else { return recibosError(405, "Método no permitido") }
            let mios = estado.filas
                .filter { $0.userId == DemoMode.meId }
                .sorted { $0.emitidoAt > $1.emitidoAt }
            let pendientes = mios.filter { $0.estado == "PENDIENTE_FIRMA" }.count
            return recibosJson(dj([
                "items": mios.map { recibosDto($0, conCorreos: false) },
                "pendientes": pendientes,
            ]))
        }
        guard let id = Int(parts[2]),
              let indice = estado.filas.firstIndex(where: { $0.id == id }),
              estado.filas[indice].userId == DemoMode.meId || recibosEsDireccion else {
            return recibosError(404, "Recibo no encontrado")
        }
        // me/recibos-nomina/:id
        if parts.count == 3 {
            guard method == "GET" else { return recibosError(405, "Método no permitido") }
            return recibosJson(recibosDto(estado.filas[indice], conCorreos: true))
        }
        let accion = parts[3]
        if method == "GET", accion == "pdf", parts.count == 4 {
            return DemoReply(status: 200, data: recibosPdf(estado.filas[indice]))
        }
        if method == "GET", accion == "firma", parts.count == 4 {
            guard estado.filas[indice].estado == "FIRMADO" else { return recibosError(404, "Archivo no disponible") }
            return DemoReply(status: 200, data: RecibosDemoFirma.png)
        }
        if method == "GET", accion == "correos", parts.count == 6, parts[5] == "html", let correoId = Int(parts[4]) {
            guard let correo = estado.filas[indice].correos.first(where: { $0.id == correoId }) else {
                return recibosError(404, "Correo no encontrado")
            }
            return DemoReply(status: 200, data: Data(recibosHtml(estado.filas[indice], correo).utf8))
        }
        if method == "POST", accion == "firmar", parts.count == 4 {
            return recibosFirmar(indice)
        }
        return recibosError(404, "Ruta no encontrada")
    }

    private func recibosFirmar(_ indice: Int) -> DemoReply {
        let estado = RecibosDemoEstado.shared
        var fila = estado.filas[indice]
        guard fila.userId == DemoMode.meId else { return recibosError(403, "Solo quien recibe el pago puede firmar su recibo.") }
        switch fila.estado {
        case "FIRMADO": return recibosError(409, "Este recibo ya está firmado.")
        case "ANULADO": return recibosError(409, "Este recibo fue anulado y ya no se puede firmar.")
        default: break
        }
        let ahora = DemoClock.now
        fila.estado = "FIRMADO"
        fila.firmadoAt = ahora
        // El servidor manda el correo «ya firmado» en cuanto se firma (en la demo, siempre en modo prueba).
        estado.siguienteCorreoId += 1
        fila.correos.append(CorreoReciboDemo(
            id: estado.siguienteCorreoId, tipo: "FIRMADO", modo: "prueba", estado: "ENVIADO",
            enviadoAt: ahora, entregadoAt: nil, abiertoAt: nil
        ))
        estado.filas[indice] = fila
        return recibosJson(recibosDto(fila, conCorreos: true))
    }

    // MARK: Dirección

    private func recibosDeDireccion(method: String, parts: [String], query: [String: String], json: DemoJSON) -> DemoReply {
        guard recibosEsDireccion else {
            return recibosError(403, "Tu rol no puede ver los recibos de la semana.")
        }
        let estado = RecibosDemoEstado.shared
        // employee-payments/control-semanal/recibos?semana=
        if parts.count == 3 {
            guard method == "GET" else { return recibosError(405, "Método no permitido") }
            let pedida = (query["semana"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let lunes = pedida.isEmpty ? recibosLunes(haceSemanas: 1) : String(pedida.prefix(10))
            let deLaSemana = estado.filas
                .filter { $0.lunes == lunes }
                .sorted { $0.emitidoAt > $1.emitidoAt }
            return recibosJson(dj([
                "items": deLaSemana.map { recibosDto($0, conCorreos: false) },
                "puedeEmitir": true,
            ]))
        }
        // …/recibos/emitir
        if method == "POST", parts.count == 4, parts[3] == "emitir" {
            return recibosEmitir(json)
        }
        guard parts.count == 5, method == "POST", let id = Int(parts[3]),
              let indice = estado.filas.firstIndex(where: { $0.id == id }) else {
            return recibosError(404, "Recibo no encontrado")
        }
        switch parts[4] {
        case "reenviar": return recibosReenviar(indice)
        case "anular": return recibosAnular(indice, json: json)
        default: return recibosError(404, "Ruta no encontrada")
        }
    }

    private func recibosEmitir(_ json: DemoJSON) -> DemoReply {
        let estado = RecibosDemoEstado.shared
        let semana = String(((json["semana"] as? String) ?? "").prefix(10))
        let userId = (json["userId"] as? Int) ?? Int((json["userId"] as? String) ?? "") ?? 0
        guard PagosRules.dia(semana) != nil, let plantilla = recibosDemoPlantilla[userId] else {
            return recibosError(400, "Persona o semana no válida")
        }
        if estado.filas.contains(where: { $0.userId == userId && $0.lunes == semana && $0.estado != "ANULADO" }) {
            return recibosError(409, "Esa persona ya tiene un recibo vigente en esa semana.")
        }
        let fila = recibosNueva(
            userId: userId, lunes: semana, sueldo: plantilla.sueldo, ajuste: plantilla.ajuste, motivo: plantilla.motivo
        )
        return recibosJson(recibosDto(fila, conCorreos: true), status: 201)
    }

    /// Crea y guarda un recibo recién emitido, con su correo de «firma pendiente» en modo prueba.
    @discardableResult
    private func recibosNueva(userId: Int, lunes: String, sueldo: Int, ajuste: Int, motivo: String) -> ReciboDemoFila {
        let estado = RecibosDemoEstado.shared
        let ahora = DemoClock.now
        estado.siguienteCorreoId += 1
        let fila = ReciboDemoFila(
            id: estado.siguienteId, consecutivo: estado.siguienteConsecutivo, userId: userId, lunes: lunes,
            sueldoCentavos: sueldo, ajusteCentavos: ajuste, motivoAjuste: motivo,
            estado: "PENDIENTE_FIRMA", emitidoAt: ahora, firmadoAt: nil, anuladoAt: nil, motivoAnulacion: nil,
            correos: [
                CorreoReciboDemo(
                    id: estado.siguienteCorreoId, tipo: "EMITIDO", modo: "prueba", estado: "ENVIADO",
                    enviadoAt: ahora, entregadoAt: nil, abiertoAt: nil
                ),
            ]
        )
        estado.siguienteId += 1
        estado.siguienteConsecutivo += 1
        estado.filas.append(fila)
        return fila
    }

    private func recibosReenviar(_ indice: Int) -> DemoReply {
        let estado = RecibosDemoEstado.shared
        var fila = estado.filas[indice]
        guard fila.estado != "ANULADO" else { return recibosError(409, "Este recibo fue anulado.") }
        estado.siguienteCorreoId += 1
        fila.correos.append(CorreoReciboDemo(
            id: estado.siguienteCorreoId, tipo: fila.estado == "FIRMADO" ? "FIRMADO" : "EMITIDO",
            modo: "prueba", estado: "ENVIADO", enviadoAt: DemoClock.now, entregadoAt: nil, abiertoAt: nil
        ))
        estado.filas[indice] = fila
        return recibosJson(recibosDto(fila, conCorreos: true))
    }

    private func recibosAnular(_ indice: Int, json: DemoJSON) -> DemoReply {
        let estado = RecibosDemoEstado.shared
        var fila = estado.filas[indice]
        guard fila.estado != "ANULADO" else { return recibosError(409, "Este recibo ya está anulado.") }
        let motivo = ((json["motivo"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard motivo.count >= 5 else { return recibosError(400, "Escribe el motivo de la anulación (mínimo 5 letras).") }
        fila.estado = "ANULADO"
        fila.anuladoAt = DemoClock.now
        fila.motivoAnulacion = motivo
        estado.filas[indice] = fila
        return recibosJson(recibosDto(fila, conCorreos: true))
    }

    // MARK: Formas del API

    private func recibosPesos(_ centavos: Int) -> Double { Double(centavos) / 100 }

    /// `String?` → valor del JSON (`null` si no hay).
    private func recibosOpc(_ valor: String?) -> Any {
        if let valor { return valor }
        return NSNull()
    }

    private func recibosDto(_ f: ReciboDemoFila, conCorreos: Bool) -> DemoJSON {
        let persona = DemoData.person(f.userId)
        var renglones: [DemoJSON] = []
        var sueldo = DemoJSON()
        sueldo["concepto"] = "Sueldo de la semana"
        sueldo["detalle"] = "5 días trabajados"
        sueldo["importe"] = recibosPesos(f.sueldoCentavos)
        renglones.append(sueldo)
        if f.ajusteCentavos != 0 {
            var ajuste = DemoJSON()
            ajuste["concepto"] = "Ajuste"
            ajuste["detalle"] = f.motivoAjuste.isEmpty ? "Ajuste de la semana" : f.motivoAjuste
            ajuste["importe"] = recibosPesos(f.ajusteCentavos)
            renglones.append(ajuste)
        }
        var pago = DemoJSON()
        pago["fecha"] = recibosSumar(f.lunes, dias: 4)
        pago["monto"] = recibosPesos(f.totalCentavos)
        pago["forma"] = "transferencia"
        pago["conComprobante"] = true
        pago["registroId"] = 7000 + f.id
        let esDueno = f.userId == DemoMode.meId
        let firmado = f.estado == "FIRMADO"

        var d = DemoJSON()
        d["id"] = f.id
        d["folio"] = f.folio
        d["estado"] = f.estado
        d["userId"] = f.userId
        d["nombre"] = persona.nombre
        d["puesto"] = persona.puesto
        d["semana"] = f.lunes
        d["fin"] = recibosSumar(f.lunes, dias: 6)
        d["periodo"] = "Semana del " + RecibosNominaRules.periodoLargo(inicio: f.lunes, fin: recibosSumar(f.lunes, dias: 6))
        d["asistencia"] = asistenciaDemo(esperados: 5, faltas: 0)
        d["total"] = recibosPesos(f.totalCentavos)
        d["totalLetra"] = recibosLetra(centavos: f.totalCentavos)
        d["moneda"] = "MXN"
        d["empresa"] = RecibosNominaRules.empresaPorOmision
        // Como el API: el mismo texto que lleva el PDF; la app lo enseña tal cual al firmar.
        d["conformidad"] = RecibosNominaRules.textoConformidad(
            nombre: persona.nombre,
            total: RecibosNominaRules.dinero(recibosPesos(f.totalCentavos)),
            totalLetra: recibosLetra(centavos: f.totalCentavos),
            periodo: RecibosNominaRules.periodoLargo(inicio: f.lunes, fin: recibosSumar(f.lunes, dias: 6)),
            empresa: RecibosNominaRules.empresaPorOmision
        )
        d["renglones"] = renglones
        d["pagos"] = [pago]
        d["emitidoAt"] = DemoClock.iso(f.emitidoAt)
        d["emitidoPor"] = DemoData.person(107).nombre
        d["firmadoAt"] = recibosOpc(f.firmadoAt.map { DemoClock.iso($0) })
        d["firmaEmpleadoUrl"] = recibosOpc(firmado ? RecibosDemoFirma.enlace : nil)
        d["anuladoAt"] = recibosOpc(f.anuladoAt.map { DemoClock.iso($0) })
        d["motivoAnulacion"] = recibosOpc(f.motivoAnulacion)
        d["huella"] = String(format: "%08lX", (f.id &* 2_654_435_761) & 0xFFFF_FFFF)
        var correos: [DemoJSON] = []
        if conCorreos {
            for c in f.correos { correos.append(recibosCorreoDto(c, de: f)) }
        }
        d["correos"] = correos
        d["puedeFirmar"] = esDueno && f.estado == "PENDIENTE_FIRMA"
        d["puedeAnular"] = recibosEsDireccion && f.estado != "ANULADO"
        d["puedeReenviar"] = recibosEsDireccion && f.estado != "ANULADO"
        return d
    }

    private func recibosCorreoDto(_ c: CorreoReciboDemo, de f: ReciboDemoFila) -> DemoJSON {
        let persona = DemoData.person(f.userId)
        var d = DemoJSON()
        d["id"] = c.id
        d["tipo"] = c.tipo
        d["para"] = persona.email
        d["asunto"] = c.tipo == "FIRMADO"
            ? "Recibo de nómina \(f.folio) firmado"
            : "Recibo de nómina \(f.folio): falta tu firma"
        d["modo"] = c.modo
        d["estado"] = c.estado
        d["enviadoAt"] = DemoClock.iso(c.enviadoAt)
        d["entregadoAt"] = recibosOpc(c.entregadoAt.map { DemoClock.iso($0) })
        d["abiertoAt"] = recibosOpc(c.abiertoAt.map { DemoClock.iso($0) })
        d["error"] = NSNull()
        return d
    }

    // MARK: Correo y PDF

    private func recibosHtml(_ f: ReciboDemoFila, _ c: CorreoReciboDemo) -> String {
        let persona = DemoData.person(f.userId)
        let periodo = RecibosNominaRules.periodoLargo(inicio: f.lunes, fin: recibosSumar(f.lunes, dias: 6))
        let titulo = c.tipo == "FIRMADO" ? "Tu recibo quedó firmado" : "Tienes un recibo de nómina por firmar"
        let cuerpo = c.tipo == "FIRMADO"
            ? "Guardamos tu firma de conformidad. Este es el comprobante de tu pago."
            : "Abre la app de NEXARA, entra a Perfil → Mis recibos de nómina y firma de conformidad."
        let aviso = c.modo == "prueba"
            ? "<p style=\"background:#fef3c7;color:#92400e;padding:8px 12px;border-radius:8px;font-size:13px\">"
                + "Correo en <b>modo prueba</b>: no salió a la persona real.</p>"
            : ""
        return """
        <!doctype html><html lang="es"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#0f172a;margin:0;padding:20px;background:#fff}
        .tarjeta{border:1px solid #e2e8f0;border-radius:12px;padding:16px}
        h1{font-size:19px;margin:0 0 8px} p{font-size:15px;line-height:1.45;margin:8px 0}
        .total{font-size:26px;font-weight:700;margin:12px 0}</style></head><body>
        \(aviso)
        <div class="tarjeta">
        <h1>\(titulo)</h1>
        <p>Hola \(persona.primerNombre),</p>
        <p>\(cuerpo)</p>
        <p>Folio <b>\(f.folio)</b><br>Semana del \(periodo)</p>
        <p class="total">\(Dinero.pesos(f.totalCentavos))</p>
        </div>
        <p style="color:#64748b;font-size:12px">NEXARA · Recibo de nómina</p>
        </body></html>
        """
    }

    private func recibosPdf(_ f: ReciboDemoFila) -> Data {
        let persona = DemoData.person(f.userId)
        let periodo = RecibosNominaRules.periodoLargo(inicio: f.lunes, fin: recibosSumar(f.lunes, dias: 6))
        let tinta = UIColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 1)
        let gris = UIColor(red: 0.28, green: 0.33, blue: 0.41, alpha: 1)
        let etiquetaEstado = f.estado == "FIRMADO" ? "Firmado" : (f.estado == "ANULADO" ? "Anulado" : "Por firmar")
        var lineas: [(String, CGFloat, UIFont.Weight, UIColor)] = [
            ("NEXARA · Recibo de nómina", 18, .bold, tinta),
            ("Folio \(f.folio) · \(etiquetaEstado)", 11, .medium, gris),
            (persona.nombre, 14, .semibold, tinta),
            ("\(persona.puesto) · Semana del \(periodo)", 12, .regular, gris),
        ]
        var renglones: [(String, String)] = [("Sueldo de la semana", Dinero.pesos(f.sueldoCentavos))]
        if f.ajusteCentavos != 0 {
            renglones.append((f.motivoAjuste.isEmpty ? "Ajuste de la semana" : f.motivoAjuste, Dinero.pesos(f.ajusteCentavos)))
        }
        lineas.append(("Pagado por transferencia el \(recibosSumar(f.lunes, dias: 4))", 12, .regular, gris))
        let pie = [
            "Total: \(Dinero.pesos(f.totalCentavos)) MXN",
            recibosLetra(centavos: f.totalCentavos),
        ]
        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 612, height: 792))
        return renderer.pdfData { contexto in
            contexto.beginPage()
            var y: CGFloat = 48
            for (texto, tam, peso, color) in lineas {
                (texto as NSString).draw(
                    at: CGPoint(x: 48, y: y),
                    withAttributes: [.font: UIFont.systemFont(ofSize: tam, weight: peso), .foregroundColor: color]
                )
                y += tam + 10
            }
            y += 14
            for (concepto, importe) in renglones {
                (concepto as NSString).draw(
                    at: CGPoint(x: 48, y: y),
                    withAttributes: [.font: UIFont.systemFont(ofSize: 12), .foregroundColor: tinta]
                )
                (importe as NSString).draw(
                    at: CGPoint(x: 460, y: y),
                    withAttributes: [.font: UIFont.systemFont(ofSize: 12, weight: .semibold), .foregroundColor: tinta]
                )
                y += 22
            }
            y += 10
            for (i, texto) in pie.enumerated() {
                (texto as NSString).draw(
                    at: CGPoint(x: 48, y: y),
                    withAttributes: [
                        .font: UIFont.systemFont(ofSize: i == 0 ? 14 : 11, weight: i == 0 ? .bold : .regular),
                        .foregroundColor: i == 0 ? tinta : gris,
                    ]
                )
                y += i == 0 ? 24 : 18
            }
            if f.estado == "FIRMADO", let firma = UIImage(data: RecibosDemoFirma.png) {
                y += 24
                ("Firma de conformidad" as NSString).draw(
                    at: CGPoint(x: 48, y: y),
                    withAttributes: [.font: UIFont.systemFont(ofSize: 11), .foregroundColor: gris]
                )
                firma.draw(in: CGRect(x: 48, y: y + 16, width: 240, height: 80))
            }
        }
    }

    // MARK: Importe con letra

    private static let recibosUnidades = [
        "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce",
        "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno",
        "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
    ]
    private static let recibosDecenas = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"]
    private static let recibosCentenas = [
        "", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos",
        "ochocientos", "novecientos",
    ]

    private func recibosMenorDeMil(_ n: Int) -> String {
        if n == 100 { return "cien" }
        if n < 30 { return DemoStore.recibosUnidades[n] }
        if n < 100 {
            let unidad = n % 10
            return DemoStore.recibosDecenas[n / 10] + (unidad == 0 ? "" : " y " + DemoStore.recibosUnidades[unidad])
        }
        let resto = n % 100
        return DemoStore.recibosCentenas[n / 100] + (resto == 0 ? "" : " " + recibosMenorDeMil(resto))
    }

    /// «Cuatro mil ciento cincuenta pesos 00/100 M.N.» (alcanza hasta 999,999 pesos, de sobra para una semana).
    private func recibosLetra(centavos: Int) -> String {
        let pesos = max(0, centavos) / 100
        let cents = max(0, centavos) % 100
        var texto: String
        if pesos == 0 {
            texto = "cero"
        } else if pesos < 1_000 {
            texto = recibosMenorDeMil(pesos)
        } else {
            let miles = pesos / 1_000
            let resto = pesos % 1_000
            var parteMiles = "mil"
            if miles > 1 {
                var m = recibosMenorDeMil(miles)
                // «veintiún mil», «treinta y un mil», «ciento un mil».
                if m.hasSuffix("veintiuno") {
                    m = String(m.dropLast("veintiuno".count)) + "veintiún"
                } else if m.hasSuffix("uno") {
                    m = String(m.dropLast(1))
                }
                parteMiles = m + " mil"
            }
            texto = parteMiles + (resto == 0 ? "" : " " + recibosMenorDeMil(resto))
        }
        let inicial = texto.prefix(1).uppercased() + texto.dropFirst()
        return "\(inicial) pesos \(String(format: "%02d", cents))/100 M.N."
    }
}
