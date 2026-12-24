/**
 * Skeleton ligero para las navegaciones del dashboard.
 *
 * Next lo muestra al instante mientras el Server Component de la página resuelve
 * sus datos, así el cambio de pestaña nunca se queda «en blanco» ni colgado
 * esperando a las consultas.
 */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando…</span>
      <div className="card-luxury h-32 animate-pulse md:h-36" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, indice) => (
          <div key={indice} className="card-luxury h-24 animate-pulse" />
        ))}
      </div>
      <div className="card-luxury h-64 animate-pulse md:h-72" />
    </div>
  );
}
