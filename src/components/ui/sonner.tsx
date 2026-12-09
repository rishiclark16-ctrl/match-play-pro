import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const TOAST_OFFSET = { top: "calc(var(--safe-top) + 8px)", left: "16px", right: "16px", bottom: "16px" };

const Toaster = ({ ...props }: ToasterProps) => {
  // The app is light-only (Fairway Day). Toasts sit at the top, below the Dynamic
  // Island, and clear of the bottom nav. On phones Sonner reads `mobileOffset`
  // (its default 16px put toasts under the island), so both are set.
  return (
    <Sonner
      theme="light"
      position="top-center"
      offset={TOAST_OFFSET}
      mobileOffset={TOAST_OFFSET}
      duration={4000}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-card group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:rounded-[20px] group-[.toaster]:font-semibold group-[.toaster]:shadow-[0_8px_32px_rgba(15,31,23,0.12)]",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
