"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

// Like Select, Radix falls back to "ltr" without a DirectionProvider, which would
// park the scrollbar on the right of this RTL site. Default to "rtl".
// Radix wraps the content in a `display: table` box, which grows to its widest row and
// runs past the edge on a phone; `[&>div]:!block` keeps it as wide as the area. That
// rules out sideways scrolling, so `horizontal` keeps Radix's table box and adds the
// horizontal bar, for content meant to be wider than the area (a wide table).
// The bar uses `primary` (the site gold) so it follows the light/dark switch.
function ScrollArea({ className, children, dir = "rtl", horizontal = false, ...props }) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      dir={dir}
      className={cn("relative overflow-hidden", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className={cn("size-full max-h-[inherit] rounded-[inherit]", !horizontal && "[&>div]:!block", "transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1")}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      {horizontal && <ScrollBar orientation="horizontal" />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({ className, orientation = "vertical", ...props }) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={cn(
        "flex touch-none rounded-full bg-primary/10 p-px transition-colors select-none hover:bg-primary/15",
        orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent",
        orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent",
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        data-slot="scroll-area-thumb"
        className="relative flex-1 rounded-full bg-primary/55 transition-colors hover:bg-primary active:bg-primary"
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  )
}

export { ScrollArea, ScrollBar }
