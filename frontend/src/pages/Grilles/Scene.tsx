import { useEffect, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import MakiMascotte from "../../maki/MakiMascotte";

export type Humeur = "content" | "attentif" | "neutre";
export type Etat = "valide" | "bientot" | "aucune";

/** Le cadre liquid glass de la page Contrôleurs : les formes suivent le pointeur. */
export function Scene({ etat, large, children }: { etat: Etat; large?: boolean; children: ReactNode }) {
  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  return (
    <article className={`ctl-detail ctl-detail-${etat}${large ? " gri-large" : ""}`} onPointerMove={suivre}>
      <div className="ctl-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`ctl-goutte ctl-goutte-${n}`} />
        ))}
      </div>
      {children}
    </article>
  );
}

export function Maki({ humeur, message }: { humeur: Humeur; message: string }) {
  const [parle, setParle] = useState(true);
  const [replique, setReplique] = useState(0); // un clic fait répéter Maki

  useEffect(() => {
    setParle(true);
    const minuteur = window.setTimeout(() => setParle(false), 2200);
    return () => window.clearTimeout(minuteur);
  }, [message, replique]);

  const etat = humeur === "content" ? "valide" : humeur === "attentif" ? "bientot" : "aucune";

  return (
    <button type="button" className={`ctl-maki ctl-maki-${etat}`} onClick={() => setReplique((r) => r + 1)}>
      <span key={replique} className="ctl-maki-corps">
        <MakiMascotte etat={humeur} parle={parle} />
      </span>
      <span key={`${message}-${replique}`} className="ctl-maki-bulle" role="status">
        {message}
      </span>
    </button>
  );
}