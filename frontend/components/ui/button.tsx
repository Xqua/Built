import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded font-sans text-sm font-medium tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:   "bg-ink text-paper hover:bg-ink-2 border border-ink",
        secondary: "bg-paper text-ink border border-rule hover:border-ink-2",
        outline:   "bg-transparent text-ink-2 border border-rule hover:border-ink-2 hover:text-ink",
        ghost:     "bg-transparent text-ink-2 hover:bg-paper-2",
        steel:     "bg-steel text-steel-fg hover:opacity-90",
        oxide:     "bg-oxide text-oxide-fg hover:opacity-90",
        link:      "bg-transparent text-ink-2 underline-offset-4 hover:underline border-0 p-0 h-auto",
        destructive: "bg-oxide text-oxide-fg hover:opacity-90",
      },
      size: {
        default: "h-9 px-4",
        xs:      "h-6 px-2 text-xs",
        sm:      "h-7 px-2.5 text-xs",
        lg:      "h-11 px-6 text-[15px]",
        icon:    "h-9 w-9 p-0",
        "icon-sm": "h-7 w-7 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Button, buttonVariants }
