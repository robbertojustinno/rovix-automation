import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { ArrowRight, Cable, ClipboardCheck, PanelsTopLeft } from "lucide-react";
import { ContactForm } from "@/components/contact-form";
import { productRepository } from "@/repositories/products";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "Automação industrial e software",
  description: "Soluções ROVIX para instrumentação, manutenção, automação industrial e gestão de operações.",
  alternates: { canonical: "/" },
};

const applications = [
  { slug: "rovix-drive", category: "Arquivos e colaboração", image: "/images/hub/drive-20261005.webp" },
  { slug: "rovix-social-agent", category: "Operação de conteúdo", image: "/images/products/rovix-social-agent-showcase.svg" },
];

const services = [
  { icon: ClipboardCheck, title: "Instrumentação e manutenção", detail: "Cadastro de ativos, histórico metrológico e planejamento de rotinas preventivas." },
  { icon: Cable, title: "Automação e integração", detail: "Integração de equipamentos, sistemas e dados para acompanhar a operação." },
  { icon: PanelsTopLeft, title: "Software sob medida", detail: "Aplicações web e painéis para organizar fluxos de trabalho e informações da equipe." },
];

export default async function InstitutionalHome() {
  const catalog = await productRepository.findCatalog();

  return (
    <div className={styles.home}>
      <Script src="/site-visits.js?v=20261007" strategy="afterInteractive" />
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Engenharia de automação e software</span>
            <h1 id="hero-title">Tecnologia para<br className={styles.heroBreak} /> a operação <em>industrial.</em></h1>
            <p>Organize instrumentos, automatize rotinas e conecte os dados de campo às decisões da sua equipe.</p>
            <div className={styles.actions}>
              <a className={styles.primary} href="#solucoes">Conhecer soluções <ArrowRight size={17} /></a>
              <Link className={styles.secondary} href="/contato">Falar com a ROVIX</Link>
            </div>
          </div>
          <div className={styles.heroVisual}>
            <Image
              src="/images/rovix-automacao-industrial.webp"
              alt="Técnico com tablet em frente a um painel de automação industrial"
              width={767}
              height={511}
              sizes="(max-width: 760px) 100vw, 48vw"
              preload
            />
          </div>
        </div>
      </section>

      <section className={styles.content} id="solucoes" aria-labelledby="solutions-title">
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.eyebrow}>Produtos ROVIX</span>
            <h2 id="solutions-title">Soluções em destaque</h2>
          </div>
          <Link className={styles.textLink} href="/apps">Ver catálogo completo <ArrowRight size={17} /></Link>
        </div>

        <article className={styles.featured}>
          <div className={styles.featuredCopy}>
            <span className={styles.eyebrow}>Gestão de instrumentos e manutenção</span>
            <h3>TagCheck V2</h3>
            <p>Centralize o cadastro de instrumentos, os dados metrológicos e a manutenção preventiva. Use QR Codes para consultar os registros em campo.</p>
            <ul>
              <li>Identificação de instrumentos</li>
              <li>Dados metrológicos</li>
              <li>Manutenção preventiva</li>
            </ul>
            <Link className={styles.primary} href="/apps/tagcheck/">Conhecer o TagCheck <ArrowRight size={17} /></Link>
          </div>
          <Image
            src="/images/products/tagcheck-20261005.webp"
            alt="Ilustração de placa de identificação com QR Code do TagCheck"
            width={1000}
            height={563}
            sizes="(max-width: 760px) 100vw, 55vw"
          />
        </article>

        <div className={styles.apps}>
          {applications.map(({ slug, category, image }) => {
            const product = catalog.find((entry) => entry.slug === slug);
            if (!product) return null;

            return (
              <article className={styles.appCard} key={slug}>
                <Image src={image} alt="" width={780} height={440} sizes="(max-width: 560px) 100vw, 33vw" />
                <div>
                  <span className={styles.eyebrow}>{category}</span>
                  <h3>{product.nome}</h3>
                  <p>{product.descricaoCurta}</p>
                </div>
              </article>
            );
          })}
          <article className={styles.appCard}>
            <Image
              className={styles.liaPhoto}
              src="/images/hub/lia-avatar-aprovado-20261006.jpg"
              alt="Avatar oficial da LIA"
              width={780}
              height={440}
              sizes="(max-width: 560px) 100vw, 33vw"
            />
            <div>
              <span className={styles.eyebrow}>Assistente pessoal</span>
              <h3>LIA</h3>
              <p>Assistente por voz com acesso ao Gmail, previsão do tempo e atalhos para os sistemas ROVIX.</p>
            </div>
          </article>
        </div>
      </section>

      <section className={styles.services} id="tecnologia" aria-labelledby="services-title">
        <div className={styles.content}>
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>Serviços</span>
              <h2 id="services-title">Como a ROVIX pode ajudar</h2>
            </div>
            <Link className={styles.textLink} href="/sobre">Sobre a ROVIX <ArrowRight size={17} /></Link>
          </div>
          <div className={styles.serviceGrid}>
            {services.map(({ icon: Icon, title, detail }) => (
              <article key={title}>
                <Icon size={26} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <ContactForm compact />
    </div>
  );
}
