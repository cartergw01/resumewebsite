import { existsSync } from "node:fs";
import path from "node:path";
import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { ownEssays, projects, readingLists, workPageBio, workPageProfileFacts, workRoles } from "@/content/portfolio";
import thoughts from "@/content/thoughts.json";
import { buildMetadata } from "@/lib/seo";
import { socialLinks } from "@/components/socialLinks";
import { ToIslands } from "@/components/ViewToggle";
import { Arrival, PreviewRows, ThemeToggle, ThoughtShuffle } from "@/components/SimpleParts";
import styles from "./simple.module.css";

const homeMetadata = buildMetadata("home");

// The top of each essay as it reads on Substack (public/essay-pages, one per
// post, named after its address). An essay without one yet shows its cover.
function essayPage(essay: (typeof ownEssays)[number]) {
  const slug = new URL(essay.href).pathname.split("/").pop();
  return existsSync(path.join(process.cwd(), "public/essay-pages", `${slug}.webp`)) ? `/essay-pages/${slug}.webp` : essay.image.src;
}

// The same site with the islands folded away. It shares the homepage's title,
// description and preview image, under its own address.
export const metadata: Metadata = {
  ...homeMetadata,
  alternates: { ...homeMetadata.alternates, canonical: "/simple" },
  openGraph: { ...homeMetadata.openGraph, url: "/simple" },
};

// ThemeToggle supplies the browser colors for this page.
export const viewport: Viewport = { themeColor: null, colorScheme: null };

// "Oct 2024 - Present" → "2024 – Now"; "Mar 2023 - Mar 2024" → "2023 – 2024".
function years(period: string) {
  const [start, end] = period.split(" - ");
  const year = (part: string) => part.match(/\d{4}/)?.[0] ?? part;
  return `${year(start)} – ${/present/i.test(end) ? "Now" : year(end)}`;
}

const host = (href: string) => new URL(href).host.replace(/^www\./, "") + new URL(href).pathname.replace(/\/$/, "");
const basedIn = workPageProfileFacts.find((fact) => fact.label === "Based In")?.value;
// "Irvine, California" → "California": where he's from, beside where he lives.
const homeRegion = workPageProfileFacts.find((fact) => fact.label === "From")?.value.split(", ").pop();
// Carter's own line about life outside work, from the Work page bio.
const outsideWork = workPageBio.find((paragraph) => paragraph.startsWith("Outside of work"));
// His posts, newest first; ones that lean on a quoted post need that context.
const ownThoughts = thoughts
  .filter((thought) => !thought.hasQuotedContext)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map(({ source, date, excerpt, topic }) => ({ source, date, excerpt, topic }));

export default function SimplePage() {
  // The page writes itself in from the top, one line after another.
  let step = 0;
  const next = () => ({ "--d": `${Math.min(step++, 28) * 42}ms` }) as CSSProperties;

  return (
    <main className={styles.page} data-simple-page>
      <Arrival />
      <header className={styles.top}>
        {/* The way back sits where every subpage keeps it: top left. */}
        <div className={`${styles.backRow} ${styles.in}`} style={next()}>
          <ToIslands />
          <ThemeToggle />
        </div>
        <h1 className={`${styles.name} ${styles.in}`} style={next()}>
          {/* The point the islands fell into lands as the full stop. */}
          <span>Carter Wang<span className={styles.stop} data-stop aria-hidden="true">.</span></span>
        </h1>
        {homeRegion && basedIn ? (
          <p className={`${styles.dim} ${styles.place} ${styles.in}`} style={next()}>
            <span>{homeRegion}</span>
            {/* Back and forth between the two. */}
            <svg className={styles.between} width="18" height="10" viewBox="0 0 20 10" fill="none" role="img" aria-label="and">
              <path d="M2.5 5h15M6 1.5 2.5 5 6 8.5M14 1.5 17.5 5 14 8.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{basedIn}</span>
          </p>
        ) : null}
      </header>

      {/* The intro starts at the name's left edge; the side column is only
          for section names. */}
      <section className={`${styles.section} ${styles.about}`} aria-label="About">
        <div>
          <p className={`${styles.lede} ${styles.in}`} style={next()}>
            Backing early-stage startups alongside the founders of Twitch and Guitar Hero at&nbsp;<a href="https://886studios.com" target="_blank" rel="noopener noreferrer">886&nbsp;Studios</a>.{" "}
            <span className={styles.line}><a href="#simple-writing">Writing</a> and <a href="#simple-projects">building</a> things for fun on the side.</span>
          </p>
          {outsideWork ? <p className={`${styles.lede} ${styles.in}`} style={next()}>{outsideWork}</p> : null}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="simple-work">
        <h2 id="simple-work" className={`${styles.label} ${styles.in}`} style={next()}>Work</h2>
        <ul className={styles.list}>
          {workRoles.map((role) => (
            <li key={role.company} className={`${styles.row} ${styles.in}`} style={next()}>
              <span className={styles.title}>{role.company}<span className={`${styles.dim} ${styles.role}`}><span className={styles.dot}> · </span>{role.role}</span></span>
              <span className={styles.meta}>{years(role.period)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="simple-writing">
        <h2 id="simple-writing" className={`${styles.label} ${styles.in}`} style={next()}>Writing</h2>
        <div>
          <PreviewRows pages rows={ownEssays.map((essay) => ({ href: essay.href, title: essay.title, meta: essay.date.match(/\d{4}/)?.[0], image: essayPage(essay), style: next() }))} />
          <p className={`${styles.aside} ${styles.in}`} style={next()}>
            The best things I read in{" "}
            {readingLists.map((list, index) => (
              <span key={list.href}>
                {index > 0 ? (index === readingLists.length - 1 ? " and " : ", ") : null}
                <a href={list.href} target="_blank" rel="noopener noreferrer">{list.title.match(/\d{4}/)?.[0]}</a>
              </span>
            ))}
            .
          </p>
        </div>
      </section>

      {ownThoughts.length > 0 ? (
        <section className={styles.section} aria-labelledby="simple-thoughts">
          <h2 id="simple-thoughts" className={`${styles.label} ${styles.in}`} style={next()}>Thoughts</h2>
          <div className={styles.in} style={next()}><ThoughtShuffle thoughts={ownThoughts} /></div>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="simple-projects">
        <h2 id="simple-projects" className={`${styles.label} ${styles.in}`} style={next()}>Projects</h2>
        <PreviewRows hosts rows={projects.map((project) => ({ href: project.href, title: project.title, meta: host(project.href), image: project.image, style: next() }))} />
      </section>

      <section className={styles.section} aria-labelledby="simple-contact">
        <h2 id="simple-contact" className={`${styles.label} ${styles.in}`} style={next()}>Say hi</h2>
        <ul className={`${styles.inline} ${styles.in}`} style={next()}>
          {socialLinks.map((link) => (
            <li key={link.label}>
              <a href={link.href} {...(link.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{link.label}</a>
            </li>
          ))}
          <li><Link href="/resume">Resume</Link></li>
        </ul>
      </section>
    </main>
  );
}
