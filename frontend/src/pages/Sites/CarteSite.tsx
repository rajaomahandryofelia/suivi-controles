import { useEffect, useState } from "react";

interface Props {
  latitude: number;
  longitude: number;
}

// Petite carte OpenStreetMap centrée sur la position (aucune bibliothèque à installer)
export default function CarteSite({ latitude, longitude }: Props) {
  const [chargee, setChargee] = useState(false);

  useEffect(() => {
    setChargee(false);
  }, [latitude, longitude]);

  const marge = 0.004;
  const zone = [longitude - marge, latitude - marge, longitude + marge, latitude + marge].join("%2C");
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${zone}&layer=mapnik&marker=${latitude}%2C${longitude}`;

  return (
    <div className={`sit-carte${chargee ? " est-chargee" : ""}`}>
      {!chargee && (
        <div className="sit-carte-voile" aria-hidden="true">
          <span className="lst-spinner" />
          <span>Chargement de la carte…</span>
        </div>
      )}
      <iframe
        title="Position du site sur la carte"
        src={src}
        loading="lazy"
        onLoad={() => setChargee(true)}
      />
    </div>
  );
}