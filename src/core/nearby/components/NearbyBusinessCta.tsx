import { useNavigate } from "react-router-dom";

interface NearbyBusinessCtaProps {
  businessUrl: string;
}

export function NearbyBusinessCta({ businessUrl }: NearbyBusinessCtaProps) {
  const navigate = useNavigate();

  return (
    <section className="nb-business-cta">
      <div>
        <h2>Seu negócio aparece aqui?</h2>
        <p>Veja quem já está na lista e cadastre o seu.</p>
      </div>
      <button className="nb-primary" type="button" onClick={() => navigate(businessUrl)}>
        Ver empresas
      </button>
    </section>
  );
}
