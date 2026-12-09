import type { Metadata } from "next";
import Link from "next/link";
import { ownEssays, projects, readingLists, workPageBio, workPageProfileFacts, workRoles } from "@/content/portfolio";
import thoughts from "@/content/thoughts.json";
import { buildMetadata } from "@/lib/seo";
import { socialLinks } from "@/components/socialLinks";
import ViewSwitch from "@/components/ViewSwitch";
import { PreviewRows, TaipeiTime, ThoughtShuffle } from "@/components/SimpleParts";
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
// Carter's own line about life outside work, from the Work page bio.
const outsideWork = workPageBio.find((paragraph) => paragraph.startsWith("Outside of work"));
// His posts, newest first; ones that lean on a quoted post need that context.
const ownThoughts = thoughts
  .filter((thought) => !thought.hasQuotedContext)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map(({ source, date, excerpt, topic }) => ({ source, date, excerpt, topic }));

export default function SimplePage() {
  return (
    <>
      <ViewSwitch view="simple" />
      <main className={styles.page} data-simple-page>
        <header className={styles.intro}>
          <h1 className={styles.name}>
            Carter Wang
            {/* What is left of the sky after it fell into one point. */}
            <span className={styles.remnant} aria-hidden="true" />
          </h1>
          {basedIn ? <p className={styles.dim}>{basedIn} <TaipeiTime /></p> : null}
          <p className={styles.lede}>
            Backing early-stage startups alongside the founders of Twitch and Guitar Hero at{" "}
            <a href="https://886studios.com" target="_blank" rel="noopener noreferrer">886 Studios</a>.{" "}
            <Link href="/writing">Writing</Link> and <Link href="/projects">building</Link> things for fun on the side.
          </p>
          {outsideWork ? <p className={styles.lede}>{outsideWork}</p> : null}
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
          <PreviewRows rows={ownEssays.map((essay) => ({ href: essay.href, title: essay.title, meta: essay.date.match(/\d{4}/)?.[0], image: essay.image.src }))} />
          <p className={styles.aside}>
            The best things I read in{" "}
            {readingLists.map((list, index) => (
              <span key={list.href}>
                {index > 0 ? (index === readingLists.length - 1 ? " and " : ", ") : null}
                <a href={list.href} target="_blank" rel="noopener noreferrer">{list.title.match(/\d{4}/)?.[0]}</a>
              </span>
            ))}
            .
          </p>
        </section>

        <section className={styles.section} aria-labelledby="simple-thoughts">
          <h2 id="simple-thoughts" className={styles.label}>Thoughts</h2>
          <ThoughtShuffle thoughts={ownThoughts} />
        </section>

        <section className={styles.section} aria-labelledby="simple-projects">
          <h2 id="simple-projects" className={styles.label}><Link href="/projects">Projects</Link></h2>
          <PreviewRows rows={projects.map((project) => ({ href: project.href, title: project.title, meta: host(project.href), image: project.image }))} />
        </section>

        <section className={styles.section} aria-labelledby="simple-contact">
          <h2 id="simple-contact" className={styles.label}>Say hi</h2>
          <ul className={styles.inline}>
            {socialLinks.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...(link.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{link.label}</a>
              </li>
            ))}
            <li><Link href="/resume">Resume</Link></li>
          </ul>
        </section>
      </main>
    </>
  );
}
