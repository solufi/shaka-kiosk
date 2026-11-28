export function fridgeInstructions(phase?: string): string {
  if (phase === 'preparing') return 'Placez la main sur la poignée du frigo du haut. Tirez dès le déclic.';
  if (phase === 'unlocking') return 'Ouvrez la porte du frigo dès le déclic.';
  if (phase === 'awaiting_open') return 'Ouvrez la porte du frigo et prenez vos articles.';
  if (phase === 'awaiting_close') return 'Refermez la porte du frigo pour terminer.';
  return 'Prenez vos articles dans le frigo, puis refermez la porte.';
}
