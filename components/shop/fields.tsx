// Champs de formulaire de l'espace client (composants serveur, sans état)

const input =
  "mt-1.5 block w-full rounded-[6px] border border-rule bg-chalk px-3.5 py-3 text-[1rem] text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-ink aria-[invalid=true]:border-[#a3361f]";

type Common = { label: string; name: string; hint?: string; className?: string };

export function Field({
  label,
  name,
  hint,
  className = "",
  ...rest
}: Common & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="t-label">{label}</span>
      <input name={name} className={input} {...rest} />
      {hint && <span className="mt-1 block text-[0.85rem] text-muted">{hint}</span>}
    </label>
  );
}

export function TextArea({ label, name, hint, className = "", ...rest }: Common & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="t-label">{label}</span>
      <textarea name={name} className={`${input} min-h-32 resize-y`} {...rest} />
      {hint && <span className="mt-1 block text-[0.85rem] text-muted">{hint}</span>}
    </label>
  );
}

export function Select({ label, name, options, className = "", ...rest }: Common & { options: [string, string][] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="t-label">{label}</span>
      <select name={name} className={input} {...rest}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Check({ name, children, className = "", ...rest }: { name: string; children: React.ReactNode; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`flex items-start gap-3 text-[0.97rem] ${className}`}>
      <input type="checkbox" name={name} className="mt-1 h-4.5 w-4.5 shrink-0 accent-ink" {...rest} />
      <span>{children}</span>
    </label>
  );
}

export function Radio({ name, value, children, ...rest }: { name: string; value: string; children: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-[6px] border border-rule bg-chalk px-4 py-3 text-[0.97rem] has-[:checked]:border-ink">
      <input type="radio" name={name} value={value} className="accent-ink" {...rest} />
      <span>{children}</span>
    </label>
  );
}
