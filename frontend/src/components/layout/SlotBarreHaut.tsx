import "./SlotBarreHaut.css";
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

// Emplacement réservé à côté de la barre de navigation horizontale.
// Les pages y projettent leurs contrôles (filtres, bouton d'ajout…) via un portail.
interface Ctx {
  el: HTMLDivElement | null;
  setEl: (el: HTMLDivElement | null) => void;
}

const SlotCtx = createContext<Ctx>({ el: null, setEl: () => {} });

export function FournisseurBarreHaut({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  return <SlotCtx.Provider value={{ el, setEl }}>{children}</SlotCtx.Provider>;
}

export function useSlotBarreHaut() {
  return useContext(SlotCtx);
}

// Le conteneur qui reçoit le portail. Rendu une seule fois par le layout.
export function SlotBarreHaut() {
  const { setEl } = useSlotBarreHaut();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setEl(ref.current);
    return () => setEl(null);
  }, [setEl]);
  return <div ref={ref} className="ortm-barre-haut-slot" />;
}

// Ce que les pages utilisent pour projeter leurs contrôles dans la barre.
export function PortailBarreHaut({ children }: { children: ReactNode }) {
  const { el } = useSlotBarreHaut();
  if (!el) return null;
  return createPortal(children, el);
}