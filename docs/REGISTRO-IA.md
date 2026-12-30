# Registro de lo dicho y lo interpretado por la IA

Adam, 29-12-2026: guardar tal cual lo que la persona le dijo a la IA junto a lo que la IA interpretó, para ver en qué falla.
**Solo vive en la base** («déjalo solo en la dB para que tú consultes»): no hay pantalla ni ruta de la API. Se consulta en
solo lectura cuando Adam pide un análisis; lo que salga trae palabras de personas y clientes: no se copia al repo.

Tabla `ia_interpretaciones`, un renglón por llamada a la IA (código: `apps/api/src/ai/registro/`):

| Columna | Qué es |
|---|---|
| `dicho` | Lo que dijo o escribió, tal cual. Vacío si ya vive en otra tabla (`dichoEn`, `entidad`, `entidadId`). |
| `interpretado` / `resultado` | Lo que contestó la IA / lo que se le enseñó a la persona. |
| `corregido`, `cambios` | Lo que la persona dejó al final y qué campos cambió. |
| `veredicto` | ACEPTADA (se usó igual; no prueba que esté bien), CORREGIDA, DESCARTADA, CONTINUADA, FALLO, SIN_REVISAR; BIEN y MAL se ponen a mano. |

- **Sin contenido, solo la cuenta** (`entrada.reservado`): chats privados con Nexi, motivos de falta, claves de equipos,
  dictado suelto y mensajes del chat. Las contraseñas dictadas se tapan. El audio no se guarda.
- **Plazo:** 365 días; 180 si lo dijo un cliente. Después queda el renglón sin contenido.
- **Se apaga** con `ia.registro.modo` (`docs/PILOTO.md` §2.1).

```sql
-- Dónde falla más, por función (30 días)
select proceso, veredicto, count(*) from ia_interpretaciones
where "companyId" = 1 and "createdAt" > now() - interval '30 days' group by 1, 2 order by 1, 3 desc;

-- Qué campos se corrigen más
select proceso, regexp_replace(c, '\[\d+\]', '', 'g') as campo, count(*)
from ia_interpretaciones, jsonb_array_elements_text(cambios) c
where "companyId" = 1 and veredicto = 'CORREGIDA' group by 1, 2 order by 3 desc limit 30;

-- Casos completos de una función
select id, "createdAt", dicho, resultado, corregido, cambios from ia_interpretaciones
where "companyId" = 1 and proceso = 'asistente-actividades' and veredicto in ('CORREGIDA', 'DESCARTADA', 'MAL')
order by id desc limit 20;

-- Lo que se dijo en una junta, junto a su minuta
select i.id, i.resultado, i.corregido, (select string_agg(p.texto, E'\n' order by p.parte) from meeting_recording_parts p
  join meeting_recordings g on g.id = p."recordingId" where g."meetingId" = i."entidadId") as dicho
from ia_interpretaciones i where i."companyId" = 1 and i.proceso = 'reunion-minuta' order by i.id desc limit 5;
```
