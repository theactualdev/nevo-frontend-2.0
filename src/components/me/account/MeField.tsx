import { Input } from "@/components/shared/Input";
import { cn } from "@/lib/utils";

/**
 * THE /ME DOOR FIELD, as the door frames draw it: one box, the label small
 * above the value inside it - min 56 tall, radius 10, cream-elevated with a
 * 1.5px navy/30 edge; label 12/500 in the frames' muted violet; the value
 * 16 / 17 / 18. The shared `Input` is the control, stripped of its own box.
 *
 * `invalid` marks the box as the house marks a field in error - violet, never
 * red - and says nothing: no line is written for any field error yet (ME-C1).
 *
 * `inset`: the guardian field, which sits on cream inside its violet group.
 */
export function MeField({
  label,
  invalid = false,
  inset = false,
  className,
  ...input
}: Omit<React.ComponentProps<"input">, "className"> & {
  label: string;
  invalid?: boolean;
  inset?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-14 w-full max-w-[420px] cursor-text flex-col justify-center gap-0.5 rounded-[10px] border-[1.5px] px-[18px] py-2 text-left transition-[border-color,box-shadow]",
        inset ? "bg-nevo-cream" : "bg-nevo-cream-elevated",
        invalid
          ? "border-nevo-violet ring-[3px] ring-nevo-violet/[0.28]"
          : "border-nevo-navy/30 focus-within:border-nevo-navy focus-within:ring-[3px] focus-within:ring-nevo-navy/[0.18]",
        className,
      )}
    >
      <span className="text-xs font-medium tracking-[0.02em] text-nevo-violet-text">
        {label}
      </span>
      <Input
        {...input}
        aria-invalid={invalid || undefined}
        className="h-auto min-h-5 rounded-none border-0 bg-transparent p-0 text-base shadow-none ring-0 focus:ring-0 md:text-[17px] xl:text-lg"
      />
    </label>
  );
}
