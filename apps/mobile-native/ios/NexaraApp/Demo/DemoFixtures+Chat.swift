import Foundation

// Chat de la demostración: canales, mensajes, reacciones, fijados y menciones.
// Las formas salen de `ChatView` (mapas crudos) y de las fixtures de capturas de tienda.

extension DemoStore {
    // MARK: Piezas

    func authorJSON(_ id: Int) -> DemoJSON {
        let p = DemoData.person(id)
        return dj([
            "id": p.id,
            "nombre": id == DemoMode.meId ? "Tú" : p.nombre,
            "email": p.email,
            "avatarUrl": NSNull(),
        ])
    }

    /// Mensaje del guion. Se llama desde `seed()`, con el candado ya tomado.
    func chatMessage(seed: DemoMessageSeed, channelId: Int) -> DemoJSON {
        messageDates[seed.id] = at(-seed.ago)
        var message = dj([
            "id": seed.id,
            "channelId": channelId,
            "authorId": seed.author,
            "parentId": NSNull(),
            "kind": "TEXT",
            "body": seed.body,
            "attachmentUrl": NSNull(),
            "attachmentName": NSNull(),
            "duracionMs": NSNull(),
            "pinnedAt": NSNull(),
            "editedAt": NSNull(),
            "createdAt": iso(-seed.ago),
            "author": authorJSON(seed.author),
            "replyCount": 0,
            "reactions": [DemoJSON](),
        ])
        // Mis mensajes traen su recibo, como la API: leídos, salvo el último a Fernanda, que solo está entregado
        // (así las capturas enseñan las dos palomitas en gris y en celeste).
        if seed.author == DemoMode.meId {
            message["receipt"] = dj([
                "messageId": seed.id,
                "state": seed.id == 7303 ? "delivered" : "read",
                "readCount": seed.id == 7303 ? 0 : 1,
                "recipientCount": 1,
            ])
        }
        return message
    }

    /// Reacciones del guion (quién reaccionó y hace cuánto).
    func seedReactions() {
        applyReaction(messageId: 7001, emoji: "👍", userId: 101, minutesAgo: 44)
        applyReaction(messageId: 7001, emoji: "👍", userId: 102, minutesAgo: 43)
        applyReaction(messageId: 7001, emoji: "👍", userId: 104, minutesAgo: 40)
        applyReaction(messageId: 7005, emoji: "🙌", userId: 104, minutesAgo: 18)
        applyReaction(messageId: 7003, emoji: "👏", userId: 101, minutesAgo: 26)
        applyReaction(messageId: 7003, emoji: "👏", userId: 107, minutesAgo: 25)
        applyReaction(messageId: 7006, emoji: "🔥", userId: DemoMode.meId, minutesAgo: 5)
        applyReaction(messageId: 7006, emoji: "🔥", userId: 102, minutesAgo: 4)
        applyReaction(messageId: 7006, emoji: "🔥", userId: 105, minutesAgo: 3)
        applyReaction(messageId: 7006, emoji: "👍", userId: 108, minutesAgo: 2)
    }

    /// Pone o quita la reacción de una persona (como el botón de la app).
    func applyReaction(messageId: Int, emoji: String, userId: Int, minutesAgo: Int) {
        for (channelId, list) in messages {
            guard let index = list.firstIndex(where: { ($0["id"] as? Int) == messageId }) else { continue }
            var message = list[index]
            var groups = message["reactions"] as? [DemoJSON] ?? []
            if let position = groups.firstIndex(where: { ($0["emoji"] as? String) == emoji }) {
                var group = groups[position]
                var userIds = group["userIds"] as? [Int] ?? []
                var users = group["users"] as? [DemoJSON] ?? []
                if let existing = userIds.firstIndex(of: userId) {
                    userIds.remove(at: existing)
                    users.removeAll { ($0["id"] as? Int) == userId }
                } else {
                    userIds.append(userId)
                    users.append(reactionUser(userId, minutesAgo: minutesAgo))
                }
                if userIds.isEmpty {
                    groups.remove(at: position)
                } else {
                    group["userIds"] = userIds
                    group["users"] = users
                    group["count"] = userIds.count
                    groups[position] = group
                }
            } else {
                groups.append(dj([
                    "emoji": emoji,
                    "count": 1,
                    "userIds": [userId],
                    "users": [reactionUser(userId, minutesAgo: minutesAgo)],
                ]))
            }
            message["reactions"] = groups
            var updated = list
            updated[index] = message
            messages[channelId] = updated
            return
        }
    }

