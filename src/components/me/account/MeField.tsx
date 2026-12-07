import { Input } from "@/components/shared/Input";
import { cn } from "@/lib/utils";

/**
 * THE /ME DOOR FIELD, as the door frames draw it: one box, the label small
 * above the value inside it - min 56 tall, radius 10, cream-elevated with a
 * 1.5px navy/30 edge; label 12/500 in the frames' muted violet; the value
 * 16 / 17 / 18. Both lines as tight as the frames set them (the label's
 * "normal" line, the value's body + 4), so the box is the frames' 56 - it was
 * 60-64 on the inherited 1.5 lines. The shared `Input` is the control, stripped of its own box.
 *
 * `invalid` marks the box as the house marks a field in error - violet, never
 * red - and says nothing: no line is written for any field error yet (ME-C1).
 *
 * `inset`: the guardian field, which sits on cream inside its violet group.
 *
 * `end`: a control inside the box, after the value - sign-in's "Forget this
 * email" where the box is wide enough (frame 00). It sits beside the label,
 * not in it, so pressing it never lands in the field.
 */
export function MeField({
  label,
  invalid = false,
  inset = false,
  end,
  className,
  ...input
}: Omit<React.ComponentProps<"input">, "className"> & {
  label: string;
  invalid?: boolean;
  inset?: boolean;
  end?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-14 w-full max-w-[420px] items-center gap-2.5 rounded-[10px] border-[1.5px] py-2 pl-[18px] text-left transition-[border-color,box-shadow]",
        end ? "pr-2.5" : "pr-[18px]",
        inset ? "bg-nevo-cream" : "bg-nevo-cream-elevated",
        invalid
          ? "border-nevo-violet ring-[3px] ring-nevo-violet/[0.28]"
          : "border-nevo-navy/30 focus-within:border-nevo-navy focus-within:ring-[3px] focus-within:ring-nevo-navy/[0.18]",
        className,
      )}
    >
      <label className="flex min-w-0 flex-1 cursor-text flex-col justify-center gap-0.5">
        <span className="text-xs leading-[1.2] font-medium tracking-[0.02em] text-nevo-violet-text">
          {label}
        </span>
        <Input
          {...input}
          aria-invalid={invalid || undefined}
          className="h-auto min-h-5 truncate rounded-none border-0 bg-transparent p-0 text-base leading-5 shadow-none ring-0 focus:ring-0 md:text-[17px] md:leading-[21px] xl:text-lg xl:leading-[22px]"
        />
      </label>
      {end}
    </div>
  );
}
