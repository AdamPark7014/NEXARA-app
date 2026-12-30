import {
  actividadCerradaParaRevision,
  cadenaConResponsable,
  cadenasDeMando,
  conRevisores,
  leerRevisores,
  esperaRevision,
  ordenarPorEspera,
  reglaDeRevision,
  revisaTodo,
  type EslabonRevision,
  msHabiles,
  revisionEscalada,
  revisionParaTi,
  leTocaRevisarA,
} from './revision-evidencias';

// Organigrama de prueba: Christian (1) ← José Antonio (39) ← Roberto (40); David (8) ← Israel (16).
const usuarios = [
  { id: 1, managerId: null },
  { id: 39, managerId: 1 },
  { id: 40, managerId: 39 },
  { id: 8, managerId: 1 },
  { id: 16, managerId: 8 },
];
const jefesDe = cadenasDeMando(
  usuarios,
  usuarios.map((u) => u.id),
);

const t0 = new Date('2026-10-28T15:00:00Z');
const despues = (s: number) => new Date(t0.getTime() + s * 1000);
const fila = (userId: number, rol: string, asignadoAt = t0, retiradoAt: Date | null = null): EslabonRevision => ({
  userId,
  rol,
  asignadoAt,
  retiradoAt,
});

describe('cadenasDeMando', () => {
  it('sube por managerId hasta arriba', () => {
    expect([...(jefesDe.get(40) ?? [])]).toEqual([39, 1]);
    expect([...(jefesDe.get(1) ?? [])]).toEqual([]);
  });

  it('no se cicla si el organigrama tiene un lazo', () => {
    const lazo = cadenasDeMando(
      [
        { id: 2, managerId: 3 },
        { id: 3, managerId: 2 },
      ],
      [2],
    );
    expect([...(lazo.get(2) ?? [])]).toEqual([3]);
  });
});

describe('revisaTodo', () => {
  it('dirección, consola y evidences.review revisan a cualquiera', () => {
    expect(revisaTodo({ id: 1, roleKey: 'ceo' })).toBe(true);
    expect(revisaTodo({ id: 1, email: 'gerencia@nexara.com.mx' })).toBe(true);
    expect(revisaTodo({ id: 5, permissions: ['evidences.review'] })).toBe(true);
    expect(revisaTodo({ id: 5, isSuperAdmin: true })).toBe(true);
  });

  it('un encargado cualquiera no', () => {
    expect(revisaTodo({ id: 39, email: 'jose.ramirez@nexara.com.mx', roleKey: 'coord_soporte', permissions: [] })).toBe(
      false,
    );
  });
});

describe('cadenaConResponsable', () => {
  it('agrega al responsable al frente si no tiene fila', () => {
    const cadena = cadenaConResponsable([fila(40, 'TECNICO')], 39, () => fila(39, 'LEAD'));
    expect(cadena.map((m) => m.userId)).toEqual([39, 40]);
  });

  it('no lo duplica si ya está en el equipo', () => {
    const cadena = cadenaConResponsable([fila(39, 'LEAD'), fila(40, 'TECNICO')], 39, () => fila(39, 'LEAD'));
    expect(cadena.map((m) => m.userId)).toEqual([39, 40]);
  });
});

describe('reglaDeRevision', () => {
  const base = { todo: false, esResponsable: false, despacho: false, jefesDe };

  it('el jefe por organigrama revisa a su gente, aunque no esté en la actividad', () => {
    const cadena = [fila(40, 'TECNICO')];
    const { puedeRevisar } = reglaDeRevision({ ...base, viewerId: 39, cadena });
    expect(puedeRevisar(cadena[0]!)).toBe(true);
    // Christian también: está arriba en el organigrama.
    expect(reglaDeRevision({ ...base, viewerId: 1, cadena }).puedeRevisar(cadena[0]!)).toBe(true);
  });

  it('nadie se revisa a sí mismo, ni quien revisa todo', () => {
    const cadena = [fila(40, 'TECNICO')];
    expect(reglaDeRevision({ ...base, todo: true, viewerId: 40, cadena }).puedeRevisar(cadena[0]!)).toBe(false);
  });

  it('alguien de otra rama no revisa', () => {
    const cadena = [fila(40, 'TECNICO')];
    expect(reglaDeRevision({ ...base, viewerId: 8, cadena }).puedeRevisar(cadena[0]!)).toBe(false);
  });

  it('el responsable revisa a su equipo', () => {
    const cadena = [fila(16, 'TECNICO')];
    expect(reglaDeRevision({ ...base, esResponsable: true, viewerId: 39, cadena }).puedeRevisar(cadena[0]!)).toBe(true);
  });

  it('el encargado revisa a quien la recibió después de él', () => {
    const cadena = [fila(8, 'LEAD'), fila(16, 'TECNICO', despues(60))];
    const { puedeRevisar, soyEncargado } = reglaDeRevision({ ...base, viewerId: 8, cadena });
    expect(soyEncargado).toBe(true);
    expect(puedeRevisar(cadena[1]!)).toBe(true);
  });

  it('a la vez (menos de 5 s) solo revisa al que no es encargado', () => {
    const otroLead = fila(40, 'LEAD', despues(2));
    const tecnico = fila(16, 'TECNICO', despues(2));
    const cadena = [fila(77, 'LEAD'), otroLead, tecnico];
    const { puedeRevisar } = reglaDeRevision({ ...base, jefesDe: new Map(), viewerId: 77, cadena });
    expect(puedeRevisar(otroLead)).toBe(false);
    expect(puedeRevisar(tecnico)).toBe(true);
  });

  it('un encargado que ya salió del equipo deja de revisar por la cadena', () => {
    const cadena = [fila(77, 'LEAD', t0, despues(30)), fila(16, 'TECNICO', despues(60))];
    expect(reglaDeRevision({ ...base, jefesDe: new Map(), viewerId: 77, cadena }).puedeRevisar(cadena[1]!)).toBe(false);
  });

  it('en despacho, quien solo la reparte no tiene evidencia que revisar', () => {
    const cadena = [fila(39, 'LEAD'), fila(40, 'TECNICO', despues(60))];
    const { puedeRevisar } = reglaDeRevision({ ...base, todo: true, despacho: true, viewerId: 1, cadena });
    expect(puedeRevisar(cadena[0]!)).toBe(false);
    expect(puedeRevisar(cadena[1]!)).toBe(true);
  });
});

