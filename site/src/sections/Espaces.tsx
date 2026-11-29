import { espaces } from "../content/site";
import shared from "./Privacy.module.css";
import styles from "./Relations.module.css";

// Les trois espaces de Six (Responsive, Chat, Cosinus) et le forfait unique. Même présentation que les relations.
export function Espaces() {
  return (
    <section id={espaces.id} className={styles.section} aria-labelledby="espaces-title">
      <div className="container">
        <div className={shared.intro}>
          <h2 id="espaces-title">{espaces.title}</h2>
          <p>{espaces.text}</p>
        </div>
        <dl className={shared.points}>
          {espaces.points.map((p) => (
            <div key={p.title} className={shared.point}>
              <dt>{p.title}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
