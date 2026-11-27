import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  // The app is light-only (Fairway Day). Toasts sit at the top, below the status bar
  // and clear of the bottom nav.
  return (
    <Sonner
      theme="light"
      position="top-center"
      offset="calc(env(safe-area-inset-top, 0px) + 12px)"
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
