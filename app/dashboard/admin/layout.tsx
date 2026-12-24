import { redirect } from 'next/navigation';
import { obtenerContextoSesionLectura } from '@/utils/sesion-servidor';

/**
 * Guard de servidor del panel de administración (Fase 4).
 * Solo `usuarios.role = 'admin'`; cualquier otro rol vuelve a su dashboard.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const contexto = await obtenerContextoSesionLectura();

  if (!contexto) redirect('/login');
  if (!contexto.esAdminPlataforma) redirect('/dashboard');

  return <>{children}</>;
}
