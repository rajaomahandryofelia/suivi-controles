import { Link } from "react-router-dom";
import "./BoutonRetour.css";

interface Props {
  vers: string;
  texte?: string;
}

// Bouton « Retour » à mettre en haut de chaque page
export default function BoutonRetour({ vers, texte = "Retour" }: Props) {
  return (
    <Link to={vers} className="bouton-retour" aria-label={texte} title={texte}>
      <svg
        className="bouton-retour-icone"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5" />
        <path d="M12 19l-7-7 7-7" />
      </svg>
    </Link>
  );
}