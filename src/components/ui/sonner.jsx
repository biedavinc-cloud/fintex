"use client";
import { Toaster as Sonner, toast } from "sonner"
import { useTheme } from "@/lib/ThemeContext"
import { cleanErrorMessage } from "@/lib/error-message"

// Error toasts never show raw validation JSON (patched once, for every toast.error call in the app).
if (!toast.error.__clean) {
  const raw = toast.error
  toast.error = (message, options) => raw(typeof message === "string" ? cleanErrorMessage(message) : message, options)
  toast.error.__clean = true
}

const Toaster = ({
  ...props
}) => {
  const { theme = "dark" } = useTheme()

  return (
    (<Sonner
      theme={theme}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props} />)
  );
}

export { Toaster }