describe('esperaRevision', () => {
  it('enviada y sin decisión, o corrección reenviada', () => {
    expect(esperaRevision({ status: 'COMPLETED', reviewStatus: 'PENDING' })).toBe(true);
    expect(esperaRevision({ status: 'COMPLETED', reviewStatus: null })).toBe(true);
  });

  it('ni aprobada, ni devuelta, ni a medias', () => {
    expect(esperaRevision({ status: 'COMPLETED', reviewStatus: 'APPROVED' })).toBe(false);
    expect(esperaRevision({ status: 'COMPLETED', reviewStatus: 'REJECTED' })).toBe(false);
    expect(esperaRevision({ status: 'EXIT_PHOTO', reviewStatus: 'PENDING' })).toBe(false);
  });
});

describe('actividadCerradaParaRevision', () => {
  it('Por Validar y En Proceso siguen abiertas para revisar', () => {
    expect(actividadCerradaParaRevision('Por Validar')).toBe(false);
    expect(actividadCerradaParaRevision('En Proceso')).toBe(false);
  });

  it('finalizada, cancelada o no cumplida ya no', () => {
    expect(actividadCerradaParaRevision('Finalizada')).toBe(true);
    expect(actividadCerradaParaRevision('Cancelada')).toBe(true);
    expect(actividadCerradaParaRevision('No cumplida')).toBe(true);
  });
});

describe('ordenarPorEspera', () => {
  it('la que más lleva esperando va primero; sin fecha, al final', () => {
    const items = [
      { id: 'b', enviadaAt: despues(120) },
      { id: 'sin', enviadaAt: null },
      { id: 'a', enviadaAt: despues(10) },
    ];
    expect(ordenarPorEspera(items).map((i) => i.id)).toEqual(['a', 'b', 'sin']);
  });
});

