import { RevealOnScroll } from "./RevealOnScroll";

const whatsappUrl =
  "https://wa.me/5492233124708?text=Hola%20Diet%C3%A9tica%20Sur%2C%20quer%C3%ADa%20hacer%20una%20consulta";
const mapsUrl = "https://maps.app.goo.gl/hLZXEpiwCf8JuPrZ9";
const mapsEmbedUrl =
  "https://www.google.com/maps?q=Dietetica%20Sur%2C%20Talcahuano%201046%2C%20Mar%20del%20Plata&output=embed";
const instagramUrl = "https://www.instagram.com/dieteticasur_mdp/";
const whatsappChannelUrl =
  "https://whatsapp.com/channel/0029VbC7tnF7tkj1Kl6von22";

const categories = [
  {
    number: "01",
    title: "Frutos secos",
    text: "Almendras, nueces, maní, mix y opciones para todos los días.",
    tone: "sage",
  },
  {
    number: "02",
    title: "Cereales y granolas",
    text: "Avena, granolas, cereales y opciones para desayunos más ricos.",
    tone: "sand",
  },
  {
    number: "03",
    title: "Legumbres y semillas",
    text: "Lentejas, porotos, garbanzos, chía, lino y mucho más.",
    tone: "clay",
  },
  {
    number: "04",
    title: "Especias y condimentos",
    text: "Sabores clásicos y esos ingredientes especiales que cuesta encontrar.",
    tone: "ochre",
  },
  {
    number: "05",
    title: "Opciones sin TACC",
    text: "Productos seleccionados para sumar variedad a tu alimentación.",
    tone: "sea",
  },
  {
    number: "06",
    title: "Bienestar y suplementos",
    text: "Alternativas para complementar tu rutina. Consultanos disponibilidad.",
    tone: "leaf",
  },
];

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
      <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="10" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function ChannelIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
      <path
        d="M5 8.5v7M8 7l8-3v16l-8-3V7Zm0 6.8 2.2 5.2H7.1l-2-4.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path d="M18.5 8.2c.8 1 1.2 2.3 1.2 3.8s-.4 2.8-1.2 3.8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

