// Place réservée au jumeau numérique : aucune donnée inventée, en attendant le vrai module
export default function JumeauNumerique() {
    return (
      <article className="sup-carte-bloc" aria-label="Jumeau numérique">
        <div className="sup-bloc-tete">
          <h3>Jumeau numérique</h3>
          <span className="sup-puce-bientot">À venir</span>
        </div>
  
        <div className="sup-zone">
          <div className="sup-jumeau-vide">
            <svg
              viewBox="0 0 120 160"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M57 34 36 150M63 34 84 150" />
              <path d="M52.3 60h15.4M46.9 90h26.2M41.4 120h37.2M36 150h48" />
              <path d="M52.3 60 73.1 90M67.7 60 46.9 90" />
              <path d="M46.9 90 78.6 120M73.1 90 41.4 120" />
              <path d="M41.4 120 84 150M78.6 120 36 150" />
              <path d="M60 34V17" />
              <circle cx="60" cy="14" r="2.4" />
              <path d="M51 9A8 8 0 0 0 51 19M69 9A8 8 0 0 1 69 19" />
              <path d="M45 5A14 14 0 0 0 45 23M75 5A14 14 0 0 1 75 23" />
            </svg>
            <strong>Espace réservé</strong>
            <p>Ici s'affichera la vue d'un site et l'état de ses équipements.</p>
          </div>
        </div>
      </article>
    );
  }