describe('a quién le toca revisar (Adam, 01-11: Christian ve todo sin tener que hacer nada)', () => {
  const base = {
    revisaTodo: true,
    esJefeDirecto: false,
    esResponsable: false,
    estaEncima: false,
    tieneJefe: true,
    esJefeArriba: true,
    escalada: false,
  };

  it('quien no revisa todo: lo que puede ver es suyo', () => {
    expect(revisionParaTi({ ...base, revisaTodo: false })).toBe(true);
  });

  it('dirección: lo de otro jefe no le toca, hasta que pasa de 24 h', () => {
    expect(revisionParaTi(base)).toBe(false);
    // El detalle dice de quién es; si es de quien mira, nada.
    expect(leTocaRevisarA({ ...base, jefe: 'Diego Santillán' })).toBe('Diego Santillán');
    expect(leTocaRevisarA({ ...base, esJefeDirecto: true, jefe: 'Diego Santillán' })).toBeNull();
    expect(revisionParaTi({ ...base, escalada: true })).toBe(true);
  });

  it('lo escalado sube por la cadena: a quien está fuera de ella no le aparece', () => {
    expect(revisionParaTi({ ...base, escalada: true, esJefeArriba: false })).toBe(false);
  });

  it('su gente directa, lo que tiene a cargo y lo de quien no tiene jefe sí son suyos', () => {
    expect(revisionParaTi({ ...base, esJefeDirecto: true })).toBe(true);
    expect(revisionParaTi({ ...base, esResponsable: true })).toBe(true);
    expect(revisionParaTi({ ...base, estaEncima: true })).toBe(true);
    expect(revisionParaTi({ ...base, tieneJefe: false })).toBe(true);
  });

  it('revisionEscalada cuenta 24 h hábiles; sin fecha no se escala', () => {
    // Martes a miércoles.
    const ahora = new Date('2026-11-11T18:00:00Z');
    expect(revisionEscalada(new Date('2026-11-10T17:00:00Z'), ahora)).toBe(true);
    expect(revisionEscalada(new Date('2026-11-10T19:00:00Z'), ahora)).toBe(false);
    expect(revisionEscalada(null, ahora)).toBe(false);
  });

  it('el fin de semana no cuenta: lo del viernes en la tarde no le cae a dirección el lunes temprano', () => {
    const viernes1800 = new Date('2026-11-14T00:00:00Z');
    expect(revisionEscalada(viernes1800, new Date('2026-11-16T15:00:00Z'))).toBe(false); // lunes 9:00
    expect(revisionEscalada(viernes1800, new Date('2026-11-17T01:00:00Z'))).toBe(true); // lunes 19:00
  });

  it('lo que ya estaba pendiente empieza a contar el primer día con la regla nueva', () => {
    const viejo = new Date('2026-10-20T18:00:00Z');
    expect(revisionEscalada(viejo, new Date('2026-11-03T18:00:00Z'))).toBe(false); // martes 3
    expect(revisionEscalada(viejo, new Date('2026-11-04T18:00:00Z'))).toBe(true); // miércoles 4
  });

  it('msHabiles no cuenta sábado ni domingo', () => {
    const h = (ms: number) => Math.round(ms / 3_600_000);
    expect(h(msHabiles(new Date('2026-11-14T18:00:00Z'), new Date('2026-11-15T18:00:00Z')))).toBe(0);
    expect(h(msHabiles(new Date('2026-11-10T18:00:00Z'), new Date('2026-11-11T18:00:00Z')))).toBe(24);
  });
});

describe('quien revisa por encargo', () => {
  const org = [{ id: 1, managerId: null }, { id: 7, managerId: 1 }, { id: 38, managerId: 1 }, { id: 61, managerId: 8 }];

  it('le toca a quien revisa, y al pasar el plazo sube a su jefe', () => {
    const r = conRevisores(org, [{ userId: 38, revisorId: 7 }]);
    expect(r.find((u) => u.id === 38)?.managerId).toBe(7);
    expect(r.find((u) => u.id === 61)?.managerId).toBe(8);
    expect([...(cadenasDeMando(r, [38]).get(38) ?? [])]).toEqual([7, 1]);
    expect(org.find((u) => u.id === 38)?.managerId).toBe(1);
  });

  describe('un encargado de área no queda a cargo de otro (Adam, 03-11)', () => {
    const roles = [
      { id: 38, roleKey: 'administrativo' },
      { id: 39, roleKey: 'enc_soporte' },
      { id: 3, roleKey: 'arquitecto' },
      { id: 8, roleKey: 'coord_operaciones' },
      { id: 7, roleKey: 'coord_operaciones' },
      { id: 61, roleKey: 'ing_campo' },
      { id: 35, roleKey: 'ceo' },
    ];
    const conFilas = (filas: Array<{ userId: number; revisorId: number }>) => ({
      revisorEvidencia: { findMany: async () => filas },
      user: { findMany: async () => roles },
    });

    it('la fila no cuenta: avisos, cola y permiso vuelven con su jefe', async () => {
      const vigentes = await leerRevisores(conFilas([38, 39, 3, 8].map((userId) => ({ userId, revisorId: 7 }))), 1);
      expect(vigentes).toEqual([]);
      const r = conRevisores(org, vigentes);
      expect(r.find((u) => u.id === 38)?.managerId).toBe(1);
      expect([...(cadenasDeMando(r, [38]).get(38) ?? [])]).toEqual([1]);
    });

    it('dirección sí puede revisarlos por encargo, y a quien no es encargado se le puede delegar', async () => {
      const filas = [{ userId: 38, revisorId: 35 }, { userId: 61, revisorId: 7 }];
      await expect(leerRevisores(conFilas(filas), 1)).resolves.toEqual(filas);
    });

    it('si no se pueden leer los roles, manda el organigrama', async () => {
      const prisma = { ...conFilas([{ userId: 38, revisorId: 7 }]), user: { findMany: async () => { throw new Error('sin base'); } } };
      await expect(leerRevisores(prisma, 1)).resolves.toEqual([]);
    });
  });

  it('sin revisores manda el organigrama, y si la tabla falla también', async () => {
    expect(conRevisores(org, [])).toBe(org);
    await expect(leerRevisores({}, 1)).resolves.toEqual([]);
    await expect(leerRevisores({ revisorEvidencia: { findMany: async () => { throw new Error('sin tabla'); } } }, 1)).resolves.toEqual([]);
    await expect(leerRevisores({ revisorEvidencia: { findMany: async () => [{ userId: 38, revisorId: 7 }] } }, null)).resolves.toEqual([]);
  });
});
