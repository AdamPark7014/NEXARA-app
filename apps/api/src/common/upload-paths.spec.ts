import * as path from 'path';
import { getUserDocsUploadDir, getUsersUploadDir } from './upload-paths';

describe('carpetas de archivos subidos', () => {
  const antes = process.env.UPLOADS_ROOT;
  afterEach(() => {
    if (antes === undefined) delete process.env.UPLOADS_ROOT;
    else process.env.UPLOADS_ROOT = antes;
  });

  it('las fotos de perfil se guardan donde se sirven: en UPLOADS_ROOT', () => {
    process.env.UPLOADS_ROOT = '/datos/archivos';
    expect(getUsersUploadDir('/app/apps/api/dist/me')).toBe(path.join('/datos/archivos', 'users'));
    expect(getUserDocsUploadDir('/app/apps/api/dist/me')).toBe(path.join('/datos/archivos', 'user-docs'));
  });

  it('sin la variable siguen en la carpeta del repo (lo mismo que hoy en producción)', () => {
    delete process.env.UPLOADS_ROOT;
    expect(getUsersUploadDir('/app/apps/api/dist/me')).toBe('/app/uploads/users');
  });
});