    func reactionUser(_ userId: Int, minutesAgo: Int) -> DemoJSON {
        dj([
            "id": userId,
            "nombre": DemoData.person(userId).nombre,
            "avatarUrl": NSNull(),
            "reactedAt": iso(-minutesAgo),
        ])
    }

    // MARK: Canales

    /// Hace cuántos minutos (de las 09:41) leyó yo cada canal por última vez: justo antes de lo que aún no leo.
    /// «operaciones»: 3 sin leer (los de 24, 20 y 6 min); el mensaje directo de Diego: 1 (el de 22 min).
    static let ultimaLecturaChatHaceMin: [Int: Int] = [201: 25, 202: 23, 203: 30, 204: 20, 205: 45, 206: 38]

    func allChannelSeeds() -> [DemoChannelSeed] {
        (DemoData.chatChannels + extraChannels).filter { !removedChannels.contains($0.id) }
    }

    func channelSeed(_ id: Int) -> DemoChannelSeed? {
        allChannelSeeds().first { $0.id == id }
    }

    func lastMessageDate(_ channelId: Int) -> Date {
        var latest = Date.distantPast
        for message in messages[channelId] ?? [] {
            // Las respuestas de un hilo no cuentan como «lo último» del canal (el servidor tampoco las cuenta).
            if ((message["parentId"] as? Int) ?? 0) > 0 { continue }
            if let id = message["id"] as? Int, let when = messageDates[id], when > latest { latest = when }
        }
        return latest
    }

    func channelJSON(_ c: DemoChannelSeed) -> DemoJSON {
        let list = messages[c.id] ?? []
        var json = dj([
            "id": c.id,
            "kind": c.kind,
            "name": c.name,
            "topic": channelTopic[c.id] ?? c.topic,
            "memberCount": channelMemberIds[c.id]?.count ?? c.members,
            "unread": (channelUnread[c.id] ?? 0) > 0,
            "unreadCount": channelUnread[c.id] ?? 0,
            "lastReadAt": iso(-(DemoStore.ultimaLecturaChatHaceMin[c.id] ?? 60)),
            "muted": channelMuted.contains(c.id),
            "supervised": false,
            "readOnly": false,
        ])
        if c.kind != "DIRECT" { json["slug"] = c.name }
        if let peer = c.peer { json["peer"] = authorJSON(peer) }
        if let last = list.last(where: { (($0["parentId"] as? Int) ?? 0) <= 0 }) {
            let body = last["body"] as? String ?? ""
            let authorId = last["authorId"] as? Int ?? DemoMode.meId
            if c.kind == "DIRECT" {
                // En un mensaje directo solo se antepone «Tú:» a lo último que escribí yo.
                json["lastMessagePreview"] = authorId == DemoMode.meId ? "Tú: \(body)" : body
            } else {
                let name = authorId == DemoMode.meId ? "Tú" : DemoData.person(authorId).corto
                json["lastMessagePreview"] = "\(name): \(body)"
            }
            json["lastMessageAt"] = last["createdAt"] as? String ?? iso(-60)
        }
        return json
    }

    func fxChatChannels() -> [DemoJSON] {
        allChannelSeeds()
            .sorted { lastMessageDate($0.id) > lastMessageDate($1.id) }
            .map { channelJSON($0) }
    }

    func fxChannelDetail(_ id: Int) -> DemoJSON {
        guard let seed = channelSeed(id) else { return [:] }
        let memberIds = demoMemberIds(seed)
        let fijo = seed.kind == "DIRECT" || ["general", "anuncios"].contains(seed.name)
        var json = channelJSON(seed)
        var members: [DemoJSON] = []
        for memberId in memberIds {
            // La API manda a cada quien plano (`id`, `nombre`): Android lo lee así y con eso ofrece llamar.
            let persona = DemoData.person(memberId)
            members.append(dj([
                "id": persona.id,
                "nombre": persona.nombre,
                "email": persona.email,
                "userId": memberId,
                "user": authorJSON(memberId),
                "role": memberId == DemoMode.meId ? "owner" : "member",
                "puesto": persona.puesto,
                "sePuedeQuitar": !fijo && memberId != DemoMode.meId,
                "lastReadAt": iso(-1),
            ]))
        }
        json["members"] = members
        json["puedeAgregar"] = seed.kind != "DIRECT"
        return json
    }