export default function Home() {
  return (
    <main>
      <RevealOnScroll />
      <div className="promo-bar">
        <p>
          <strong>10% OFF en efectivo</strong>
          <span>en compras superiores a $15.000</span>
        </p>
      </div>

      <header className="site-header">
        <a className="brand" href="#inicio" aria-label="Dietética Sur, inicio">
          <img src="/logo-dietetica-sur.png" alt="Dietética Sur" />
        </a>
        <nav aria-label="Navegación principal">
          <a href="#productos">Productos</a>
          <a href="#beneficios">Beneficios</a>
          <a href="#visitanos">Dónde estamos</a>
        </nav>
        <a className="header-cta" href={whatsappChannelUrl} target="_blank" rel="noreferrer">
          Canal de precios
          <ChannelIcon />
        </a>
      </header>

      <section className="hero" id="inicio">
        <div className="hero-copy">
          <p className="eyebrow"><span /> Dietética</p>
          <h1>
            Natural, rico
            <br />
            <em>y en Mar del Plata.</em>
          </h1>
          <p className="hero-lead">
            Productos seleccionados, variedad y atención personalizada para que
            encuentres eso que buscás —y también algo nuevo para probar.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noreferrer">
              Escribinos por WhatsApp
              <ArrowIcon />
            </a>
            <a className="button button-ghost" href={mapsUrl} target="_blank" rel="noreferrer">
              Cómo llegar
              <PinIcon />
            </a>
          </div>
          <div className="quick-facts" aria-label="Información destacada">
            <span>Venta por peso</span>
            <span>Atención cercana</span>
            <span>Precios y novedades por WhatsApp</span>
          </div>
        </div>

        <div className="hero-art" aria-label="Dietética Sur, productos naturales en Mar del Plata">
          <div className="sun-shape" />
          <div className="logo-panel">
            <span className="logo-kicker">Tu nueva dietética</span>
            <img src="/logo-dietetica-sur.png" alt="Logo de Dietética Sur" />
            <p>Talcahuano 1046</p>
          </div>
          <div className="floating-note note-top">
            <span>Nuevo</span>
            en Mar del Plata
          </div>
          <div className="floating-note note-bottom">
            <strong>+ variedad</strong>
            <span>para elegir mejor</span>
          </div>
          <div className="wave wave-one" />
          <div className="wave wave-two" />
          <img
            className="hero-food"
            src="/nuts-seeds-cutout.webp"
            alt=""
            aria-hidden="true"
          />
        </div>
      </section>

      <section className="ticker" aria-label="Propuesta de Dietética Sur">
        <div className="ticker-track">
          <div className="ticker-group">
            <span>Comprá la cantidad que necesitás</span>
            <i>✦</i>
            <span>Productos seleccionados</span>
            <i>✦</i>
            <span>Atención personalizada</span>
            <i>✦</i>
          </div>
          <div className="ticker-group" aria-hidden="true">
            <span>Comprá la cantidad que necesitás</span>
            <i>✦</i>
            <span>Productos seleccionados</span>
            <i>✦</i>
            <span>Atención personalizada</span>
            <i>✦</i>
          </div>
        </div>
      </section>

      <section className="products section" id="productos">
        <div className="section-heading" data-reveal>
          <div>
            <p className="eyebrow"><span /> Para tu día a día</p>
            <h2>Mucho más que una dietética.</h2>
          </div>
          <p>
            Una selección pensada para comer rico, sumar variedad y resolver
            tus compras en un solo lugar.
          </p>
        </div>

        <div className="category-grid" data-reveal>
          {categories.map((category) => (
            <article className={`category-card ${category.tone}`} key={category.title}>
              <span className="category-number">{category.number}</span>
              <div>
                <h3>{category.title}</h3>
                <p>{category.text}</p>
              </div>
              <a href={whatsappUrl} target="_blank" rel="noreferrer" aria-label={`Consultar por ${category.title}`}>
                Consultar <ArrowIcon />
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="benefits section" id="beneficios">
        <div className="benefit-main" data-reveal="left">
          <p className="benefit-label">Beneficio destacado</p>
          <div className="discount-mark">
            <strong>40%</strong>
            <span>de reintegro</span>
          </div>
          <h2>Con Cuenta DNI, todos los días.</h2>
          <p>
            Abonando con QR desde la app Cuenta DNI. Tope de reintegro de
            $6.000 semanales.
          </p>
          <small>Beneficio sujeto a vigencia y condiciones de Banco Provincia.</small>
        </div>

        <div className="benefit-stack" data-reveal="right">
          <article className="payment-card">
            <p className="card-label">Elegí cómo pagar</p>
            <h3>Todos los medios de pago</h3>
            <div className="payment-pills">
              <span>Efectivo</span>
              <span>Débito</span>
              <span>Crédito</span>
              <span>Transferencia</span>
              <span>QR</span>
            </div>
          </article>
          <article className="cash-card">
            <span className="cash-number">10%</span>
            <div>
              <p className="card-label">Pagando en efectivo</p>
              <h3>Ahorrá en tu compra</h3>
              <p>En compras superiores a $15.000.</p>
            </div>
          </article>
        </div>
      </section>

      <section className="channel-section section" id="canal">
        <div className="channel-orbit" aria-hidden="true">
          <span>Precios</span>
          <span>Ingresos</span>
          <span>Promos</span>
        </div>
        <div className="channel-content" data-reveal="right">
          <p className="eyebrow light"><span /> Nuestro canal de WhatsApp</p>
          <h2>Enterate antes que nadie.</h2>
          <p>
            Compartimos precios, nuevos ingresos, promociones y novedades de
            Dietética Sur. Sumate gratis y recibí todo directo en WhatsApp.
          </p>
          <a className="button button-channel" href={whatsappChannelUrl} target="_blank" rel="noreferrer">
            <ChannelIcon />
            Ingresar al canal
            <ArrowIcon />
          </a>
          <small>Solo novedades de Dietética Sur. Podés salir cuando quieras.</small>
        </div>
      </section>

      <section className="story section" id="historia">
        <div className="story-image" data-reveal="left">
          <img src="/dietetica-sur-local-2026.webp" alt="Fachada de Dietética Sur en Talcahuano 1046" />
          <span>Talcahuano 1046 · Mar del Plata</span>
        </div>
        <div className="story-content" data-reveal="right">
          <div className="story-title">
            <p className="eyebrow"><span /> Somos Dietética Sur</p>
            <h2>Si no lo tenemos, lo buscamos.</h2>
          </div>
          <div className="story-copy">
            <p>
              Nacimos con una idea simple: ofrecer variedad, escuchar lo que
              necesitás y atenderte con ganas. Si buscás algo y no lo tenemos,
              preguntanos: hacemos todo lo posible por conseguirlo.
            </p>
            <a href={instagramUrl} target="_blank" rel="noreferrer">
              Seguinos en @dieteticasur_mdp <ArrowIcon />
            </a>
          </div>
        </div>
      </section>

      <section className="visit section" id="visitanos">
        <div className="visit-intro" data-reveal="left">
          <p className="eyebrow light"><span /> Vení a conocernos</p>
          <h2>Encontranos en Talcahuano 1046.</h2>
          <p>
            Pasá por el local o escribinos antes para consultar stock,
            precios y productos especiales.
          </p>
          <a className="button button-light" href={mapsUrl} target="_blank" rel="noreferrer">
            Abrir en Google Maps
            <ArrowIcon />
          </a>
          <div className="map-embed" data-reveal>
            <iframe
              src={mapsEmbedUrl}
              title="Mapa de Dietética Sur en Talcahuano 1046"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div className="map-label">
              <PinIcon />
              <span>
                <strong>Dietética Sur</strong>
                <small>Talcahuano 1046</small>
              </span>
            </div>
          </div>
        </div>

        <div className="visit-details" data-reveal="right">
          <article>
            <PinIcon />
            <div>
              <span>Dirección</span>
              <strong>Talcahuano 1046</strong>
              <p>Mar del Plata, Buenos Aires</p>
            </div>
          </article>
          <article>
            <ClockIcon />
            <div>
              <span>Horarios</span>
              <strong>Lunes a viernes</strong>
              <p>10:00 a 18:00</p>
              <strong>Sábados</strong>
              <p>10:00 a 15:00 · Domingo cerrado</p>
            </div>
          </article>
        </div>
      </section>

      <section className="reviews section" id="resenas">
        <div className="reviews-heading" data-reveal="left">
          <p className="eyebrow"><span /> Opiniones en Google</p>
          <h2>5,0 estrellas para Dietética Sur.</h2>
          <p>
            Una calificación que nos alegra muchísimo. Podés entrar a nuestra
            ficha para ver las opiniones o compartir tu experiencia.
          </p>
        </div>
        <article className="review-invite" data-reveal="right">
          <div className="review-score" role="img" aria-label="Calificación de 5,0 estrellas en Google">
            <strong>5,0</strong>
            <div>
              <div className="stars" aria-hidden="true">★★★★★</div>
              <span>en Google</span>
            </div>
          </div>
          <blockquote>Gracias por elegirnos.</blockquote>
          <p>
            Cada reseña ayuda a que más personas conozcan Dietética Sur y a que
            sigamos mejorando todos los días.
          </p>
          <a href={mapsUrl} target="_blank" rel="noreferrer">
            Ver reseñas en Google <ArrowIcon />
          </a>
        </article>
      </section>

      <section className="contact-strip" data-reveal>
        <div>
          <span>¿Buscás un producto en especial?</span>
          <h2>Preguntanos, estamos para ayudarte.</h2>
        </div>
        <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noreferrer">
          Hablar por WhatsApp
          <ArrowIcon />
        </a>
      </section>

      <footer>
        <div className="footer-brand">
          <img src="/logo-dietetica-sur.png" alt="Dietética Sur" />
          <p>Productos naturales y atención personalizada en Mar del Plata.</p>
        </div>
        <div className="footer-links">
          <div>
            <span>Contacto</span>
            <a href={whatsappUrl} target="_blank" rel="noreferrer">+54 9 2233 12-4708</a>
            <a href={instagramUrl} target="_blank" rel="noreferrer">@dieteticasur_mdp</a>
          </div>
          <div>
            <span>Novedades</span>
            <a href={whatsappChannelUrl} target="_blank" rel="noreferrer">Canal de precios</a>
            <p>Ingresos y promociones</p>
          </div>
          <div>
            <span>Local</span>
            <a href={mapsUrl} target="_blank" rel="noreferrer">Talcahuano 1046</a>
            <p>Mar del Plata</p>
          </div>
        </div>
        <p className="copyright">© 2026 Dietética Sur</p>
      </footer>

      <a className="whatsapp-float" href={whatsappUrl} target="_blank" rel="noreferrer" aria-label="Escribir a Dietética Sur por WhatsApp">
        <span>WhatsApp</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
          <path d="M12 3a9 9 0 0 0-7.7 13.7L3 21l4.5-1.2A9 9 0 1 0 12 3Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M8.6 8.2c.2-.4.4-.4.7-.4h.4c.2 0 .3.1.4.4l.8 1.8c.1.3.1.5-.1.7l-.6.7c-.2.2-.1.4 0 .6.5 1 1.3 1.8 2.3 2.3.2.1.4.2.6 0l.8-1c.2-.2.4-.3.7-.2l1.7.8c.3.1.4.3.4.5 0 .7-.3 1.5-.8 2-.6.6-1.4.8-2.2.6-1.2-.3-2.8-1-4.5-2.5-1.4-1.3-2.4-2.8-2.7-4-.3-1 .1-1.8.6-2.3.4-.4.9-.5 1.5-.5Z" fill="currentColor" />
        </svg>
      </a>
    </main>
  );
}
