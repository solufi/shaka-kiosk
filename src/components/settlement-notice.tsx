export function SettlementNotice({ message }: { message: string }) {
  const [french, english] = message.split('\n\n');
  return (
    <div role="status" className="max-w-3xl space-y-3 whitespace-pre-line text-center leading-snug">
      {english ? <>
        <p lang="fr" className="text-2xl font-semibold">{french}</p>
        <p lang="en" className="text-xl font-medium">{english}</p>
      </> : <p className="text-xl">{message}</p>}
    </div>
  );
}
