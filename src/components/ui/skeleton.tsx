import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-[pulse_1.2s_var(--ease-out-quart)_infinite] rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