    func demoMemberIds(_ seed: DemoChannelSeed) -> [Int] {
        if let ids = channelMemberIds[seed.id] { return ids }
        switch seed.kind {
        case "DIRECT": return [DemoMode.meId, seed.peer ?? 101]
        case "PRIVATE": return [DemoMode.meId, 101, 107]
        default: return DemoData.people.map { $0.id }
        }
    }

    // MARK: Info, @ y menciones (27-12-2026)

    /// Agrega o quita a alguien y deja el aviso en la conversación, como el servidor.
    func cambiarMiembro(channelId: Int, userId: Int, agregar: Bool, now: Date) -> DemoJSON {
        guard let seed = channelSeed(channelId) else { return [:] }
        var ids = demoMemberIds(seed)
        let nombre = DemoData.person(userId).nombre
        if agregar, !ids.contains(userId) {
            ids.append(userId)
            avisoDelGrupo(channelId, "\(DemoData.person(DemoMode.meId).nombre) agregó a \(nombre)", now: now)
        } else if !agregar, ids.contains(userId) {
            ids.removeAll { $0 == userId }
            avisoDelGrupo(channelId, "\(DemoData.person(DemoMode.meId).nombre) quitó a \(nombre)", now: now)
        }
        channelMemberIds[channelId] = ids
        return fxChannelDetail(channelId)
    }

    private func avisoDelGrupo(_ channelId: Int, _ texto: String, now: Date) {
        var aviso = addMessage(
            channelId: channelId, body: texto, parentId: nil, attachmentUrl: nil, attachmentName: nil, now: now
        )
        aviso["kind"] = "SYSTEM"
        guard var lista = messages[channelId], !lista.isEmpty else { return }
        lista[lista.count - 1] = aviso
        messages[channelId] = lista
    }

    func fxMencionables(_ channelId: Int) -> [DemoJSON] {
        guard let seed = channelSeed(channelId) else { return [] }
        return demoMemberIds(seed).filter { $0 != DemoMode.meId }.map { id in
            let p = DemoData.person(id)
            return dj(["id": p.id, "nombre": p.nombre, "puesto": p.puesto, "avatarUrl": NSNull(), "enGrupo": true])
        }
    }

    func fxCompartido(tipo: String) -> DemoJSON {
        func item(_ id: Int, _ autor: Int, _ minutos: Int, _ extra: DemoJSON) -> DemoJSON {
            var base = dj(["id": id, "parentId": NSNull(), "createdAt": iso(-minutos), "autor": DemoData.person(autor).nombre])
            for (clave, valor) in extra { base[clave] = valor }
            return base
        }
        let archivos = [
            item(7005, 108, 20, ["clase": "archivo", "url": "demo/documento.pdf", "nombre": "Hoja de servicio.pdf"]),
            item(7002, 101, 41, ["clase": "archivo", "url": "demo/documento.pdf", "nombre": "Plano del acceso principal.pdf"]),
        ]
        let links = [
            item(7006, 101, 6, ["clase": "link", "links": [dj(["texto": "Corporativo Atlixco: tablero", "href": "/erp/actividades/5156"])]]),
        ]
        let items = tipo == "archivos" ? archivos : (tipo == "links" ? links : [])
        return dj([
            "tipo": tipo, "hasMore": false, "items": items,
            "conteos": dj(["fotos": 0, "links": links.count, "archivos": archivos.count]),
        ])
    }

    func fxLecturas(messageId: Int) -> DemoJSON {
        let canal = messages.first { $0.value.contains { ($0["id"] as? Int) == messageId } }?.key ?? 201
        let otros = channelSeed(canal).map { demoMemberIds($0).filter { $0 != DemoMode.meId } } ?? []
        // En el demo ya lo vio la mitad; a la mayoría de los demás ya les llegó.
        let mitad = (otros.count + 1) / 2
        func fila(_ id: Int) -> DemoJSON { dj(["id": id, "nombre": DemoData.person(id).nombre, "avatarUrl": NSNull()]) }
        let vieron = otros.prefix(mitad).enumerated().map { indice, id -> DemoJSON in
            var f = fila(id)
            f["readAt"] = iso(-(indice + 1))
            return f
        }
        let faltan = otros.dropFirst(mitad).enumerated().map { indice, id -> DemoJSON in
            var f = fila(id)
            f["delivered"] = indice != 0
            return f
        }
        return dj(["messageId": messageId, "seen": vieron, "pending": faltan])
    }

