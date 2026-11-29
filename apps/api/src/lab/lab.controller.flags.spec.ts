import { ForbiddenException } from '@nestjs/common';
import { LabController } from './lab.controller';

function armar() {
  const servicio = {
    listFlags: jest.fn(async () => []),
    setFlag: jest.fn(async (key: string, enabled: boolean) => ({ key, enabled })),
    upsertFlag: jest.fn(async (dto: unknown) => dto),
    deleteFlag: jest.fn(async () => ({ ok: true })),
  };
  return { ctl: new LabController(servicio as never), servicio };
}

// `lab.access` lo tiene el CEO de cada empresa: es de una empresa, no de la plataforma.
const CEO_DE_EMPRESA = { id: 5, roleKey: 'ceo', permissions: ['lab.access', 'console.admin'] };
const PLATAFORMA = { id: 1, isSuperAdmin: true };
const PLATAFORMA_POR_ROL = { id: 2, roleKey: 'super_admin' };

describe('banderas de /api/lab: rigen para todas las empresas, solo la plataforma las cambia', () => {
  it('el CEO de una empresa no puede cambiar, crear ni borrar una bandera', () => {
    const { ctl, servicio } = armar();
    expect(() => ctl.setFlag('lab.ai.live', false, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.upsertFlag({ key: 'lab.nueva', scope: 'lab', enabled: true }, CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(() => ctl.deleteFlag('product.ai.triage', CEO_DE_EMPRESA)).toThrow(ForbiddenException);
    expect(servicio.setFlag).not.toHaveBeenCalled();
    expect(servicio.upsertFlag).not.toHaveBeenCalled();
    expect(servicio.deleteFlag).not.toHaveBeenCalled();
  });

  it('el aviso es corto, en español y no nombra a nadie ni a ninguna empresa', () => {
    const { ctl } = armar();
    let mensaje = '';
    try {
      ctl.setFlag('lab.ai.live', true, CEO_DE_EMPRESA);
    } catch (e) {
      mensaje = (e as ForbiddenException).message;
    }
    expect(mensaje).toBe('Las banderas rigen para todas las empresas: solo las cambia un administrador de la plataforma.');
  });

  it('sin sesión tampoco: ni usuario vacío ni usuario sin rol', () => {
    const { ctl, servicio } = armar();
    expect(() => ctl.setFlag('lab.ai.live', true, undefined)).toThrow(ForbiddenException);
    expect(() => ctl.setFlag('lab.ai.live', true, null)).toThrow(ForbiddenException);
    expect(() => ctl.deleteFlag('lab.ai.live', {})).toThrow(ForbiddenException);
    expect(servicio.setFlag).not.toHaveBeenCalled();
    expect(servicio.deleteFlag).not.toHaveBeenCalled();
  });

  it('la plataforma las cambia igual que antes: misma llamada al servicio con los mismos datos', async () => {
    for (const usuario of [PLATAFORMA, PLATAFORMA_POR_ROL]) {
      const { ctl, servicio } = armar();
      // El valor que llega en el cuerpo se vuelve booleano, como siempre.
      await expect(ctl.setFlag('lab.ai.live', true, usuario)).resolves.toEqual({ key: 'lab.ai.live', enabled: true });
      await ctl.setFlag('lab.ai.live', 'x' as never, usuario);
      expect(servicio.setFlag).toHaveBeenNthCalledWith(1, 'lab.ai.live', true);
      expect(servicio.setFlag).toHaveBeenNthCalledWith(2, 'lab.ai.live', true);
      const dto = { key: 'lab.nueva', scope: 'lab', description: 'prueba', enabled: false, metadata: { a: 1 } };
      await ctl.upsertFlag(dto, usuario);
      expect(servicio.upsertFlag).toHaveBeenCalledWith(dto);
      await expect(ctl.deleteFlag('lab.nueva', usuario)).resolves.toEqual({ ok: true });
      expect(servicio.deleteFlag).toHaveBeenCalledWith('lab.nueva');
    }
  });

  it('leer las banderas no cambia: la lista sigue abierta a quien pasa el permiso, sin pedir plataforma', async () => {
    const { ctl, servicio } = armar();
    await ctl.listFlags('lab');
    expect(servicio.listFlags).toHaveBeenCalledWith('lab');
  });
});
