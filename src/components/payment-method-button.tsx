import { ChevronRight, type LucideIcon } from 'lucide-react';

interface PaymentMethodButtonProps {
  icon: LucideIcon;
  french: string;
  english: string;
  disabled?: boolean;
  onClick: () => void;
}

export function PaymentMethodButton({ icon: Icon, french, english, disabled, onClick }: PaymentMethodButtonProps) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-left text-slate-950 hover:border-primary focus-visible:outline-primary active:bg-slate-100 disabled:border-slate-200 disabled:text-slate-500">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
        <Icon aria-hidden={true} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span lang="fr" className="block text-lg font-semibold">{french}</span>
        <span lang="en" className="mt-0.5 block text-base text-slate-600">{english}</span>
      </span>
      {!disabled && <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-500" />}
    </button>
  );
}
