import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";

import { cn } from "@/shared/utils/cn";
import { resolveSafeImageUrl } from "@/shared/utils/urlSafety";

const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn(
      "relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",
      className,
    )}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

const AvatarImage = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, src, alt = "", ...props }, ref) => {
  const normalizedSrc = typeof src === "string" ? src.trim() : src;
  const safeSrc = typeof normalizedSrc === "string" && normalizedSrc
    ? resolveSafeImageUrl(normalizedSrc, { context: "AvatarImage" }) ?? undefined
    : undefined;

  return (
    <AvatarPrimitive.Image
      ref={ref}
      src={safeSrc}
      // Avatar é pista visual de identidade ao lado do nome em texto (ou de
      // controle com aria-label): decorativo por padrão. Sem alt, o <img>
      // renderizado é anunciado sem nome/arquivo. Avatar informativo isolado
      // deve passar alt explícito no chamador.
      alt={alt}
      className={cn("aspect-square h-full w-full", className)}
      {...props}
    />
  );
});
AvatarImage.displayName = AvatarPrimitive.Image.displayName;

const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, "aria-hidden": ariaHidden = true, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    // Iniciais repetem o nome adjacente; ocultas da árvore de acessibilidade
    // por padrão (sobrescrevível via aria-hidden={false}).
    aria-hidden={ariaHidden}
    className={cn(
      "flex h-full w-full items-center justify-center rounded-full bg-muted",
      className,
    )}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

export { Avatar, AvatarImage, AvatarFallback };
