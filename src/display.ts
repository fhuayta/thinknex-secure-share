/** Zona horaria para mostrar fechas a personas (en BD todo se guarda en UTC / timestamptz). */
export function displayTz(): string {
  return process.env.APP_TIMEZONE || 'America/Santiago';
}

export function fmtDateTime(d: Date): string {
  return `${d.toLocaleString('es-CL', { timeZone: displayTz() })}`;
}