    func fxMisMenciones() -> DemoJSON {
        var hits: [DemoJSON] = []
        for (id, texto) in [
            (7006, "[@Valeria Montes](user:1) ya quedó la acometida del tablero. Van 2 de 8 circuitos."),
            (7203, "[@Valeria Montes](user:1) el inventario mensual empieza hoy, avisa si necesitas material."),
        ] {
            for seed in allChannelSeeds() {
                guard var hit = messages[seed.id]?.first(where: { ($0["id"] as? Int) == id }) else { continue }
                hit["body"] = texto
                hit["channel"] = dj(["id": seed.id, "name": seed.name, "kind": seed.kind])
                hits.append(hit)
            }
        }
        return dj(["messages": hits, "hasMore": false])
    }

    /// `GET me/persona/:id`.
    func fxPersona(_ id: Int) -> DemoJSON {
        let p = DemoData.person(id)
        func corta(_ q: DemoPerson) -> DemoJSON { dj(["id": q.id, "nombre": q.nombre, "avatarUrl": NSNull()]) }
        return dj([
            "id": p.id, "nombre": p.nombre, "email": p.email, "puesto": p.puesto, "area": p.departamento,
            "avatarUrl": NSNull(), "activa": true, "soyYo": id == DemoMode.meId,
            "jefe": p.managerId.map { corta(DemoData.person($0)) as Any } ?? NSNull(),
            "equipo": DemoData.people.filter { $0.managerId == id }.map(corta),
            "puede": dj(["actividades": true, "asistencia": true, "desempeno": true, "expediente": true]),
        ])
    }

    // MARK: Mensajes

    func fxChatMessages(channelId: Int, parentId: Int?) -> DemoJSON {
        let all = messages[channelId] ?? []
        var page: [DemoJSON]
        if let parentId, parentId > 0 {
            page = all.filter { ($0["parentId"] as? Int) == parentId }
        } else {
            // La conversación solo trae los mensajes del canal; las respuestas viven en su hilo.
            page = all.filter { (($0["parentId"] as? Int) ?? 0) <= 0 }
        }
        // El servidor manda los más recientes primero en cada página; la app los ordena.
        page.sort { lhs, rhs in
            (lhs["id"] as? Int ?? 0) < (rhs["id"] as? Int ?? 0)
        }
        return dj(["messages": page, "hasMore": false])
    }

    func fxChatPins(channelId: Int) -> DemoJSON {
        let pinned = (messages[channelId] ?? []).filter { !($0["pinnedAt"] is NSNull) && $0["pinnedAt"] != nil }
        return dj(["messages": pinned])
    }

    /// Mensaje nuevo de la persona en sesión.
    func addMessage(
        channelId: Int,
        body: String,
        parentId: Int?,
        attachmentUrl: String?,
        attachmentName: String?,
        duracionMs: Int? = nil,
        now: Date
    ) -> DemoJSON {
        nextMessageId += 1
        let id = nextMessageId
        var message = dj([
            "id": id,
            "channelId": channelId,
            "authorId": DemoMode.meId,
            "kind": "TEXT",
            "body": body,
            "pinnedAt": NSNull(),
            "editedAt": NSNull(),
            "createdAt": DemoClock.iso(now),
            "author": authorJSON(DemoMode.meId),
            "replyCount": 0,
            "reactions": [DemoJSON](),
            "receipt": dj(["messageId": id, "state": "sent", "readCount": 0, "recipientCount": 1]),
        ])
        if let parentId, parentId > 0 { message["parentId"] = parentId } else { message["parentId"] = NSNull() }
        if let attachmentUrl, !attachmentUrl.isEmpty { message["attachmentUrl"] = attachmentUrl } else { message["attachmentUrl"] = NSNull() }
        if let attachmentName, !attachmentName.isEmpty { message["attachmentName"] = attachmentName } else { message["attachmentName"] = NSNull() }
        // Como el servidor: la duración solo se guarda en un audio. Si quien llama no la manda (el enrutador del
        // demo todavía no la pasa), sale del nombre del archivo («nota-de-voz-<ms>-<N>s.m4a»).
        let esAudio = ChatV2Rules.esNotaDeVoz(nombre: attachmentName)
        let duracion = esAudio
            ? ChatV2Rules.duracionDeNota(duracionMs: duracionMs, nombre: attachmentName ?? "")
            : nil
        message["duracionMs"] = duracion.map { $0 as Any } ?? NSNull()
        messageDates[id] = now

        var list = messages[channelId] ?? []
        if let parentId, parentId > 0, let index = list.firstIndex(where: { ($0["id"] as? Int) == parentId }) {
            var parent = list[index]
            parent["replyCount"] = (parent["replyCount"] as? Int ?? 0) + 1
            list[index] = parent
        }
        list.append(message)
        messages[channelId] = list
        channelUnread[channelId] = 0
        return message
    }

