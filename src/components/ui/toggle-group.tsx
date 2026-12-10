import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { cva } from "class-variance-authority";
import { cn } from "cn";
import { createContext, useContext, type ReactNode } from "react";

import { CHIP_SHAPE } from "@/components/chip";
import { statusChipFill, type StatusChipStatus } from "@/components/status-chip";

export type ToggleVariant = "segmented" | "chip" | "tab" | "status" | "square";

const GROUP_CLASSES: Record<Exclude<ToggleVariant, "square">, string> = {
  segmented: "inline-flex border-[1.5px] border-border",
  chip: "flex flex-wrap gap-2",
  tab: "flex items-center gap-3",
  status: "flex flex-wrap items-center gap-2",
};

const toggleVariants = cva(
  "cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        segmented:
          "px-4 py-2 text-sm font-medium not-first:border-l-[1.5px] not-first:border-border bg-background text-foreground hover:bg-muted data-pressed:bg-primary data-pressed:text-primary-foreground data-pressed:shadow-block",
        chip: `${CHIP_SHAPE} py-1.5 bg-background hover:bg-muted data-pressed:bg-flag`,
        tab: "border-[1.5px] px-4 py-2 text-base font-medium border-muted bg-background hover:bg-muted data-pressed:border-border data-pressed:bg-flag data-pressed:shadow-block",
        status: `${CHIP_SHAPE} transition-colors data-pressed:shadow-block`,
        square:
          "flex size-8 items-center justify-center border-[1.5px] border-border bg-background data-pressed:bg-flag disabled:opacity-100",
      },
    },
  },
);

const VariantContext = createContext<ToggleVariant>("segmented");

type GroupBase = Omit<
  ToggleGroupPrimitive.Props,
  "value" | "defaultValue" | "onValueChange" | "multiple"
> & { variant: Exclude<ToggleVariant, "square"> };

export type ToggleGroupProps<Value extends string> = GroupBase &
  (
    | { multiple: true; value: readonly Value[]; onValueChange: (value: Value[]) => void }
    | { multiple?: false; value: Value; onValueChange: (value: Value) => void }
  );

/** Single mode never lets the pressed item be cleared. Multiple mode passes arrays through. */
function ToggleGroup<Value extends string>(props: ToggleGroupProps<Value>): ReactNode {
  const { variant, className, multiple, value, onValueChange, ...rest } = props;
  const sharedProps = {
    "data-slot": "toggle-group",
    className: cn(GROUP_CLASSES[variant], className),
    ...rest,
  };
  return (
    <VariantContext.Provider value={variant}>
      {multiple === true ? (
        <ToggleGroupPrimitive<Value>
          {...sharedProps}
          multiple
          value={value}
          onValueChange={(next) => {
            onValueChange(next);
          }}
        />
      ) : (
        <ToggleGroupPrimitive<Value>
          {...sharedProps}
          value={[value]}
          onValueChange={(next) => {
            const [chosen] = next;
            if (chosen !== undefined) onValueChange(chosen);
          }}
        />
      )}
    </VariantContext.Provider>
  );
}

export interface ToggleGroupItemProps<Value extends string> extends TogglePrimitive.Props<Value> {
  status?: StatusChipStatus;
  muted?: boolean;
}

function ToggleGroupItem<Value extends string>({
  className,
  status,
  muted = false,
  ...props
}: ToggleGroupItemProps<Value>): ReactNode {
  const variant = useContext(VariantContext);
  const statusClasses =
    variant === "status" &&
    (muted && status !== undefined
      ? "bg-background text-muted-foreground hover:bg-muted"
      : status !== undefined && cn(statusChipFill(status), "hover:brightness-95"));
  return (
    <TogglePrimitive<Value>
      data-slot="toggle-group-item"
      className={(state) =>
        cn(
          toggleVariants({ variant }),
          statusClasses,
          typeof className === "function" ? className(state) : className,
        )
      }
      {...props}
    />
  );
}

function Toggle({ className, ...props }: TogglePrimitive.Props) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={(state) =>
        cn(
          toggleVariants({ variant: "square" }),
          typeof className === "function" ? className(state) : className,
        )
      }
      {...props}
    />
  );
}

export { Toggle, ToggleGroup, ToggleGroupItem };
