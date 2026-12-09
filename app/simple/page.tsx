import type { Metadata } from "next";
import Link from "next/link";
import { ownEssays, projects, workPageProfileFacts, workRoles } from "@/content/portfolio";
import { buildMetadata } from "@/lib/seo";
import { socialLinks } from "@/components/socialLinks";
import styles from "./simple.module.css";

const homeMetadata = buildMetadata("home");

// An experiment on its own branch: the same site with the islands folded away.
export const metadata: Metadata = {
  ...homeMetadata,
  alternates: { canonical: "/simple" },
  openGraph: { ...homeMetadata.openGraph, url: "/simple" },
  robots: { index: false, follow: true },
};

// "Oct 2024 - Present" → "2024 – Now"; "Mar 2023 - Mar 2024" → "2023 – 2024".
function years(period: string) {
  const [start, end] = period.split(" - ");
  const year = (part: string) => part.match(/\d{4}/)?.[0] ?? part;
  return `${year(start)} – ${/present/i.test(end) ? "Now" : year(end)}`;
}

const host = (href: string) => new URL(href).host.replace(/^www\./, "") + new URL(href).pathname.replace(/\/$/, "");
const basedIn = workPageProfileFacts.find((fact) => fact.label === "Based In")?.value;

export default function SimplePage() {
  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1 className={styles.name}>Carter Wang</h1>
        {basedIn ? <p className={styles.dim}>{basedIn}</p> : null}
        <p className={styles.lede}>
          Backing early-stage startups alongside the founders of Twitch and Guitar Hero at{" "}
          <a href="https://886studios.com" target="_blank" rel="noopener noreferrer">886 Studios</a>.{" "}
          <Link href="/writing">Writing</Link> and <Link href="/projects">building</Link> things for fun on the side.
        </p>
      </header>

      <section className={styles.section} aria-labelledby="simple-work">
        <h2 id="simple-work" className={styles.label}><Link href="/work">Work</Link></h2>
        <ul className={styles.list}>
          {workRoles.map((role) => (
            <li key={role.company} className={styles.row}>
              <span className={styles.title}>{role.company}<span className={styles.dim}> · {role.role}</span></span>
              <span className={styles.meta}>{years(role.period)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="simple-writing">
        <h2 id="simple-writing" className={styles.label}><Link href="/writing">Writing</Link></h2>
        <ul className={styles.list}>
          {ownEssays.map((essay) => (
            <li key={essay.href}>
              <a className={styles.row} href={essay.href} target="_blank" rel="noopener noreferrer">
                <span className={styles.title}>{essay.title}</span>
                <span className={styles.meta}>{essay.date.match(/\d{4}/)?.[0]}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="simple-projects">
        <h2 id="simple-projects" className={styles.label}><Link href="/projects">Projects</Link></h2>
        <ul className={styles.list}>
          {projects.map((project) => (
            <li key={project.id}>
              <a className={styles.row} href={project.href} target="_blank" rel="noopener noreferrer">
                <span className={styles.title}>{project.title}</span>
                <span className={styles.meta}>{host(project.href)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="simple-contact">
        <h2 id="simple-contact" className={styles.label}>Contact</h2>
        <ul className={styles.inline}>
          {socialLinks.map((link) => (
            <li key={link.label}>
              <a href={link.href} {...(link.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{link.label}</a>
            </li>
          ))}
          <li><Link href="/resume">Resume</Link></li>
        </ul>
      </section>

      <footer className={styles.footer}>
        <Link href="/" className={styles.back}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M13 8H3m0 0 4.5-4.5M3 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back to the islands
        </Link>
      </footer>
    </main>
  );
}