    /// Fija o desfija un mensaje.
    func togglePin(messageId: Int, now: Date) -> DemoJSON {
        for (channelId, list) in messages {
            guard let index = list.firstIndex(where: { ($0["id"] as? Int) == messageId }) else { continue }
            var message = list[index]
            if message["pinnedAt"] is NSNull || message["pinnedAt"] == nil {
                message["pinnedAt"] = DemoClock.iso(now)
            } else {
                message["pinnedAt"] = NSNull()
            }
            var updated = list
            updated[index] = message
            messages[channelId] = updated
            return message
        }
        return [:]
    }

    func editMessage(messageId: Int, body: String, now: Date) -> DemoJSON {
        for (channelId, list) in messages {
            guard let index = list.firstIndex(where: { ($0["id"] as? Int) == messageId }) else { continue }
            var message = list[index]
            message["body"] = body
            message["editedAt"] = DemoClock.iso(now)
            var updated = list
            updated[index] = message
            messages[channelId] = updated
            return message
        }
        return [:]
    }

    // MARK: Colegas, menciones y búsqueda

    func fxColleagues(query: String) -> [DemoJSON] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return DemoData.team
            .filter { q.isEmpty || $0.nombre.lowercased().contains(q) || $0.puesto.lowercased().contains(q) }
            .map { dj(["id": $0.id, "nombre": $0.nombre, "email": $0.email, "puesto": $0.puesto, "avatarUrl": NSNull()]) }
    }

    func fxMentions(query: String) -> [DemoJSON] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return DemoData.team
            .filter { q.isEmpty || $0.nombre.lowercased().contains(q) }
            .map { dj(["id": $0.id, "label": $0.corto, "subtitle": $0.puesto, "kind": "USER"]) }
    }

    func fxChatSearch(query: String, channelId: Int?) -> DemoJSON {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard q.count >= 2 else { return dj(["messages": [DemoJSON]()]) }
        var hits: [DemoJSON] = []
        for seed in allChannelSeeds() {
            if let channelId, channelId != seed.id { continue }
            for message in messages[seed.id] ?? [] {
                let body = (message["body"] as? String ?? "").lowercased()
                guard body.contains(q) else { continue }
                var hit = message
                hit["channel"] = dj(["id": seed.id, "name": seed.name, "kind": seed.kind])
                hits.append(hit)
            }
        }
        return dj(["messages": hits])
    }

    // MARK: Altas

    func openDirectChannel(with userId: Int) -> DemoJSON {
        if let existing = allChannelSeeds().first(where: { $0.kind == "DIRECT" && $0.peer == userId }) {
            return channelJSON(existing)
        }
        nextChannelId += 1
        let person = DemoData.person(userId)
        let seed = DemoChannelSeed(
            id: nextChannelId, kind: "DIRECT", name: person.nombre, topic: person.puesto,
            peer: userId, members: 2, unread: 0
        )
        extraChannels.append(seed)
        messages[seed.id] = []
        channelUnread[seed.id] = 0
        return channelJSON(seed)
    }

    func createChannel(name: String, kind: String, topic: String) -> DemoJSON {
        nextChannelId += 1
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let seed = DemoChannelSeed(
            id: nextChannelId, kind: kind.isEmpty ? "PUBLIC" : kind, name: clean.isEmpty ? "nuevo-canal" : clean,
            topic: topic, peer: nil, members: 1, unread: 0
        )
        extraChannels.append(seed)
        messages[seed.id] = []
        channelUnread[seed.id] = 0
        return channelJSON(seed)
    }
}
